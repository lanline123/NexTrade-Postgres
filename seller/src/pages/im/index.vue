<template>
    <view class="page-content" :style="cssVars">
        <view class="thanos-layout">
            <view class="thanos-layout-header">
                <view class="wapim-conversation-banner">
                    <view class="shop-info" @click="onBack">
                        <view class="iconfont icon-houtui"></view>
                    </view>
                    <view v-if="shopDetail.shopTitle" class="banner-title">{{ $t(shopDetail.shopTitle) }}</view>
                </view>
            </view>
            <view class="thanos-layout-main-content" @click="maybeMarkRead">
                <scroll-view class="message-scroll" :scroll-top="scrollTop" scroll-y="true" @scroll="onScroll">
                    <view class="message-box">
                        <view v-if="noMore" class="empty-text">{{ $t("已经没有更多消息了") }}</view>
                        <view
                            v-for="item in messages"
                            :key="item.id"
                            :class="[
                                'thanos-rich-message',
                                item.type == 2 ? 'in' : item.type == 1 ? 'out' : '',
                                item.messageType === 'custom' && item.type == 1
                                    ? 'card-type'
                                    : item.messageType === 'image'
                                      ? 'image-type'
                                      : ''
                            ]"
                        >
                            <view v-if="item.messageType !== 'product' && item.messageType !== 'order'" class="message-time">
                                <span>{{ item.sendTime }}</span>
                            </view>
                            <view v-if="item.type === 3" class="message-time">
                                <span>{{ item.content.content }}</span>
                            </view>
                            <view
                                v-if="item.type != 3 && item.messageType !== 'product' && item.messageType !== 'order'"
                                class="message-content message-content-left"
                            >
                                <view class="bg-pic circle-bg-pic thanos-view thanos-hairline--surround message-avatar">
                                    <view
                                        class="bg-pic-content"
                                        :style="{
                                            backgroundImage: `url(${item.type === 1 ? imageUrl(item.user?.avatar) : imageUrl(shopLogo)})`
                                        }"
                                    ></view>
                                </view>
                                <view class="message-content-inner">
                                    <view v-if="item.messageType" class="message-context">
                                        <view class="thanos-text-message">
                                            <view v-if="item.messageType === 'text'">
                                                <EmojiHtml
                                                    v-if="/\[(.*?)\]/g.test(stripHtml(item.content.content))"
                                                    :content="stripHtml(item.content.content)"
                                                ></EmojiHtml>
                                                <text v-else>{{ stripHtml(item.content.content) }}</text>
                                            </view>
                                            <view v-if="item.messageType === 'image'" class="message-image">
                                                <tig-image :src="item.content.pic"></tig-image>
                                            </view>
                                            <view v-if="item.messageType === 'custom'">
                                                <view v-if="item.content.product" class="custom-message-product">
                                                    <view class="product-img" @click="onLink('detail', item)">
                                                        <tig-image v-if="item.content.product.picUrl" :src="item.content.product.picUrl"></tig-image>
                                                    </view>
                                                    <view class="product-info">
                                                        <view class="product-name">{{ item.content.product.productName }}</view>
                                                        <view class="product-price">
                                                            <format-price
                                                                :font-style="{ fontSize: '28rpx' }"
                                                                :currency-style="{ fontSize: '22rpx' }"
                                                                :decimals-style="{ fontSize: '24rpx' }"
                                                                :price-data="item.content.product.productPrice"
                                                            ></format-price>
                                                        </view>
                                                    </view>
                                                </view>
                                                <view v-if="item.content.order" class="custom-message-order" @click="onLink('order', item)">
                                                    <view class="tit">{{ item.content.order.orderStatusName }}</view>
                                                    <view class="info">
                                                        <view class="product-img">
                                                            <tig-image v-if="item.content.order.picUrl" :src="item.content.order.picUrl"></tig-image>
                                                        </view>
                                                        <view class="product-info">
                                                            <view class="product-name">{{ item.content.order.productName }}</view>
                                                            <view class="product-txt">
                                                                {{
                                                                    isOverseas()
                                                                        ? $t("共{0}件商品，合计", [item.content.order.productNum])
                                                                        : `共${item.content.order.productNum}件商品，合计`
                                                                }}
                                                                <format-price
                                                                    :font-style="{ fontSize: '28rpx' }"
                                                                    :currency-style="{ fontSize: '22rpx' }"
                                                                    :decimals-style="{ fontSize: '24rpx' }"
                                                                    :price-data="item.content.order.totalAmount"
                                                                ></format-price>
                                                            </view>
                                                        </view>
                                                    </view>
                                                </view>
                                            </view>
                                        </view>
                                        <span class="message-status"></span>
                                    </view>
                                </view>
                                <view v-if="item.type === 1" :class="['read-status', item.isRead ? 'read' : 'unread']">
                                    {{ $t(item.isRead ? "已读" : "未读") }}
                                </view>
                            </view>
                            <view v-if="item.messageType === 'product'" class="im-goods-card">
                                <view class="content">
                                    <view class="pic">
                                        <tig-image :src="item.picUrl"></tig-image>
                                    </view>
                                    <view class="desc">
                                        <view class="title">{{ item.productName }}</view>
                                        <view class="price">
                                            <format-price
                                                :font-style="{ fontSize: '32rpx' }"
                                                :currency-style="{ fontSize: '22rpx' }"
                                                :decimals-style="{ fontSize: '24rpx' }"
                                                :price-data="item.productPrice"
                                            ></format-price>
                                        </view>
                                    </view>
                                </view>
                                <view class="line"></view>
                                <view class="send" @click="sendMessage('custom', { product: item })">{{ $t("发送宝贝") }}</view>
                            </view>
                        </view>
                    </view>
                </scroll-view>
            </view>
            <view class="thanos-layout-footer">
                <view class="wapim-inputer">
                    <view class="thanos-hairline--top-bottom wapim-main-inputer">
                        <view class="input-box">
                            <view class="rich-input">
                                <up-input
                                    v-model="inputText"
                                    style="height: 100%"
                                    placeholder=""
                                    border="none"
                                    :adjust-position="adjustPosition"
                                    @confirm="onSend"
                                    @change="onInputChange"
                                    @focus="onInputFocus"
                                    @blur="inputFocused = false"
                                    @keyboardheightchange="onKeyboardHeightChange"
                                ></up-input>
                            </view>
                        </view>
                        <view class="wapim-inputer-operation">
                            <span class="operation face" @click="toggleEmojiPanel"></span>
                            <span v-if="hasInput === true" class="operation send" @click="onSend">{{ $t("发送") }}</span>
                            <view v-else class="operation plus" @click="toggleToolPanel"></view>
                        </view>
                    </view>
                    <view v-show="showToolPanel" class="wapim-inputer-plugin">
                        <view class="wapim-inputer-file-picker">
                            <view class="file-inputer-plugin">
                                <up-upload name="6" multiple :max-count="1" @after-read="onAfterRead">
                                    <view class="pic-item plugin-item">
                                        <view class="photo icon"></view>
                                        <span class="title">{{ $t("相册") }}</span>
                                    </view>
                                </up-upload>
                            </view>
                        </view>
                    </view>
                    <view v-show="showEmojiPanel" class="wapim-inputer-plugin">
                        <view class="wapim-inputer-file-picker">
                            <view class="file-emoji-plugin">
                                <Emoji @insert-emoji="onInsertEmoji"></Emoji>
                            </view>
                        </view>
                    </view>
                </view>
            </view>
        </view>
        <PromptTone ref="promptToneRef"></PromptTone>
    </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { useI18n } from "vue-i18n";
