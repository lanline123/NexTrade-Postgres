/**
 * 功能检索设置项登记生成器（只读静态解析，不构建）。
 *
 * 登记来源（单一事实源，改设置定义即改登记）：
 * 1. src/config/configSections.ts 分区字段表；
 * 2. src/App.tsx configPages 各页 labels/controls/options/fieldHelp/rules；
 * 3. src/pages/PaymentSettings.tsx 渠道定义（页签 + 分区字段）；
 * 4. src/pages/*.tsx 内 <AutoConfigPage> 的 sections/labels/controls/rules。
 * 标签取 page labels > configLabels > AutoConfigPage labelMap > 字段名。
 * rules.visibleWhen 的控制字段生成 fallbackAnchor（照 v6：目标被开关
 * 隐藏时闪开关提示，绝不自动打开）。
 *
 * 用法：node scripts/gen-search-registry.cjs          生成 registry.generated.ts
 *       node scripts/gen-search-registry.cjs --check  只核对生成物是否最新
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

/** 从 start 处的大括号起做平衡扫描，返回块内文本与结束下标（跳过字符串/注释/模板）。 */
function balancedBlock(text, start) {
  let depth = 0;
  let i = start;
  let quote = null;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (quote) {
      if (ch === '\\') i += 2;
      else if (ch === quote) { quote = null; i += 1; }
      else i += 1;
      continue;
    }
    if (ch === '/' && next === '/') { while (i < text.length && text[i] !== '\n') i += 1; continue; }
    if (ch === '/' && next === '*') { i = text.indexOf('*/', i) + 2; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i += 1; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return { body: text.slice(start + 1, i), end: i };
    }
    i += 1;
  }
  return { body: text.slice(start + 1), end: text.length };
}

/** 提取 `name: { ... }` 或 `name={{ ... }}` 的块体；找不到返回 ''。 */
function namedBlock(text, name) {
  const re = new RegExp(`\\b${name}\\s*[:=]\\s*\\{\\{?`);
  const m = re.exec(text);
  if (!m) return '';
  const brace = text.indexOf('{', m.index + name.length);
  return unwrapJsxObject(balancedBlock(text, brace).body);
}

/** JSX 双括号 props：{{ ... }} 解包一层。 */
function unwrapJsxObject(body) {
  const trimmed = body.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const inner = balancedBlock(trimmed, 0);
    if (inner.end === trimmed.length - 1) return inner.body;
  }
  return body;
}

/** 块体顶层键（depth 0 处的 key:），值是字符串时一并取。 */
function topLevelEntries(body) {
  const entries = [];
  let depth = 0;
  let quote = null;
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (quote) {
      if (ch === '\\') i += 2;
      else if (ch === quote) { quote = null; i += 1; }
      else i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i += 1; continue; }
    if (ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '}' || ch === ']' || ch === ')') depth -= 1;
    else if (depth === 0) {
      const m = /^["']?([A-Za-z_$][\w$]*)["']?\s*:\s*(?:t\()?(?:'([^']*)'|"([^"]*)")?/.exec(body.slice(i));
      if (m && (i === 0 || /[\s,{]/.test(body[i - 1]))) {
        entries.push({ key: m[1], value: m[2] ?? m[3] });
        i += m[0].length;
        continue;
      }
    }
    i += 1;
  }
  return entries;
}

/** sections 数组：[{ title, fields: [...] }]，title 可为 t('...')。 */
function parseSections(text) {
  const sections = [];
  const re = /title:\s*(?:t\()?'([^']+)'\)?\s*,\s*fields:\s*\[([^\]]*)\]/g;
  let m;
  while ((m = re.exec(text))) {
    const fields = [...m[2].matchAll(/'([A-Za-z_$][\w$]*)'/g)].map((x) => x[1]);
    if (fields.length) sections.push({ title: m[1], fields });
  }
  const re2 = /"title":\s*"([^"]+)",\s*"fields":\s*\[([^\]]*)\]/g;
  while ((m = re2.exec(text))) {
    const fields = [...m[2].matchAll(/"([A-Za-z_$][\w$]*)"/g)].map((x) => x[1]);
    if (fields.length) sections.push({ title: m[1], fields });
  }
  return sections;
}

