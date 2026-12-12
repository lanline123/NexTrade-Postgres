/**
 * 功能检索登记表防漂移校验（只读静态核对，不构建）。
 *
 * 核对：
 * 1. registry.generated.ts 与生成器输出一致（改设置定义后须重跑
 *    scripts/gen-search-registry.cjs）；
 * 2. 手写登记（registry.ts）+ 生成登记每条 page key 在菜单树存在；
 * 3. 登记 id 全局唯一、同 page 内 anchor 唯一；
 * 4. 页签条目所在页面文件已接 useSearchTab，且页签值在页面源码出现；
 * 5. fallbackAnchor 在同 page 有对应设置项登记（开关本身可定位）；
 * 6. AutoConfigPage 字段锚点座位存在。
 *
 * 解析口径：手写条目按 kind/id/page/tab 字面量提取（paymentTabs
 * 数组单独解析，不扫 keywords，避免把关键词误认页签 key）；生成条目
 * 每行一个 JSON 对象，直接 JSON.parse。
 *
 * 用法：node scripts/verify-search-registry.cjs（admin-semi 目录下）
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const failures = [];

// 1. 生成物最新
try {
  execFileSync('node', [path.join(__dirname, 'gen-search-registry.cjs'), '--check'], {
    cwd: root,
    stdio: 'pipe',
  });
} catch (err) {
  failures.push(`生成物过期或生成器失败: ${(err.stderr || err.stdout || err.message).toString().trim()}`);
}

// 菜单 key 集
const menuText = read('src/config/adminMenu.tsx') + read('src/config/selfServiceMenu.tsx');
const menuKeys = new Set([
  ...[...menuText.matchAll(/"key":\s*"([^"]+)"/g)].map((m) => m[1]),
  ...[...menuText.matchAll(/key:\s*'([^']+)'/g)].map((m) => m[1]),
]);

// 手写登记：paymentTabs 数组 + 条目字面量
const registry = read('src/search/registry.ts');
const manual = [];
{
  const tabsBlock = /const paymentTabs[^=]*=\s*\[([\s\S]*?)\];/.exec(registry);
  if (tabsBlock) {
    for (const m of tabsBlock[1].matchAll(/\[\s*'([A-Za-z0-9]+)',\s*'[^']+'\s*\]/g)) {
      manual.push({ kind: 'tab', id: `tab:paymentSetting:${m[1]}`, page: 'paymentSetting', tab: m[1] });
    }
  }
  for (const m of registry.matchAll(
    /\{\s*kind:\s*'(tab|setting)',\s*id:\s*'([^']+)',\s*page:\s*'([^']+)'([^}]*)\}/g,
  )) {
    const rest = m[4];
    const tab = /tab:\s*'([^']+)'/.exec(rest)?.[1];
    const anchor = /anchor:\s*'([^']+)'/.exec(rest)?.[1];
    manual.push({ kind: m[1], id: m[2], page: m[3], tab, anchor });
  }
  for (const m of registry.matchAll(
    /kind:\s*'setting',\s*\n\s*id:\s*'([^']+)',\s*\n\s*page:\s*'([^']+)',[\s\S]*?anchor:\s*'([^']+)'/g,
  )) {
    manual.push({ kind: 'setting', id: m[1], page: m[2], anchor: m[3] });
  }
}

// 生成登记：每行一个 JSON
const generated = [];
for (const line of read('src/search/registry.generated.ts').split('\n')) {
  const trimmed = line.trim().replace(/,$/, '');
  if (trimmed.startsWith('{')) generated.push(JSON.parse(trimmed));
}

const manualUnique = [...new Map(manual.map((e) => [e.id, e])).values()];
const all = [...manualUnique, ...generated];

// 2/3. page 存在、id 唯一（手写与生成同 page+anchor 视为手写覆盖，不算重复）
const seenId = new Set();
const settingKeys = new Set();
for (const entry of all) {
  if (!menuKeys.has(entry.page)) failures.push(`登记 page 不在菜单树: ${entry.page} (${entry.id})`);
  if (seenId.has(entry.id)) failures.push(`登记 id 重复: ${entry.id}`);
  seenId.add(entry.id);
  if (entry.kind === 'setting' && entry.anchor) settingKeys.add(`${entry.page}|${entry.anchor}`);
}
{
  const seen = new Set();
  for (const entry of generated) {
    const key = `${entry.page}|${entry.anchor}`;
    if (seen.has(key)) failures.push(`生成登记同页 anchor 重复: ${key}`);
    seen.add(key);
  }
}

// 5. fallback 同页存在
for (const entry of generated) {
  if (entry.fallbackAnchor && !settingKeys.has(`${entry.page}|${entry.fallbackAnchor}`)) {
    failures.push(`fallbackAnchor 同页无登记: ${entry.id} -> ${entry.fallbackAnchor}`);
  }
}

// 4. 页签目标页已接 useSearchTab + 页签值在源码出现
{
  const app = read('src/App.tsx');
  const pageToComp = {};
  for (const m of app.matchAll(/page === '(\w+)' && <(\w+)/g)) {
    if (!pageToComp[m[1]]) pageToComp[m[1]] = m[2];
  }
  const pagesDir = path.join(root, 'src/pages');
  const files = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.tsx'));
  const compFile = (comp) => {
    if (files.includes(`${comp}.tsx`)) return `${comp}.tsx`;
    for (const file of files) {
      const text = fs.readFileSync(path.join(pagesDir, file), 'utf8');
      if (new RegExp(`function ${comp}\\s*\\(`).test(text)) return file;
    }
    return null;
  };
  const byPage = new Map();
  for (const e of manualUnique.filter((x) => x.kind === 'tab')) {
    if (!byPage.has(e.page)) byPage.set(e.page, []);
    byPage.get(e.page).push(e);
  }
  for (const [page, tabs] of byPage) {
    const comp = pageToComp[page];
    const file = comp && compFile(comp);
    if (!file) {
      failures.push(`页签目标页找不到组件文件: ${page}`);
      continue;
    }
    const text = fs.readFileSync(path.join(pagesDir, file), 'utf8');
    if (!text.includes('useSearchTab')) {
      failures.push(`页签目标页未接 useSearchTab: ${page} (${file})`);
    }
    for (const e of tabs) {
      if (!text.includes(`'${e.tab}'`) && !text.includes(`"${e.tab}"`)) {
        failures.push(`页签值在页面源码不存在: ${page} tab=${e.tab} (${file})`);
      }
    }
  }
}

// 6. AutoConfigPage 锚点座位
if (!read('src/pages/AutoConfigPage.tsx').includes('data-search-target={`config:${key}`}')) {
  failures.push('AutoConfigPage 字段锚点座位缺失');
}

if (failures.length) {
  console.error('search registry 校验失败:');
  failures.forEach((f) => console.error(' -', f));
  process.exit(1);
}
const tabCount = manualUnique.filter((e) => e.kind === 'tab').length;
const manualSettings = manualUnique.filter((e) => e.kind === 'setting').length;
console.log(
  `search registry ok: tabs=${tabCount} settings=${generated.length} manualSettings=${manualSettings} ` +
    `fallback=${generated.filter((e) => e.fallbackAnchor).length} pages=${new Set(all.map((e) => e.page)).size}`,
);
