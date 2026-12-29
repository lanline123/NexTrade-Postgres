import path from "path";

import { defineConfig, type UserConfigExport } from "@tarojs/cli";

import devConfig from "./dev";
import prodConfig from "./prod";

// https://taro-docs.jd.com/docs/next/config
export default defineConfig(async (merge) => {
    const baseConfig: UserConfigExport = {
        projectName: "uniapp-react",
        date: "2026-11-4",
        designWidth: 750,
        deviceRatio: {
            640: 2.34 / 2,
            750: 1,
            375: 2,
            828: 1.81 / 2
        },
        sourceRoot: "src",
        // 默认 dist。TARO_OUTPUT_ROOT 可覆盖（实测：weapp 构建能正确重定向；h5 构建
        // 仍会清空并写入 dist，因此 h5 验证后必须重跑一次 build:weapp 才能给微信开发者工具用）。
        outputRoot: process.env.TARO_OUTPUT_ROOT || "dist",
        // 与旧 uniapp 保持一致的路径别名，让 utils/api/store 迁移时 import 语句零改动
        alias: {
            "@": path.resolve(__dirname, "..", "src")
        },
        plugins: [],
        defineConstants: {},
        copy: {
            // src/static 必须整目录拷入 dist/static：staticResource() 的全部图片
            // （含从原 Java 版 jar 里找回的 static/mini 资产树）都靠它发布；
            // 此前 patterns 为空，静态图从未进过产物，线上全靠 SPA 兜底返回 HTML（2026-11-17 实测）
            patterns: [
                { from: "src/static/", to: "dist/static/" },
                { from: "../shared/star-picks/example.webp", to: "dist/static/mini/images/star-picks.webp" },
                { from: "../shared/star-picks/new.png", to: "dist/static/mini/images/star-picks-new.png" },
                { from: "../shared/star-picks/hot.png", to: "dist/static/mini/images/star-picks-hot.png" },
                { from: "../shared/newcomer-benefits/example.webp", to: "dist/static/mini/images/newcomer-benefits.webp" },
                { from: "../shared/promo-trio/example.webp", to: "dist/static/mini/images/promo-trio.webp" }
            ],
            options: {}
        },
        framework: "react",
        compiler: "webpack5",
        cache: {
            enable: false
        },
        mini: {
            compile: { include: [path.resolve(__dirname, "../../shared/splash-ad"), path.resolve(__dirname, "../../shared/product-a2"), path.resolve(__dirname, "../../shared/product-detail"), path.resolve(__dirname, "../../shared/goods-showcase"), path.resolve(__dirname, "../../shared/star-picks"), path.resolve(__dirname, "../../shared/promo-trio"), path.resolve(__dirname, "../../shared/newcomer-benefits"), path.resolve(__dirname, "../../shared/aurora-header"), path.resolve(__dirname, "../../shared/search-page"), path.resolve(__dirname, "../../shared/memberServices.ts")] },
            postcss: {
                pxtransform: {
                    enable: true,
                    config: {}
                },
                cssModules: {
                    enable: false,
                    config: {
                        namingPattern: "module",
                        generateScopedName: "[name]__[local]___[hash:base64:5]"
                    }
                }
            }
        },
        h5: {
            compile: { include: [path.resolve(__dirname, "../../shared/splash-ad"), path.resolve(__dirname, "../../shared/product-a2"), path.resolve(__dirname, "../../shared/product-detail"), path.resolve(__dirname, "../../shared/goods-showcase"), path.resolve(__dirname, "../../shared/star-picks"), path.resolve(__dirname, "../../shared/promo-trio"), path.resolve(__dirname, "../../shared/newcomer-benefits"), path.resolve(__dirname, "../../shared/aurora-header"), path.resolve(__dirname, "../../shared/search-page"), path.resolve(__dirname, "../../shared/memberServices.ts")] },
            // 部署形态：同源子路径 /mobile（shop.recy.cc/mobile，用户既定入口）。
            // 此前 publicPath:'/' 且无 router base，是按独立站点根路径构建的，
            // 塞进 /mobile/ 子目录必然资源/路由错位（见迁移报告 /mobile 调查）。
            // 若改独立子域名部署，构建时设 TARO_H5_PUBLIC_PATH=/ 与
            // TARO_H5_BASENAME= 即可回到根路径形态，无需改代码。
            publicPath: process.env.TARO_H5_PUBLIC_PATH || "/mobile/",
            router: {
                // 必须用 browser（history）模式：hash 模式下 basename 会拼进路由路径
                // （页面 id 变成 /mobile/pages/...），导致权限白名单、currFullPath 等
                // 按 /pages/... 比对的逻辑全部失配，守卫会无限跳登录页并堆叠页面实例。
                // nginx 已有 ^~ /mobile try_files 回退，深链接由服务端兜底。
                mode: "browser",
                basename: process.env.TARO_H5_BASENAME ?? "/mobile"
            },
            staticDirectory: "static",
            output: {
                filename: "js/[name].[hash:8].js",
                chunkFilename: "js/[name].[chunkhash:8].js"
            },
            miniCssExtractPluginOption: {
                ignoreOrder: true,
                filename: "css/[name].[hash].css",
                chunkFilename: "css/[name].[chunkhash].css"
            },
            postcss: {
                "./config/uniapp-h5.cjs": { enable: true },
                autoprefixer: {
                    enable: true,
                    config: {}
                },
                cssModules: {
                    enable: false,
                    config: {
                        namingPattern: "module_[hash:base64:5]",
                        generateScopedName: "module_[hash:base64:5]"
                    }
                }
            }
        }
    };

    if (process.env.NODE_ENV === "development") {
        // 本地开发构建配置
        return merge({}, baseConfig, devConfig);
    }
    // 生产构建配置
    return merge({}, baseConfig, prodConfig);
});