/** rules 中 visibleWhen 的首个控制字段：field -> fallbackField。 */
function parseFallbacks(text) {
  const rules = namedBlock(text, 'rules');
  const map = {};
  if (!rules) return map;
  for (const { key } of topLevelEntries(rules)) {
    const seg = new RegExp(`\\b${key}\\s*:\\s*\\{`).exec(rules);
    if (!seg) continue;
    const brace = rules.indexOf('{', seg.index);
    const body = balancedBlock(rules, brace).body;
    const vw = body.indexOf('visibleWhen');
    if (vw < 0) continue;
    const f = /field:\s*'([A-Za-z_$][\w$]*)'/.exec(body.slice(vw));
    if (f && f[1] !== key) map[key] = f[1];
  }
  return map;
}

function parseHidden(text) {
  const m = /hiddenFields\s*[:=]\s*\{?\[([^\]]*)\]/.exec(text);
  if (!m) return new Set();
  return new Set([...m[1].matchAll(/'([A-Za-z_$][\w$]*)'/g)].map((x) => x[1]));
}

// ---- 标签表 ----
const configLabels = Object.fromEntries(
  [...read('src/config/configLabels.ts').matchAll(/"([^"]+)":\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]),
);
const autoConfigText = read('src/pages/AutoConfigPage.tsx');
const labelMapAt = autoConfigText.indexOf('const labelMap');
const labelMapBody = balancedBlock(autoConfigText, autoConfigText.indexOf('{', autoConfigText.indexOf('=', labelMapAt))).body;
const labelMap = Object.fromEntries(
  topLevelEntries(labelMapBody).filter((e) => e.value).map((e) => [e.key, e.value]),
);

// ---- 菜单 key 集 ----
const menuText = read('src/config/adminMenu.tsx') + read('src/config/selfServiceMenu.tsx');
const menuKeys = new Set([
  ...[...menuText.matchAll(/"key":\s*"([^"]+)"/g)].map((m) => m[1]),
  ...[...menuText.matchAll(/key:\s*'([^']+)'/g)].map((m) => m[1]),
]);

const entries = new Map(); // page|anchor -> entry
function addSetting(page, field, { tab, section, label, fallbackField } = {}) {
  if (!page || !field || field === 'field') return;
  if (!menuKeys.has(page)) return;
  const anchor = `config:${field}`;
  const id = `setting:${page}:${field}`;
  const prev = entries.get(`${page}|${anchor}`);
  const title = label || configLabels[field] || labelMap[field] || field.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim();
  if (prev) {
    if (!prev.fallbackAnchor && fallbackField) prev.fallbackAnchor = `config:${fallbackField}`;
    if (!prev.tab && tab) prev.tab = tab;
    if (!prev.section && section) prev.section = section;
    if (prev.title === field && title !== field) prev.title = title;
    return;
  }
  const entry = { kind: 'setting', id, page, title, anchor, keywords: [field] };
  if (tab) entry.tab = tab;
  if (section) entry.section = section;
  if (fallbackField) entry.fallbackAnchor = `config:${fallbackField}`;
  entries.set(`${page}|${anchor}`, entry);
}

function allNamedBlocks(text, name) {
  const blocks = [];
  const re = new RegExp(`\\b${name}\\s*[:=]\\s*\\{\\{?`, 'g');
  let m;
  while ((m = re.exec(text))) {
    const brace = text.indexOf('{', m.index + name.length);
    const { body, end } = balancedBlock(text, brace);
    blocks.push(unwrapJsxObject(body));
    re.lastIndex = end + 1;
  }
  return blocks;
}

function addFromBlock(page, text, { tab, extraLabels } = {}) {
  const hidden = parseHidden(text);
  const labels = { ...(extraLabels || {}) };
  for (const body of allNamedBlocks(text, 'labels')) {
    for (const e of topLevelEntries(body)) if (e.value) labels[e.key] = e.value;
  }
  const fallbacks = parseFallbacks(text);
  const seen = new Set();
  for (const section of parseSections(text)) {
    for (const field of section.fields) {
      if (hidden.has(field)) continue;
      seen.add(field);
      addSetting(page, field, { tab, section: section.title, label: labels[field], fallbackField: fallbacks[field] });
    }
  }
  for (const name of ['labels', 'controls', 'options', 'fieldHelp']) {
    for (const body of allNamedBlocks(text, name)) {
    for (const { key } of topLevelEntries(body)) {
      if (hidden.has(key) || seen.has(key)) continue;
      seen.add(key);
      addSetting(page, key, { tab, label: labels[key], fallbackField: fallbacks[key] });
    }
    }
  }
  for (const field of Object.keys(fallbacks)) {
    if (hidden.has(field) || seen.has(field)) continue;
    addSetting(page, field, { tab, label: labels[field], fallbackField: fallbacks[field] });
  }
}