import Emoji from "./components/Emoji.vue";
import EmojiHtml from "@/components/im/emojiHtml.vue";
import PromptTone from "@/components/im/promptTone.vue";
import { getMessageList, sendMessage as sendImMessage, setMessageRead } from "@/api/im";
import { getUserOrderDetail } from "@/api/main";
import { getShopDetailById } from "@/api/page";
import { getProductDetail } from "@/api/product";
import { useConfigStore } from "@/store/config";
import { useUserStore } from "@/store/user";
import { getSecret } from "@/utils/crypto";
import { imageUrl, staticResource } from "@/utils/index";
import { TOKEN_KEY } from "@/utils/storage";
import { WebSocketClient } from "@/utils/websocket";

// 原产物恒假函数（主包 DE = () => false），照抄
const isOverseas = () => false;

const { t } = useI18n();
const configStore = useConfigStore();
const userStore = useUserStore();
const filterParams = reactive<any>({ firstId: -1, sortOrder: "desc", userFrom: "", shopId: 0 });
const messages = ref<any[]>([]);
const inputText = ref("");
const hasInput = ref(false);
const showToolPanel = ref(false);
const showEmojiPanel = ref(false);
const scrollRestoreArmed = ref(true);
const savedScrollTop = ref(0);
const noMore = ref(false);
const scrollTop = ref(0);
const instance = getCurrentInstance();
const onBack = () => {
    history.back();
};
const scrollHeight = ref(0);
const boxHeight = ref(0);
const scrollToBottom = async () => {
    try {
        const rect: any = await queryRectLocal(".message-box");
        boxHeight.value = rect.height;
    } catch {}
    try {
        const rect: any = await queryRectLocal(".message-scroll");
        scrollHeight.value = rect.height;
    } catch {}
    if (scrollHeight.value && boxHeight.value) {
        const diff = boxHeight.value - scrollHeight.value;
        if (diff && diff > 0) scrollTop.value = diff;
    }
};
const queryRectLocal = (selector: string) =>
    new Promise<any>((resolve, reject) => {
        uni
            .createSelectorQuery()
            .in(instance?.proxy as any)
            .select(selector)
            .boundingClientRect((rect: any) => {
                if (rect) resolve(Array.isArray(rect) ? rect[0] : rect);
                else reject(rect);
            })
            .exec();
    });
