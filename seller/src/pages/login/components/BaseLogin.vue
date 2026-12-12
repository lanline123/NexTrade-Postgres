<template>
    <view class="login-page">
        <image class="login-bg" :src="staticResource('common/login-bg2.png')" mode="aspectFill"></image>
        <view class="login-content login-body-kseller0007">
            <view class="status-bar" :style="{ height: statusBarHeight + 'px' }"></view>
            <view class="nav-header"></view>
            <view class="brand">
                <view class="brand-welcome">欢迎登录</view>
                <view class="brand-subtitle">{{ shopName }}商家端登录</view>
            </view>
            <view class="login-form-container login-panel-kseller0006">
                <view class="tabs">
                    <view :class="['tab', { active: loginType === 'password' }]" @click="switchTab('password')">
                        密码登录
                        <view v-if="loginType === 'password'" class="tab-line"></view>
                    </view>
                    <view :class="['tab', { active: loginType === 'mobile' }]" @click="switchTab('mobile')">
                        验证码登录
                        <view v-if="loginType === 'mobile'" class="tab-line"></view>
                    </view>
                </view>
                <template v-if="loginType === 'password'">
                    <view class="field">
                        <input
                            v-model="username"
                            class="field-input"
                            type="text"
                            placeholder="请输入用户名"
                            placeholder-class="field-ph"
                            :adjust-position="true"
                        />
                    </view>
                    <view class="field">
                        <input
                            v-model="password"
                            class="field-input"
                            :password="!showPassword"
                            placeholder="请输入密码"
                            placeholder-class="field-ph"
                            :adjust-position="true"
                        />
                        <image
                            class="field-eye"
                            :src="showPassword ? staticResource('common/open-eye.svg') : staticResource('common/close-eye.svg')"
                            mode="aspectFit"
                            @click="showPassword = !showPassword"
                        ></image>
                    </view>
                </template>
                <template v-else>
                    <view class="field phone-field">
                        <view class="phone-prefix">+86</view>
                        <view class="phone-line"></view>
                        <input
                            v-model="mobile"
                            class="field-input"
                            type="number"
                            placeholder="输入手机号"
                            placeholder-class="field-ph"
                            :adjust-position="true"
                        />
                    </view>
                    <view class="field">
                        <input
                            v-model="mobileCode"
                            class="field-input"
                            type="number"
                            placeholder="输入验证码"
                            placeholder-class="field-ph"
                            :adjust-position="true"
                        />
                        <VerificationCode
                            v-model:is-checked="agreed"
                            v-model:verify-token-data="verifyToken"
                            class="field-code"
                            btn-type="text"
                            :mobile="mobile"
                            :request-api="sendMobileCode"
                            @mobile-error-callback="onMobileError"
                        ></VerificationCode>
                    </view>
                </template>
                <button class="submit-btn" :loading="submitting" @click="onSubmit">{{ submitting ? "登录中" : "立即登录" }}</button>
                <view v-if="protocolCount" class="agreement">
                    <view :class="['agreement-checkbox', { checked: agreed }]" @click="agreed = !agreed">
                        <view v-if="agreed" class="checkmark"></view>
                    </view>
                    <view class="agreement-text">
                        登录即为同意
                        <text v-if="protocol.termsOfServiceShow == 1" class="link" @click.stop="openProtocol('termsOfService')">《用户服务协议》</text>
                        <text v-if="protocol.privacyPolicyShow == 1" class="link" @click.stop="openProtocol('privacyPolicy')">《用户隐私协议》</text>
                        <text v-if="protocol.afterSalesServiceShow == 1" class="link" @click.stop="openProtocol('afterSalesService')">《售后服务政策》</text>
                    </view>
                </view>
            </view>
        </view>
        <Verify ref="verifyRef" mode="pop" captcha-type="blockPuzzle" :img-size="{ width: '310px', height: '155px' }" @ok-callback="onVerifyOk"></Verify>
        <tig-confirm ref="confirmRef"></tig-confirm>
        <tig-popup v-model:show="showProtocol" position="bottom" round="20" :custom-style="{ height: '70vh' }">
            <view class="protocol-popup">
                <view class="protocol-header">
                    <text class="protocol-title">{{ protocolTitle }}</text>
                </view>
                <scroll-view class="protocol-body" scroll-y>
                    <rich-text v-if="protocolContent" :nodes="protocolContent"></rich-text>
                    <view v-else-if="protocolLoading" class="protocol-empty">加载中…</view>
                    <view v-else class="protocol-empty">暂无内容</view>
                </scroll-view>
            </view>
        </tig-popup>
    </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import Verify from "./Verify.vue";
import VerificationCode from "./VerificationCode.vue";
import { useUserStore } from "@/store/user";
import { createCsrf, getAdminConfig, getLoginProtocol, getLoginProtocolContent, sendMobileCode, signin } from "@/api/main";
import { staticResource } from "@/utils/index";

