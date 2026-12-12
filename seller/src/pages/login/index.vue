<template>
    <view v-if="showLogin">
        <BaseLogin v-model:login-type="loginType"></BaseLogin>
    </view>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import BaseLogin from "./components/BaseLogin.vue";
import { useUserStore } from "@/store/user";
import { TOKEN_KEY, IDENTITY_READY_KEY, SHOP_ID_KEY } from "@/utils/storage";

const userStore = useUserStore();
const loginType = ref("password");
const optionsData = ref<any>({});

const isLoggedIn = () => !(!uni.getStorageSync(TOKEN_KEY) && !userStore.token);
const showLogin = ref(!isLoggedIn());

const checkLoginState = () => {
    if (isLoggedIn()) {
        showLogin.value = false;
        if (uni.getStorageSync(IDENTITY_READY_KEY) || uni.getStorageSync(SHOP_ID_KEY)) {
            uni.reLaunch({ url: "/pages/index/index" });
        } else {
            uni.redirectTo({ url: "/pages/login/selectShop" });
        }
    } else {
        showLogin.value = true;
    }
};

onLoad((options: any) => {
    if (options) {
        if (options.loginType) loginType.value = options.loginType;
        if (options.url) {
            let url = options.url;
            try {
                url = decodeURIComponent(options.url);
            } catch {}
            uni.setStorageSync("URL", url);
        }
        if (options.code) optionsData.value = options;
    }
});
onShow(() => {
    checkLoginState();
});
</script>

<style scoped>
uni-page-body {
    background:#fff!important;
}
body {
    background:#fff!important;
}
</style>
