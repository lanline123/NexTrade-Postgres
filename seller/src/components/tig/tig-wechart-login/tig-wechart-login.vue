<template>
    <tig-popup :show="visible" :z-index="1000" @update:show="visible = $event" @close="onClose">
        <view v-if="visible" class="wechart-login-content" :style="isWechat ? { height: '19vh' } : {}">
            <view class="wechart-login-box">
                <tig-button
                    v-if="agreed"
                    :custom-style="{ 'border-radius': '20rpx', height: '95rpx' }"
                    shape="square"
                    :loading="loading"
                    @click="onWechatAuth"
                >
                    {{ $t("微信授权") }}
                </tig-button>
                <tig-button v-else :custom-style="{ 'border-radius': '20rpx', height: '95rpx' }" shape="square" @click="onDisagree">
                    {{ $t("微信授权") }}
                </tig-button>
                <view class="rule-text">
                    <tig-checkbox :checked="agreed" @update:checked="agreed = $event"></tig-checkbox>
                    <view class="rule-xieyi">
                        <text @click="agreed = !agreed">{{ $t("登录即为同意") }}</text>
                        <text class="special-color" @click="openAgreement">{{ $t("《商城用户服务协议》") }}</text>
                    </view>
                </view>
                <view v-if="!isWechat" class="other-login">
                    <view class="mobile-login" @click="goLogin('mobile')">{{ $t("手机登录") }}</view>
                    <view class="account-login" @click="goLogin('password')">{{ $t("账号登录") }}</view>
                </view>
            </view>
        </view>
    </tig-popup>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useUserStore } from "@/store/user";
import { useConfigStore } from "@/store/config";
import { getWxLoginUrl, getWxLoginInfoByCode } from "@/api/main";
import { TOKEN_KEY } from "@/utils/storage";

const emit = defineEmits(["loginSuccess"]);
const { t } = useI18n();
const userStore = useUserStore();
const configStore = useConfigStore();

const isWechat = computed(() => configStore.XClientType === "wechat");
const visible = computed({
    get: () => !!userStore.authType,
    set: () => userStore.setAuthType("")
});
const agreed = ref(false);
const loading = ref(false);

const openAgreement = () => {
    userStore.setAuthType("");
    uni.navigateTo({ url: "/pages/login/mallAgreement?articleSn=fwxy&from=loginPopup" });
};
const onDisagree = () => {
    if (!agreed.value) uni.showToast({ title: t("请先同意用户协议"), duration: 1500, icon: "none" });
};
const onWechatAuth = async () => {
    const data = await getWxLoginUrl({ url: location.origin + location.pathname + location.search });
    window.location.href = data.url;
};
const goLogin = (type: string) => {
    userStore.setAuthType("");
    uni.navigateTo({ url: `/pages/login/index?loginType=${type}` });
};
const onClose = () => {
    userStore.setAuthType("");
};

onMounted(() => {
    if (configStore.XClientType === "wechat" && !uni.getStorageSync(TOKEN_KEY)) {
        const query: Record<string, string> = {};
        const queryString = location.href.split("?")[1];
        if (queryString) {
            queryString.split("&").forEach((pair) => {
                const [key, value] = pair.split("=");
                query[key] = value;
            });
        }
        if (query.code && query.code.length > 12) {
            (async (code: string) => {
                try {
                    const data = await getWxLoginInfoByCode({ code });
                    if (data.type == 1) {
                        userStore.setToken(data.token);
                        await userStore.getUserInfo();
                        emit("loginSuccess");
                        userStore.setAuthType("");
                        return;
                    }
                    if (data.type == 2) {
                        uni.setStorageSync("openData", data.openData);
                        uni.navigateTo({ url: "/pages/user/bindMobilePhone/index" });
                    }
                } catch (err: any) {
                    uni.showToast({ title: err?.message || t("微信授权失败，请重试"), duration: 1500, icon: "none" });
                }
            })(query.code);
        }
    }
});
</script>

<style scoped>
.wechart-login-content {
    height:25vh;
    box-sizing:content-box;
    padding:30rpx;
}
.wechart-login-content .wechart-login-box {
    margin-top:80rpx;
}
.other-login {
    display:flex;
    align-items:center;
    justify-content:center;
    font-size:28rpx;
    color:#999;
    margin-top:50rpx;
    height:30rpx;
    font-size:24rpx;
    width:100%;
}
.other-login .mobile-login {
    padding-right:25rpx;
    position:relative;
}
.other-login .mobile-login:after {
    content:"";
    display:inline-block;
    width:1rpx;
    height:28rpx;
    background:#e5e5e5;
    position:absolute;
    right:0;
}
.other-login .account-login {
    padding-left:25rpx;
}
.btn2-css3 {
    width:100%;
    height:90rpx;
    line-height:90rpx;
    padding:0;
    font-size:36rpx;
    font-weight:400;
}
.rule-text {
    font-size:26rpx;
    color:#999;
    margin-top:10rpx;
    display:flex;
    align-items:center;
    justify-content:center;
}
.rule-xieyi {
    display:flex;
    align-items:center;
    margin-left:8rpx;
}
.special-color {
    color:var(--general);
}
</style>