const loginType = defineModel<string>("loginType");
const userStore = useUserStore();
const statusBarHeight = ref(uni.getSystemInfoSync().statusBarHeight || 20);
const username = ref("");
const password = ref("");
const mobile = ref("");
const mobileCode = ref("");
const verifyToken = ref("");
const agreed = ref(false);
const showPassword = ref(false);
const submitting = ref(false);
const verifyRef = ref<any>();
const csrfToken = ref("");
const shopName = ref("Tigshop");
const protocol = ref<any>({ termsOfServiceShow: 1 });
const showProtocol = ref(false);
const protocolTitle = ref("");
const protocolContent = ref("");
const protocolLoading = ref(false);
const protocolTitles: Record<string, string> = {
    termsOfService: "用户服务协议",
    privacyPolicy: "用户隐私协议",
    afterSalesService: "售后服务政策"
};
const confirmRef = ref<any>();

const protocolCount = computed(() => {
    const value = protocol.value;
    if (!value) return 0;
    let count = 0;
    if (value.termsOfServiceShow == 1) count++;
    if (value.privacyPolicyShow == 1) count++;
    if (value.afterSalesServiceShow == 1) count++;
    return count;
});
const agreementText = computed(() => {
    const value = protocol.value || {};
    const list: string[] = [];
    if (value.termsOfServiceShow == 1) list.push("《用户服务协议》");
    if (value.privacyPolicyShow == 1) list.push("《用户隐私协议》");
    if (value.afterSalesServiceShow == 1) list.push("《售后服务政策》");
    return list.join("和");
});

const switchTab = (type: string) => {
    if (loginType.value !== type) {
        loginType.value = type;
        mobile.value = "";
        mobileCode.value = "";
        verifyToken.value = "";
    }
};
const onMobileError = (message: string) => {
    uni.showToast({ title: message, duration: 1500, icon: "none" });
};
const openProtocol = async (code: string) => {
    protocolTitle.value = protocolTitles[code] || "协议";
    protocolContent.value = "";
    showProtocol.value = true;
    protocolLoading.value = true;
    try {
        const data: any = await getLoginProtocolContent({ code });
        protocolContent.value = data?.content || "";
    } catch {
    } finally {
        protocolLoading.value = false;
    }
};

onLoad(() => {
    (async () => {
        try {
            const data: any = await getAdminConfig();
            if (data?.shopName) shopName.value = data.shopName;
        } catch {}
    })();
    (async () => {
        try {
            const data: any = await getLoginProtocol();
            data.termsOfServiceShow = 1;
            protocol.value = data;
        } catch {}
    })();
});

const onSubmit = async () => {
    if (loginType.value === "password") {
        if (!username.value) {
            uni.showToast({ title: "请输入用户名", duration: 1500, icon: "none" });
            return;
        }
        if (!password.value) {
            uni.showToast({ title: "请输入密码", duration: 1500, icon: "none" });
            return;
        }
    } else {
        if (!mobile.value) {
            uni.showToast({ title: "请输入手机号", duration: 1500, icon: "none" });
            return;
        }
        if (!mobileCode.value) {
            uni.showToast({ title: "请输入验证码", duration: 1500, icon: "none" });
            return;
        }
    }
    if (!agreed.value) {
        const confirmed = await confirmRef.value?.showModal({
            title: "温馨提示",
            content: `登录即代表你已阅读并同意${agreementText.value}`,
            confirmText: "同意并登录",
            cancelText: "取消"
        });
        if (!confirmed) return;
        agreed.value = true;
    }
    doLogin();
};

const doLogin = async () => {
    try {
        submitting.value = true;
        try {
            csrfToken.value = await createCsrf();
        } catch {}
        const payload = {
            loginType: loginType.value,
            username: username.value,
            password: password.value,
            mobile: loginType.value === "mobile" ? mobile.value : "",
            mobileCode: loginType.value === "mobile" ? mobileCode.value : "",
            verifyToken: verifyToken.value
        };
        const data: any = await signin(payload, { "X-CSRF-Token": csrfToken.value });
        userStore.setToken(data.token);
        userStore.setAdminType(data.adminType || "shop");
        uni.redirectTo({ url: "/pages/login/selectShop" });
    } catch (error: any) {
        if (error.code == 1002 && verifyRef.value) {
            verifyRef.value.show();
        } else if (error.code > 0) {
            uni.showToast({ title: error.message || "登录失败", duration: 1500, icon: "none" });
            mobileCode.value = "";
        }
    } finally {
        submitting.value = false;
    }
};
const onVerifyOk = (data: any) => {
    verifyToken.value = data.verifyToken;
    doLogin();
};
</script>

