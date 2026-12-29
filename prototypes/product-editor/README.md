# 商品编辑工作台预览 · V2

下载本目录的 `index.html`，用 Chrome 或 Edge 打开即可离线体验。GitHub 文件页只展示源码，使用 **Download raw file** 下载。

- 在「新增商品」与「返回编辑」之间切换，体验空白表单和已有商品。
- 在「价格与库存」里调整规格和价格，在右侧 H5 商品页选择规格核对结果。服务说明单独编辑。
- 商品详情默认使用极简图文编辑器，支持 Markdown、素材选图和切换编辑器。也可调整推荐与关联商品。

预览复用仓库内的 H5 商品组件和后台规格组合逻辑。商品、库存、素材及推荐结果使用本地示例数据。保存和购买仅供演示，不连接业务接口，刷新后恢复初始状态。

## 从源码构建

使用 Node.js 22，在仓库根目录依次执行以下命令。测试需要本机安装 Chrome。

```sh
cd uniapp-react
npm ci
cd ../prototypes/product-editor
npm ci
npm run build
npm test
```

构建脚本在 `.preview-build/` 下复制 H5 源码并适配离线数据，输出单文件 `index.html`。如已有 H5 依赖，可设置环境变量 `PREVIEW_H5_MODULES` 指向对应的 `uniapp-react/node_modules` 目录。测试会阻止外部网络请求，并将截图写入 `screenshots/`。