// 1. configSections 分区字段表
{
  const text = read('src/config/configSections.ts');
  const pageRe = /^ {2}"(\w+)": \[/gm;
  const marks = [...text.matchAll(pageRe)];
  marks.forEach((mark, idx) => {
    const chunk = text.slice(mark.index, marks[idx + 1]?.index ?? text.length);
    for (const section of parseSections(chunk)) {
      for (const field of section.fields) addSetting(mark[1], field, { section: section.title });
    }
  });
}

// 2. App.tsx configPages
{
  const app = read('src/App.tsx');
  const start = app.indexOf('const configPages');
  const end = app.indexOf('Object.entries(configPages)', start);
  const block = app.slice(start, end);
  const pageRe = /^ {2}(\w+): \{/gm;
  const marks = [...block.matchAll(pageRe)];
  marks.forEach((mark, idx) => {
    const chunk = block.slice(mark.index, marks[idx + 1]?.index ?? block.length);
    addFromBlock(mark[1], chunk);
  });
}

// 3. PaymentSettings 渠道定义（页签内字段）
{
  const text = read('src/pages/PaymentSettings.tsx');
  const defRe = /\n {2}key: '(\w+)',/g;
  const marks = [...text.matchAll(defRe)];
  marks.forEach((mark, idx) => {
    const chunk = text.slice(mark.index, marks[idx + 1]?.index ?? text.length);
    if (!chunk.includes('getApi')) return;
    addFromBlock('paymentSetting', chunk, { tab: mark[1] });
  });
}

// 4. pages/*.tsx 的 AutoConfig 定义（JSX 内联或文件级 def 均可；
//    组件 -> 菜单 key 由 App 分发反查，多组件文件按函数切块）
{
  const app = read('src/App.tsx');
  const compToPage = {};
  for (const m of app.matchAll(/page === '(\w+)' && <(\w+)/g)) {
    if (!compToPage[m[2]]) compToPage[m[2]] = m[1];
  }
  const tabOverride = {
    SmsSettings: 'msg', EmailSettings: 'email', DingSettings: 'ding', WxWorkSettings: 'wxwork',
  };
  const pagesDir = path.join(root, 'src/pages');
  for (const file of fs.readdirSync(pagesDir).filter((f) => f.endsWith('.tsx')).sort()) {
    if (file === 'PaymentSettings.tsx' || file === 'AutoConfigPage.tsx') continue;
    const text = fs.readFileSync(path.join(pagesDir, file), 'utf8');
    // MCP 的权限与审批已拆分为页签，按页面字段表生成可直接定位的搜索项。
    if (file === 'AiMcpSettings.tsx') {
      for (const [field, label] of [['enabled', '启用 MCP'], ['endpoint', 'MCP 地址'], ['token', '访问 Token']]) {
        addSetting('aiMcpSettings', field, { section: 'MCP 服务', label });
      }
      for (const [, group, rows] of text.matchAll(/const (scopes|rules|limits) = \[([\s\S]*?)\] as const/g)) {
        const tab = group === 'scopes' ? 'access' : 'rules';
        const section = tab === 'access' ? '权限范围' : '审批与风控';
        for (const [, field, label] of rows.matchAll(/\['(\w+)', '([^']+)'/g)) {
          addSetting('aiMcpSettings', field, { tab, section, label });
        }
      }
      addSetting('aiMcpSettings', 'approvalExempt', { tab: 'rules', section: '审批与风控', label: '全部免审核' });
      continue;
    }
    if (!text.includes('AutoConfigPage')) continue;
    const extraLabels = {};
    for (const m of text.matchAll(/const \w+_LABELS[^=]*= \{/g)) {
      const brace = text.indexOf('{', m.index);
      for (const e of topLevelEntries(balancedBlock(text, brace).body)) {
        if (e.value) extraLabels[e.key] = e.value;
      }
    }
    const fns = [...text.matchAll(/(?:export\s+)?(?:default\s+)?function\s+(\w+)\s*\(/g)];
    const dispatched = fns.filter((f) => compToPage[f[1]]);
    const filePage = dispatched.length === 1
      ? compToPage[dispatched[0][1]]
      : compToPage[file.replace(/\.tsx$/, '')];
    // 块来源：<AutoConfigPage> JSX 块 + 含 getApi 的 const def 块
    const chunks = [];
    let idx = 0;
    while (true) {
      const at = text.indexOf('<AutoConfigPage', idx);
      if (at < 0) break;
      let i = at + '<AutoConfigPage'.length;
      let depth = 0;
      let quote = null;
      while (i < text.length) {
        const ch = text[i];
        if (quote) {
          if (ch === '\\') i += 2;
          else if (ch === quote) { quote = null; i += 1; }
          else i += 1;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i += 1; continue; }
        if (ch === '{') depth += 1;
        else if (ch === '}') depth -= 1;
        else if (depth === 0 && ch === '/' && text[i + 1] === '>') break;
        i += 1;
      }
      chunks.push({ at, text: text.slice(at, i) });
      idx = i + 2;
    }
    for (const m of text.matchAll(/\nconst (\w+)/g)) {
      const eq = text.indexOf('= {', m.index);
      const arrow = text.indexOf('=> ({', m.index);
      const at = [eq, arrow].filter((x) => x >= 0 && x - m.index <= 6000).sort((a, b) => a - b)[0];
      if (at === undefined) continue;
      const brace = text.indexOf('{', at);
      const { body, end } = balancedBlock(text, brace);
      if (body.includes('getApi') && (body.includes('sections') || body.includes('labels'))) {
        chunks.push({ at: m.index, text: body, defName: m[1] });
      }
      void end;
    }
    for (const chunk of chunks) {
      const before = text.slice(0, chunk.at);
      const fnMatches = [...before.matchAll(/(?:export\s+)?(?:default\s+)?function\s+(\w+)\s*\(/g)];
      const fn = fnMatches.length ? fnMatches[fnMatches.length - 1][1] : null;
      let page = (fn && compToPage[fn]) || filePage;
      if (!page && chunk.defName) {
        const user = fns.find((f, i) =>
          compToPage[f[1]] && text.slice(f.index, fns[i + 1]?.index ?? text.length).includes(chunk.defName));
        if (user) page = compToPage[user[1]];
      }
      if (!page) continue;
      const tab = fn && tabOverride[fn] ? tabOverride[fn] : file === 'BuyerShow.tsx' ? 'settings' : undefined;
      addFromBlock(page, chunk.text, { tab, extraLabels });
    }
  }
}

// 独立设置页不经过 AutoConfigPage，重新生成时保留原有检索入口。
for (const [page, field, label, section = label] of [
  ['systemMode', 'mode', '系统模式'],
  ['platformMode', 'mode', '经营模式'],
  ['platformMode', 'fundMode', '门店资金模式'],
  ['adSettingsManage', 'prices', '各投放位单价', '各投放位单价（元/天）'],
  ['adSettingsManage', 'needAudit', '投放需要审核', '开关'],
  ['adSettingsManage', 'recommendEnabled', '智能推荐（千人千面）', '开关'],
  ['adSettingsManage', 'minDays', '最短购买天数', '投放规则'],
  ['adSettingsManage', 'pinLimit', '置顶位上限', '投放规则'],
  ['adSettingsManage', 'promotedPerPage', '每页推广上限', '投放规则'],
]) addSetting(page, field, { label, section });

const list = [...entries.values()].sort((a, b) =>
  a.page.localeCompare(b.page, 'en') || (a.section || '').localeCompare(b.section || '', 'en') || a.id.localeCompare(b.id, 'en'));

const header = `/**
 * 功能检索设置项登记（生成物，勿手改）。
 *
 * 由 scripts/gen-search-registry.cjs 从 configSections / App configPages /
 * PaymentSettings 渠道定义 / 各页 AutoConfigPage 定义静态生成；
 * 改设置定义后重跑生成器，verify-search-registry.cjs 会核对是否最新。
 * fallbackAnchor：目标字段被开关 visibleWhen 隐藏时闪烁的开关锚点
 * （照 v6 fallback 口径，绝不自动打开开关）。
 */
import type { SearchSettingEntry } from './registry';

export const GENERATED_SETTING_ENTRIES: SearchSettingEntry[] = [
`;
const body = list.map((e) => `  ${JSON.stringify(e)},`).join('\n');
const output = `${header}${body}\n];\n`;

const outRel = 'src/search/registry.generated.ts';
if (process.argv.includes('--check')) {
  const current = fs.existsSync(path.join(root, outRel)) ? read(outRel) : '';
  if (current !== output) {
    console.error(`search registry 生成物过期：重跑 node scripts/gen-search-registry.cjs（${outRel}）`);
    process.exit(1);
  }
  console.log(`search registry generated ok: settings=${list.length}`);
} else {
  fs.writeFileSync(path.join(root, outRel), output);
  const pages = new Set(list.map((e) => e.page));
  const withFallback = list.filter((e) => e.fallbackAnchor).length;
  console.log(`generated ${outRel}: settings=${list.length} pages=${pages.size} fallback=${withFallback}`);
}
