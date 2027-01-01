export const configSections: Record<string, Array<{ title: string; fields: string[] }>> = {
  "baseBasicManage": [
    {
      "title": "商城信息",
      "fields": [
        "shopLogo",
        "lightShopLogo",
        "shopName",
        "shopCompany",
        "poweredBy",
        "poweredByStatus",
        "kefuAddress",
        "platformTimezone"
      ]
    },
    {
      "title": "备案信息",
      "fields": [
        "shopIcpNo",
        "shopIcpNoUrl",
        "shop110No",
        "shop110Link",
        "shopMlpsNo",
        "shopThirdPartyFilingNo"
      ]
    },
    {
      "title": "经营许可证",
      "fields": [
        "businessLicenseEnabled"
      ]
    },
    {
      "title": "商城状态",
      "fields": [
        "shopRegClosed",
        "closeOrder"
      ]
    }
  ],
  "baseProductManage": [
    {
      "title": "商品货币设置",
      "fields": [
        "dollarSign",
        "dollarSignCn"
      ]
    },
    {
      "title": "商品录入设置",
      "fields": [
        "snPrefix",
        "customProductNameLength",
        "marketPriceRate"
      ]
    },
    {
      "title": "商品编辑设置",
      "fields": [
        "productEditStockModify",
        "specImageMode"
      ]
    },
    {
      "title": "商品信息显示设置",
      "fields": [
        "showSelledCount",
        "showMarketprice",
        "showSkuStock",
        "isEnquiry",
        "bulkPurchase",
        "enableAttributeFilter"
      ]
    },
    {
      "title": "商品图片下载",
      "fields": [
        "productRawImageDownloadEnabled",
        "productRawImageDownloadChannels",
        "productRawImageDownloadScopes"
      ]
    },
    {
      "title": "商品评价设置",
      "fields": [
        "productCommentEnabled",
        "anonymousCommentEnabled"
      ]
    }
  ],
  "baseShoppingManage": [
    {
      "title": "购物全局设置",
      "fields": [
        "childAreaNeedRegion"
      ]
    },
    {
      "title": "积分设置",
      "fields": [
        "integralName",
        "integralScale",
        "integralCouponScale",
        "orderSendPointNode",
        "orderSendPoint",
        "orderCompleteSendPointDays",
        "integralPercentBaseAmount",
        "integralPercent",
        "commentSendPoint",
        "showSendPoint",
        "useQiandaoPoint",
        "continuousSignIn"
      ]
    },
    {
      "title": "发票设置",
      "fields": [
        "canInvoice",
        "invoiceAdded",
        "invoiceApplyNode",
        "invoiceApplyDeadlineDays"
      ]
    },
    {
      "title": "金财自动开票",
      "fields": [
        "invoiceAutoEnabled",
        "invoiceJcskBaseUrl",
        "invoiceJcskUsername",
        "invoiceJcskPassword",
        "invoiceJcskAppKey",
        "invoiceJcskAppSecret",
        "invoiceJcskApiVersion",
        "invoiceJcskDigitalAccountId",
        "invoiceSellerName",
        "invoiceSellerTaxNo",
        "invoiceTaxCode",
        "invoiceTaxName",
        "invoiceTaxRate",
        "invoiceMaker"
      ]
    },
    {
      "title": "退换货设置",
      "fields": [
        "returnConsignee",
        "returnMobile",
        "returnAddress"
      ]
    }
  ],
  "baseOrderManage": [
    {
      "title": "基础设置",
      "fields": [
        "autoDeliveryDays",
        "virtualOrderAutoDeliver",
        "autoCancelOrderMinute"
      ]
    },
    {
      "title": "改约设置",
      "fields": [
        "orderRescheduleMaxCount",
        "orderRescheduleDeadlineHours"
      ]
    },
    {
      "title": "售后设置",
      "fields": [
        "afterSalesLimitDays",
        "afterSalesReview",
        "autoReturnGoods",
        "autoReturnGoodsDays",
        "autoConfirmReceiptDays",
        "financialReview",
        "afterSalesReasonEnabled",
        "afterSalesReasonList"
      ]
    },
    {
      "title": "平台管理订单流转设置",
      "fields": [
        "isPlatformCancelPaidOrder",
        "isPlatformCancelDeliverOrder"
      ]
    },
    {
      "title": "店铺后台订单流转设置",
      "fields": [
        "isShopCancelDeliverOrder"
      ]
    },
    {
      "title": "平台代客下单设置",
      "fields": [
        "adminShoppingUsePoint",
        "adminShoppingUseBalance"
      ]
    }
  ],
  "kefuSetting": [
    {
      "title": "客服设置",
      "fields": [
        "kefuType",
        "kefuYzfType",
        "kefuYzfSign",
        "kefuWorkwxId",
        "corpId",
        "kefuCode",
        "kefuCodeBlank"
      ]
    },
    {
      "title": "客服信息",
      "fields": [
        "kefuPhone",
        "kefuWhatsappPhone",
        "kefuTime"
      ]
    }
  ],
  "globalSetting": [
    {
      "title": "后台风格",
      "fields": [
        "navTheme",
        "primaryColor",
        "layout",
        "adminBgTranslucent",
        "adminLightLogo",
        "versionInfoHidden",
        "clientDefaultUse"
      ]
    },
    {
      "title": "域名设置",
      "fields": [
        "pcDomain",
        "h5Domain",
        "imDomain",
        "autoRedirect",
        "adminDomain"
      ]
    },
    {
      "title": "上传设置",
      "fields": [
        "uploadMaxSize",
        "imageUploadMaxSize",
        "materialUploadNameType"
      ]
    },
    {
      "title": "搜索设置",
      "fields": [
        "searchKeywords",
        "msgHackWord",
        "selfStoreName",
        "selectSearchType"
      ]
    },
    {
      "title": "地区设置",
      "fields": [
        "shopDefaultRegions",
        "defaultCountry"
      ]
    },
    {
      "title": "多语言设置",
      "fields": [
        "langOn",
        "langType",
        "langVolcengineAccessKey",
        "langVolcengineSecret",
        "langBailianApiKey",
        "langBailianModel"
      ]
    },
    {
      "title": "ICO图标库",
      "fields": [
        "icoDefinedCss"
      ]
    },
    {
      "title": "存储设置",
      "fields": [
        "storageType",
        "storageSaveFullPath",
        "storageLocalUrl",
        "storageOssUrl",
        "storageCosUrl",
        "storageQiniuUrl",
        "storageS3Url",
        "storageOssAccessKeyId",
        "storageCosSecretId",
        "storageQiniuAccessKey",
        "storageS3AccessKey",
        "storageOssAccessKeySecret",
        "storageCosSecretKey",
        "storageQiniuSecretKey",
        "storageS3SecretKey",
        "storageOssBucket",
        "storageCosBucket",
        "storageQiniuBucket",
        "storageS3Bucket",
        "storageOssRegion",
        "storageCosRegion",
        "storageQiniuRegion",
        "storageS3Region",
        "storageS3Endpoint"
      ]
    }
  ],
  "seoSettings": [
    {
      "title": "SEO设置",
      "fields": [
        "shopTitleSuffix",
        "shopTitle",
        "shopKeywords",
        "shopDesc",
        "icoImg"
      ]
    },
    {
      "title": "链接设置",
      "fields": [
        "seoCategoryEnable",
        "seoProductEnable"
      ]
    }
  ],
  "loginSetting": [
    {
      "title": "基础设置",
      "fields": [
        "isOpenMobileAreaCode",
        "usernamePrefix",
        "openMobileRegister",
        "openMobileLogin",
        "openEmailRegister",
        "openEmailLogin",
        "openUsernameRegister",
        "openUsernameLogin"
      ]
    },
    {
      "title": "微信登录",
      "fields": [
        "openWechatOauth",
        "wechatAppId",
        "wechatAppSecret",
        "wechatServerToken",
        "wechatServerSecret",
        "openWechatPcLogin",
        "wechatRegisterBindPhone",
        "openWechatRegister",
        "wechatShareNeedLogin",
        "wechatH5MobileLogin",
        "wechatH5PasswordLogin"
      ]
    },
    {
      "title": "Facebook 登录",
      "fields": [
        "facebookLoginOn",
        "facebookClientId",
        "facebookClientSecret"
      ]
    },
    {
      "title": "Google 登录",
      "fields": [
        "googleLoginOn",
        "googleClientId",
        "googleClientSecret"
      ]
    },
    {
      "title": "Twitter 登录",
      "fields": [
        "twitterLoginOn",
        "twitterClientId",
        "twitterClientSecret"
      ]
    },
    {
      "title": "Apple 登录",
      "fields": [
        "appleLoginOn",
        "appleClientId",
        "appleTeamId",
        "appleKeyId",
        "applePrivateKey",
        "appleRedirectUri"
      ]
    },
    {
      "title": "Microsoft 登录",
      "fields": [
        "microsoftLoginOn",
        "microsoftClientId",
        "microsoftClientSecret",
        "microsoftTenantId"
      ]
    },
    {
      "title": "TikTok 登录",
      "fields": [
        "tiktokLoginOn",
        "tiktokClientKey",
        "tiktokClientSecret"
      ]
    },
    {
      "title": "Amazon 登录",
      "fields": [
        "amazonLoginOn",
        "amazonClientId",
        "amazonClientSecret"
      ]
    },
    {
      "title": "PayPal 登录",
      "fields": [
        "paypalLoginOn",
        "paypalLoginClientId",
        "paypalLoginClientSecret",
        "paypalLoginSandbox"
      ]
    },
    {
      "title": "Instagram 登录",
      "fields": [
        "instagramLoginOn",
        "instagramClientId",
        "instagramClientSecret"
      ]
    }
  ],
  "posOrderSetting": [
    {
      "title": "收银设置",
      "fields": [
        "autoEraseZero",
        "autoDeductionPoints",
        "defaultCollectionMethod"
      ]
    },
    {
      "title": "打印设置",
      "fields": [
        "autoPrintOnlineOrder",
        "autoPrintOfflineOrder"
      ]
    },
    {
      "title": "商品设置",
      "fields": [
        "posProductSource",
        "autoAddCartAfterScan",
        "shopCommonRemarks"
      ]
    }
  ],
  "storeAmapSetting": [
    {
      "title": "地图服务商",
      "fields": [
        "mapProvider",
        "field"
      ]
    }
  ],
  "personalizedManage": [
    {
      "title": "猜你喜欢",
      "fields": [
        "guestLikeGoodsName",
        "isGuestLikeGoods"
      ]
    },
    {
      "title": "会员头像",
      "fields": ["defaultAvatar"]
    },
    {
      "title": "店铺搜索",
      "fields": [
        "searchSelfStore",
        "indexSearchShop"
      ]
    }
  ],
  "afterSalesTemplateManage": [
    {
      "title": "售后模板",
      "fields": [
        "showTemplateContent",
        "templateContent"
      ]
    }
  ],
};
