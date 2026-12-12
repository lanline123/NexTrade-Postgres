import { createSSRApp } from "vue";
import * as Pinia from "pinia";
import App from "./App.vue";
import pinia from "@/store/index";
import i18n from "@/i18n";
import uviewPlus from "uview-plus";
import mixin from "@/utils/mixin";
import { installPermissionGuard } from "@/utils/permission";
import "@/utils/storage";

export function createApp() {
    const app = createSSRApp(App);
    app.use(pinia).use(i18n).use(uviewPlus).use(mixin);
    installPermissionGuard();
    return {
        app,
        pinia,
        Pinia
    };
}
