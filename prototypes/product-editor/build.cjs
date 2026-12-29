const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
process.chdir(__dirname);
const read = (p) => fs.readFileSync(p, 'utf8');
const mobile = path.resolve('../../uniapp-react');
const modules = path.resolve(process.env.PREVIEW_H5_MODULES || path.join(mobile, 'node_modules'));
const cli = path.join(modules, '@tarojs/cli/bin/taro');
if (!fs.existsSync(cli)) throw Error('请先在 uniapp-react 中运行 npm ci');
fs.mkdirSync('.preview-build', { recursive: true });
const work = fs.mkdtempSync('.preview-build/build-');
const app = path.resolve(work, 'uniapp-react');
const root = app + '/dist/';
// Only change disposable copies. The H5 build clears its own dist directory.
fs.mkdirSync(app);
for (const item of [
  'config',
  'package.json',
  'src',
  'tsconfig.json',
  'babel.config.js',
  'project.config.json',
]) {
  fs.cpSync(path.join(mobile, item), path.join(app, item), { recursive: true });
}
fs.cpSync('../../shared', path.join(work, 'shared'), { recursive: true });
fs.symlinkSync(
  modules,
  path.join(app, 'node_modules'),
  process.platform === 'win32' ? 'junction' : 'dir',
);
for (const file of ['app.ts', 'app.config.ts', 'preview-data.ts', 'index.tsx']) {
  fs.copyFileSync(
    'h5/' + file,
    path.join(app, 'src', file === 'index.tsx' ? 'pages/product/index.tsx' : file),
  );
}
function adapt(file, from, to) {
  const dest = path.join(app, file);
  const original = read(dest);
  if (!original.includes(from)) throw Error('请更新预览适配 ' + file);
  fs.writeFileSync(dest, original.replace(from, to));
}
adapt('config/index.ts', 'mode: "browser"', 'mode: "hash"');
adapt('config/index.ts', 'process.env.TARO_H5_BASENAME ?? "/mobile"', '""');
adapt(
  'src/components/product/specification/index.tsx',
  'from "@/api/product/product";',
  'from "@/preview-data";',
);
adapt('src/pages/product/DetailCards.tsx', 'from "@/api/search/search";', 'from "@/preview-data";');
const resource = 'export function staticResource(path: string, type = "images"): string {';
adapt(
  'src/utils/index.ts',
  resource,
  resource +
    ' if(window.assets) return window.assets[path] || "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";',
);
execFileSync(process.execPath, [cli, 'build', '--type', 'h5'], {
  cwd: app,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production', TARO_ENV: 'h5' },
});

const files = (folder) =>
  fs
    .readdirSync(root + folder)
    .filter((x) => x.endsWith('.' + folder))
    .map((x) => root + folder + '/' + x);
const allcss = files('css')
  .reverse()
  .map(
    (p) =>
      '<style data-href="' +
      p.replace(root, '/mobile/') +
      '">' +
      read(p)
        .replace(/@font-face\{[^}]*alicdn[^}]*\}/g, '')
        .replace(/url\(["']?https?:[^)]+\)/g, 'url(data:,)') +
      '</style>',
  )
  .join('\n');
const scripts = files('js').map(read).join(';\n');
const icons = Object.fromEntries(
  ['home', 'cart', 'service', 'paid_content_bg', 'video-playing'].map((x) => [
    'product/' + x + '.png',
    'data:image/png;base64,' +
      fs.readFileSync(app + '/src/static/mini/images/product/' + x + '.png').toString('base64'),
  ]),
);
const script = (s) => '<script>' + s.replace(/<\/script/gi, '<\\/script') + '</script>';
const frame =
  read(root + 'index.html').split('<script defer')[0] +
  allcss +
  '<style>.iconfont-h5.icon-chacha:before{content:"×";font-family:system-ui}.iconfont-h5.icon-a-gengduo20:before{content:"›";font-family:system-ui}.taro_page{font-family:"Microsoft YaHei",sans-serif}.product-detail-page .desc-text-item{overflow-wrap:anywhere}.product-detail-page .desc-text-item p{white-space:normal}.pd-cards .pd-detail-tabs .description-content{overflow:hidden} .product-detail-page .pd-name{overflow-wrap:anywhere}</style></head><body><div id="app"></div>' +
  script('window.assets=' + JSON.stringify(icons) + ';' + read('h5hook.js')) +
  script(scripts) +
  '</body></html>';
const css = read('ui.css') + '\n' + read('studio.css');
const js = require('esbuild').buildSync({
  stdin: {
    contents:
      read('preview.jsx') +
      '\n' +
      read('prices.jsx') +
      '\n' +
      read('service.jsx') +
      '\n' +
      read('phone.jsx') +
      '\ncreateRoot(document.getElementById("app")).render(<App/>)',
    loader: 'jsx',
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  minify: true,
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0].text;
const html =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>商品工作台 · H5 联动预览</title><style>.photo{background-image:url(data:image/png;base64,' +
  fs.readFileSync('audio.png').toString('base64') +
  ')}' +
  css +
  '</style></head><body><div id="app"></div>' +
  script('window.H5PAGE=' + JSON.stringify(frame) + ';') +
  script(js) +
  '</body></html>';
fs.writeFileSync('index.html', html);
