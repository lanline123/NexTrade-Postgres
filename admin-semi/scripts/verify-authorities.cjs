// Run with node scripts/verify-authorities.cjs after vite build. No live backend required.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const dist = path.resolve(__dirname, '../dist');
async function check() {
  const browser = await chromium.launch({ channel: process.env.NT_BROWSER_CHANNEL || 'chrome' });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    p.setDefaultTimeout(4000);
    const errors = [],
      writes = [];
    p.on('pageerror', (err) => errors.push(err.message));
    const names = [
      '商品管理',
      '商品列表',
      '商品分类',
      '品牌管理',
      '商品评价',
      '订单管理',
      '订单列表',
      '订单详情',
      '会员管理',
      '营销管理',
      '财务管理',
      '权限管理',
      '系统设置',
      '店铺商品',
    ];
    const codes =
      'product productManage categoryManage brandManage commentManage order orderManage orderDetail member promotion finance authority setting shopProduct'.split(
        ' ',
      );
    const items = names.map((authorityName, i) => {
      const parentId = [0, 1, 1, 1, 1, 0, 6, 7][i] || 0;
      return {
        authorityId: i + 1,
        authorityName,
        authoritySn: codes[i],
        parentId,
        adminType: i === 13 ? 'shop' : 'admin',
        sortOrder: (i + 1) * 10,
        isShow: i === 4 ? 0 : 1,
        authorityIco: '',
        routeLink: '/original',
        isSystem: 1,
        childAuth: parentId
          ? [
              { auth_name: '查看', auth_sn: 'view' },
              { authName: '添加', authSn: 'create' },
              { authName: '编辑', authSn: 'edit' },
            ]
          : [],
      };
    });
    let fail = false;
    await p.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        params = url.searchParams;
      if (url.origin !== 'http://localhost') return route.abort();
      if (url.pathname.startsWith('/admin/')) {
        const file = path.resolve(dist, url.pathname.slice(7) || 'index.html');
        if (file.startsWith(dist + path.sep) && fs.existsSync(file))
          return route.fulfill({ path: file });
        return route.abort();
      }
      let data = {};
      if (url.pathname.startsWith('/adminapi/authority/authority/')) {
        const action = url.pathname.split('/').pop();
        if (action === 'list') {
          const records = items.filter((x) => x.adminType === params.get('adminType'));
          // The server can apply module filtering after pagination.
          data =
            params.get('adminType') === 'shop'
              ? { records, total: 1 }
              : {
                  records: params.get('page') === '1' ? records.slice(0, 11) : records.slice(11),
                  total: 102,
                };
        } else if (action === 'getAllAuthority')
          data = [
            {
              authorityId: 1,
              authorityName: '商品管理',
              children: [{ authorityId: 2, authorityName: '商品列表' }],
            },
          ];
        else if (action === 'detail')
          data = items.find((x) => x.authorityId === Number(params.get('id')));
        else if (req.method() === 'POST') {
          const body = req.postDataJSON();
          writes.push({ action, body });
          if (fail) {
            fail = false;
            return route.fulfill({ json: { code: 400, msg: '模拟保存失败' } });
          }
          if (action === 'updateField')
            items.find((x) => x.authorityId === body.id)[body.field] = body.val;
          if (action === 'update')
            Object.assign(
              items.find((x) => x.authorityId === body.authorityId),
              body,
            );
          if (action === 'create') items.push({ ...body, authorityId: 100 });
          if (action === 'batch' || action === 'del')
            for (let i = items.length - 1; i >= 0; i--)
              if ((body.ids ?? [body.id]).includes(items[i].authorityId)) items.splice(i, 1);
          data = true;
        }
      }
      return route.fulfill({ json: { code: 0, data } });
    });
    await p.addInitScript(() => {
      localStorage.setItem('admin_access_token', 'fixture');
      if (!localStorage.getItem('app-locale')) localStorage.setItem('app-locale', 'zh-CN');
    });
    await p.goto('http://localhost/admin/?page=authorityManage');
    const area = p.locator('.authority-page'),
      button = (name) => area.getByRole('button', { name, exact: true }).first(),
      click = (name) => button(name).click();
    async function shot(name) {
      if (!process.env.NT_SHOTS) return;
      await p.waitForTimeout(450);
      await p.screenshot({ path: path.join(process.env.NT_SHOTS, name + '.png') });
    }
    await area.waitFor();
    const dismiss = p.getByText('暂不', { exact: true });
    if (await dismiss.isVisible()) await dismiss.click();
    await shot('实装');
    await button('商品列表').waitFor();
    await click('展开全部');
    await button('订单详情').waitFor();
    await click('收起全部');
    await click('商品管理');
    await click('全部目录');
    await click('展开商品管理');
    const q = area.getByRole('textbox', { name: '搜索权限' });
    await q.fill('setting');
    await button('系统设置').waitFor();
    await click('清空筛选');
    await area.getByLabel('显示状态').selectOption('0');
    assert.equal(await area.locator('.row').count(), 1);
    await click('清空筛选');
    await click('店铺后台');
    await button('店铺商品').waitFor();
    await click('管理后台');
    await button('商品列表').waitFor();
    await click('细分权限商品列表');
    await p.locator('.authority-rights').getByText('view').waitFor();
    await area.locator('h1').click();
    await area.locator('.sub .order button').first().click();
    const order = area.locator('.inline input');
    await order.fill('19');
    await order.press('Enter');
    await click('撤销');
    await button('20').waitFor();
    await click('更多操作商品管理');
    await p.getByText('删除权限', { exact: true }).first().click();
    await p
      .getByText(/下还有未选中的子权限/)
      .first()
      .waitFor();
    assert.equal(writes.filter((w) => w.action === 'del').length, 0);
    const sw = area.getByRole('switch', { name: '是否显示商品评价' });
    fail = true;
    await sw.click();
    await p.getByText('模拟保存失败').first().waitFor();
    assert.equal(await sw.getAttribute('aria-checked'), 'false');
    await sw.click();
    await click('撤销');
    await area.locator('[role=switch][aria-checked=false]').first().waitFor();
    assert.equal(writes.at(-1).body.val, 0);
    await area.locator('.sub .actions').first().getByText('编辑').click();
    const form = p.locator('#authority-editor');
    await form.waitFor();
    if (process.env.NT_SHOTS) await p.waitForTimeout(3200);
    await shot('实装编辑');
    await form.getByPlaceholder('请输入权限名称').fill('商品总览');
    await p.locator('button[form=authority-editor]').click();
    await button('商品总览').waitFor();
    assert.equal(writes.at(-1).body.routeLink, '/original');
    assert.equal(writes.at(-1).body.childAuth[0].authSn, 'view');
    for (const width of [1280, 390]) {
      await p.setViewportSize({ width, height: 844 });
      await p.waitForTimeout(250);
      const table = area.locator('.table');
      if (width === 390) await shot('实装手机');
      assert.ok(await table.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    }

    await click('添加子目录');
    await form.getByPlaceholder('请输入权限名称').fill('商品分组');
    const code = form.getByPlaceholder(/productManage/);
    await code.fill('product');
    const save = p.locator('button[form=authority-editor]');
    await save.click();
    await form.getByRole('alert').waitFor();
    await code.fill('groupManage');
    await save.click();
    await button('商品分组').waitFor();
    assert.equal(writes.at(-1).action, 'create');
    assert.equal(writes.at(-1).body.parentId, 1);
    assert.ok(!('authorityId' in writes.at(-1).body));
    await click('更多操作商品分组');
    await p.getByText('删除权限', { exact: true }).first().click();
    await p.getByText('确认删除', { exact: true }).first().click();
    await button('商品分组').waitFor({ state: 'hidden' });
    assert.equal(writes.at(-1).action, 'del');
    for (const name of ['商品分类', '品牌管理'])
      await area.getByLabel('选择' + name, { exact: true }).check();
    await click('批量删除');
    await p.getByText('确认删除', { exact: true }).last().click();
    await button('品牌管理').waitFor({ state: 'hidden' });
    assert.deepEqual(writes.at(-1).body, { ids: [3, 4], type: 'del' });
    await p.evaluate(() => localStorage.setItem('app-locale', 'en'));
    await p.reload();
    await area.waitFor();
    await area.locator('.row').first().waitFor();
    await area.getByText('Expand all', { exact: true }).waitFor();
    await shot('英文手机');
    await p.setViewportSize({ width: 1440, height: 960 });
    await shot('英文');
    assert.deepEqual(errors, []);
    console.log('Authority directory checks passed');
  } finally {
    await browser.close();
  }
}
check().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
