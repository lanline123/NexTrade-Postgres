import { defineConfig } from "vite";
import uni from "@dcloudio/vite-plugin-uni";

// 借本地 v6 uniapp 脚手架配置（seller 原产物同栈：Vue 3.4.21 + Vite + uni-app H5）
export default defineConfig(({ command }) => {
    const isBuild = command === "build";
    return {
        plugins: [uni()],
        server: {
            port: 3000,
            host: "0.0.0.0"
        },
        build: {
            minify: "terser",
            terserOptions: {
                compress: {
                    drop_console: isBuild,
                    drop_debugger: isBuild
                }
            },
            sourcemap: false
        }
    };
});
