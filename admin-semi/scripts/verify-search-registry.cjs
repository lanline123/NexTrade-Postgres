/**
 * 功能检索登记表防漂移校验（只读静态核对，不构建）。
 *
 * 核对：
 * 1. registry.ts 每条 page key 在菜单树（adminMenu/selfServiceMenu）存在；
 * 2. 登记 id 全局唯一、设置项 anchor 全局唯一；
 * 3. 页签条目所在页面文件已接 useSearchTab；
 * 4. 设置项 anchor 形如 config:<字段键> 时，字段键在源码中出现
 *    （AutoConfigPage 统一挂 data-search-target="config:<key>"）。
 *
 * 用法：node scripts/verify-search-registry.cjs（admin-semi 目录下）
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const registry = read('src/search/registry.ts');
const menuText = read('src/config/adminMenu.tsx') + read('src/config/selfServiceMenu.tsx');

const failures = [];

// 登记条目：page / id / anchor 字面量
const pages = [...registry.matchAll(/page: '([^']+)'/g)].map((m) => m[1]);
const ids = [...registry.matchAll(/id: '([^']+)'/g)].map((m) => m[1]);
const anchors = [...registry.matchAll(/anchor: '([^']+)'/g)].map((m) => m[1]);
// paymentTabs 展开的页签 id 由模板生成，单独核 tab 值存在于 PaymentSettings
const paymentTabKeys = [...registry.matchAll(/\['([a-zA-Z]+)', '[^']+'\]/g)].map((m) => m[1]);

for (const page of new Set(pages)) {
  if (!menuText.includes(`"key": "${page}"`) && !menuText.includes(`key: '${page}'`)) {
    failures.push(`登记 page 不在菜单树: ${page}`);
  }
}
const seen = new Set();
for (const id of ids) {
  if (seen.has(id)) failures.push(`登记 id 重复: ${id}`);
  seen.add(id);
}
const seenAnchor = new Set();
for (const anchor of anchors) {
  if (seenAnchor.has(anchor)) failures.push(`设置项 anchor 重复: ${anchor}`);
  seenAnchor.add(anchor);
  if (anchor.startsWith('config:')) {
    const field = anchor.slice('config:'.length);
    const pagesDir = path.join(root, 'src/pages');
    const hit = fs
      .readdirSync(pagesDir)
      .filter((f) => f.endsWith('.tsx'))
      .some((f) => fs.readFileSync(path.join(pagesDir, f), 'utf8').includes(field));
    const appHit = read('src/App.tsx').includes(field);
    if (!hit && !appHit) failures.push(`设置项字段键在源码中找不到: ${anchor}`);
  }
}

// 页签目标页已接 useSearchTab
const tabPages = {
  paymentSetting: 'src/pages/PaymentSettings.tsx',
  accountManage: 'src/pages/AccountManage.tsx',
  buyerShowManage: 'src/pages/BuyerShow.tsx',
};
for (const [page, file] of Object.entries(tabPages)) {
  if (pages.includes(page) && !read(file).includes('useSearchTab')) {
    failures.push(`页签目标页未接 useSearchTab: ${page} (${file})`);
  }
}
const paymentSettings = read('src/pages/PaymentSettings.tsx');
for (const key of paymentTabKeys) {
  if (!paymentSettings.includes(`key: '${key}'`)) {
    failures.push(`支付页签 key 不存在: ${key}`);
  }
}

// AutoConfigPage 锚点座位
if (!read('src/pages/AutoConfigPage.tsx').includes('data-search-target={`config:${key}`}')) {
  failures.push('AutoConfigPage 字段锚点座位缺失');
}

if (failures.length) {
  console.error('search registry 校验失败:');
  failures.forEach((f) => console.error(' -', f));
  process.exit(1);
}
console.log(
  `search registry ok: pages=${new Set(pages).size} ids=${ids.length} anchors=${anchors.length}`,
);
