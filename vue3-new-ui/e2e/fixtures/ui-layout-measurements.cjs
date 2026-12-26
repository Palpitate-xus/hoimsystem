const { expect } = require('@playwright/test');

async function settledWorkspace(page, state) {
  const main = page.locator('.app-main-container > .app-main-height');
  await expect(main).toHaveCount(1, { timeout: 30000 });
  await expect(main).toBeVisible();
  await expect.poll(() => state.bootstrap.length).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle');
  await expect.poll(() => state.pending, { timeout: 30000 }).toBe(0);
  await expect(page.locator('.app-main-container [class*="fade-transform-"]:visible')).toHaveCount(0);
  await expect(page.locator('.app-main-container .el-loading-mask:visible')).toHaveCount(0);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function toolbarGeometry(page) {
  return page.locator('.app-main-height .page-toolbar').evaluateAll(toolbars => {
    const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden' && node.getBoundingClientRect().height > 0;
    const selector = '.el-input,.el-select,.el-input-number,.el-range-editor,.el-button';
    return toolbars.filter(visible).map((toolbar, index) => {
      const controls = [...toolbar.querySelectorAll(selector)].filter(node => {
        if (!visible(node) || node.closest('.page-toolbar') !== toolbar || node.matches('.is-link,.is-text')) return false;
        // Measure the complete control once, not its internal input or icon.
        return !node.parentElement.closest(selector)?.closest('.page-toolbar');
      }).map(node => {
        const surface = node.matches('.el-input') ? node.querySelector('.el-input__wrapper') || node : node.matches('.el-select') ? node.querySelector('.el-select__wrapper') || node : node;
        const rect = surface.getBoundingClientRect();
        const style = getComputedStyle(surface);
        return { kind: node.matches('.el-button') ? 'button' : node.matches('.el-select') ? 'select' : node.matches('.el-range-editor') ? 'date-range' : node.matches('.el-input-number') ? 'number' : 'input', label: node.textContent.trim().slice(0, 35) || node.querySelector('input')?.placeholder || '', left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, height: rect.height, center: rect.top + rect.height / 2, radius: style.borderRadius, font_size: style.fontSize, class: node.className };
      });
      const rows = [];
      for (const control of controls) {
        const row = rows.find(items => items.some(item => Math.min(item.bottom, control.bottom) - Math.max(item.top, control.top) >= Math.min(item.height, control.height) / 2));
        if (row) row.push(control); else rows.push([control]);
      }
      return { index, controls, rows };
    });
  });
}

function expectAlignedToolbars(reports, label) {
  for (const toolbar of reports) {
    for (const [index, row] of toolbar.rows.entries()) {
      if (row.length < 2) continue;
      const detail = `${label} 工具栏 ${toolbar.index + 1} 第 ${index + 1} 行: ${JSON.stringify(row)}`;
      expect(Math.max(...row.map(control => control.height)) - Math.min(...row.map(control => control.height)), detail + ' 控件高度应一致').toBeLessThanOrEqual(2);
      expect(Math.max(...row.map(control => control.center)) - Math.min(...row.map(control => control.center)), detail + ' 控件应垂直居中对齐').toBeLessThanOrEqual(2);
    }
  }
}

async function formGeometry(form) {
  return form.evaluate(node => {
    const visible = item => item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden' && item.getBoundingClientRect().height > 0;
    return [...node.querySelectorAll('.el-form-item')].filter(visible).map(item => {
      const label = item.querySelector('.el-form-item__label');
      const control = item.querySelector('.el-input,.el-select,.el-input-number,.el-range-editor');
      if (!label || !control) return null;
      const a = label.getBoundingClientRect(), b = control.getBoundingClientRect();
      return { label: label.textContent.trim(), label_left: a.left, label_right: a.right, label_top: a.top, label_bottom: a.bottom, label_center: a.top + a.height / 2, control_left: b.left, control_right: b.right, control_top: b.top, control_bottom: b.bottom, control_center: b.top + b.height / 2 };
    }).filter(Boolean);
  });
}

function expectHealthyState(state) {
  for (const key of ['errors', 'console_errors', 'asset_failures', 'external', 'writes', 'failures']) expect(state[key], key).toEqual([]);
}

module.exports = { settledWorkspace, toolbarGeometry, expectAlignedToolbars, formGeometry, expectHealthyState };