const onScroll = (event: any) => {
    maybeMarkRead();
    if (scrollRestoreArmed.value) {
        savedScrollTop.value = scrollTop.value;
        scrollRestoreArmed.value = false;
    }
    if (event.detail.scrollTop == 0 && !noMore.value && messages.value.length > 0) {
        filterParams.firstId = messages.value[0].id;
        loadMessages();
    }
};
const onInputChange = (value: string) => {
    hasInput.value = value.length > 0;
};
// 原产物恒真
const adjustPosition = computed(() => true);
const keyboardHeight = ref(0);
const inputFocused = ref(false);
// 原产物为空处理函数，照抄
const onKeyboardHeightChange = (_event: any) => {};
const onInputFocus = () => {
    inputFocused.value = true;
    showEmojiPanel.value = false;
    showToolPanel.value = false;
};
const onInsertEmoji = (name: string) => {
    inputText.value += "[" + name + "]";
    hasInput.value = inputText.value.length > 0;
};
const onAfterRead = (event: any) => {
    if (Array.isArray(event.file)) {
        for (const file of event.file) uploadImage(file);
    } else {
        uploadImage(event.file[0]);
    }
};
const uploadImage = (file: any) => {
    uni.uploadFile({
        url: location.origin + "/adminapi/user/user/uploadImg",
        filePath: file.url,
        name: "file",
        header: {
            Authorization: "Bearer " + uni.getStorageSync(TOKEN_KEY),
            Secret: getSecret()
        },
        success: (res: any) => {
            const { data } = JSON.parse(res.data);
            sendMessage("image", { pic: data.picUrl });
        },
        fail: () => {
            uni.showToast({ title: t("图片上传失败"), icon: "none" });
        }
    });
};
const onSend = () => {
    if (inputText.value) sendMessage();
};
const toggleToolPanel = () => {
    uni.hideKeyboard();
    showToolPanel.value = !showToolPanel.value;
    showEmojiPanel.value = false;
    nextTick(() => scrollToBottom());
};
const toggleEmojiPanel = () => {
    uni.hideKeyboard();
    showEmojiPanel.value = !showEmojiPanel.value;
    showToolPanel.value = false;
    nextTick(() => scrollToBottom());
};
const loadMessages = async () => {
    try {
        const res: any = await getMessageList(filterParams);
        if (res.records.length == 0) {
            noMore.value = true;
            return;
        }
        messages.value = [...res.records, ...messages.value];
        nextTick(async () => {
            if (filterParams.firstId == -1) await scrollToBottom();
            else {
                setTimeout(() => {
                    if (savedScrollTop.value) {
                        scrollTop.value = savedScrollTop.value;
                        scrollRestoreArmed.value = true;
                    }
                }, 0);
            }
        });
    } catch {}
};
const sendMessage = async (messageType?: string, extra?: Record<string, any>) => {
    try {
        const res: any = await sendImMessage({
            content: { messageType: messageType || "text", content: inputText.value || "", ...extra },
            conversationId: filterParams.conversationId,
            shopId: filterParams.shopId,
            productId: filterParams.productId,
            orderId: filterParams.orderId
        });
        inputText.value = "";
        hasInput.value = false;
        showToolPanel.value = false;
        showEmojiPanel.value = false;
        messages.value = [...messages.value, res];
        nextTick(() => scrollToBottom());
    } catch {}
};
const shopDetail = ref<any>({});
const loadShopDetail = async (shopId: number) => {
    try {
        shopDetail.value = await getShopDetailById(shopId);
    } catch {}
};
const markingRead = ref(false);
const maybeMarkRead = () => {
    if (
        messages.value.length > 0 &&
        messages.value[messages.value.length - 1].isRead === 0 &&
        messages.value[messages.value.length - 1].type === 2 &&
        !markingRead.value
    ) {
        markRead();
    }
};
const markRead = async () => {
    try {
        markingRead.value = true;
        await setMessageRead({
            shopId: filterParams.shopId,
            servantId: messages.value[messages.value.length - 1].servantId
        });
    } catch {
    } finally {
        markingRead.value = false;
    }
};
const promptToneRef = ref<any>(null);
const pcDomain = computed(() => (configStore.baseInfo.pcDomain ? configStore.baseInfo.pcDomain : window.location.origin));
const links = reactive({
    pc: {
        detail: `${pcDomain.value}/item/`,
        order: `${pcDomain.value}/member/order/info?id=`,
        shop: `${pcDomain.value}/shop/${filterParams.shopId}`
    },
    mobile: {
        detail: "/pages/product/index?id=",
        order: "/pages/user/order/info?id=",
        giftCard: "/pages/giftCard/order/info?id=",
        shop: `/pages/shop/index?shopId=${filterParams.shopId}`
    }
});
const buildLink = (kind: string, platform: string, item: any) => {
    let url = "";
    switch (kind) {
        case "detail":
            url = (links as any)[platform][kind] + (platform === "pc" && item ? item.content.product.productSn : item?.content.product.productId);
            break;
        case "order":
        case "giftCard":
            url = (links as any)[platform][kind] + (item ? item.content.order.orderId : "");
            break;
        case "shop":
            url = (links as any)[platform][kind];
            break;
    }
    return url;
};
const onLink = (kind: string, item: any) => {
    let url = "";
    if (platform.value === "pc") {
        url = buildLink(kind, "pc", item);
        window.open(url, "_blank");
    } else {
        url =
            kind === "order" && item?.content.order.productType && item.content.order.productType === 8
                ? buildLink("giftCard", "mobile", item)
                : buildLink(kind, "mobile", item);
        uni.navigateTo({ url });
    }
};
const shopLogo = computed(() => shopDetail.value.shopLogo ?? configStore.baseInfo.icoImg);
computed(() => shopDetail.value.shopTitle ?? t("在线客服"));
// 原产物为空处理函数，照抄
const onSocketOpen = (_event: any) => {};
const isJsonString = (value: any) => {
    if (typeof value !== "string") return false;
    try {
        const parsed = JSON.parse(value);
        const type = Object.prototype.toString.call(parsed);
        return type === "[object Object]" || type === "[object Array]";
    } catch {
        return false;
    }
};
const onSocketMessage = (event: any) => {
    if (!isJsonString(event.data)) return;
    const data = JSON.parse(event.data);
    if (data.type === "message" && data.data) appendMessage(data.data[0]);
    if (data.type === "read") {
        messages.value.forEach((item) => {
            if (item.type === 1) item.isRead = 1;
        });
    }
};
const appendMessage = (item: any) => {
    if (item.shopId === filterParams.shopId) {
        const index = messages.value.findIndex((entry) => entry.id === item.id);
        if (index === -1) {
            messages.value = [...messages.value, item];
            promptToneRef.value?.play();
            nextTick(() => scrollToBottom());
        }
    }
};
// 原产物为空处理函数，照抄
const onSocketClose = (_event: any) => {};
const onSocketError = (_event: any) => {};
const socket = ref<any>(null);
const platform = ref("");

