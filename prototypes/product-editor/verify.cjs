const { chromium } = require('playwright-core'),
  assert = require('assert');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 962 } });
    p.setDefaultTimeout(8000);
    let errors = [],
      requests = [];
    p.on('pageerror', (e) => {
      console.error('Error', e.stack?.slice(0, 550));
      errors.push(e);
    });
    p.on('request', (r) => {
      if (/^http/.test(r.url())) requests.push(r.url());
    });
    p.on('requestfailed', (r) => console.log('FAILED', r.url().slice(0, 180)));
    p.on('console', (m) => {
      if (!m.text().includes('favicon')) console.log('console', m.text().slice(0, 175));
    });
    await p.route(/^https?:/, (route) => route.abort());
    await p.goto(require('url').pathToFileURL(require('path').resolve('index.html')).href);
    const click = async (s) => p.getByRole('button', { name: s, exact: true }).first().click(),
      loc = (s) => p.locator(s).first(),
      snap = async (name) => {
        await p.waitForTimeout(610);
        await p.screenshot({ path: 'screenshots/' + name + '.png' });
      };
    await p.waitForTimeout(750);
    const f = p.frames()[1];

    console.log('requests', requests.slice(0, 4));
    await snap('first');
    const tab = async (i) => p.locator('nav button').nth(i).click();
    const wait = (ms) => p.waitForTimeout(ms);
    const check = async (sel, expected) => {
      await wait(300);
      const actual = await f.locator(sel).first().innerText();
      console.log(expected, actual.slice(0, 110));
      assert(actual.includes(expected));
    };
    const menu = async (i) => {
      await tab(i);
      await wait(510);
    };
    await menu(1);
    assert.equal(await p.locator('.skuRow').count(), 6);
    await p.locator('.skuName').nth(3).click();
    await snap('实时试选');
    await check('.specification', '曜石黑 收纳套装');
    await p.locator('.skuRow:nth-child(5) .skuLine input').first().fill('777.80');
    await check('.specification', '777.80');
    await f.locator('.tag-text').filter({ hasText: '燕麦金' }).click();
    await check('.specification', '燕麦金 收纳套装');
    await f.locator('.taro_page').click({ position: { x: 12, y: 11 }, force: true });
    await wait(420);
    await p.locator('.skuLine input[type=radio]').nth(2).check();
    await check('.pd-part-sku', '曜石黑 标准版');
    await p.locator('.skuRow .switch').nth(2).click();
    await check('.pd-part-sku', '云雾银 标准版');
    await p.getByPlaceholder('搜索规格或编码').fill('曜石黑');
    await click('批量设置');
    await p.getByLabel('批量库存').fill('100');
    await click('应用到 1 项');
    await p.getByPlaceholder('搜索规格或编码').fill('');
    assert.equal(await p.locator('.skuRow:nth-child(5) .skuLine input').nth(1).inputValue(), '100');
    await click('撤销');
    assert.equal(await p.locator('.skuRow:nth-child(5) .skuLine input').nth(1).inputValue(), '12');
    await click('添加规格组');
    assert.equal(await p.locator('.skuRow').count(), 6);
    await p.locator('.axisName input').last().fill('容量');
    await p.locator('.skuVal input').last().fill('1T');
    await p.locator('.skuVal input').last().press('Enter');
    await wait(240);
    await p.locator('.skuVal input').last().fill('2T');
    assert.equal(await p.locator('.skuRow').count(), 12);
    await menu(3);
    await click('查看买家弹层');
    await check('.product-service-sheet', '正品保障');
    await p.locator('.svcGrid button').nth(3).click();
    await check('.product-service-sheet', '7 天无理由退货');
    await f.locator('.product-service-close').click();
    await menu(4);
    await p.locator('#f-related [title="上移商品"]').last().click();
    await check('.pd-related-name', 'Sona Air');
    await menu(2);
    await loc('textarea').fill('## 试听\n\n**音乐**');
    await p.getByRole('switch', { name: 'Markdown' }).first().click();
    await check('.description-content h2', '试听');
    await check('.description-content strong', '音乐');
    await click('下方插图');
    await loc('.picker button').click();
    await click('确认选择');
    await wait(450);
    assert.equal(await f.locator('.desc-pic-item').count(), 3);
    await click('新增商品');
    await menu(1);
    await click('多规格');
    await wait(300);
    assert.equal(await p.locator('.skuRow').count(), 1);
    await click('返回编辑');
    console.log('PASSED', errors.length, requests.length);
    assert(!errors.length && !requests.length);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
