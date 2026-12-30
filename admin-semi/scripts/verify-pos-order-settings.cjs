// 在本地后台开发服务器上运行，所有后台接口都使用内存中的示例数据。
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1480, height: 925 } });
    page.setDefaultTimeout(7500);
    const errors = [];
    let config = { defaultCollectionMethod: 2, autoEraseZero: 0, autoDeductionPoints: 1,
      autoPrintOnlineOrder: 2, autoPrintOfflineOrder: 1, autoAddCartAfterScan: 1,
      posProductSource: [0], shopCommonRemarks: ['打包带走', '无需餐具'] };
    let fail = false, saves = 0;
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('admin_demo', '1'));
    await page.route('**/adminapi/**', route => {
      const url = new URL(route.request().url()).pathname;
      const send = (data = {}, code = 0) => route.fulfill({ json: { code, data, msg: code ? '示例保存失败' : '' } });
      if (url.endsWith('/getCashierOrderSettings')) return send(config);
      if (url.endsWith('/saveCashierOrderSettings')) {
        if (fail) return send(null, 500);
        config = route.request().postDataJSON();
        saves++;
        return send(true);
      }
      return send();
    });
    const base = (process.env.POS_ADMIN_URL || 'http://127.0.0.1:3002/admin/') + '?page=posOrderSetting';
    const shot = async name => {
      if (!process.env.POS_SHOTS) return;
      await page.waitForTimeout(300);
      await page.screenshot({ path: process.env.POS_SHOTS + '/pos-order-' + name + '.png' });
    };
    const field = key => page.locator('[data-search-target="config:' + key + '"]');
    const tab = i => page.locator('#pos-pref-tab-' + i);
    const toggle = key => field(key).locator('.semi-switch').click();
    const choose = name => page.locator('.pos-pref').getByRole('button', { name, exact: true }).click();
    const save = () => page.locator('.pos-pref-page .settings-buttons button').last().click();
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.locator('.pos-pref').waitFor({ timeout: 35000 });
    await page.getByText('暂不', { exact: true }).first().click({ timeout: 1500 }).catch(() => {});
    assert.equal(await page.locator('.pos-pref [data-search-target]').count(), 8);
    await shot('pay');
    await choose('余额支付');
    await toggle('autoEraseZero');
    assert.equal(await page.locator('.pos-pref-total b').innerText(), '¥34.00');
    await toggle('autoDeductionPoints');
    assert.equal(await page.locator('.pos-pref-total b').innerText(), '¥36.00');
    await tab(1).click();
    await shot('print');
    await choose('线上订单');
    assert.equal(await page.locator('.pos-pref-ticket strong').innerText(), '已关闭');
    await toggle('autoPrintOnlineOrder');
    assert.equal(await page.locator('.pos-pref-ticket strong').innerText(), '已开启');
    await toggle('autoPrintOfflineOrder');
    assert.equal(await page.locator('.pos-pref-ticket strong').innerText(), '已关闭');
    await tab(2).click();
    await choose('门店自建');
    await choose('平台分配');
    await choose('全部商品');
    await choose('门店自建');
    assert(await page.locator('.pos-pref-sources button').nth(1).isDisabled());
    await choose('供应商商品');
    await toggle('autoAddCartAfterScan');
    await choose('开具发票');
    assert((await page.locator('.pos-pref-note').innerText()).includes('开具发票'));
    await shot('goods');
    const note = page.locator('#pos-remarks');
    await note.fill('  打包带走\n\n开具发票 \n稍后自取');
    await page.locator('.pos-pref-samples button').click();
    assert((await page.locator('.pos-pref-note').innerText()).includes('稍后自取'));
    fail = true;
    await save();
    await page.getByText('示例保存失败', { exact: true }).first().waitFor();
    assert.equal(saves, 0);
    fail = false;
    await save();
    await page.waitForFunction(() => !document.querySelector('.pos-pref-page .settings-changes').textContent);
    assert.deepEqual(config, { defaultCollectionMethod: 3, autoEraseZero: 1, autoDeductionPoints: 0,
      autoPrintOnlineOrder: 1, autoPrintOfflineOrder: 2, autoAddCartAfterScan: 0,
      posProductSource: [1, 3], shopCommonRemarks: ['打包带走', '开具发票', '稍后自取'] });
    await note.fill('未保存');
    await page.locator('.pos-pref-page .settings-buttons button').first().click();
    await page.locator('.admin-confirm button[aria-label="confirm"]').click();
    await page.waitForFunction(() => document.getElementById('pos-remarks').value.includes('打包带走'));
    assert.equal(await note.inputValue(), config.shopCommonRemarks.join('\n'));
    await tab(2).focus();
    await page.keyboard.press('Home');
    assert.equal(await tab(0).getAttribute('aria-selected'), 'true');
    for (const width of [1280, 960, 390, 320]) {
      await page.setViewportSize({ width, height: 934 });
      for (const i of [0, 1, 2]) {
        await tab(i).click();
        const over = await page.locator('.pos-pref').evaluate(el => el.scrollWidth - el.clientWidth);
        assert(over <= 1, 'overflow ' + width + ' ' + i + ': ' + over);
        if (width === 390 && i === 0) await shot('mobile');
      }
    }
    await page.goto(base + '&search=config%3AshopCommonRemarks', { waitUntil: 'domcontentloaded' });
    await note.waitFor({ timeout: 15000 });
    assert.equal(await tab(2).getAttribute('aria-selected'), 'true');
    assert.equal(await note.inputValue(), config.shopCommonRemarks.join('\n'));
    assert.deepEqual(errors, []);
    console.log('PASS posOrderSetting');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