onLoad(async (options: any) => {
    if (!options) return;
    if (options.shopId !== undefined && options.shopId !== null && options.shopId !== "" && !Number.isNaN(Number(options.shopId))) {
        filterParams.shopId = Number(options.shopId);
        await loadShopDetail(filterParams.shopId);
    }
    if (options.productId && Number(options.productId)) {
        filterParams.productId = Number(options.productId);
        (async (productId: any) => {
            try {
                const res: any = await getProductDetail(productId);
                const card = {
                    messageType: "product",
                    productId: res.item.productId,
                    picUrl: res.item.picUrl,
                    productName: res.item.productName,
                    productPrice: res.item.productPrice,
                    productSn: res.item.productSn
                };
                messages.value = [...messages.value, card];
                nextTick(() => scrollToBottom());
            } catch {}
        })(options.productId);
    }
    if (options.orderId && Number(options.orderId)) filterParams.orderId = Number(options.orderId);
    if (options.conversationId && Number(options.conversationId)) filterParams.conversationId = Number(options.conversationId);
    if (options.platform) platform.value = options.platform;
    if (options.token) {
        userStore.setToken(options.token);
        userStore.getUserInfo();
        filterParams.userFrom = configStore.XClientType;
        const wsBase = location.origin ? location.origin.replace(/^http:/, "ws:").replace(/^https:/, "wss:") + "/ws" : "";
        socket.value = new WebSocketClient(`${wsBase}?token=${options.token}&platform=${platform.value ? platform.value : filterParams.userFrom}`);
        socket.value.onclose(onSocketClose);
        socket.value.onopen(onSocketOpen);
        socket.value.onerror(onSocketError);
        socket.value.onmessage(onSocketMessage);
        socket.value.connect();
        await loadMessages();
        if (filterParams.orderId) {
            await (async (orderId: any) => {
                try {
                    const res: any = await getUserOrderDetail({ id: orderId });
                    const card = {
                        messageType: "order",
                        orderId: res.orderId,
                        orderSn: res.orderSn,
                        picUrl: res.items[0].picThumb,
                        productName: res.items[0].productName,
                        productType: res.items[0].productType,
                        productNum: res.items.length,
                        totalAmount: res.totalAmount,
                        orderStatusName: res.orderStatusName
                    };
                    if (
                        messages.value.findIndex(
                            (item) => item.content.messageType === "custom" && item.content.order && item.content.order.orderId == orderId
                        ) === -1
                    ) {
                        sendMessage("custom", { order: card });
                    }
                } catch {}
            })(filterParams.orderId);
        }
    }
});

