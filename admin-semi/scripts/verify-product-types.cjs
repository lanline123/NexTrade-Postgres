// Run from admin-semi with node scripts/verify-product-types.cjs. All API traffic is intercepted.
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  path = require('node:path');
const root = path.resolve(__dirname, '..');
(async () => {
  const bundle = await require('esbuild').build({
    stdin: {
      resolveDir: root,
      loader: 'tsx',
      contents: `
 import {createRoot} from 'react-dom/client';
 import './src/styles.css';
 import './src/styles/forms.css';
 import Products from './src/pages/Products';
 import Editor from './src/components/ProductFormDrawer';
 import * as model from './src/components/productEditorModel';
 import {appendRoutes} from './src/components/ProductSources';
 import {saveProduct} from './src/components/saveProduct';
 import {buyerDraft} from './src/components/ProductLivePreview';
 import {ruleOf,presaleIssue} from './src/components/PresaleEditor';
 Object.assign(window,{model,saveProduct,appendRoutes,buyerDraft,ruleOf,presaleIssue});
 const app=createRoot(document.getElementById('root'));
 window.show=(productId)=>app.render(<Editor visible productId={productId} categories={[{id:1,name:'数码'},{id:2,name:'数码 / 耳机'},{id:3,name:'数码 / 耳机 / 蓝牙耳机'},{id:4,name:'数码 / 耳机 / 头戴式耳机'},{id:5,name:'生活 / 厨房 / 厨具'}]} brands={[{id:12,name:'Sony'},{id:14,name:'Bose'},{id:15,name:'小米'},{id:16,name:'Apple'}]} onSaved={()=>window.saved=true} onCancel={()=>{}}/>);
 window.listProducts=()=>app.render(<Products/>);
 window.show();
 `,
    },
    bundle: true,
    jsx: 'automatic',
    write: false,
    outfile: 'editor.js',
    external: ['/admin/*', '/static/*'],
    loader: {
      '.png': 'dataurl',
      '.jpg': 'dataurl',
      '.woff': 'dataurl',
      '.woff2': 'dataurl',
      '.ttf': 'dataurl',
      '.svg': 'dataurl',
      '.gif': 'dataurl',
    },
    banner: { js: 'var viteGlob=function(){return {}};' },
    define: {
      'import.meta.glob': 'viteGlob',
      'import.meta.env': '{}',
      'process.env.NODE_ENV': '"production"',
    },
    logLevel: 'error',
  });
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 940 } });
    p.setDefaultTimeout(4500);
    const errors = [],
      writes = [];
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message.slice(0, 200));
    });
    let item = {
        productId: 42,
        productType: 3,
        productName: '音乐会员',
        categoryId: 1,
        productPrice: 30,
        productStock: 0,
        picUrl: 'a.png',
        imgList: [{ picUrl: 'a.png' }],
        productStatus: 1,
        productList: [],
      },
      bindings = [];
    await p.route('**/*', async (r) => {
      const req = r.request(),
        url = new URL(req.url()),
        u = url.pathname;
      if (process.env.TEST_H5 && u.startsWith('/mobile/')) {
        const dir = path.resolve(root, process.env.TEST_H5_DIR || '../uniapp-react/dist'),
          file = path.resolve(dir, req.isNavigationRequest() ? 'index.html' : u.slice(8));
        if (file.startsWith(dir + path.sep) && require('node:fs').existsSync(file))
          return r.fulfill({ path: file });
      }
      if (req.isNavigationRequest())
        return r.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' });
      if (u.endsWith('a.png'))
        return r.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#445599"/></svg>',
        });
      let data = [];
      if (u.endsWith('/setting/galleryPic/list'))
        data = { records: [{ picId: 7, picName: '月卡封面', picUrl: 'a.png' }], total: 1 };
      if (u.endsWith('/product/product/list')) data = { records: [item], total: 1 };
      if (u.endsWith('/productServices/list'))
        data = [
          {
            productServiceId: 1,
            productServiceName: '正品保障',
            productServiceDesc: '支持核验',
            defaultOn: 1,
          },
          {
            productServiceId: 2,
            productServiceName: '极速发货',
            productServiceDesc: '快速出库',
            defaultOn: 0,
          },
        ];
      if (u.endsWith('/themeSettings')) data = { themeStyle: '{}' };
      if (u.endsWith('/product/product/detail')) data = item;
      if (u.endsWith('/product/product/saleStatus')) data = { saleStatus: 1 };
      if (u.endsWith('/upstream/bindings')) data = bindings;
      if (u.endsWith('/eCardGroup/list'))
        data = {
          records: [
            { groupId: 13, groupName: '会员本地月卡', unusedCount: 35, isUse: 1 },
            { groupId: 14, groupName: '停用卡', unusedCount: 0, isUse: 0 },
          ],
          total: 2,
        };
      if (u.endsWith('/upstream/sources')) data = [{ id: 11, name: '货源甲' }];
      if (u.endsWith('/upstream/products'))
        data = {
          records: [
            {
              id: 52,
              upstreamProductId: 'U102',
              sourceId: 11,
              nameZh: '远程会员',
              priceUsdt: '2.25',
              stock: 42,
              enabled: true,
            },
          ],
          total: 1,
        };
      if (u.endsWith('/reservationTpl/list'))
        data = [
          {
            reservationTplId: 1,
            templateName: '标准时段',
            reservationType: 1,
            advanceNumber: 2,
            advanceUnit: 'h',
            maxDays: 14,
          },
        ];
      if (u.endsWith('/getGiftCardGroups'))
        data = [
          {
            cardGroupsId: 3,
            cardGroupName: '测试礼品卡',
            cardType: Number(url.searchParams.get('cardType')),
          },
        ];
      if (req.method() === 'POST') {
        const body = u.endsWith('/uploadDeliveryFile')
          ? req.postDataBuffer().toString()
          : req.postDataJSON();
        writes.push({ u, body });
        if (u.endsWith('/product/update')) item = { ...item, ...body };
        if (u.endsWith('/binding/save'))
          bindings.push({ ...body, id: 1, upstreamStock: 35, upstreamName: '会员本地月卡' });
        if (u.endsWith('/binding/del')) bindings = bindings.filter((b) => b.id !== body.id);
        if (u.endsWith('/product/batch')) item.productStatus = body.type === 'up' ? 1 : 0;
        data = true;
      }
      return r.fulfill({ json: { code: 0, data } });
    });
    await p.goto('https://shop.recy.cc/admin/editor');
    for (const f of bundle.outputFiles)
      if (f.path.endsWith('.css')) await p.addStyleTag({ content: f.text });
      else if (f.path.endsWith('.js')) await p.addScriptTag({ content: f.text });
    const tab = (n) => p.locator('.pw-bar nav').getByText(n, { exact: true }).click();
    await p.waitForSelector('.pw-screen');
    // Simulate engines that discard unsupported @scope blocks.
    await p.evaluate(() => {
      for (const sheet of document.styleSheets) {
        if (sheet.href) continue;
        for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
          if (
            sheet.cssRules[i].cssText.startsWith('@scope') &&
            sheet.cssRules[i].cssText.includes('.idGroup')
          )
            sheet.deleteRule(i);
        }
      }
    });
    assert.equal(
      await p.locator('.idGroup').evaluate((el) => getComputedStyle(el).display),
      'grid',
    );
    assert.equal(
      await p
        .locator('.idCard')
        .first()
        .evaluate((el) => getComputedStyle(el).borderRadius),
      '16px',
    );
    const results = await p.evaluate(() => {
      const { emptyValues, validateProduct, productPayload, fromDetail, bindingFromApi } =
        window.model;
      const base = {
        ...emptyValues,
        productName: '测试商品',
        categoryId: 1,
        gallery: ['a.png'],
        productPrice: 50,
        productStock: 12,
        productStatus: 1,
        remark: '私密备注',
      };
      const spec = { ...base, specImages: ['size.png', 'back.png'],
        parameters: [{ attrName: '型号', attrValue: 'L100' }] };
      const saved = productPayload(spec);
      const again = fromDetail(saved);
      if (again.specImages.join(',') !== 'size.png,back.png' || again.parameters[0]?.attrValue !== 'L100'
        || saved.attrList.extra.length || saved.attrList.spe.length || saved.productDesc !== productPayload(base).productDesc)
        throw Error('规格参数应独立保存，图片顺序不变');
      if (productPayload({ ...again, specImages: [] }).attrList.specImages.length) throw Error('参数图未清空');
      const restricted = {
        ...base,
        productType: 4,
        skuType: 2,
        skuRows: [
          { key: 'sku-91', skuId: 91, skuValue: '基础', isEnabled: 1, skuPrice: 10, skuStock: 2 },
          { key: 'draft', skuValue: '进阶', isEnabled: 1, skuPrice: 20, skuStock: 3 },
        ],
        units: [
          { id: 1, title: '公开给已购用户', k: 0, body: '正文', scope: null },
          {
            id: 2,
            title: '限定图文',
            k: 0,
            parts: [{ text: '保密' }, { pic: true, src: 'pic.png' }],
            scope: ['draft'],
          },
        ],
      };
      const restrictedData = productPayload(restricted);
      if (restrictedData.paidContent[1].scope?.[0] !== 'pending:1')
        throw Error('new SKU must stay restricted');
      if (productPayload({ ...restricted, split: false }).paidContent[1].scope !== null)
        throw Error('shared mode');
      if (!validateProduct({ ...restricted, units: restricted.units.slice(1) }).content)
        throw Error('missing SKU coverage');
      const reload = fromDetail({
        ...restrictedData,
        paidContent: [
          restrictedData.paidContent[0],
          { ...restrictedData.paidContent[1], scope: ['sku-92'] },
        ],
        productList: [
          restrictedData.productList[0],
          { ...restrictedData.productList[1], skuId: 92 },
        ],
      });
      if (productPayload(reload).paidContent[1].scope[0] !== 'sku-92')
        throw Error('SKU round trip');
      const pictured = fromDetail({
        ...restrictedData,
        productList: [
          {
            ...restrictedData.productList[0],
            skuValue: '月卡',
            skuData: [{ name: '时长', value: '月卡' }],
          },
        ],
      });
      pictured.matrix[0].choices[0].meta = { attrPic: 'large.png', attrPicThumb: 'small.png' };
      const savedPicture = fromDetail(productPayload(pictured)).matrix[0].choices[0].meta;
      if (savedPicture.attrPic !== 'large.png' || savedPicture.attrPicThumb !== 'small.png')
        throw Error('规格图保存回读失败');
      const dish = productPayload({ ...base, productType: 1, isDish: true, kitchenBatch: false });
      const restored = fromDetail(dish);
      if (!restored.isDish || restored.kitchenBatch || restored.productType !== 1)
        throw Error('菜品配置保存回读失败');
      if (productPayload({ ...restored, productType: 2 }).isDish)
        throw Error('虚拟商品不能进入后厨');
      const tests = [];
      for (let i = 1; i <= 8; i++) {
        const v = {
          ...base,
          productType: i,
          saleMode: i === 1 ? 2 : 0,
          virtualSample: '虚拟私密内容',
          paidContent: [{ type: 'text', html: '付费私密内容' }],
          reservationTplId: 4,
          reservationTimes: [{ startTime: '09:00', endTime: '12:00' }],
          giftCardGroupsId: 3,
          cardGroupId: i === 3 ? 1 : 0,
        };
        const errors = validateProduct(v);
        if (Object.keys(errors).length) throw Error(i + JSON.stringify(errors));
        const data = productPayload(v);
        if (i === 1) {
          const presaleConfig = { limited: true, depositStartTime: 200, depositEndTime: 100 };
          if (!window.presaleIssue({ ...v, presaleConfig })) throw Error('invalid deposit dates');
          presaleConfig.depositEndTime = 300;
          if (productPayload({ ...v, presaleConfig }).presaleConfig.depositEndTime !== 300)
            throw Error('deposit dates missing');
        }
        if (i === 1 && data.presaleConfig.depositRatio !== 20) throw Error('presale');
        if (
          (i === 4) !== !!data.paidContent ||
          (i === 2) !== !!data.virtualSample ||
          [5, 6].includes(i) !== !!data.reservationTplId ||
          [7, 8].includes(i) !== !!data.giftCardGroupsId
        )
          throw Error('type leakage ' + i);
        if (i !== 1 && i !== 7 && (!data.noShipping || data.isLogistics || data.isSupportCod))
          throw Error('shipping ' + i);
        const draft = JSON.stringify(window.buyerDraft(v, 0, [], []));
        if (/私密|costPrice|supplierIds|upstream/.test(draft)) throw Error('preview leak');
        tests.push(i);
      }
      const v = {
        ...base,
        productType: 3,
        cardGroupId: 0,
        skuType: 2,
        skuRows: ['月', '季'].map((skuValue, i) => ({
          key: 's' + i,
          skuValue,
          skuPrice: 100,
          skuStock: 0,
          isEnabled: 1,
        })),
      };
      const a = { id: 13, local: true, name: '测试', stock: 25 };
      const edits = window.appendRoutes(v, v.skuRows, a);
      const linked = { ...v, ...edits };
      if (window.model.summary(linked).stock !== 25 || edits.bindings.length !== 2)
        throw Error('shared inventory');
      const next = window.appendRoutes(linked, [v.skuRows[0]], { ...a, id: 20, stock: 10 });
      if (window.model.summary({ ...linked, ...next }).stock !== 50 || next.bindings.length !== 3)
        throw Error('append backup');
      if (
        !validateProduct(v).bindings ||
        !validateProduct({
          ...base,
          productType: 5,
          reservationTplId: 3,
          reservationTimes: [{ startTime: '09:00', endTime: '08:30' }],
        }).source
      )
        throw Error('validation');
      return tests;
    });
    assert.equal(results.length, 8);
    await p.locator('[data-section=overview] [data-field=productPrice] input').fill('26');
    await p.locator('.pwManagePrice').click();
    assert.equal(
      Number(await p.locator('[data-section=price] [data-field=productPrice] input').inputValue()),
      26,
    );
    await tab('商品信息');

    for (const [trigger, kind] of [
      [p.locator('.pw-media .image-uploader-add').first(), '图片'],
      [p.getByLabel('添加透明图'), '图片'],
      [p.getByLabel('选择商品视频'), '视频'],
    ]) {
      await trigger.click();
      const picker = p.locator('[role=dialog]:has(.gp-footer)');
      await picker.getByText('从素材中心选择' + kind, { exact: true }).waitFor();
      if (await picker.locator('input[type=file]').count()) throw Error('不应提供本地上传');
      await picker.locator('.gp-footer').getByText('取消').click();
      await picker.waitFor({ state: 'hidden' });
    }
    await p.getByRole('combobox', { name: '商品类目' }).fill('shuma');
    await p.locator('.idHits button').first().click();
    const snap = async (name) => {
      if (process.env.OUTPUT_DIR)
        await p.screenshot({
          path: path.join(process.env.OUTPUT_DIR, 'identity-' + name + '.png'),
        });
    };
    await p.locator('.idBrowse').first().click();
    assert.equal(await p.locator('.idTree>div').count(), 3);
    await p.waitForTimeout(500);
    await snap('tree');
    const cards = await p
      .locator('.idCard')
      .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().toJSON()));
    const panel = await p.locator('.idList').boundingBox();
    assert.equal(cards[0].y, cards[1].y);
    assert(
      panel.y >= cards[0].bottom && Math.abs(panel.width - (cards[1].right - cards[0].left)) < 2,
    );
    await p.locator('.idTree').getByText('蓝牙耳机', { exact: true }).click();
    assert.equal(await p.locator('.idTrail>span').count(), 3);
    await p.locator('.idBrowse').last().click();
    await p.locator('.idLetters').getByText('S', { exact: true }).click();
    assert.equal(await p.locator('.idBrands .idOption').count(), 1);
    await p.locator('.idBrands .idOption').first().click();
    await p.getByLabel('搜索商品品牌').fill('xiaomi');
    await p.getByLabel('搜索商品品牌').press('Enter');
    assert.equal(await p.locator('.idCurrent strong').innerText(), '小米');
    await p.locator('.pw-kind').click();
    assert.equal(await p.locator('dialog[open] .pe-types button').count(), 9);
    await snap('dialog');
    const popup = await p.locator('dialog[open]').boundingBox();
    assert.equal(popup.width, 700);
    assert.equal(popup.x + popup.width / 2, 720);
    assert.equal(
      await p
        .locator('.pe-types')
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
      2,
    );
    await p.keyboard.press('Escape');
    await p.locator('dialog[open]').waitFor({ state: 'detached' });
    await p.locator('.pw-screen').waitFor();
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator('.idBrowse').last().click();
    await p.waitForTimeout(450);
    await snap('mobile');
    assert(await p.locator('.pw-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth + 2));
    await p.getByLabel('收起选择').click();
    await p.setViewportSize({ width: 1440, height: 940 });
    await tab('服务说明');
    await p.getByText('恢复默认', { exact: true }).click();
    assert.equal(await p.locator('.pw-selected-services>div').count(), 1);
    await p.getByPlaceholder('查找服务').fill('出库');
    await p.locator('.pw-library button').click();
    assert.equal(await p.locator('.pw-selected-services>div').count(), 2);
    if (process.env.TEST_H5) {
      const frame = p.frameLocator('.pw-preview iframe').first();
      await frame.getByText('极速发货', { exact: true }).first().waitFor({ timeout: 15000 });
      await p.getByText('查看买家弹层', { exact: true }).click();
      await frame.locator('.product-service-close').first().click();
    }
    await tab('销售设置');
    await p.locator('.pw-bar .pe-toggle').waitFor();
    assert.equal(await p.locator('.pw-publish-controls label').count(), 1);
    await tab('商品详情');
    assert.equal(await p.locator('.pw-story input[type=file]').count(), 0);
    await p.locator('.pw-assets .pw-asset-grid button').last().click();
    await p.locator('.pw-paper article > img[src="a.png"]').waitFor();
    await p.mouse.move(5,5);
    await p.locator('.pw-blocktools').getByText('换图').waitFor();
    assert.equal(await p.locator('.pw-blocktools').evaluate(el=>getComputedStyle(el).pointerEvents), 'auto');
    const tile = p.locator('.pw-assets .pw-asset-grid button').last();
    await tile.dragTo(p.locator('.pw-paper article > img').first(), { targetPosition: {x: 25, y: 12} });
    assert.equal(await p.locator('.pw-paper article').count(),2);
    await p.locator('.pw-undo').click();
    await p.locator('.pw-undo').click();
    await p.locator('.pw-paper article > img').waitFor({ state: 'detached' });
    await p.locator('.pw-story-mode').getByText('富文本').click();
    await p.locator('.pw-story .rich-editor').getByText('素材中心').click();
    await p.locator('.gp-item').first().dblclick();
    await p.locator('.rich-editor [contenteditable=true] img').first().waitFor();
    await p.locator('.pw-story-mode').getByText('极简').click();
    await p.locator('.pw-paper article > img').first().waitFor();
    await p.locator('.pw-paper article > img').first().click();
    await p.locator('.pw-paper article button[title="移除"]').first().click();

    await p.getByRole('button', { name: '添加文字', exact: true }).click();
    await p.locator('.pw-writing textarea').fill('示例正文');
    await p.getByText('缩略排序', { exact: true }).click();
    assert.equal(await p.locator('.pw-thumb small').first().innerText(),'01');
    assert.equal(await p.locator('.pw-overview .pw-paper').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
    await p.locator('.pw-thumb').first().click();
    await p.locator('.pw-gap button').first().click();
    await p.getByText('插入文字', { exact: true }).click();
    assert.equal(await p.locator('.pw-writing').count(), 2);
    await p.locator('.pw-undo').click();
    assert.equal(await p.locator('.pw-writing').count(), 1);
    await p.locator('.pw-assets .pw-asset-grid button').last().click();
    await p.locator('.pw-shelf-tabs').getByText('顺序').click();
    const shelf = p.locator('.pw-order-row');
    const before = await shelf.first().boundingBox(),
      after = await shelf.last().boundingBox();
    await p.mouse.move(before.x + 16, before.y + 20);
    await p.mouse.down();
    await p.mouse.move(after.x + 16, after.y + 45, { steps: 10 });
    await p.locator('.pw-order-row[data-placeholder=true]').waitFor();
    await p.waitForTimeout(300);
    assert.ok((await shelf.last().boundingBox()).y < after.y - 20);
    await p.mouse.up();
    await p.waitForTimeout(300);
    await shelf.first().locator('img').waitFor();
    await p.locator('.pw-paper article').first().locator('img').waitFor();
    await p.locator('.pw-undo').click();
    await shelf.first().locator('img').waitFor({ state: 'detached' });
    const spec = p.locator('.pw-parameters');
    await spec.locator('.pp-add').click();
    await p.locator('.gp-item').first().dblclick();
    await spec.locator('.pp-pic img').waitFor();
    await spec.getByText('添加参数', { exact: true }).click();
    await spec.locator('input').first().fill('色温范围');
    await spec.locator('input').last().fill('2700K–5700K');
    await spec.locator('input').last().blur();
    if (process.env.TEST_H5) {
      const frame = p.frameLocator('.pw-preview iframe').first();
      await frame.locator('.pd-tab-spec.pd-selected').waitFor();
      await frame.locator('.spec-diagram').first().waitFor();
      await frame.getByText('2700K–5700K', { exact: true }).waitFor();
      await p.waitForTimeout(600);
      await snap('spec');
    }
    await spec.locator('button[title="移除"]').click();
    await spec.getByRole('button', {name:'删除参数 1'}).click();
    assert.equal(await spec.locator('.pp-pic, input').count(), 0);

    await tab('商品信息');
    await p.locator('.pw-kind').click();
    await p.getByRole('radio', { name: /餐饮菜品/ }).click();
    await tab('销售设置');
    await p.locator('[data-field=kitchenGrams]').waitFor();
    await p.locator('[data-field=kitchenStation]').waitFor();
    await p.locator('[data-field=kitchenBatch] .semi-switch').click();
    for (const [i, name] of [
      [1, '销售设置'],
      [2, '货源与交付'],
      [3, '货源与交付'],
      [4, '付费内容'],
      [5, '到店预约'],
      [6, '上门服务'],
      [7, '实体礼品卡'],
      [8, '电子礼品卡'],
    ]) {
      await tab('商品信息');
      await p.locator('.pw-kind').click();
      await p
        .locator(`.pe-types button[value="${i}"]`)
        .click();
      await tab(name);
      if (i === 1) {
        assert.equal(await p.locator('[data-field=kitchenGrams]').count(), 0);
        await p.locator('[data-field=saleMode] button').nth(1).click();
        await p.getByText('定金预售', { exact: true }).click();
        await p.locator('.pw-pre input[type=range]').waitFor();
        await p.getByText('指定时段', { exact: true }).click();
        const dates = p.locator('.pw-pre input[type=datetime-local]');
        await dates.nth(0).fill('2031-02-01T10:00');
        await dates.nth(1).fill('2031-02-03T18:00');
        assert.equal(await dates.nth(0).inputValue(), '2031-02-01T10:00');
      }
      if (i === 3) {
        await p.getByText('会员本地月卡', { exact: true }).first().waitFor();
        await tab('销售设置');
        await p.locator('[data-field=saleMode] button').nth(1).click();
        await p.locator('.pw-restock').waitFor();
        await p.getByLabel('预售上限').fill('32');
        await p.getByText('手动发卡', { exact: true }).click();
        assert.equal(
          await p.getByText('手动发卡', { exact: true }).getAttribute('aria-pressed'),
          'true',
        );
        await p.getByText('定金预售', { exact: true }).click();
        await p.locator('.pw-pre-stages button').last().click();
        assert.equal(await p.getByLabel('预售上限').inputValue(), '32');
        await p.locator('[data-field=saleMode] button').first().click();
        await tab('价格与库存');
        await p.locator('.pe-spec-mode').getByText('多规格', { exact: true }).click();
        const tile = p.locator('.pe-choice .pe-spec-photo').first();
        const cover = p.locator('.pe-sku-line > .pe-spec-photo:first-child').first();
        await tile.click();
        await p.locator('.gp-item').first().waitFor();
        assert.equal(await p.locator('[role=dialog]:has(.gp-footer) input[type=file]').count(), 0);
        await p.locator('.gp-item').first().dblclick();
        await cover.locator('img[src="a.png"]').waitFor();
        await tile.locator('img[src="a.png"]').waitFor();
        await cover.click();
        await p.locator('.gp-footer').getByText('取消').click();
        await p.locator('.gp-footer').waitFor({ state: 'hidden' });
        await p.getByLabel('规格值设置').first().click();
        await p.getByText('移除规格图片', { exact: true }).click();
        await cover.locator('img').waitFor({ state: 'detached' });
        await p.keyboard.press('Escape');
        await p.locator('.pe-route-add').first().click();
        await p
          .locator('.pw-bar nav [aria-current=page]')
          .filter({ hasText: '货源与交付' })
          .waitFor();
        await tab('价格与库存');
        await p.locator('.pe-spec-mode').getByText('单规格', { exact: true }).click();
      }
      if (i === 4) {
        const addModule = p.locator('.padd button');
        assert.equal(await addModule.count(), 1);
        assert.equal(await addModule.innerText(), '添加模块');
        await addModule.click();
        await p.locator('.iwTitle').fill('示例正文');
        await p.locator('.pageFlow textarea').fill('买家专属');
        await p.locator('.mixView').getByText('买家专属').waitFor();
        const [chooser] = await Promise.all([
          p.waitForEvent('filechooser'),
          p.locator('.flowBar button').first().click(),
        ]);
        await chooser.setFiles({
          name: 'demo.png',
          mimeType: 'image/png',
          buffer: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScL6WQAAAABJRU5ErkJggg==',
            'base64',
          ),
        });
        await p.locator('.flowFigure img').waitFor();
        await p.locator('.pageFlow textarea').last().fill('图片后继续写');
        await p.locator('.mixView').getByText('图片后继续写').waitFor();
        await p.getByText('插入链接', { exact: true }).click();
        await p.getByLabel('链接地址').fill('javascript:void(0)');
        assert(await p.locator('.iwDone').isDisabled());
        await p.getByLabel('链接地址').fill('https://example.org/doc');
        await p.getByLabel('链接名称').fill('学习资料');
        await p.locator('.mixView a[href="https://example.org/doc"]').waitFor();
        const [attachment] = await Promise.all([
          p.waitForEvent('filechooser'),
          p.locator('.flowBar').getByText('添加附件').click(),
        ]);
        await attachment.setFiles({
          name: 'inline.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('test'),
        });
        await p
          .locator('.mixView')
          .getByText(/inline.pdf/)
          .waitFor();
        await p.locator('.iwDone').click();
        await addModule.click();
        const [fileOnly] = await Promise.all([
          p.waitForEvent('filechooser'),
          p.locator('.flowBar').getByText('添加附件').click(),
        ]);
        await fileOnly.setFiles({
          name: 'course.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('example'),
        });
        await p.locator('.iwDone').click();
        assert.equal(await p.locator('.punit').count(), 2);
        await p.locator('.pedit').first().click();
        await p.locator('.iwDone').click();
        await addModule.click();
        await p.locator('.iwTitle').fill('插入的模块');
        await p.locator('.pageFlow textarea').fill('第二项');
        await p.locator('.iwDone').click();
        const names = p.locator('.pname b');
        assert.equal(await names.nth(1).innerText(), '插入的模块');
        const grips = p.locator('.moduleGrip');
        await grips
          .nth(1)
          .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const from = await grips.nth(1).boundingBox(),
          to = await grips.first().boundingBox();
        await p.mouse.move(from.x + 8, from.y + 24);
        await p.mouse.down();
        await p.mouse.move(to.x + 8, to.y + 24, { steps: 8 });
        await p.locator('.sortingModules .movingModule').waitFor();
        await p.mouse.up();
        await p.waitForTimeout(300);
        await p.locator('.sortingModules').waitFor({ state: 'detached' });
        assert.equal(await names.first().innerText(), '插入的模块');
        await addModule.click();
        await p.locator('.punit').nth(1).locator('.iwTitle').waitFor();
        await p.locator('.iwFoot').getByText('取消', { exact: true }).click();
      }
      if (i === 5 || i === 6) {
        await p.locator('.btemps button').first().click();
        await p.locator('.bbottom button').first().click();
        await p.locator('.ntDur button').nth(2).click();
        await p.locator('.ntOk').click();
        await p.locator('.ntRange').first().waitFor();
        await p.getByText('批量生成时段', { exact: true }).click();
        await p.getByText(/替换为 .*个时段/).click();
        await p.getByText('撤销上次修改', { exact: true }).click();
        assert.equal(await p.locator('.ntRange').count(), 1);
      }
      if (i >= 7) await p.locator('[data-field=source] .semi-select').first().waitFor();
      console.log(i, name, 'OK');
    }
    await p.evaluate(() => window.show(42));
    await p.locator('.pwSupplyLink').waitFor();
    await p.waitForTimeout(700);
    await snap('edit');
    const mainImage = p.locator('.pw-gallery .image-uploader-item.is-main');
    await mainImage.locator('.image-main-badge').waitFor();
    const mainFrame = () =>
      mainImage.evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.borderTopWidth, style.borderTopStyle, style.outlineStyle, style.boxShadow];
      });
    const singleBorder = ['2px', 'solid', 'none', 'none'];
    assert.deepEqual(await mainFrame(), singleBorder);
    await mainImage.hover();
    assert.deepEqual(await mainFrame(), singleBorder);
    await mainImage.locator('button').first().focus();
    assert.deepEqual(await mainFrame(), singleBorder);
    await p.locator('.pw-kind').click();
    assert.equal(await p.locator('dialog[open] .pe-types button:disabled').count(), 9);
    await p.locator('dialog[open] header button').click();
    await p.locator('.pwSupplyLink').click();
    await p
      .locator('.scRow')
      .filter({ hasText: '会员本地月卡' })
      .getByRole('button', { name: '设为主货源' })
      .click();
    await p.locator('.pw-bar').getByText('保存修改').click();
    await p.waitForFunction(() => window.saved);
    assert.equal(writes.find((w) => w.u.endsWith('/binding/save')).body.localGroupId, 13);
    assert.equal(writes.find((w) => w.u.endsWith('/product/update')).body.productStock, 35);
    await p.evaluate(() => window.show());
    await p.locator('.pw-kind').waitFor();
    await p.evaluate(() => window.show(42));
    await tab('货源与交付');
    await p.locator('.scRow').getByText('已添加', { exact: true }).waitFor();
    await p
      .locator('.scRow')
      .filter({ hasText: '远程会员' })
      .getByRole('button', { name: '加入备用' })
      .click();
    const routes = p.locator('.scChain .pe-route');
    assert.equal(await routes.count(), 2);
    await p.getByLabel('试算购买件数').fill('40');
    await p
      .locator('.scTrial strong')
      .getByText(/远程会员/)
      .waitFor();
    await routes.last().getByTitle('上移').click();
    assert.match(await routes.first().innerText(), /远程会员/);
    await routes.first().getByTitle('移除货源').click();
    assert.equal(await routes.count(), 1);
    await p.getByText('撤销', { exact: true }).first().click();
    assert.equal(await routes.count(), 2);
    const grips = routes.locator('.pe-grip');
    await grips
      .first()
      .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const a = await grips.first().boundingBox(),
      b = await grips.last().boundingBox();
    await p.mouse.move(a.x + 6, a.y + 6);
    await p.mouse.down();
    await p.mouse.move(b.x + 6, b.y + 6, { steps: 14 });
    await p.locator('.scLifted').waitFor();
    await p.mouse.up();
    await p.waitForTimeout(300);
    await p.locator('.scChain .pe-route').first().getByText('会员本地月卡').waitFor();
    assert.equal(await p.locator('.scRow').getByText('已添加', { exact: true }).count(), 2);
    if (process.env.TEST_H5) {
      const f = p.frameLocator('.pw-preview iframe').first();
      await f.getByText('音乐会员', { exact: false }).first().waitFor({ timeout: 10000 });
      const content = await f.locator('body').innerText();
      assert(!content.includes('会员本地月卡') && !content.includes('USDT'));
    }
    for (const width of [1440, 390]) {
      await p.setViewportSize({ width, height: 900 });
      await p.waitForTimeout(300);
      if (process.env.OUTPUT_DIR)
        await p.screenshot({ path: path.join(process.env.OUTPUT_DIR, 'supply-' + width + '.png') });
      assert.equal(
        await p.locator('.pw-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
        true,
      );
    }
    await p.setViewportSize({ width: 1440, height: 940 });
    const routeStart = writes.length;
    await p.evaluate(() => (window.saved = false));
    await routes.last().getByTitle('上移').click();
    await p.locator('.pw-bar').getByText('保存修改').click();
    await p.waitForFunction(() => window.saved);
    const routeWrites = writes.slice(routeStart).filter((w) => w.u.endsWith('/binding/save'));
    assert.equal(routeWrites.length, 2);
    assert.equal(routeWrites.find((w) => w.body.localGroupId === 13).body.sort, 2);
    assert.equal(routeWrites.find((w) => w.body.upstreamProductRef === 52).body.sort, 1);
    assert(!writes.slice(routeStart).some((w) => w.u.endsWith('/binding/del')));
    const saveStart = writes.length;
    await p.evaluate(async () => {
      const v = {
        ...window.model.emptyValues,
        productName: '付费课',
        productType: 4,
        categoryId: 1,
        productPrice: 20,
        productStock: 50,
        productStatus: 1,
        gallery: ['a.png'],
        units: [
          {
            id: 1,
            k: 2,
            title: '练习',
            file: 'demo.pdf',
            fileRef: 'ab'.repeat(16),
            scope: null,
            pendingFile: new File(['example'], 'demo.pdf'),
          },
          {
            id: 2,
            k: 0,
            title: '课件',
            scope: null,
            parts: [
              { text: '请下载' },
              { kind: 'link', url: 'https://example.org' },
              {
                kind: 'file',
                file: 'inline.pdf',
                fileRef: 'cd'.repeat(16),
                pendingFile: new File(['inline'], 'inline.pdf'),
              },
            ],
          },
        ],
      };
      const saved = await window.saveProduct(v, 42);
      for (const step of saved.steps) await step.run();
    });
    const paidWrites = writes.slice(saveStart);
    assert.deepEqual(
      paidWrites.map((x) => x.u.split('/').pop()),
      ['update', 'uploadDeliveryFile', 'uploadDeliveryFile', 'batch'],
    );
    assert.equal(paidWrites[0].body.productStatus, 0);
    assert.equal(paidWrites[0].body.paidContent[0].pendingFile, undefined);
    assert.equal(paidWrites[0].body.paidContent[1].parts[2].pendingFile, undefined);
    assert(paidWrites[2].body.includes('cd'.repeat(16)));
    assert(paidWrites[1].body.includes('ab'.repeat(16)));
    await p.setViewportSize({ width: 1440, height: 940 });
    await p.evaluate(() => window.listProducts());
    const row = p.locator('tbody tr').filter({ hasText: '付费课' }).first();
    for (const [label, type, next] of [
      ['下架', 'down', '上架'],
      ['上架', 'up', '下架'],
    ]) {
      await row.getByRole('button', { name: label, exact: true }).click();
      await row.getByRole('button', { name: next, exact: true }).waitFor();
      assert.deepEqual(writes.at(-1).body, { ids: [42], type });
      assert(writes.at(-1).u.endsWith('/product/product/batch'));
    }
    assert.deepEqual(errors, []);
    item = { ...item, productType: 1, productName: '黑椒牛肉饭', productStatus: 0,
      productPrice: 25, productStock: 20, noShipping: 1, productList: [], isDish: false };
    await p.evaluate(() => { window.saved = false; window.show(42); });
    await p.locator('.pw-kind').filter({ hasText: '普通商品' }).click();
    assert.equal(await p.locator('.pe-types button:enabled').count(), 2);
    await p.getByRole('radio', { name: /餐饮菜品/ }).click();
    await tab('销售设置');
    await p.locator('[data-field=kitchenStation] input').fill('热菜档');
    await p.locator('[data-field=kitchenGrams] input').fill('350');
    await p.locator('[data-field=kitchenBatch] .semi-switch').click();
    if (process.env.OUTPUT_DIR) await p.waitForTimeout(3300);
    await snap('dish');
    const beforeDish = writes.length;
    await p.locator('.pw-bar').getByText('保存修改').click();
    await p.waitForFunction(() => window.saved);
    const dishWrites = writes.slice(beforeDish);
    const dish = dishWrites.find(w => w.u.endsWith('/product/update')).body;
    assert.equal(dish.isDish, true);
    assert.equal(dish.kitchenBatch, false);
    assert.equal(dish.productType, 1);
    assert.deepEqual(dishWrites.find(w => w.u.endsWith('/kitchen/saveRecipes')).body.rows[0],
      { skuId: 0, grams: 350, station: '热菜档' });
    assert.deepEqual(errors, []);
    console.log('PASS');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(String(e).slice(0, 850));
  process.exitCode = 1;
});
