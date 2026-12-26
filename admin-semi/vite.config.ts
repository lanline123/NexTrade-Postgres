import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const POS_ASSETS_DIR = process.env.POS_ASSETS_DIR || 'D:\\nextrade\\前端页面\\5.8.60\\o2o_admin\\admin\\assets';
const POS_PUBLIC_PATH = '/pos';
// POS 产物把路由 base 编译成了 `admin`，改空后以站点根为 base，才能稳定挂在 /pos。
const POS_BASE_LITERAL = 'VITE_BASE_DIR:`admin`';
const POS_BASE_PATCHED = 'VITE_BASE_DIR:``';
function patchPosBase(code: string): string {
  return code.split(POS_BASE_LITERAL).join(POS_BASE_PATCHED);
}

function posPreviewPlugin(): Plugin {
  return {
    name: 'pos-preview-static',
    configureServer(server) {
      if (!fs.existsSync(POS_ASSETS_DIR)) return;
      const files = fs.readdirSync(POS_ASSETS_DIR);
      const entry = files
        .filter((file) => /^index-.*\.js$/.test(file))
        .sort(
          (a, b) =>
            fs.statSync(path.join(POS_ASSETS_DIR, b)).size -
            fs.statSync(path.join(POS_ASSETS_DIR, a)).size,
        )[0];
      const cssFiles = files
        .filter((file) => /^index-.*\.css$/.test(file))
        .sort(
          (a, b) =>
            fs.statSync(path.join(POS_ASSETS_DIR, b)).size -
            fs.statSync(path.join(POS_ASSETS_DIR, a)).size,
        )
        .slice(0, 2);
      if (!entry) return;

      const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>收银台</title>
  ${cssFiles.map((file) => `<link rel="stylesheet" href="${POS_PUBLIC_PATH}/assets/${file}" />`).join('\n  ')}
</head>
<body>
  <div id="app"></div>
  <script type="module" src="${POS_PUBLIC_PATH}/assets/${entry}"></script>
</body>
</html>`;

      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url || '/';
        const pathname = decodeURIComponent(rawUrl.split('?')[0]);
        const referer = req.headers.referer || '';
        const isPosPath = pathname === POS_PUBLIC_PATH || pathname.startsWith(`${POS_PUBLIC_PATH}/`);
        const isPosLogin =
          (pathname === '/login/index' || pathname === '/admin/login/index') && rawUrl.includes('redirect=/pos');
        const isPosRedirect =
          isPosLogin ||
          (pathname.startsWith('/admin/assets/') && (referer.includes(POS_PUBLIC_PATH) || referer.includes('redirect=/pos')));
        if (!isPosPath && !isPosRedirect) return next();

        if (pathname.startsWith(`${POS_PUBLIC_PATH}/assets/`) || pathname.startsWith('/admin/assets/')) {
          const relative = pathname.startsWith(`${POS_PUBLIC_PATH}/assets/`)
            ? pathname.slice(`${POS_PUBLIC_PATH}/assets/`.length)
            : pathname.slice('/admin/assets/'.length);
          let filePath = path.join(POS_ASSETS_DIR, relative);
          if (!fs.existsSync(filePath) && relative.startsWith('assets/')) {
            filePath = path.join(POS_ASSETS_DIR, relative.slice('assets/'.length));
          }
          if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
            const ext = path.extname(filePath).toLowerCase();
            const types: Record<string, string> = {
              '.js': 'text/javascript',
              '.css': 'text/css',
              '.json': 'application/json',
              '.png': 'image/png',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.webp': 'image/webp',
              '.svg': 'image/svg+xml',
              '.woff': 'font/woff',
              '.woff2': 'font/woff2',
              '.ttf': 'font/ttf',
            };
            res.setHeader('Content-Type', types[ext] || 'application/octet-stream');
            res.setHeader('Cache-Control', 'no-store');
            const raw = fs.readFileSync(filePath);
            res.end(ext === '.js' ? patchPosBase(raw.toString('utf8')) : raw);
            return;
          }
        }

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(html);
      });
    },
  };
}

export default defineConfig({
  // shop.recy.cc 单域名子路径部署：admin 挂 /admin/（路由 ?page= 与 /adminapi 绝对路径不受影响）
  base: '/admin/',
  plugins: [react(), posPreviewPlugin()],
  build: {
    rollupOptions: {
      output: {
        // 2026-11-19 首屏优化第二轮：不再把 semi-ui/semi-icons/semi-foundation 强制聚合为
        // vendor-semi 单块——聚合会把只被冷门页面用到的 Semi 组件（如 Table/Form/DatePicker）
        // 全部塞进首屏预加载。取消聚合后 Semi 代码跟随懒加载图自然拆分：壳层共用组件进
        // 入口/共享块，页面专属组件进各自页面块或按需共享块。Semi 组件 CSS 同理由各组件
        // 自带样式随块走，main.tsx 不再全量引入 semi.min.css（与组件自带 CSS 重复一份）。
        // 改用函数式 manualChunks 的原因：数组式按包名匹配漏掉 react 的子路径模块
        // （jsx-runtime / cjs 等），未被认领的 React 模块会被 editor-for-react 所在的
        // vendor-editor 块吸收，导致入口静态依赖 vendor-editor、编辑器回到首屏预加载。
        // 函数式按 node_modules 路径精确归组，保证 React 全部落 vendor-react。
        manualChunks(id) {
          const nid = id.replace(/\\/g, '/');
          if (!nid.includes('node_modules')) return undefined;
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(nid)) return 'vendor-react';
          // 入口复刻条目 2（2026-12-09 晚）：撤销同日提速包新增的 @douyinfe →
          // vendor-semi 聚合规则。聚合 chunk 作为入口静态依赖被 modulepreload
          // 挂上首屏关键路径，冷开总账反而大过拆包前；对齐原版「不为数字好看
          // 做聚合」，Semi 回归自然切分（壳层共用组件进入口/共享块，页面专属
          // 组件进各自页面块），与上方 2026-11-19 第二轮的口径一致。不要恢复。
          if (nid.includes('/node_modules/@wangeditor/')) return 'vendor-editor';
          if (nid.includes('/node_modules/echarts/') || nid.includes('/node_modules/zrender/')) return 'vendor-charts';
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: [
      { find: '@semi-css', replacement: path.resolve(__dirname, 'node_modules/@douyinfe/semi-ui/dist/css/semi.min.css') },
      // 只匹配包入口，让页面与 Semi 内部控件共用同一套图标。
      { find: /^@douyinfe\/semi-icons$/, replacement: path.resolve(__dirname, 'src/components/adminIcons.tsx') },
    ],
  },
  server: {
    port: 3002,
    proxy: {
      '/adminapi': {
        target: 'https://shop.recy.cc',
        changeOrigin: true,
        secure: false,
      },
      '/static': {
        target: 'https://shop.recy.cc',
        changeOrigin: true,
        secure: false,
      },
      // IM 客服域走根级契约路径（不带 /adminapi），生产 nginx 按
      // X-Client-Type: admin 头分流到管理端 8080
      '/im': {
        target: 'https://shop.recy.cc',
        changeOrigin: true,
        secure: false,
      },
      '/ws': {
        target: 'https://shop.recy.cc',
        changeOrigin: true,
        secure: false,
        ws: true,
      },
    },
  },
});