const galleryIcon = computed(() => `url(${staticResource("im/gallary.png")})`);
const goodsIcon = computed(() => `url(${staticResource("im/goodspic.png")})`);
const plusIcon = computed(() => `url(${staticResource("im/plus@2x.png")})`);
const faceIcon = computed(() => `url(${staticResource("im/ico_face_v2@2x.png")})`);
const talkIcon = computed(() => `url(${staticResource("im/talk@2x.png")})`);
const headerHeight = computed(() => "44px");
const safeTop = computed(() => configStore.safeAreaInsets.top + "px");
const footerHeight = computed(() => {
    let height = 100;
    if (showEmojiPanel.value) height += 324;
    if (showToolPanel.value) height += 196;
    return inputFocused.value ? `calc(${height}rpx + ${keyboardHeight.value}px)` : `${height}rpx`;
});
const cssVars = computed(() => ({
    "--32669888": headerHeight.value,
    "--e9eca240": safeTop.value,
    "--2cd918e2": footerHeight.value,
    "--41e951b9": talkIcon.value,
    "--00b2a9cf": faceIcon.value,
    "--3bb52727": plusIcon.value,
    "--72b08981": goodsIcon.value,
    "--aad7f6ea": galleryIcon.value
}));
const stripHtml = (value: any) => {
    if (!value) return "";
    let text = String(value);
    text = text.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "");
    text = text.replace(/<\s*br\s*\/?\s*>/gi, "\n");
    text = text.replace(/<\/?[^>]+>/g, "");
    text = text
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");
    return text.trim();
};
</script>

