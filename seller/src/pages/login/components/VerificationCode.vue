<template>
    <view class="box verify-shell-kseller0009">
        <tig-button v-if="btnType === 'button'" plain :disabled="counting" class="btn-verify" @click="onGetCode">{{ codeText }}</tig-button>
        <view v-if="btnType === 'text'" plain :disabled="counting" class="verify-btn" @click="onGetCode">{{ codeText }}</view>
        <up-code
            ref="uCodeRef"
            :seconds="60"
            :start-text="$t('获取验证码')"
            :end-text="$t('重新获取')"
            :change-text="$t('X秒重新获取')"
            @end="onCodeEnd"
            @start="onCodeStart"
            @change="onCodeChange"
        ></up-code>
        <Verify ref="verifyRef" mode="pop" captcha-type="blockPuzzle" :img-size="{ width: '310px', height: '155px' }" @ok-callback="onVerifyOk"></Verify>
    </view>
</template>

<script setup lang="ts">
import { ref, toRefs } from "vue";
import { useI18n } from "vue-i18n";
import Verify from "./Verify.vue";
import { useConfigStore } from "@/store/config";

const props = withDefaults(
    defineProps<{
        email?: string;
        mobile?: string;
        needMobile?: boolean;
        requestApi: (data: any) => Promise<any>;
        isChecked?: boolean;
        verifyTokenData?: string | null;
        event?: string;
        btnType?: string;
    }>(),
    {
        email: "",
        mobile: "",
        needMobile: true,
        isChecked: false,
        verifyTokenData: null,
        event: "login",
        btnType: "button"
    }
);
const emit = defineEmits(["mobileErrorCallback", "update:isChecked", "update:verifyTokenData"]);
const { t } = useI18n();
const configStore = useConfigStore();
const { mobile } = toRefs(props);

const uCodeRef = ref<any>();
const codeText = ref("");
const counting = ref(false);
const verifyToken = ref<any>(null);
const verifyRef = ref<any>();

const onCodeEnd = () => {
    counting.value = false;
};
const onCodeStart = () => {
    counting.value = true;
};
const isMobileValid = (value: string) =>
    (configStore.isOpenMobileAreaCode ? /^[1-9]\d{10,14}$/ : /^(?:(?:\+|00)86)?1\d{10}$/).test(value);
const isEmailValid = (value: string) => /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value);

const onGetCode = () => {
    if (props.isChecked === false) {
        emit("mobileErrorCallback", t("请阅读并同意协议！"));
        return;
    }
    if (!counting.value) {
        if (props.email) {
            if (props.email === "") {
                emit("mobileErrorCallback", t("邮箱不能为空！"));
                return;
            }
            if (!isEmailValid(props.email)) {
                emit("mobileErrorCallback", t("邮箱格式错误"));
                return;
            }
        } else if (props.needMobile) {
            if (mobile.value === "") {
                emit("mobileErrorCallback", t("手机号不能为空！"));
                return;
            }
            if (!isMobileValid(mobile.value || "")) {
                emit("mobileErrorCallback", t("手机号格式错误"));
                return;
            }
        }
        if (verifyToken.value) {
            sendCode();
        } else {
            verifyRef.value.show();
        }
    }
};
const sendCode = async () => {
    try {
        await props.requestApi({
            ...(props.needMobile ? { mobile: mobile.value } : {}),
            email: props.email,
            verifyToken: verifyToken.value,
            event: props.event
        });
        emit("update:verifyTokenData", verifyToken.value);
        uni.showToast({ title: t("验证码已发送"), duration: 1500 });
        if (uCodeRef.value.canGetCode) uCodeRef.value.start();
    } catch (error: any) {
        emit("mobileErrorCallback", error.message);
        emit("update:verifyTokenData", "");
    } finally {
        verifyToken.value = null;
    }
};
const onCodeChange = (text: string) => {
    codeText.value = text;
};
const onVerifyOk = (data: any) => {
    verifyToken.value = data.verifyToken;
    onGetCode();
};
</script>

<style scoped>
.box {
    height:inherit;
    display:flex;
    align-items:center;
}
:deep(.btn-verify) {
    color:#333;
    min-width:200rpx;
    padding:0 5rpx;
    height:inherit;
    display:flex;
    align-items:center;
    justify-content:center;
}
.verify-btn {
    color:var(--general);
    font-size:28rpx;
}
</style>
