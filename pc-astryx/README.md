# pc-astryx

NexTrade PC 端 Astryx 版，与 `pc-semi`（Semi 版，现网）、`admin-semi`、`uniapp-react` 并列。
技术栈：Next.js 15 + React 19 + Meta Astryx（`@astryxdesign/core` 锁 0.7.16，neutral 主题，预编译 CSS）。
后端零改动，共用同一套 `/api`；装修数据同一 decorate 接口，渲染器为 Astryx 版重写。

构建走 GitHub `build-pc-astryx.yml`（本地不构建）。并行验证部署：子路径 `/pc2`
（构建期 `PC2_BASE_PATH=/pc2`）+ 独立容器 3006，不替换现网 PC。