<style scoped>
.login-page {
    position:relative;
    min-height:100vh;
    box-sizing:border-box;
    z-index:1;
    background:linear-gradient(180deg,#dbeafe,#f0f7ff,#fff);
}
.login-bg {
    position:absolute;
    top:0;
    left:0;
    width:100%;
    height:70vh;
    z-index:1;
}
.login-content {
    position:relative;
    z-index:2;
    min-height:100vh;
    display:flex;
    flex-direction:column;
    box-sizing:border-box;
    padding-bottom:150rpx;
}
.nav-header {
    height:88rpx;
}
.brand {
    padding:60rpx 60rpx 50rpx;
    display:flex;
    flex-direction:column;
    align-items:flex-start;
}
.brand .brand-welcome {
    font-size:56rpx;
    font-weight:700;
    color:#111;
    line-height:1.4;
}
.brand .brand-subtitle {
    margin-top:16rpx;
    font-size:40rpx;
    color:#333;
}
.login-form-container {
    margin:0 60rpx;
    padding-top:20rpx;
}
.tabs {
    display:flex;
    margin-bottom:60rpx;
}
.tabs .tab {
    position:relative;
    margin-right:60rpx;
    padding-bottom:12rpx;
    font-size:34rpx;
    color:#8c8c8c;
}
.tabs .tab.active {
    color:#111;
    font-weight:700;
}
.tabs .tab .tab-line {
    position:absolute;
    z-index:-1;
    left:50%;
    bottom:10rpx;
    transform:translate(-50%);
    width:80rpx;
    height:20rpx;
    border-radius:10rpx;
    background-color:#3a68fa;
}
.field {
    display:flex;
    align-items:center;
    height:120rpx;
    margin-top:20rpx;
    border-bottom:1rpx solid #e8e8e8;
    background-color:transparent;
    padding:0;
}
.field .field-input {
    flex:1;
    height:100%;
    font-size:32rpx;
    color:#111;
    background-color:transparent;
}
.field .field-input:-webkit-autofill,.field .field-input:-webkit-autofill:hover,.field .field-input:-webkit-autofill:focus,.field .field-input:-webkit-autofill:active {
    -webkit-text-fill-color:#111;
    box-shadow:0 0 0 1000px transparent inset;
    -webkit-transition:background-color 5000s ease-in-out 0s;
    transition:background-color 5000s ease-in-out 0s;
    caret-color:#111;
}
.field .field-eye {
    width:30rpx;
    height:30rpx;
    padding:0 10rpx;
    flex-shrink:0;
}
.field .field-code {
    flex-shrink:0;
}
.phone-field .phone-prefix {
    font-size:32rpx;
    color:#333;
    padding-right:20rpx;
    font-weight:500;
}
.phone-field .phone-line {
    width:1rpx;
    height:32rpx;
    background-color:#ccc;
    margin-right:24rpx;
}
.field-ph {
    color:#b3b3b3;
    font-size:32rpx;
}
:deep(.verify-btn) {
    color:#3a68fa!important;
    font-size:30rpx;
    font-weight:500;
}
.submit-btn {
    margin-top:80rpx;
    height:96rpx;
    line-height:96rpx;
    border-radius:48rpx;
    background:#3a68fa;
    color:#fff;
    font-size:34rpx;
    font-weight:700;
    border:none;
    box-shadow:0 8rpx 24rpx rgba(58,104,250,.3);
    display:flex;
    align-items:center;
    justify-content:center;
}
.submit-btn:after {
    border:none;
}
.agreement {
    position:absolute;
    bottom:60rpx;
    left:0;
    right:0;
    display:flex;
    align-items:center;
    justify-content:center;
    padding:0 40rpx;
}
.agreement .agreement-checkbox {
    width:32rpx;
    height:32rpx;
    border:2rpx solid #b3b3b3;
    border-radius:50%;
    display:flex;
    align-items:center;
    justify-content:center;
    margin-right:16rpx;
    transition:all .2s;
}
.agreement .agreement-checkbox .checkmark {
    width:18rpx;
    height:10rpx;
    border-left:4rpx solid #fff;
    border-bottom:4rpx solid #fff;
    transform:rotate(-45deg);
    margin-top:-4rpx;
}
.agreement .agreement-checkbox.checked {
    background-color:#3a68fa;
    border-color:#3a68fa;
}
.agreement .agreement-text {
    font-size:24rpx;
    color:#999;
    display:flex;
    align-items:center;
    flex-wrap:wrap;
    justify-content:center;
}
.agreement .agreement-text .link {
    color:#3a68fa;
    font-weight:500;
}
.protocol-popup {
    display:flex;
    flex-direction:column;
    height:70vh;
    box-sizing:border-box;
}
.protocol-header {
    flex-shrink:0;
    height:96rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    border-bottom:1rpx solid #f0f0f0;
}
.protocol-header .protocol-title {
    font-size:32rpx;
    font-weight:600;
    color:#111;
}
.protocol-body {
    flex:1;
    height:0;
    padding:24rpx 32rpx;
    box-sizing:border-box;
    font-size:28rpx;
    color:#333;
    line-height:1.6;
}
.protocol-empty {
    padding-top:80rpx;
    text-align:center;
    font-size:28rpx;
    color:#999;
}
</style>
