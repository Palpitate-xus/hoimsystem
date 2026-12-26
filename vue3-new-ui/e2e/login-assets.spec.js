const { test, expect } = require('@playwright/test');
const { startSupplyProductionServer } = require('./fixtures/supply-production-entry.cjs');

let server;
test.beforeAll(async () => { server = await startSupplyProductionServer(); });
test.afterAll(async ({}, info) => {
  try { expect(server.unhandled).toEqual([]); }
  finally {
    await server.close();
    await info.attach('auth-assets-cleanup', { body: JSON.stringify({ static_closed: !server.listening, unhandled: server.unhandled, dist_manifest: server.manifest }), contentType: 'application/json' });
  }
});

for (const width of [1440, 390]) {
  for (const scenario of [
    { path: '/login', heading: '登录', submit: '登录', link: '立即注册' },
    { path: '/register', heading: '患者注册', submit: '立即注册', link: '返回登录' },
  ]) {
    test(`${width}px ${scenario.heading}表单资源本地可用、控件对齐且密码按钮键盘操作不提交`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 844 });
      const state = { failures: [], errors: [], console_errors: [], external: [], api_calls: [] };
      page.on('pageerror', error => state.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') state.console_errors.push(message.text()); });
      page.on('response', response => { if (new URL(response.url()).origin === server.origin && response.status() >= 400) state.failures.push({ url: response.url(), status: response.status() }); });
      await page.addInitScript(() => localStorage.clear());
      await page.context().route('**/*', route => {
        if (new URL(route.request().url()).origin === server.origin) return route.continue();
        state.external.push(route.request().url());
        return route.abort('blockedbyclient');
      });
      await page.route('**/api/**', route => {
        state.api_calls.push({ method: route.request().method(), path: new URL(route.request().url()).pathname });
        return route.fulfill({ status: 405, json: { detail: 'Appearance test does not submit authentication requests' } });
      });
      await page.goto(server.origin + '/#' + scenario.path);
      const panel = page.getByRole('region', { name: scenario.heading, exact: true });
      await expect(panel).toBeVisible();
      await expect(page).toHaveTitle('HOIM 医院信息系统');
      await expect(panel.locator('.auth-brand')).toHaveText('HOIM 医院信息系统');
      await expect(panel.getByRole('heading', { name: scenario.heading, exact: true })).toBeVisible();
      await expect(panel.getByRole('button', { name: scenario.submit, exact: true })).toBeVisible();
      await expect(panel.getByRole('link', { name: scenario.link, exact: true })).toBeVisible();
      await page.evaluate(async () => { await document.fonts.ready; });
      const before = await panel.boundingBox();
      expect(before.x).toBeGreaterThanOrEqual(0);
      expect(before.x + before.width).toBeLessThanOrEqual(width);
      const controls = await panel.locator('.auth-form > .el-form-item .el-input,.auth-form > .el-form-item .el-select,.auth-submit').evaluateAll(nodes => nodes.filter(node => !node.parentElement.closest('.el-input,.el-select')).map(node => {
        const rect = node.getBoundingClientRect();
        const wrapper = node.querySelector('.el-input__wrapper,.el-select__wrapper');
        return { x: rect.x, right: rect.right, height: rect.height, wrapper_height: wrapper?.getBoundingClientRect().height ?? rect.height };
      }));
      expect(controls.length).toBeGreaterThanOrEqual(scenario.path === '/login' ? 3 : 8);
      expect(Math.max(...controls.map(control => control.x)) - Math.min(...controls.map(control => control.x)), JSON.stringify(controls)).toBeLessThanOrEqual(2);
      expect(Math.max(...controls.map(control => control.right)) - Math.min(...controls.map(control => control.right)), JSON.stringify(controls)).toBeLessThanOrEqual(2);
      for (const control of controls) {
        expect(control.x).toBeGreaterThanOrEqual(0);
        expect(control.right).toBeLessThanOrEqual(width);
        expect(control.height, '输入/选择/日期和提交按钮外层均为40px').toBeCloseTo(40, 1);
        expect(control.wrapper_height, '控件实际绘制wrapper含边框和padding后仍为40px').toBeCloseTo(40, 1);
      }

      const account = panel.getByLabel(scenario.path === '/register' ? '患者姓名' : '用户名', { exact: true });
      await account.fill('isolated-auth-layout');
      const password = panel.getByLabel('密码', { exact: true });
      await password.fill('layout123456');
      const reveal = panel.getByRole('button', { name: '显示密码', exact: true });
      await expect(reveal).toHaveAttribute('type', 'button');
      await expect(reveal).toHaveAttribute('aria-pressed', 'false');
      await reveal.focus();
      await page.keyboard.press('Enter');
      await expect(password).toHaveAttribute('type', 'text');
      await expect(password).toHaveValue('layout123456');
      const hide = panel.getByRole('button', { name: '隐藏密码', exact: true });
      await expect(hide).toHaveAttribute('aria-pressed', 'true');
      await hide.focus();
      await page.keyboard.press('Space');
      await expect(password).toHaveAttribute('type', 'password');
      await expect(reveal).toHaveAttribute('aria-pressed', 'false');
      await expect(page).toHaveURL(new RegExp('#' + scenario.path + '$'));

      const links = await page.locator('a[href]').evaluateAll(nodes => nodes.map(node => node.href));
      for (const url of links) expect(new URL(url).origin).toBe(server.origin);
      const backgrounds = await page.locator('#hoim *').evaluateAll(nodes => nodes.flatMap(node => [...getComputedStyle(node).backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(match => match[1])));
      for (const url of new Set(backgrounds)) {
        expect(new URL(url).origin).toBe(server.origin);
        expect((await page.request.get(url)).status()).toBe(200);
        await page.evaluate(async source => { const image = new Image(); image.src = source; await image.decode(); if (image.naturalWidth <= 0 || image.naturalHeight <= 0) throw Error('Empty background geometry'); }, url);
      }
      for (const image of await page.locator('img').all()) {
        expect(new URL(await image.getAttribute('src'), server.origin).origin).toBe(server.origin);
        await image.evaluate(async node => { await node.decode(); if (!node.naturalWidth || !node.naturalHeight) throw Error('Image failed to render'); });
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      for (const [kind, values] of Object.entries(state)) expect(values, kind).toEqual([]);
      await info.attach('auth-panel-measurements', { body: JSON.stringify({ width, scenario, panel: before, controls, state }), contentType: 'application/json' });
      await info.attach('auth-panel', { body: await panel.screenshot(), contentType: 'image/png' });
    });
  }
}

test('主系统初始标题和安装名称一致', async ({ request }) => {
  const html = await request.get(server.origin + '/');
  expect(await html.text()).toContain('<title>HOIM 医院信息系统</title>');
  const manifest = await request.get(server.origin + '/manifest.webmanifest');
  expect(await manifest.json()).toMatchObject({ name: 'HOIM 医院信息系统', short_name: 'HOIM' });
});