<style scoped>
uni-page-body {
    background-color:#f5f5f5;
}
body {
    background-color:#f5f5f5;
}
.message-scroll {
    width:100%;
    height:100%;
}
.icon-houtui {
    color:#000;
    font-size:40rpx;
    padding-left:20rpx;
}
.message-image {
    width:300rpx;
    height:300rpx;
}
.page-content {
    display:flex;
    height:100vh;
    flex:1;
    width:100vw;
    overflow:auto;
    color:#333;
}
.thanos-layout {
    position:relative;
    display:flex;
    flex-direction:column;
    box-sizing:border-box;
    width:100%;
    height:100%;
}
.thanos-layout .thanos-layout-header {
    height:var(--32669888);
    box-sizing:content-box;
    display:flex;
    align-items:flex-end;
    background-color:#fff;
    padding-top:var(--e9eca240);
}
.thanos-layout .thanos-layout-main-content {
    flex:1;
    overflow:auto;
    display:flex;
    flex-direction:column;
    justify-content:center;
    padding-bottom:env(safe-area-inset-bottom);
    margin-bottom:var(--2cd918e2);
    transition:all .1s;
    box-sizing:border-box;
}
.thanos-layout .thanos-layout-footer {
    position:fixed;
    box-sizing:content-box;
    padding-bottom:env(safe-area-inset-bottom);
    left:0;
    bottom:0;
    width:100%;
    height:var(--2cd918e2);
    transition:all .1s;
}
.thanos-inputer {
    resize:none;
    width:100%;
    height:100%;
    max-height:200rpx;
    box-sizing:border-box;
    border-radius:8rpx;
    padding:10rpx;
    line-height:48rpx;
    font-size:28rpx;
    border:none;
}
.thanos-inputer:focus {
    border:none;
    outline:none;
}
.wapim-conversation-banner {
    height:100%;
    width:100%;
    position:relative;
    display:flex;
    align-items:center;
    justify-content:space-between;
    box-sizing:content-box;
}
.wapim-conversation-banner .shop-info {
    font-size:30rpx;
    position:relative;
    z-index:2;
}
.wapim-conversation-banner .banner-title {
    position:absolute;
    left:140rpx;
    right:140rpx;
    top:0;
    bottom:0;
    display:flex;
    align-items:center;
    justify-content:center;
    text-align:center;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
    z-index:1;
    pointer-events:none;
    font-size:32rpx;
}
.wapim-conversation-banner .right-opt {
    height:100%;
    display:flex;
    align-items:center;
    position:relative;
    z-index:2;
}
.wapim-conversation-banner .right-opt .ico-history {
    width:80rpx;
    height:48rpx;
    background:transparent var(--41e951b9) center center no-repeat;
    background-size:48rpx 40rpx;
}
.wapim-conversation-banner .right-opt .wapim-conversation-banner-history {
    display:inline-block;
    position:relative;
    margin-right:20rpx;
}
.wapim-inputer {
    position:relative;
    background-color:#f5f5f7;
    height:100%;
}
.wapim-inputer .wapim-main-inputer {
    display:flex;
    align-items:center;
    box-sizing:border-box;
    position:relative;
}
.wapim-inputer .wapim-main-inputer .input-box {
    width:calc(100vw - 150rpx);
}
.wapim-inputer .wapim-main-inputer .rich-input {
    margin:16rpx 0 16rpx 20rpx;
    min-height:60rpx;
    padding:0 10rpx;
    background-color:#fff;
    color:#333;
    border-radius:10rpx;
    height:100%;
    display:flex;
    align-items:center;
}
.wapim-inputer .wapim-main-inputer .rich-input :deep(.emoji) {
    vertical-align:sub;
    cursor:default;
    height:40rpx;
    margin:0 4rpx;
}
.wapim-inputer .wapim-main-inputer .wapim-inputer-operation {
    margin-left:20rpx;
    width:200rpx;
    display:flex;
    align-items:center;
    justify-content:center;
}
.wapim-inputer .wapim-main-inputer .wapim-inputer-operation .operation {
    width:60rpx;
    height:60rpx;
    margin-right:28rpx;
}
.wapim-inputer .wapim-main-inputer .wapim-inputer-operation .face {
    background:transparent var(--00b2a9cf) center center no-repeat;
    background-size:60rpx 60rpx;
    left:20rpx;
}
.wapim-inputer .wapim-main-inputer .wapim-inputer-operation .plus {
    background:transparent var(--3bb52727) center center no-repeat;
    background-size:60rpx 60rpx;
    position:relative;
}
.wapim-inputer .wapim-main-inputer .wapim-inputer-operation .send {
    width:80rpx;
    height:60rpx;
    background-color:#0983f6;
    border-radius:4rpx;
    line-height:60rpx;
    text-align:center;
    font-size:28rpx;
    color:#fff;
}
.file-inputer-plugin {
    box-sizing:content-box;
    padding:32rpx;
    height:132rpx;
    display:grid;
    grid-template-columns:repeat(5,1fr);
    gap:20rpx;
}
.file-inputer-plugin .plugin-item {
    width:90rpx;
    text-align:center;
}
.file-inputer-plugin .plugin-item .title {
    font-size:24rpx;
    color:#666;
    line-height:64rpx;
}
.file-inputer-plugin .plugin-item .photo {
    height:90rpx;
    box-sizing:border-box;
    border-width:0;
    border-radius:4rpx;
}
.file-inputer-plugin .plugin-item .photo uni-input {
    width:100%;
    height:100%;
    opacity:0;
    display:inline-block;
}
.file-inputer-plugin .pic-item .photo {
    background:#fff center center var(--72b08981) no-repeat;
    background-size:64rpx;
}
.file-inputer-plugin .goods-list-item .icon {
    padding:12rpx;
    background:#fff var(--aad7f6ea) center center no-repeat;
    background-size:64rpx;
    position:relative;
}
.file-emoji-plugin {
    padding:20rpx;
    height:18vh;
    display:flex;
    overflow-y:scroll;
}
.bg-pic {
    display:inline-block;
    width:90rpx;
    height:90rpx;
    overflow:hidden;
    margin:0;
}
.bg-pic .bg-pic-content {
    background-size:contain;
    width:100%;
    height:100%;
    background-repeat:no-repeat;
    background-position:center;
}
.self-service-menu {
    position:relative;
    height:76rpx;
    z-index:1;
    background:#f5f5f7;
    box-shadow:0 -2rpx #e5e5e5;
    transform:translateY(2rpx);
    display:flex;
    align-items:flex-end;
    overflow:auto;
    gap:16rpx;
    margin-left:32rpx;
}
.self-service-menu .menu-item {
    flex-shrink:0;
    font-size:24rpx;
    background:#f5f5f7;
    color:#666;
    padding:12rpx 20rpx;
    border:0.1002rpx solid #bbb;
    border-radius:24rpx;
    -webkit-user-select:none;
    -moz-user-select:none;
    user-select:none;
    cursor:pointer;
}
.empty-text {
    align-items:center;
    font-size:24rpx;
    text-align:center;
    color:#666;
    margin:24rpx 0;
}
.message-box {
    height:auto;
    display:flex;
    flex-direction:column;
    flex:1;
    padding:15rpx 0;
}
.message-box .message-time {
    text-align:center;
    font-size:24rpx;
    line-height:28rpx;
    margin-bottom:30rpx;
    color:#999;
}
.message-box .message-time span {
    padding:6rpx 10rpx;
    background-color:#dbdbdb;
    display:inline-block;
    border-radius:6rpx;
    min-width:120rpx;
    color:#fff;
}
.message-box .message-content {
    overflow:hidden;
    position:relative;
}
.message-box .message-content .message-content-left {
    padding-left:2em;
}
.message-box .message-content .message-avatar {
    width:80rpx;
    height:80rpx;
    vertical-align:middle;
    box-sizing:border-box;
    border-radius:50%;
    position:relative;
    overflow:hidden;
    margin:0;
    float:right;
}
.message-box .message-content .message-content-inner {
    position:relative;
    width:auto;
    max-width:70%;
    padding:18rpx 24rpx;
    font-size:32rpx;
    color:#333;
    vertical-align:middle;
    border-radius:6rpx;
}
.thanos-rich-message {
    margin-bottom:40rpx;
    padding:0 30rpx;
}
.thanos-rich-message .thanos-text-message {
    white-space:pre-wrap;
    word-break:break-word;
    word-wrap:break-word;
    overflow-wrap:break-word;
    line-height:1.4em;
}
.thanos-rich-message .thanos-text-message :deep(.van-image__img) {
    border-radius:10rpx;
}
.thanos-rich-message .thanos-text-message :deep(.emoji) {
    vertical-align:sub;
    cursor:default;
    height:40rpx;
    margin:0 4rpx;
}
.thanos-rich-message .thanos-text-message .custom-message-product {
    display:flex;
    min-width:400rpx;
}
.thanos-rich-message .thanos-text-message .custom-message-product .product-img {
    width:120rpx;
    margin-right:16rpx;
}
.thanos-rich-message .thanos-text-message .custom-message-product .product-info {
    flex:1;
}
.thanos-rich-message .thanos-text-message .custom-message-product .product-info .product-name {
    margin-bottom:20rpx;
    font-size:28rpx;
    line-height:30rpx;
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:2;
    overflow:hidden;
    text-overflow:ellipsis;
}
.thanos-rich-message .thanos-text-message .custom-message-product .product-info .product-price {
    color:red;
}
.thanos-rich-message .thanos-text-message .custom-message-order {
    min-width:400rpx;
}
.thanos-rich-message .thanos-text-message .custom-message-order .tit {
    font-size:28rpx;
    font-weight:700;
    margin-bottom:10rpx;
}
.thanos-rich-message .thanos-text-message .custom-message-order .info {
    display:flex;
}
.thanos-rich-message .thanos-text-message .custom-message-order .info .product-img {
    width:120rpx;
    margin-right:16rpx;
}
.thanos-rich-message .thanos-text-message .custom-message-order .info .product-info {
    flex:1;
}
.thanos-rich-message .thanos-text-message .custom-message-order .info .product-info .product-name {
    margin-bottom:20rpx;
    font-size:26rpx;
    line-height:35rpx;
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:2;
    overflow:hidden;
    text-overflow:ellipsis;
}
.thanos-rich-message .thanos-text-message .custom-message-order .info .product-info .product-txt {
    font-size:22rpx;
    color:#999;
}
.thanos-rich-message.out .message-content-inner {
    float:right;
    margin-right:24rpx;
    background-color:#a0e75a;
}
.thanos-rich-message.out .message-content-inner:after {
    position:absolute;
    top:20rpx;
    content:"";
    border:20rpx solid transparent;
}
.thanos-rich-message.out .message-content-inner:after {
    border-left-color:#a0e75a;
    right:-32rpx;
}
.thanos-rich-message.out .message-content-inner.card-message {
    background-color:#fff;
    width:70%;
}
.thanos-rich-message.out .message-content-inner.card-message:after {
    border-left-color:#fff;
}
.thanos-rich-message.in .message-avatar {
    float:left;
}
.thanos-rich-message.in .message-content-inner {
    float:left;
    margin-left:24rpx;
    background-color:#fff;
}
.thanos-rich-message.in .message-content-inner:after {
    position:absolute;
    top:20rpx;
    content:"";
    border:20rpx solid transparent;
}
.thanos-rich-message.in .message-content-inner:after {
    border-right-color:#fff;
    left:-32rpx;
}
.thanos-rich-message .read-status {
    font-size:26rpx;
    padding-top:8rpx;
    margin-right:102rpx;
    display:flex;
    justify-content:flex-end;
    clear:both;
}
.thanos-rich-message .read-status.read {
    color:#969799;
}
.thanos-rich-message .read-status.unread {
    color:#1989fa;
}
.thanos-rich-message.card-type .message-content-inner {
    background-color:#fff;
}
.thanos-rich-message.card-type .message-content-inner:after {
    border-left-color:#fff;
}
.thanos-rich-message.card-type .message-content-inner.card-message {
    background-color:#fff;
}
.thanos-rich-message.card-type .message-content-inner.card-message:after {
    border-left-color:#fff;
}
.thanos-rich-message.image-type .message-content-inner {
    padding:0;
    background-color:rgba(0,0,0,0);
}
.thanos-rich-message.image-type .message-content-inner:after {
    border-left-color:rgba(0,0,0,0);
    border-right-color:rgba(0,0,0,0);
}
.thanos-rich-message.image-type .message-content-inner.card-message {
    background-color:rgba(0,0,0,0);
}
.thanos-rich-message.image-type .message-content-inner.card-message:after {
    border-left-color:rgba(0,0,0,0);
}
.goods-card-message {
    color:#333;
    padding:12rpx 0;
    display:flex;
    flex:1;
}
.thanos-goods-card {
    background-color:#fff;
    text-align:left;
    display:flex;
    width:100%;
    min-width:336rpx;
}
.thanos-goods-card .goods-cover {
    flex:0 0 120rpx;
    height:120rpx;
}
.thanos-goods-card .goods-image {
    display:flex;
    align-content:center;
    justify-content:center;
    overflow:hidden;
}
.thanos-goods-card .goods-text-info {
    margin-left:16rpx;
    font-size:28rpx;
    line-height:40rpx;
    min-width:200rpx;
    display:flex;
    flex-direction:column;
    justify-content:space-between;
}
.thanos-goods-card .goods-text-info .goods-title {
    overflow:hidden;
    text-overflow:ellipsis;
    word-break:break-all;
    word-wrap:normal;
    white-space:pre-wrap;
    flex:1 0 80rpx;
}
.thanos-goods-card .goods-text-info .goods-price {
    bottom:0;
    color:#ff3434;
    word-break:break-all;
}
.thanos-goods-card .goods-text-info .goods-price .currency {
    font-size:20rpx;
    margin-right:4rpx;
}
.im-goods-card {
    background-color:#fff;
    text-align:center;
    margin:0 32rpx 32rpx;
    display:flex;
    flex-direction:column;
    border-radius:8rpx;
    padding:32rpx 32rpx 0;
    color:#333;
}
.im-goods-card .content {
    display:flex;
}
.im-goods-card .content .pic {
    height:144rpx;
    width:144rpx;
    margin-bottom:32rpx;
    margin-right:24rpx;
    border-radius:4rpx;
    overflow:hidden;
}
.im-goods-card .content .desc {
    display:flex;
    flex-direction:column;
    align-items:flex-start;
    flex:1;
    padding-bottom:32rpx;
}
.im-goods-card .content .desc .title {
    overflow:hidden;
    text-overflow:ellipsis;
    word-break:break-all;
    word-wrap:normal;
    white-space:pre-wrap;
    line-height:40rpx;
    flex:0 1 80rpx;
    text-align:left;
}
.im-goods-card .content .desc .price {
    display:flex;
    align-items:flex-end;
    flex:1 0;
    font-weight:500;
}
.im-goods-card .line {
    height:0.1002rpx;
    background-color:#ebedf0;
}
.im-goods-card .send {
    padding:28rpx 0;
    justify-content:center;
    align-items:center;
    line-height:32rpx;
    color:#1989fa;
    font-weight:500;
}
</style>
