import { defineStore } from "pinia";
import request from "@/utils/request";
import { useThemeStore } from "@/store/theme";
import { isWechatBrowser, imageUrl } from "@/utils/index";
import { setSeo } from "@/utils/seo";

// 配置 store（字段与动作照抄原产物主包 config store）
export const useConfigStore = defineStore("config", {
    state: () => ({
        storageUrl: uni.getStorageSync("storageUrl") || "",
        navHeight: 0,
        previewId: 0,
        XClientType: "",
        safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
        menuButtonInfo: { top: 0, right: 0, bottom: 0, left: 0, width: 0, height: 0 },
        openWechatOauth: 0,
        showService: false,
        isEnterprise: "",
        deCopyright: "",
        poweredBy: 1,
        poweredByStatus: null as any,
        shopCompany: "",
        categoryDecorateType: 1,
        canInvoice: 0,
        invoiceAdded: 0,
        dollarSign: "￥",
        dollarSignCn: "元",
        isOpenMobileAreaCode: 0,
        showMarketprice: 1,
        showSelledCount: 1,
        shopRegClosed: 0,
        closeOrder: 0,
        isIdentity: 0,
        useCoupon: 0,
        usePoints: 0,
        useSurplus: 0,
        windowInfo: { pixelRatio: 0, screenWidth: 0, screenHeight: 0, windowHeight: 0 },
        baseInfo: Object.assign(
            { shopTitle: "", shopLogo: "", icoImg: "", pcDomain: "", h5Domain: "", adminDomain: "", shopDesc: "" },
            uni.getStorageSync("baseInfo") || {}
        ),
        companyDataType: 0,
        companyDataTips: "",
        openWechatRegister: 0,
        wechatRegisterBindPhone: 0,
        googleLoginOn: 0,
        facebookLoginOn: 0,
        defaultTechSupport: "",
        poweredByLogo: "",
        openEmailRegister: 0,
        pageModules: {} as Record<string, any>,
        integralName: "",
        closeAuth: 0,
        bulkPurchase: 0,
        enableAttributeFilter: 0,
        version: "",
        shopIcpNo: "",
        shopCompanyTxt: "",
        clientDefaultUse: 0,
        isGuestLikeGoods: 0,
        guestLikeGoodsName: "",
        personApplyEnabled: 0,
        buyerShowEnabled: 0,
        buyerShowMobileShowName: "",
        buyerShowGuidanceContent: "",
        buyerShowTemplateStyle: 0,
        initLoading: false,
        defaultAvatar: "",
        homeDecorateData: null as any,
        searchSelfStore: 0
    }),
    getters: {
        saveTop: (state) => state.safeAreaInsets.top,
        safeBottom: (state) => state.safeAreaInsets.bottom
    },
    actions: {
        getWindowInfo() {
            const info = uni.getWindowInfo();
            Object.assign(this.windowInfo, info);
        },
        getNavHeight() {
            uni.getSystemInfo({
                success: (res: any) => {
                    this.navHeight = res.statusBarHeight * (750 / res.windowWidth) + 97;
                    this.safeAreaInsets = res.safeAreaInsets ?? { top: 0, right: 0, bottom: 0, left: 0 };
                },
                fail() {}
            });
        },
        setPreviewId(id: number) {
            this.previewId = id;
        },
        setXClientType() {
            const { uniPlatform } = uni.getSystemInfoSync();
            switch (uniPlatform) {
                case "web":
                    this.XClientType = isWechatBrowser() ? "wechat" : "h5";
                    break;
                case "mp-weixin":
                    this.XClientType = "miniProgram";
                    break;
                case "app":
                    this.XClientType = "app";
                    break;
            }
        },
        getMenuButtonInfo() {
            this.menuButtonInfo = uni.getMenuButtonBoundingClientRect();
        },
        async getAdminBaseData() {
            try {
                const data = await request({ url: "setting/config/getAdminBase", method: "get" });
                if (!data) return;
                useThemeStore().applyPrimaryColor();
                if (data.storageUrl !== undefined) {
                    this.storageUrl = data.storageUrl;
                    uni.setStorageSync("storageUrl", data.storageUrl);
                }
                if (data.dollarSign !== undefined) this.dollarSign = data.dollarSign;
                if (data.amountUnit !== undefined) this.dollarSignCn = data.amountUnit;
                if (data.version !== undefined) this.version = data.version;
                if (data.poweredBy !== undefined) this.poweredBy = data.poweredBy;
                if (data.poweredByLogo !== undefined) this.poweredByLogo = data.poweredByLogo;
                if (data.poweredByStatus !== undefined) this.poweredByStatus = data.poweredByStatus;
                if (data.defaultTechSupport !== undefined) this.defaultTechSupport = data.defaultTechSupport;
                if (data.shopCompanyTxt !== undefined) this.shopCompanyTxt = data.shopCompanyTxt;
                if (data.shopTitle !== undefined) this.baseInfo.shopTitle = data.shopTitle;
                if (data.pcDomain !== undefined) this.baseInfo.pcDomain = data.pcDomain;
                if (data.h5Domain !== undefined) this.baseInfo.h5Domain = data.h5Domain;
                if (data.adminDomain !== undefined) this.baseInfo.adminDomain = data.adminDomain;
                if (data.clientDefaultUse !== undefined) this.clientDefaultUse = data.clientDefaultUse;
                uni.setStorageSync("baseInfo", { ...this.baseInfo });
                this.setH5Config();
            } catch {}
        },
        setH5Config() {
            setSeo({
                title: this.poweredByStatus != 1 ? `${this.baseInfo.shopTitle}-powered by tigshop` : this.baseInfo.shopTitle,
                description: this.baseInfo.shopDesc
            });
            let icon = document.querySelector('link[rel~="icon"]') as HTMLLinkElement | null;
            if (!icon) {
                icon = document.createElement("link");
                icon.rel = "icon";
                document.getElementsByTagName("head")[0].appendChild(icon);
            }
            icon.href = imageUrl(this.baseInfo.icoImg);
        },
        setH5Title() {
            uni.setNavigationBarTitle({ title: this.baseInfo.shopTitle });
            document.title = this.baseInfo.shopTitle;
        },
        setHomeDecorateData(data: any) {
            this.homeDecorateData = data;
        }
    }
});
