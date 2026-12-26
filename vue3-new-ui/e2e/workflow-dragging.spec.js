const { test, expect } = require('@playwright/test');
const { beforeSourceHarness } = require('./fixtures/source-harness-setup.cjs');
const { startWorkflowHarness } = require('./fixtures/workflow-harness.cjs');
let harness;
test.use({ viewport: { width: 1440, height: 1800 } });
beforeSourceHarness(test, async () => { harness = await startWorkflowHarness(); });
test.afterAll(async () => harness?.close());

async function open(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.context().route('**/*', route => new URL(route.request().url()).origin === harness.origin ? route.continue() : route.abort());
  await page.goto(harness.origin);
  await expect(page.getByRole('tabpanel', { name: '所有工作流', exact: true }).getByText('请假申请', { exact: true })).toBeVisible();
  return errors;
}

test('Vue 3 workflow nodes render, reorder by their handle and retain the order after saving', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: '编辑', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '编辑工作流', exact: true });
  const nodes = dialog.locator('.node-item');
  await expect(nodes).toHaveCount(3);
  const names = () => nodes.getByPlaceholder('节点名称', { exact: true }).evaluateAll(inputs => inputs.map(input => input.value));
  const expected = ['直属上级审批', '人事审批', '提交申请'];
  expect(await names()).toEqual(['提交申请', '直属上级审批', '人事审批']);

  // Hover waits for a stable handle. Each insertion can move the next drop target.
  const handle = nodes.first().locator('.node-handle');
  await handle.hover();
  const first = await handle.boundingBox();
  const x = first.x + first.width / 2;
  await page.mouse.down();
  try {
    for (const index of [1, 2]) {
      const target = await nodes.nth(index).boundingBox();
      expect(target.y + target.height).toBeLessThan(page.viewportSize().height);
      const y = target.y + target.height - 12;
      await page.mouse.move(x, y, { steps: 12 });
      await page.mouse.move(x + 3, y + 4);
      await expect(nodes.nth(index)).toHaveClass(/sortable-chosen/);
    }
    await expect.poll(names).toEqual(expected);
  } finally {
    await page.mouse.up();
  }
  await expect.poll(() => page.evaluate(() => window.__workflowProbe.workflowForm.nodes.map(node => node.name))).toEqual(expected);
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: '编辑', exact: true }).first().click();
  await expect.poll(names).toEqual(expected);
  expect(errors).toEqual([]);
  expect(harness.unhandled).toEqual([]);
});

test('Vue 3 workflow nodes can be added and deleted while keeping at least one node', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: '创建工作流', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '创建工作流', exact: true });
  const nodes = dialog.locator('.node-item');
  await expect(nodes).toHaveCount(1);
  await dialog.getByRole('button', { name: '添加节点', exact: true }).click();
  await expect(nodes).toHaveCount(2);
  const input = nodes.last().getByPlaceholder('节点名称', { exact: true });
  await input.fill('升级后新增节点');
  await nodes.first().locator('.node-actions button').click();
  await expect(nodes).toHaveCount(1);
  await expect(nodes.getByPlaceholder('节点名称', { exact: true })).toHaveValue('升级后新增节点');
  await nodes.first().locator('.node-actions button').click();
  await expect(page.getByText('至少需要保留一个节点', { exact: true })).toBeVisible();
  await expect(nodes).toHaveCount(1);
  expect(errors).toEqual([]);
  expect(harness.unhandled).toEqual([]);
});
