import { useState, type ReactNode } from 'react';
import { Button, Modal, Tabs, Toast } from '@douyinfe/semi-ui';
import AutoConfigPage, {
  type ConfigControlType,
  type ConfigFieldRule,
  type ConfigRendererContext,
} from './AutoConfigPage';
import PaymentOrderList from '../components/PaymentOrderList';
import CertFileUpload from '../components/CertFileUpload';
import SecretInput from '../components/SecretInput';
import { Select } from '@douyinfe/semi-ui';
import { apiPost } from '../api';
import { useI18n } from '../i18n';
import { useSearchTab } from '../search/navigation';
import { confirmAction } from '../framework/confirm';

interface ListOption {
  name?: string;
  label?: string;
  value?: string | number;
}

interface PaymentTabDef {
  key: string;
  label: string;
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  controls?: Record<string, ConfigControlType>;
  options?: Record<string, Array<{ label: string; value: string | number; color?: string }>>;
  rules?: Record<string, ConfigFieldRule>;
  fieldHelp?: Record<string, string>;
  hiddenFields?: string[];
  defaults?: Record<string, unknown>;
  renderers?: Record<string, (context: ConfigRendererContext) => ReactNode>;
  notice?: string;
}

const paymentOrderOptions = [
  { label: '微信支付', value: 'wechat' },
  { label: '支付宝', value: 'alipay' },
  { label: '汇付-微信支付', value: 'huifuWechat' },
  { label: '汇付-支付宝', value: 'huifuAlipay' },
  { label: '拉卡拉-微信支付', value: 'lakalaWechat' },
  { label: '拉卡拉-支付宝', value: 'lakalaAlipay' },
  { label: '易支付-支付宝', value: 'epayAlipay' },
  { label: '易支付-微信支付', value: 'epayWechat' },
  { label: '易支付-QQ钱包', value: 'epayQq' },
  { label: '码支付-支付宝', value: 'codepayAlipay' },
  { label: '码支付-微信支付', value: 'codepayWechat' },
  { label: '码支付-QQ钱包', value: 'codepayQq' },
  { label: '支付宝当面付', value: 'alipayF2f' },
  { label: 'PayPal', value: 'paypal' },
  { label: 'Apple Pay', value: 'applepay' },
  // FIX3-A：八组补座位后同步补排序选项（值与后端 available_payments 一致）。
  { label: 'Stripe', value: 'stripe' },
  { label: 'Xendit', value: 'xendit' },
  { label: 'Antom', value: 'antom' },
  { label: 'YaBand-微信支付', value: 'yabanpayWechat' },
  { label: 'YaBand-支付宝', value: 'yabanpayAlipay' },
  { label: '云支付-微信支付', value: 'yunpayWechat' },
  { label: '云支付-支付宝', value: 'yunpayAlipay' },
];

const networkOptions = [
  { label: '银联', value: 'chinaUnionPay' },
  { label: 'Visa', value: 'visa' },
  { label: 'MasterCard', value: 'masterCard' },
  { label: 'American Express', value: 'amex' },
  { label: 'JCB', value: 'jcb' },
  { label: 'Discover', value: 'discover' },
];

const providerOptions = [
  { label: '通用自解密(generic)', value: 'generic' },
  { label: 'Adyen(adyen)', value: 'adyen' },
  { label: '银联商务(ums)', value: 'ums' },
];

const umsSignTypeOptions = [
  { label: 'SHA256', value: 'SHA256' },
  { label: 'SM3', value: 'SM3' },
];

const supportRadio = (onLabel: string, offLabel: string) => [
  { label: onLabel, value: 1 },
  { label: offLabel, value: 0 },
];

function PaymentOrderField({ value, update }: ConfigRendererContext) {
  const { t } = useI18n();
  return (
    <PaymentOrderList
      value={String(value ?? '')}
      options={paymentOrderOptions.map((item) => ({ ...item, label: t(item.label) }))}
      onChange={(next) => update('paymentOrder', next)}
    />
  );
}

const paymentOrderRenderer = (context: ConfigRendererContext) => <PaymentOrderField {...context} />;

interface CertUploadFieldProps extends ConfigRendererContext {
  field: string;
  uploadType: number;
  fileHint: string;
}

function CertUploadField({ field, uploadType, fileHint, value, update }: CertUploadFieldProps) {
  const { t } = useI18n();
  return (
    <CertFileUpload
      value={value}
      uploadType={uploadType}
      fileHint={t(fileHint)}
      onChange={(next) => update(field, next)}
    />
  );
}

const certUploadRenderer = (field: string, uploadType: number, fileHint: string) =>
  (context: ConfigRendererContext) => (
    <CertUploadField
      field={field}
      uploadType={uploadType}
      fileHint={fileHint}
      value={context.value}
      values={context.values}
      update={context.update}
    />
  );

const secretRenderer = (field: string) =>
  ({ value, update }: ConfigRendererContext) => (
    <SecretInput value={String(value ?? '')} onChange={(next) => update(field, next)} />
  );

interface ListSelectFieldProps extends ConfigRendererContext {
  field: string;
  listKey: string;
  fallback: ListOption[];
}

function ListSelectField({ field, listKey, fallback, value, values, update }: ListSelectFieldProps) {
  const { t } = useI18n();
  const raw = values[listKey];
  const useBackendList = Array.isArray(raw) && raw.length > 0;
  const list = useBackendList ? (raw as ListOption[]) : fallback;
  const optionList = list
    .map((item) => {
      const name = String(item.name ?? item.label ?? '');
      return {
        label: useBackendList ? name : t(name),
        value: item.value as string | number,
      };
    })
    .filter((item) => item.value !== undefined);
  return (
    <Select
      style={{ width: 450 }}
      value={(value as string | number) ?? ''}
      optionList={optionList}
      onChange={(next) => update(field, next)}
    />
  );
}

const listSelectRenderer = (field: string, listKey: string, fallback: ListOption[]) =>
  (context: ConfigRendererContext) => (
    <ListSelectField
      field={field}
      listKey={listKey}
      fallback={fallback}
      value={context.value}
      values={context.values}
      update={context.update}
    />
  );

function PlatformCertificateButton({ value, update }: ConfigRendererContext) {
  const { t } = useI18n();
  return (
    <Button
      type="warning"
      theme="solid"
      onClick={async () => {
        try {
          await apiPost('/setting/config/createPlatformCertificate', {});
          update('wechatPayPlatformCertificate', 1);
          Toast.success({ content: t('操作成功') });
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
        }
      }}
    >
      {Number(value) === 1 ? t('更新证书') : t('生成证书')}
    </Button>
  );
}

const platformCertRenderer = (context: ConfigRendererContext) => <PlatformCertificateButton {...context} />;

const baseTab: PaymentTabDef = {
  key: 'base',
  label: '基础设置',
  title: '基础设置',
  getApi: '/setting/config/basicPaySettings',
  saveApi: '/setting/config/saveBasicPay',
  sections: [
    { title: '基础支付设置', fields: ['useSurplus', 'usePoints', 'useCoupon', 'useCredit'] },
    { title: '支付顺序', fields: ['paymentOrder'] },
  ],
  labels: {
    useSurplus: '余额支付',
    usePoints: '积分抵扣',
    useCoupon: '优惠券',
    useCredit: '账期支付',
    paymentOrder: '支付顺序',
  },
  controls: {
    useSurplus: 'options',
    usePoints: 'options',
    useCoupon: 'options',
    useCredit: 'options',
  },
  options: {
    useSurplus: supportRadio('支持', '不支持'),
    usePoints: supportRadio('支持', '不支持'),
    useCoupon: supportRadio('支持', '不支持'),
    useCredit: supportRadio('支持', '不支持'),
  },
  fieldHelp: {
    useSurplus: '订单结算页面是否支持余额支付功能，不支持则不显示',
    usePoints: '订单结算页面是否支持积分抵扣功能，不支持则不显示',
    useCoupon: '订单结算页面是否支持优惠券功能，不支持则不显示',
    useCredit:
      '若要开启此功能，需要先开启实名认证；在用户端的订单结算页面，对已开通账期支付功能的用户，显示可使用账期支付功能',
    paymentOrder: '前端展示的支付顺序，拖拽排序后点击提交按钮保存',
  },
  renderers: { paymentOrder: paymentOrderRenderer },
};

const wechatTab: PaymentTabDef = {
  key: 'wechat',
  label: '微信支付',
  title: '微信支付',
  getApi: '/setting/config/wechatPaySettings',
  saveApi: '/setting/config/saveWechatPay',
  sections: [
    {
      title: '微信支付设置',
      fields: [
        'useWechat',
        'wechatMchidType',
        'wechatPayMchid',
        'wechatPaySubMchid',
        'wechatPayKey',
        'wechatPayV2Key',
        'wechatPayCheckType',
        'wechatPaySerialNo',
        'wechatPayCertificate',
        'wechatPayPrivateKey',
        'wechatPayPlatformCertificate',
        'wechatPayPublicKeyId',
        'wechatPayPublicKey',
      ],
    },
    { title: '微信小程序支付', fields: ['wechatMiniProgramAppId', 'wechatMiniProgramSecret'] },
    { title: '微信APP支付', fields: ['wechatPayAppId', 'wechatPayAppSecret'] },
  ],
  labels: {
    useWechat: '是否开启',
    wechatMchidType: '微信商户类型',
    wechatPayMchid: '微信商户号',
    wechatPaySubMchid: '微信子商户号',
    wechatPayKey: '商户APIv3密钥',
    wechatPayV2Key: '商户APIV2密钥',
    wechatPayCheckType: '验证微信支付方式',
    wechatPaySerialNo: '商户证书序列号',
    wechatPayCertificate: '商户API证书',
    wechatPayPrivateKey: '商户API证书密钥',
    wechatPayPlatformCertificate: '平台证书',
    wechatPayPublicKeyId: '微信支付公钥ID',
    wechatPayPublicKey: '微信支付公钥文件',
    wechatMiniProgramAppId: '微信小程序AppID',
    wechatMiniProgramSecret: '微信小程序AppSecret',
    wechatPayAppId: '应用APP ID',
    wechatPayAppSecret: '应用APP SECRET',
  },
  controls: {
    useWechat: 'options',
    wechatMchidType: 'options',
    wechatPayCheckType: 'options',
  },
  options: {
    useWechat: supportRadio('开启', '关闭'),
    wechatMchidType: [
      { label: '普通商户模式', value: 1 },
      { label: '服务商模式', value: 2 },
    ],
    wechatPayCheckType: [
      { label: '平台证书', value: 1 },
      { label: '微信支付公钥', value: 2 },
    ],
  },
  rules: {
    wechatMchidType: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPayMchid: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPaySubMchid: {
      visibleWhen: { all: [{ field: 'useWechat', equals: 1 }, { field: 'wechatMchidType', equals: 2 }] },
    },
    wechatPayKey: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPayV2Key: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPayCheckType: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPaySerialNo: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPayCertificate: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPayPrivateKey: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPayPlatformCertificate: {
      visibleWhen: { all: [{ field: 'useWechat', equals: 1 }, { field: 'wechatPayCheckType', equals: 1 }] },
    },
    wechatPayPublicKeyId: {
      visibleWhen: { all: [{ field: 'useWechat', equals: 1 }, { field: 'wechatPayCheckType', equals: 2 }] },
    },
    wechatPayPublicKey: {
      visibleWhen: { all: [{ field: 'useWechat', equals: 1 }, { field: 'wechatPayCheckType', equals: 2 }] },
    },
    wechatMiniProgramAppId: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatMiniProgramSecret: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPayAppId: { visibleWhen: { field: 'useWechat', equals: 1 } },
    wechatPayAppSecret: { visibleWhen: { field: 'useWechat', equals: 1 } },
  },
  fieldHelp: {
    useWechat: '是否开启微信支付，如关闭则不显示微信支付选项',
    wechatPaySubMchid: '请填写由服务商提供的子商户号',
    wechatPayKey: '请使用APIv3密钥，编辑完成后，点击下方提交按钮确认修改，请确保填写正确的商户APIv3密钥',
    wechatPayV2Key: '请使用APIv2密钥，编辑完成后，点击下方提交按钮确认修改，请确保填写正确的商户APIV2密钥',
    wechatPaySerialNo: '请使用API证书序列号',
    wechatPayCertificate:
      '调用微信商户接口时需要用到的API证书，文件名称一般为apiclient_cert.pem，具体操作请参考教程',
    wechatPayPrivateKey:
      '调用微信商户接口时需要用到的API证书密钥，文件名称一般为apiclient_key.pem，具体操作请参考教程',
    wechatPayPlatformCertificate:
      '调用微信商户接口时需要用到的平台证书，上传API证书后需要更新平台证书，具体操作请参考教程',
    wechatPayPublicKeyId: '请使用微信支付公钥ID',
    wechatPayPublicKey:
      '调用微信商户接口时需要用到的公钥证书，文件名称一般为public.pem，具体操作请参考教程',
    wechatMiniProgramAppId: '微信小程序公众平台->设置->开发设置中获取，开通小程序必填',
    wechatMiniProgramSecret:
      '微信小程序公众平台->设置->开发设置中获取，开通小程序必填；编辑完成后，点击下方提交按钮确认修改，请确保填写正确的微信小程序AppSecret',
    wechatPayAppId: '需开通微信开发者平台，创建APP应用（未开通本系统APP商城可忽略）',
    wechatPayAppSecret:
      '需通微信开发者平台获取（未开通本系统APP商城可忽略）；编辑完成后，点击下方提交按钮确认修改，请确保填写正确的应用APP SECRET',
  },
  defaults: {
    wechatPayCertificate: 0,
    wechatPayPrivateKey: 0,
    wechatPayPlatformCertificate: 0,
    wechatPayPublicKey: 0,
  },
  renderers: {
    wechatPayCertificate: certUploadRenderer('wechatPayCertificate', 1, 'apiclient_cert.pem'),
    wechatPayPrivateKey: certUploadRenderer('wechatPayPrivateKey', 2, 'apiclient_key.pem'),
    wechatPayPlatformCertificate: platformCertRenderer,
    wechatPayPublicKey: certUploadRenderer('wechatPayPublicKey', 3, '微信支付公钥文件（如：pub_key.pem）'),
  },
};

const alipayTab: PaymentTabDef = {
  key: 'alipay',
  label: '支付宝',
  title: '支付宝',
  getApi: '/setting/config/aliPaySettings',
  saveApi: '/setting/config/saveAliPay',
  sections: [
    {
      title: '支付宝设置',
      fields: ['useAlipay', 'alipayRsaPrivateKey', 'alipayRsaPublicKey', 'alipayAppAuthToken'],
    },
    { title: '网页应用支付', fields: ['alipayAppid'] },
    { title: '移动应用支付', fields: ['alipayMobileAppid'] },
    {
      title: '资金分账',
      fields: [
        'alipayProfitSharingEnabled',
        'alipayProfitSharingMaxRatio',
        'alipayProfitSharingNotifyUrl',
        'alipayProfitSharingPlatformId',
        'alipayProfitSharingRuleOrigin',
      ],
    },
  ],
  labels: {
    useAlipay: '是否开启',
    alipayRsaPrivateKey: '应用私钥',
    alipayRsaPublicKey: '支付宝公钥',
    alipayAppid: '支付APPID',
    alipayMobileAppid: '支付APPID',
    alipayAppAuthToken: '应用授权令牌',
    alipayProfitSharingEnabled: '分账',
    alipayProfitSharingMaxRatio: '最大分账比例',
    alipayProfitSharingNotifyUrl: '分账通知地址',
    alipayProfitSharingPlatformId: '分账平台 ID',
    alipayProfitSharingRuleOrigin: '分账规则来源',
  },
  controls: { useAlipay: 'options' },
  options: { useAlipay: supportRadio('开启', '关闭') },
  rules: {
    alipayRsaPrivateKey: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayRsaPublicKey: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayAppid: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayMobileAppid: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayAppAuthToken: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayProfitSharingEnabled: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayProfitSharingMaxRatio: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayProfitSharingNotifyUrl: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayProfitSharingPlatformId: { visibleWhen: { field: 'useAlipay', equals: 1 } },
    alipayProfitSharingRuleOrigin: { visibleWhen: { field: 'useAlipay', equals: 1 } },
  },
  fieldHelp: {
    useAlipay: '是否开启支付宝支付，如关闭则不显示支付宝支付选项',
    alipayRsaPrivateKey: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的应用私钥',
    alipayRsaPublicKey: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的支付宝公钥',
  },
};

const offlineTab: PaymentTabDef = {
  key: 'offline',
  label: '线下支付',
  title: '线下支付',
  getApi: '/setting/config/offlinePaySettings',
  saveApi: '/setting/config/saveOfflinePay',
  sections: [
    { title: '线下支付设置', fields: ['useOffline'] },
    {
      title: '汇款方式',
      fields: [
        'thirdPartyPaymentTransferEnable',
        'offlinePayBankEnable',
        'offlinePayCompanyEnable',
        'otherPaymentRemittanceEnable',
      ],
    },
    {
      title: '汇款说明',
      fields: [
        'thirdPartyPaymentTransfer',
        'offlinePayBank',
        'offlinePayCompany',
        'otherPaymentRemittance',
      ],
    },
  ],
  // 汇款方式 paymentMethods 在旧版由复选框合成；此处由 4 个 Enable 开关直接表达，行为一致
  labels: {
    useOffline: '是否开启',
    thirdPartyPaymentTransferEnable: '第三方支付转账',
    offlinePayBankEnable: '银行汇款',
    offlinePayCompanyEnable: '企业汇款',
    otherPaymentRemittanceEnable: '其他汇款方式',
    thirdPartyPaymentTransfer: '第三方支付转账说明',
    offlinePayBank: '银行汇款说明',
    offlinePayCompany: '企业汇款说明',
    otherPaymentRemittance: '其他汇款方式说明',
  },
  controls: {
    thirdPartyPaymentTransfer: 'richtext',
    offlinePayBank: 'richtext',
    offlinePayCompany: 'richtext',
    otherPaymentRemittance: 'richtext',
  },
  rules: {
    thirdPartyPaymentTransferEnable: { visibleWhen: { field: 'useOffline', equals: 1 } },
    offlinePayBankEnable: { visibleWhen: { field: 'useOffline', equals: 1 } },
    offlinePayCompanyEnable: { visibleWhen: { field: 'useOffline', equals: 1 } },
    otherPaymentRemittanceEnable: { visibleWhen: { field: 'useOffline', equals: 1 } },
    thirdPartyPaymentTransfer: {
      visibleWhen: {
        all: [{ field: 'useOffline', equals: 1 }, { field: 'thirdPartyPaymentTransferEnable', equals: 1 }],
      },
    },
    offlinePayBank: {
      visibleWhen: {
        all: [{ field: 'useOffline', equals: 1 }, { field: 'offlinePayBankEnable', equals: 1 }],
      },
    },
    offlinePayCompany: {
      visibleWhen: {
        all: [{ field: 'useOffline', equals: 1 }, { field: 'offlinePayCompanyEnable', equals: 1 }],
      },
    },
    otherPaymentRemittance: {
      visibleWhen: {
        all: [{ field: 'useOffline', equals: 1 }, { field: 'otherPaymentRemittanceEnable', equals: 1 }],
      },
    },
  },
  fieldHelp: {
    useOffline: '是否开启线下支付，如关闭则不显示线下支付选项',
    thirdPartyPaymentTransferEnable: '选择可用的汇款方式，至少选择一种',
  },
  defaults: {
    thirdPartyPaymentTransferEnable: 0,
    offlinePayBankEnable: 0,
    offlinePayCompanyEnable: 0,
    otherPaymentRemittanceEnable: 0,
  },
};

const applePayTab: PaymentTabDef = {
  key: 'applepay',
  label: 'Apple Pay',
  title: 'Apple Pay',
  getApi: '/setting/config/applePaySettings',
  saveApi: '/setting/config/saveApplePay',
  sections: [
    {
      title: '基础参数',
      fields: [
        'applePayMerchantId',
        'applePayDisplayName',
        'applePayCountryCode',
        'applePayCurrency',
        'applePaySupportedNetworks',
      ],
    },
    {
      title: '证书配置',
      fields: [
        'applePayMerchantIdentityCert',
        'applePayMerchantIdentityKey',
        'applePayProcessingPrivateKey',
      ],
    },
    {
      title: '收单通道',
      fields: [
        'applePayAcquirerProvider',
        'applePayUmsSignType',
        'applePayAcquirerGateway',
        'applePayAcquirerMerchantNo',
        'applePayAcquirerKey',
      ],
    },
  ],
  labels: {
    useApplePay: '是否开启',
    applePayMerchantId: '商户标识 Merchant ID',
    applePayDisplayName: '商户展示名',
    applePayCountryCode: '国家/地区',
    applePayCurrency: '货币',
    applePaySupportedNetworks: '支持卡组织',
    applePayMerchantIdentityCert: '商户身份证书',
    applePayMerchantIdentityKey: '商户身份证书私钥',
    applePayProcessingPrivateKey: '支付处理证书私钥',
    applePayAcquirerProvider: '收单机构',
    applePayUmsSignType: '银联签名类型',
    applePayAcquirerGateway: '收单网关地址',
    applePayAcquirerMerchantNo: '收单商户号',
    applePayAcquirerKey: '收单密钥',
  },
  hiddenFields: ['applePayCountryList', 'applePayCountryListStr', 'applePayCurrencyList', 'applePayCurrencyListStr'],
  controls: {
    useApplePay: 'options',
    applePayAcquirerProvider: 'select',
    applePayUmsSignType: 'select',
    applePaySupportedNetworks: 'multi',
  },
  options: {
    useApplePay: supportRadio('开启', '关闭'),
    applePayAcquirerProvider: providerOptions,
    applePayUmsSignType: umsSignTypeOptions,
    applePaySupportedNetworks: networkOptions,
  },
  rules: {
    applePayMerchantId: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayDisplayName: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayCountryCode: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayCurrency: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePaySupportedNetworks: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayMerchantIdentityCert: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayMerchantIdentityKey: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayProcessingPrivateKey: {
      visibleWhen: {
        all: [{ field: 'useApplePay', equals: 1 }, { field: 'applePayAcquirerProvider', equals: 'generic' }],
      },
    },
    applePayAcquirerProvider: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayUmsSignType: {
      visibleWhen: {
        all: [{ field: 'useApplePay', equals: 1 }, { field: 'applePayAcquirerProvider', equals: 'ums' }],
      },
    },
    applePayAcquirerGateway: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayAcquirerMerchantNo: { visibleWhen: { field: 'useApplePay', equals: 1 } },
    applePayAcquirerKey: { visibleWhen: { field: 'useApplePay', equals: 1 } },
  },
  fieldHelp: {
    useApplePay: '是否开启Apple Pay支付，如关闭则不显示Apple Pay支付选项',
    applePayMerchantId: 'Apple开发者后台创建的Merchant ID，形如 merchant.com.yourshop',
    applePayDisplayName: '展示在Apple Pay支付面板中的商户名称',
    applePayCountryCode: '收单商户注册地国家码（ISO 3166 两位码），影响支付面板合规展示',
    applePayCurrency:
      '结算币种（ISO 4217 三位码），须与收单通道商户号支持币种一致。请保持和商城默认货币一致，否则会导致下单和结账货币不一致',
    applePaySupportedNetworks: '用户钱包中仅这些卡组织的卡可用于支付；境内收单请勾选银联',
    applePayMerchantIdentityCert: '与Apple服务器建立商户校验会话所需证书（Merchant Identity Certificate）',
    applePayMerchantIdentityKey: '商户身份证书对应私钥',
    applePayProcessingPrivateKey:
      '用于解密Apple Pay支付Token的私钥（Payment Processing Certificate 私钥）；当前收单机构由对方解密支付凭据时，无需上传支付处理证书私钥',
    applePayAcquirerProvider:
      '收单机构：通用自解密由我方解密卡凭据（需支付处理证书）；Adyen/银联商务由对方解密（无需支付处理证书）',
    applePayUmsSignType: '银联商务报文签名算法，默认 SHA256，可选 SM3（需与收单商户开通的算法一致）',
    applePayAcquirerGateway: '收单机构提供的支付网关地址（测试/生产不同）',
    applePayAcquirerMerchantNo: '收单机构分配的商户号。未修改时请勿清空，原样提交即可（后端识别掩码后跳过更新）',
    applePayAcquirerKey: '收单机构分配的API密钥，编辑完成后点击下方提交按钮确认修改',
  },
  defaults: {
    applePayMerchantIdentityCert: 0,
    applePayMerchantIdentityKey: 0,
    applePayProcessingPrivateKey: 0,
  },
  renderers: {
    applePayCountryCode: listSelectRenderer('applePayCountryCode', 'applePayCountryList', [
      { name: '中国', value: 'CN' },
    ]),
    applePayCurrency: listSelectRenderer('applePayCurrency', 'applePayCurrencyList', [
      { name: '人民币', value: 'CNY' },
    ]),
    applePayMerchantIdentityCert: certUploadRenderer(
      'applePayMerchantIdentityCert',
      4,
      'apple_pay_merchant_id.pem',
    ),
    applePayMerchantIdentityKey: certUploadRenderer(
      'applePayMerchantIdentityKey',
      5,
      'apple_pay_merchant_id_key.pem',
    ),
    applePayProcessingPrivateKey: certUploadRenderer(
      'applePayProcessingPrivateKey',
      6,
      'apple_pay_payment_processing_key.pem',
    ),
    applePayAcquirerMerchantNo: secretRenderer('applePayAcquirerMerchantNo'),
  },
  notice:
    '配置前请了解以下几点：1. 展示范围：Apple Pay 只会在 iPhone、Mac 的 Safari 浏览器且设备已开通 Apple Pay 时，才在收银台出现；微信内、小程序、安卓、Chrome 等环境会自动隐藏，属正常现象，无需处理。2. 参数来源：下方的商户信息、证书与收单参数均需从 Apple 开发者后台和收单机构处获取；证书和密钥涉及资金安全，请妥善保管、切勿外泄。3. 上线前提：保存并开启后，还需在 Apple 开发者后台完成各前台域名验证，并将验证文件部署到对应域名的 /.well-known/ 目录，否则用户端将无法唤起 Apple Pay。',
};

const payPalTab: PaymentTabDef = {
  key: 'payPal',
  label: 'PayPal',
  title: 'PayPal',
  getApi: '/setting/config/payPalSettings',
  saveApi: '/setting/config/savePayPal',
  sections: [
    { title: 'PayPal支付设置', fields: ['usePaypal', 'paypalCurrency', 'paypalClientId', 'paypalSecret'] },
  ],
  labels: {
    usePaypal: '是否开启',
    paypalCurrency: '货币',
    paypalClientId: 'Client ID',
    paypalSecret: 'Secret',
  },
  // 系统派生字段：币种选项列表，仅供 paypalCurrency 的 listSelectRenderer 取选项，
  // EP35 GET 返回、EP36 保存组不收（只读），保持 hidden 属预期（FIX3-D 标注）
  hiddenFields: ['paypalCurrencyList', 'paypalCurrencyListStr'],
  controls: { usePaypal: 'options' },
  options: { usePaypal: supportRadio('开启', '关闭') },
  rules: {
    paypalCurrency: { visibleWhen: { field: 'usePaypal', equals: 1 } },
    paypalClientId: { visibleWhen: { field: 'usePaypal', equals: 1 } },
    paypalSecret: { visibleWhen: { field: 'usePaypal', equals: 1 } },
  },
  fieldHelp: {
    usePaypal: '是否开启PayPal支付，如关闭则不显示PayPal支付选项',
    paypalCurrency:
      '如果选择了默认国家，则会员在选择地址时默认会显示该国家下的省份或地区，不再显示国家选择（修改设置对已经添加的会员地址不生效）。请保持和商城默认货币一致，否则会导致下单和结账货币不一致',
    paypalSecret: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的Secret',
  },
  renderers: {
    paypalCurrency: listSelectRenderer('paypalCurrency', 'paypalCurrencyList', [
      { name: '不选择', value: 0 },
    ]),
  },
};

/**
 * 汇付延迟入账开关（FIX2-C 硬守卫前端面）：开启前弹冻结警告确认——
 * 开启后店铺订单资金被延时冻结，须靠延时分账确认放出；确认通道
 * （确认接口路径 + 可确认金额查询）未联调接通前不得开启，后端保存
 * 亦会拒绝（huifuDelayConfirmPath 为空时 saveHuifu 返回业务错误）。
 */
function HuifuDelayField({ value, update }: ConfigRendererContext) {
  const { t } = useI18n();
  const enabled = Number(value) === 1;
  const turnOn = () =>
    confirmAction({
      title: t('开启延迟入账将冻结店铺资金'),
      content: t(
        '开启后，符合条件的店铺订单资金会被汇付延时冻结，只能通过延时分账确认放出。若确认通道（确认接口路径与可确认金额查询）尚未联调接通，冻结资金将无法放出。未完成联调请勿开启；后端在确认接口路径未配置时也会拒绝保存。确认已完成联调并要开启吗？',
      ),
      okText: t('已联调，开启'),
      cancelText: t('取消'),
      onOk: () => update('huifuDelayAcctEnabled', 1),
    });
  return (
    <span>
      <Button
        size="small"
        type={enabled ? 'primary' : 'tertiary'}
        onClick={() => (enabled ? undefined : turnOn())}
      >
        {t('开启')}
      </Button>{' '}
      <Button
        size="small"
        type={!enabled ? 'primary' : 'tertiary'}
        onClick={() => update('huifuDelayAcctEnabled', 0)}
      >
        {t('关闭')}
      </Button>
    </span>
  );
}

const huifuTab: PaymentTabDef = {
  key: 'huifu',
  label: '汇付天下',
  title: '汇付天下',
  getApi: '/setting/config/huifuSettings',
  saveApi: '/setting/config/saveHuifu',
  sections: [
    {
      title: '汇付天下支付设置',
      fields: [
        'useHuifu',
        'huifuSysId',
        'huifuProductId',
        'huifuMerchantId',
        'huifuRsaPrivateKey',
        'huifuPublicKey',
        'huifuGateway',
        'huifuHostingProjectId',
      ],
    },
    {
      title: '资金分账',
      fields: [
        'huifuDelayAcctEnabled',
        'huifuDelayConfirmPath',
        'huifuProfitSharingEnabled',
        'huifuProfitSharingMaxRatio',
        'huifuProfitSharingNotifyUrl',
        'huifuProfitSharingRuleOrigin',
      ],
    },
  ],
  labels: {
    useHuifu: '是否开启',
    huifuSysId: '系统号',
    huifuProductId: '产品号',
    huifuMerchantId: '商户号',
    huifuRsaPrivateKey: '商户RSA私钥',
    huifuPublicKey: '汇付公钥',
    huifuGateway: '网关地址',
    huifuHostingProjectId: '托管项目号',
    huifuDelayAcctEnabled: '延迟入账',
    huifuDelayConfirmPath: '延时分账确认接口路径',
    huifuProfitSharingEnabled: '分账',
    huifuProfitSharingMaxRatio: '最大分账比例',
    huifuProfitSharingNotifyUrl: '分账通知地址',
    huifuProfitSharingRuleOrigin: '分账规则来源',
  },
  controls: { useHuifu: 'options' },
  options: { useHuifu: supportRadio('开启', '关闭') },
  rules: {
    huifuSysId: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuProductId: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuMerchantId: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuRsaPrivateKey: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuPublicKey: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuGateway: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuHostingProjectId: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuDelayAcctEnabled: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuDelayConfirmPath: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuProfitSharingEnabled: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuProfitSharingMaxRatio: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuProfitSharingNotifyUrl: { visibleWhen: { field: 'useHuifu', equals: 1 } },
    huifuProfitSharingRuleOrigin: { visibleWhen: { field: 'useHuifu', equals: 1 } },
  },
  fieldHelp: {
    useHuifu: '开启后，用户在支付页可使用「微信支付」「支付宝支付」；关闭则不展示这两个选项',
    huifuSysId: '登录汇付商户控台（dashboard.huifu.com）→开发设置→开发者信息中获取',
    huifuProductId: '登录汇付商户控台→开发设置→开发者信息中获取，产品号对同一商户固定',
    huifuMerchantId: '商户进件成功后由汇付分配，在汇付商户控台→商户管理→商户信息查询中获取',
    huifuRsaPrivateKey:
      '在汇付商户控台→开发设置→密钥管理中自助生成并下载（私钥仅首次生成时可下载，请妥善保管、不要外泄）。如无需更换，保持原样直接提交即可',
    huifuPublicKey:
      '在汇付商户控台→开发设置→密钥管理中获取的「汇付公钥」，用于校验汇付返回结果。如无需更换，保持原样直接提交即可',
    huifuGateway: '汇付接口地址，正式环境为 https://api.huifu.com；测试环境地址不同，请以汇付对接文档为准',
    huifuHostingProjectId: 'PC 端收银台使用的托管项目号，在汇付商户控台中获取；不使用 PC 收银台时可留空',
    huifuDelayAcctEnabled:
      '开启后店铺订单资金被延时冻结、靠分账确认放出；确认通道未联调接通前切勿开启（后端在确认接口路径未配置时会拒绝开启）',
    huifuDelayConfirmPath:
      '延时分账确认接口路径，联调后按汇付对接文档填写；为空表示确认通道未接通，此时延迟入账无法开启、已开启的订单也不会带延时标记',
  },
  renderers: { huifuDelayAcctEnabled: (ctx) => <HuifuDelayField {...ctx} /> },
  notice:
    '汇付斗拱是汇付天下旗下的聚合支付品牌，一次接入即可同时支持微信、支付宝收款。开启后，支付页面将展示「微信支付」「支付宝支付」两个选项，用户付款体验与原生一致、对汇付渠道无感知。以下参数需先在汇付开通商户后获取，密钥相关请妥善保管、切勿外泄。',
};

const lakalaTab: PaymentTabDef = {
  key: 'lakala',
  label: '拉卡拉支付',
  title: '拉卡拉支付',
  getApi: '/setting/config/lakalaSettings',
  saveApi: '/setting/config/saveLakala',
  sections: [
    { title: '拉卡拉支付设置', fields: ['useLakala'] },
    {
      title: '基础参数',
      fields: [
        'lakalaAppId',
        'lakalaMerchantNo',
        'lakalaTermNo',
        'lakalaSerialNo',
        'lakalaGatewayUrl',
        'lakalaSandbox',
      ],
    },
    { title: '密钥与证书', fields: ['lakalaMerchantPrivateKey', 'lakalaPlatformCert', 'lakalaSm4Key'] },
    { title: '微信支付参数', fields: ['lakalaWxSubAppid', 'lakalaWxMiniAppid'] },
  ],
  labels: {
    useLakala: '是否开启',
    lakalaAppId: '开放平台 AppId',
    lakalaMerchantNo: '商户号',
    lakalaTermNo: '终端号',
    lakalaSerialNo: '证书序列号',
    lakalaGatewayUrl: '网关地址',
    lakalaSandbox: '环境',
    lakalaMerchantPrivateKey: '商户私钥',
    lakalaPlatformCert: '平台证书',
    lakalaSm4Key: 'SM4 密钥',
    lakalaWxSubAppid: '微信子 AppId',
    lakalaWxMiniAppid: '微信小程序 AppId',
  },
  controls: { useLakala: 'options', lakalaSandbox: 'options' },
  options: {
    useLakala: supportRadio('开启', '关闭'),
    lakalaSandbox: [
      { label: '生产环境', value: 0 },
      { label: '沙箱环境', value: 1 },
    ],
  },
  rules: {
    lakalaAppId: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaMerchantNo: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaTermNo: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaSerialNo: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaGatewayUrl: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaSandbox: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaMerchantPrivateKey: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaPlatformCert: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaSm4Key: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaWxSubAppid: { visibleWhen: { field: 'useLakala', equals: 1 } },
    lakalaWxMiniAppid: { visibleWhen: { field: 'useLakala', equals: 1 } },
  },
  fieldHelp: {
    useLakala: '开启后，用户在支付页可使用「微信」「支付宝」；关闭则不展示这两个选项',
    lakalaAppId: '登录拉卡拉开放平台（open.lakala.com）→应用管理，创建/查看应用后获取；也可由拉卡拉对接人员开通后提供',
    lakalaMerchantNo: '商户进件成功后由拉卡拉分配，在拉卡拉商户平台→商户信息中查看',
    lakalaTermNo: '与商户号一并分配，在拉卡拉商户平台→终端管理中查看',
    lakalaSerialNo: '用拉卡拉提供的密钥/证书生成工具生成商户证书后获得（也可用 OpenSSL 查看 .cer 的 serial）',
    lakalaGatewayUrl: '以拉卡拉对接文档为准；生产环境一般为 https://s2.lakala.com，沙箱地址不同请勿混用',
    lakalaSandbox: '沙箱用于联调，生产用于真实收款；上线前务必切生产，并与上方网关地址一致',
    lakalaMerchantPrivateKey:
      '用拉卡拉密钥生成工具生成（PKCS8 Base64），私钥仅本地保存、勿外泄。如无需更换，保持原样直接提交即可',
    lakalaPlatformCert:
      '在拉卡拉开放平台→应用管理中下载平台公钥证书（.cer），粘贴文件全部内容。如无需更换，保持原样直接提交即可',
    lakalaSm4Key: '开通报文对称加密后由拉卡拉提供；未开通可留空',
    lakalaWxSubAppid:
      '微信公众平台→设置与开发→开发者ID 中的 AppID（公众号内 H5/JSAPI 必填，且需在拉卡拉侧完成绑定）',
    lakalaWxMiniAppid: '微信小程序后台→设置→开发设置中的 AppID（小程序场景必填，且需在拉卡拉侧完成绑定）',
  },
  renderers: {
    lakalaPlatformCert: secretRenderer('lakalaPlatformCert'),
  },
  notice:
    '拉卡拉聚合收单，一次接入即可支持微信、支付宝收款。开启后，支付页面将展示「微信」「支付宝」两个选项。下方参数请在拉卡拉开放平台 / 商户平台获取或按说明自行生成；密钥相关请妥善保管、切勿外泄。',
};

const yeepayTab: PaymentTabDef = {
  key: 'yeepay',
  label: '易宝支付',
  title: '易宝支付',
  getApi: '/setting/config/yeepaySettings',
  saveApi: '/setting/config/saveYeepay',
  sections: [
    {
      title: '易宝支付设置',
      fields: [
        'useYeepay',
        'yeepayAppKey',
        'yeepayParentMerchantNo',
        'yeepayMerchantNo',
        'yeepayIsvPrivateKey',
        'yeepayServerRoot',
      ],
    },
  ],
  labels: {
    useYeepay: '是否开启',
    yeepayAppKey: '应用 AppKey',
    yeepayParentMerchantNo: '发起方商户号',
    yeepayMerchantNo: '收款商户号',
    yeepayIsvPrivateKey: '商户私钥',
    yeepayServerRoot: '接口地址',
  },
  controls: { useYeepay: 'options' },
  options: { useYeepay: supportRadio('开启', '关闭') },
  rules: {
    yeepayAppKey: { visibleWhen: { field: 'useYeepay', equals: 1 } },
    yeepayParentMerchantNo: { visibleWhen: { field: 'useYeepay', equals: 1 } },
    yeepayMerchantNo: { visibleWhen: { field: 'useYeepay', equals: 1 } },
    yeepayIsvPrivateKey: { visibleWhen: { field: 'useYeepay', equals: 1 } },
    yeepayServerRoot: { visibleWhen: { field: 'useYeepay', equals: 1 } },
  },
  fieldHelp: {
    useYeepay: '开启后，用户在支付页可使用「微信支付」「支付宝支付」；关闭则不展示这两个选项',
    yeepayAppKey: '登录易宝商户平台（merchant.yeepay.com）→开发者中心→应用管理中获取，形如 OPR:1000xxxxxxx',
    yeepayParentMerchantNo: '易宝分配的发起方（父）商户编号，在易宝商户平台→账户信息中获取',
    yeepayMerchantNo: '实际收款商户编号；直连商户与发起方一致时可留空，留空则默认取发起方商户号',
    yeepayIsvPrivateKey:
      '用易宝提供的密钥生成工具生成 RSA 密钥对，私钥填此处、公钥上传至易宝商户平台（私钥请妥善保管、不要外泄）。如无需更换，保持原样直接提交即可',
    yeepayServerRoot: '选填，易宝接口地址；留空使用易宝默认生产地址，联调沙箱时按易宝对接文档填写',
  },
  notice:
    '易宝支付（YeePay）聚合收单，一次接入即可同时支持微信、支付宝收款。开启后，支付页面将展示「微信支付」「支付宝支付」两个选项，用户付款体验与原生一致、对易宝渠道无感知。以下参数需先在易宝商户平台开通商户后获取，密钥相关请妥善保管、切勿外泄。',
};

const epayTab: PaymentTabDef = {
  key: 'epay',
  label: '易支付',
  title: '易支付',
  getApi: '/setting/config/epaySettings',
  saveApi: '/setting/config/saveEpay',
  sections: [
    {
      title: '易支付设置',
      fields: [
        'useEpay',
        'useEpayAlipay',
        'useEpayWechat',
        'useEpayQq',
        'epayGatewayUrl',
        'epayPid',
        'epayKey',
      ],
    },
  ],
  labels: {
    useEpay: '是否开启',
    useEpayAlipay: '支付宝子方式',
    useEpayWechat: '微信子方式',
    useEpayQq: 'QQ钱包子方式',
    epayGatewayUrl: '网关地址',
    epayPid: '商户 ID（pid）',
    epayKey: '商户密钥（key）',
  },
  controls: {
    useEpay: 'options',
    useEpayAlipay: 'options',
    useEpayWechat: 'options',
    useEpayQq: 'options',
  },
  options: {
    useEpay: supportRadio('开启', '关闭'),
    useEpayAlipay: supportRadio('开启', '关闭'),
    useEpayWechat: supportRadio('开启', '关闭'),
    useEpayQq: supportRadio('开启', '关闭'),
  },
  rules: {
    useEpayAlipay: { visibleWhen: { field: 'useEpay', equals: 1 } },
    useEpayWechat: { visibleWhen: { field: 'useEpay', equals: 1 } },
    useEpayQq: { visibleWhen: { field: 'useEpay', equals: 1 } },
    epayGatewayUrl: { visibleWhen: { field: 'useEpay', equals: 1 } },
    epayPid: { visibleWhen: { field: 'useEpay', equals: 1 } },
    epayKey: { visibleWhen: { field: 'useEpay', equals: 1 } },
  },
  fieldHelp: {
    epayGatewayUrl: '易支付网关域名，填到域名即可（如 https://pay.example.com），程序自动拼接 /mapi.php、/api.php；兼容彩虹易支付 V1 协议的任意网关',
    epayPid: '在易支付网关商户后台获取的商户 ID（pid）',
    epayKey: '易支付商户密钥（key），仅用于 MD5 签名，请妥善保管、切勿外泄；如无需更换，保持原样直接提交即可',
  },
  notice:
    '易支付（彩虹易支付 V1 协议）聚合通道：一个网关可同时出支付宝、微信、QQ钱包三个子方式，收银台按子方式开关展示。下单走网关 mapi.php（网络异常时自动回退 submit.php 跳转），异步通知验签后自动置已付；退款走网关 api.php?act=refund（部分网关不支持，不支持时需在网关后台人工退款）。请选用正规运营的易支付网关，密钥切勿外泄。',
};

const codepayTab: PaymentTabDef = {
  key: 'codepay',
  label: '码支付',
  title: '码支付',
  getApi: '/setting/config/codepaySettings',
  saveApi: '/setting/config/saveCodepay',
  sections: [
    {
      title: '码支付设置',
      fields: [
        'useCodepay',
        'useCodepayAlipay',
        'useCodepayWechat',
        'useCodepayQq',
        'codepayGatewayUrl',
        'codepayId',
        'codepayKey',
        'codepayQueryUrl',
      ],
    },
  ],
  labels: {
    useCodepay: '是否开启',
    useCodepayAlipay: '支付宝子方式',
    useCodepayWechat: '微信子方式',
    useCodepayQq: 'QQ钱包子方式',
    codepayGatewayUrl: '网关地址',
    codepayId: '商户 ID',
    codepayKey: '商户密钥（key）',
    codepayQueryUrl: '查单地址模板',
  },
  controls: {
    useCodepay: 'options',
    useCodepayAlipay: 'options',
    useCodepayWechat: 'options',
    useCodepayQq: 'options',
  },
  options: {
    useCodepay: supportRadio('开启', '关闭'),
    useCodepayAlipay: supportRadio('开启', '关闭'),
    useCodepayWechat: supportRadio('开启', '关闭'),
    useCodepayQq: supportRadio('开启', '关闭'),
  },
  rules: {
    useCodepayAlipay: { visibleWhen: { field: 'useCodepay', equals: 1 } },
    useCodepayWechat: { visibleWhen: { field: 'useCodepay', equals: 1 } },
    useCodepayQq: { visibleWhen: { field: 'useCodepay', equals: 1 } },
    codepayGatewayUrl: { visibleWhen: { field: 'useCodepay', equals: 1 } },
    codepayId: { visibleWhen: { field: 'useCodepay', equals: 1 } },
    codepayKey: { visibleWhen: { field: 'useCodepay', equals: 1 } },
    codepayQueryUrl: { visibleWhen: { field: 'useCodepay', equals: 1 } },
  },
  fieldHelp: {
    codepayGatewayUrl: '码支付网关域名，填到域名即可，程序自动拼接 /creat_order/；本通道按 CodePay creat_order 协议接入，与易支付兼容协议的「码支付」变体不通用，接入前请向网关确认协议类型',
    codepayId: '在码支付网关商户后台获取的商户 ID',
    codepayKey: '码支付商户密钥（key），仅用于 MD5 签名，请妥善保管、切勿外泄；如无需更换，保持原样直接提交即可',
    codepayQueryUrl: '选填，各网关查单接口不统一：按网关文档填写含 {pay_id} 占位的查单 URL，收银台轮询时用它兜底查单；留空则只靠异步通知置已付',
  },
  notice:
    '码支付（CodePay creat_order 协议）聚合通道：子方式 type 为数字（1=支付宝、2=QQ钱包、3=微信）。码支付官方协议没有退款接口，本渠道退款需在码支付网关后台人工处理，系统内发起退款会给出人工处理提示。市面另有易支付兼容协议的同名「码支付」平台，与本通道协议不同，请勿混填。',
};

const alipayF2fTab: PaymentTabDef = {
  key: 'alipayF2f',
  label: '支付宝当面付',
  title: '支付宝当面付',
  getApi: '/setting/config/alipayF2fSettings',
  saveApi: '/setting/config/saveAlipayF2f',
  sections: [
    {
      title: '支付宝当面付设置',
      fields: [
        'useAlipayF2f',
        'alipayF2fAppid',
        'alipayF2fPrivateKey',
        'alipayF2fPublicKey',
        'alipayF2fSellerId',
      ],
    },
  ],
  labels: {
    useAlipayF2f: '是否开启',
    alipayF2fAppid: '应用 APPID',
    alipayF2fPrivateKey: '应用私钥',
    alipayF2fPublicKey: '支付宝公钥',
    alipayF2fSellerId: '签约账号 PID（seller_id）',
  },
  controls: { useAlipayF2f: 'options' },
  options: { useAlipayF2f: supportRadio('开启', '关闭') },
  rules: {
    alipayF2fAppid: { visibleWhen: { field: 'useAlipayF2f', equals: 1 } },
    alipayF2fPrivateKey: { visibleWhen: { field: 'useAlipayF2f', equals: 1 } },
    alipayF2fPublicKey: { visibleWhen: { field: 'useAlipayF2f', equals: 1 } },
    alipayF2fSellerId: { visibleWhen: { field: 'useAlipayF2f', equals: 1 } },
  },
  fieldHelp: {
    alipayF2fAppid: '在支付宝开放平台创建应用并签约「当面付」后获取的 APPID；与电脑/手机网站支付是不同产品，需单独签约、单独绑定到本应用',
    alipayF2fPrivateKey: '应用私钥（RSA2），用支付宝密钥工具生成，公钥上传至开放平台应用；私钥请妥善保管、不要外泄。如无需更换，保持原样直接提交即可',
    alipayF2fPublicKey: '在开放平台应用详情→开发设置中获取的支付宝公钥（注意不是应用公钥），用于回调验签',
    alipayF2fSellerId: '选填，签约支付宝账号的 PID（2088 开头）；填写后回调会强校验 seller_id 与金额、APPID 一并核对，不填则只校验其余三项',
  },
  notice:
    '支付宝当面付（官方扫码支付）独立通道，与「支付宝」网站支付互不影响、配置不共用，适合只能开通当面付的个人/小商家：收银台每单生成一个收款二维码，用户扫码付款。个人账号签约需提交经营场所照片与本人同名营业执照；资料不全时收款受限（单笔 ≤ 2000 元、单日 ≤ 20000 元），费率 0.6%（支付宝官方现行口径）。签约后还需在开放平台把当面付绑定到本应用并配置密钥，回调才会生效。',
};

// FIX3-A：以下五组（Stripe/Xendit/Antom/YaBand/云支付）此前有 EP 规格与后端消费、
// 无 admin 设置座位（只能改库），现按 PayPal/易支付座位形态补页签，字段与后端读键逐一对齐。
const stripeTab: PaymentTabDef = {
  key: 'stripe',
  label: 'Stripe',
  title: 'Stripe',
  getApi: '/setting/config/stripeSettings',
  saveApi: '/setting/config/saveStripe',
  sections: [
    {
      title: 'Stripe支付设置',
      fields: [
        'useStripe',
        'stripeCurrency',
        'stripeSecretKey',
        'stripePublishableKey',
        'stripeWebhookSecret',
      ],
    },
  ],
  labels: {
    useStripe: '是否开启',
    stripeCurrency: '货币',
    stripeSecretKey: 'Secret Key',
    stripePublishableKey: 'Publishable Key',
    stripeWebhookSecret: 'Webhook 签名密钥',
  },
  hiddenFields: ['stripeCurrencyList', 'stripeCurrencyListStr'],
  controls: { useStripe: 'options' },
  options: { useStripe: supportRadio('开启', '关闭') },
  rules: {
    stripeCurrency: { visibleWhen: { field: 'useStripe', equals: 1 } },
    stripeSecretKey: { visibleWhen: { field: 'useStripe', equals: 1 } },
    stripePublishableKey: { visibleWhen: { field: 'useStripe', equals: 1 } },
    stripeWebhookSecret: { visibleWhen: { field: 'useStripe', equals: 1 } },
  },
  fieldHelp: {
    useStripe: '是否开启Stripe支付，如关闭则不显示Stripe支付选项',
    stripeCurrency: '结算货币代码，请保持和商城默认货币一致，否则会导致下单和结账货币不一致',
    stripeSecretKey: '在 Stripe 后台 Developers → API keys 获取的 Secret key（sk_ 开头），请妥善保管、切勿外泄；如无需更换，保持原样直接提交即可',
    stripePublishableKey: '在 Stripe 后台 Developers → API keys 获取的 Publishable key（pk_ 开头）；当前收银台为跳转托管模式，该键暂不参与下单，预留给前端直连场景',
    stripeWebhookSecret: '在 Stripe 后台 Developers → Webhooks 为本站回调地址创建端点后获取的 Signing secret（whsec_ 开头），用于回调验签；未填写则回调无法验签入账',
  },
  renderers: {
    stripeCurrency: listSelectRenderer('stripeCurrency', 'stripeCurrencyList', [
      { name: 'USD', value: 'usd' },
      { name: 'EUR', value: 'eur' },
      { name: 'GBP', value: 'gbp' },
      { name: 'JPY', value: 'jpy' },
      { name: 'CNY', value: 'cny' },
      { name: 'HKD', value: 'hkd' },
      { name: 'AUD', value: 'aud' },
      { name: 'CAD', value: 'cad' },
      { name: 'SGD', value: 'sgd' },
    ]),
    stripeSecretKey: secretRenderer('stripeSecretKey'),
    stripeWebhookSecret: secretRenderer('stripeWebhookSecret'),
  },
  notice:
    'Stripe 海外卡支付：开启并保存密钥后，收银台展示 Stripe 选项，用户跳转 Stripe 托管页付款。回调地址需在 Stripe 后台 Webhooks 中指向本站支付回调，并将签名密钥填入下方，否则付款成功后订单无法自动置已付。',
};

const xenditTab: PaymentTabDef = {
  key: 'xendit',
  label: 'Xendit',
  title: 'Xendit',
  getApi: '/setting/config/xenditSettings',
  saveApi: '/setting/config/saveXendit',
  sections: [
    {
      title: 'Xendit支付设置',
      fields: [
        'useXendit',
        'xenditCurrency',
        'xenditSecretKey',
        'xenditPublicKey',
        'xenditWebhookToken',
        'xenditBaseUrl',
        'xenditSandbox',
        'xenditPaymentMethods',
        'xenditInvoiceDuration',
      ],
    },
  ],
  labels: {
    useXendit: '是否开启',
    xenditCurrency: '货币',
    xenditSecretKey: 'Secret Key',
    xenditPublicKey: 'Public Key',
    xenditWebhookToken: 'Webhook 验证令牌',
    xenditBaseUrl: '接口地址',
    xenditSandbox: '沙箱模式',
    xenditPaymentMethods: '可用支付方式',
    xenditInvoiceDuration: '发票有效期（秒）',
  },
  hiddenFields: ['xenditCurrencyList', 'xenditCurrencyListStr'],
  controls: { useXendit: 'options', xenditSandbox: 'options' },
  options: {
    useXendit: supportRadio('开启', '关闭'),
    xenditSandbox: supportRadio('开启', '关闭'),
  },
  rules: {
    xenditCurrency: { visibleWhen: { field: 'useXendit', equals: 1 } },
    xenditSecretKey: { visibleWhen: { field: 'useXendit', equals: 1 } },
    xenditPublicKey: { visibleWhen: { field: 'useXendit', equals: 1 } },
    xenditWebhookToken: { visibleWhen: { field: 'useXendit', equals: 1 } },
    xenditBaseUrl: { visibleWhen: { field: 'useXendit', equals: 1 } },
    xenditSandbox: { visibleWhen: { field: 'useXendit', equals: 1 } },
    xenditPaymentMethods: { visibleWhen: { field: 'useXendit', equals: 1 } },
    xenditInvoiceDuration: { visibleWhen: { field: 'useXendit', equals: 1 } },
  },
  fieldHelp: {
    useXendit: '是否开启Xendit支付，如关闭则不显示Xendit支付选项',
    xenditCurrency: '结算货币代码，请保持和商城默认货币一致，否则会导致下单和结账货币不一致',
    xenditSecretKey: '在 Xendit 后台 Settings → Developers → API Keys 获取的 Secret key，请妥善保管、切勿外泄；如无需更换，保持原样直接提交即可',
    xenditPublicKey: '在 Xendit 后台获取的 Public key；当前收银台为发票跳转模式，该键暂不参与下单，预留给前端直连场景',
    xenditWebhookToken: '在 Xendit 后台 Settings → Developers → Webhooks 获取的验证令牌（x-callback-token），用于回调验签；未填写则回调无法验签入账',
    xenditBaseUrl: '选填，Xendit 接口地址；留空使用默认生产地址 https://api.xendit.co',
    xenditSandbox: 'Xendit 沙箱与生产共用接口地址，靠 Secret Key 本身区分（测试密钥即沙箱）；此开关仅作标识，不改变请求地址，联调时请换用测试密钥',
    xenditPaymentMethods: '选填，限制发票页展示的支付方式，多个以英文逗号分隔（如 CREDIT_CARD,OVO,DANA）；留空不限制',
    xenditInvoiceDuration: '选填，发票付款有效期秒数；留空默认 86400（24 小时）',
  },
  renderers: {
    xenditCurrency: listSelectRenderer('xenditCurrency', 'xenditCurrencyList', [
      { name: 'IDR', value: 'idr' },
      { name: 'PHP', value: 'php' },
      { name: 'USD', value: 'usd' },
      { name: 'SGD', value: 'sgd' },
      { name: 'MYR', value: 'myr' },
      { name: 'THB', value: 'thb' },
      { name: 'VND', value: 'vnd' },
    ]),
    xenditSecretKey: secretRenderer('xenditSecretKey'),
    xenditWebhookToken: secretRenderer('xenditWebhookToken'),
  },
  notice:
    'Xendit 东南亚聚合支付：开启并保存密钥后，收银台展示 Xendit 选项，用户跳转 Xendit 发票页付款。回调需在 Xendit 后台 Webhooks 中指向本站支付回调，并将验证令牌填入下方，否则付款成功后订单无法自动置已付。',
};

const antomTab: PaymentTabDef = {
  key: 'antom',
  label: 'Antom',
  title: 'Antom',
  getApi: '/setting/config/antomSettings',
  saveApi: '/setting/config/saveAntom',
  sections: [
    {
      title: 'Antom支付设置',
      fields: [
        'useAntom',
        'antomCurrency',
        'antomClientId',
        'antomMerchantPrivateKey',
        'antomPublicKey',
        'antomGatewayUrl',
        'antomSandbox',
      ],
    },
  ],
  labels: {
    useAntom: '是否开启',
    antomCurrency: '货币',
    antomClientId: 'Client ID',
    antomMerchantPrivateKey: '商户私钥',
    antomPublicKey: 'Antom 公钥',
    antomGatewayUrl: '网关地址',
    antomSandbox: '沙箱模式',
  },
  hiddenFields: ['antomCurrencyList', 'antomCurrencyListStr'],
  controls: { useAntom: 'options', antomSandbox: 'options', antomMerchantPrivateKey: 'textarea', antomPublicKey: 'textarea' },
  options: {
    useAntom: supportRadio('开启', '关闭'),
    antomSandbox: supportRadio('开启', '关闭'),
  },
  rules: {
    antomCurrency: { visibleWhen: { field: 'useAntom', equals: 1 } },
    antomClientId: { visibleWhen: { field: 'useAntom', equals: 1 } },
    antomMerchantPrivateKey: { visibleWhen: { field: 'useAntom', equals: 1 } },
    antomPublicKey: { visibleWhen: { field: 'useAntom', equals: 1 } },
    antomGatewayUrl: { visibleWhen: { field: 'useAntom', equals: 1 } },
    antomSandbox: { visibleWhen: { field: 'useAntom', equals: 1 } },
  },
  fieldHelp: {
    useAntom: '是否开启Antom支付，如关闭则不显示Antom支付选项',
    antomCurrency: '结算货币代码，请保持和商城默认货币一致，否则会导致下单和结账货币不一致',
    antomClientId: '在 Antom 商户后台获取的 Client ID',
    antomMerchantPrivateKey: '商户 RSA 私钥（PKCS#8 PEM），公钥上传至 Antom 商户后台；私钥请妥善保管、不要外泄。如无需更换，保持原样直接提交即可',
    antomPublicKey: 'Antom 平台公钥（PEM），用于回调验签，在 Antom 商户后台获取',
    antomGatewayUrl: '选填，Antom 网关地址；留空使用默认生产地址，沙箱开启时自动切换沙箱路径',
    antomSandbox: '开启后请求走 Antom 沙箱环境（网关地址自动补沙箱路径），上线前务必关闭并换用生产密钥',
  },
  renderers: {
    antomCurrency: listSelectRenderer('antomCurrency', 'antomCurrencyList', [
      { name: 'USD', value: 'usd' },
      { name: 'EUR', value: 'eur' },
      { name: 'GBP', value: 'gbp' },
      { name: 'JPY', value: 'jpy' },
      { name: 'CNY', value: 'cny' },
      { name: 'HKD', value: 'hkd' },
      { name: 'SGD', value: 'sgd' },
      { name: 'MYR', value: 'myr' },
      { name: 'IDR', value: 'idr' },
      { name: 'PHP', value: 'php' },
      { name: 'THB', value: 'thb' },
    ]),
  },
  notice:
    'Antom（蚂蚁国际）聚合支付：开启并保存密钥后，收银台展示 Antom 选项，用户跳转 Antom 托管收银台付款。商户私钥用于请求签名、Antom 公钥用于回调验签，两者缺一不可。',
};

const yabandTab: PaymentTabDef = {
  key: 'yabandpay',
  label: 'YaBand支付',
  title: 'YaBand支付',
  getApi: '/setting/config/yaBandPaySettings',
  saveApi: '/setting/config/saveYaBandPay',
  sections: [
    {
      title: 'YaBand支付设置',
      fields: [
        'useYabanpay',
        'useYabanpayWechat',
        'useYabanpayAlipay',
        'yabanpayCurrency',
        'yabandpayUid',
        'yabandpaySecretKey',
      ],
    },
  ],
  labels: {
    useYabanpay: '是否开启',
    useYabanpayWechat: '微信子方式',
    useYabanpayAlipay: '支付宝子方式',
    yabanpayCurrency: '货币',
    yabandpayUid: '收银员账号 UID',
    yabandpaySecretKey: '收银员账号密钥',
  },
  controls: {
    useYabanpay: 'options',
    useYabanpayWechat: 'options',
    useYabanpayAlipay: 'options',
  },
  options: {
    useYabanpay: supportRadio('开启', '关闭'),
    useYabanpayWechat: supportRadio('开启', '关闭'),
    useYabanpayAlipay: supportRadio('开启', '关闭'),
  },
  rules: {
    useYabanpayWechat: { visibleWhen: { field: 'useYabanpay', equals: 1 } },
    useYabanpayAlipay: { visibleWhen: { field: 'useYabanpay', equals: 1 } },
    yabanpayCurrency: { visibleWhen: { field: 'useYabanpay', equals: 1 } },
    yabandpayUid: { visibleWhen: { field: 'useYabanpay', equals: 1 } },
    yabandpaySecretKey: { visibleWhen: { field: 'useYabanpay', equals: 1 } },
  },
  fieldHelp: {
    useYabanpay: '是否开启YaBand支付，如关闭则不显示YaBand支付选项；子方式至少开启一个才会在收银台展示',
    yabanpayCurrency: '支付币种（ISO 4217 代码，如 CNY/USD），请保持和商城默认货币一致',
    yabandpayUid: 'YaBand 收银员账号 UID，在 YaBand 商户后台获取',
    yabandpaySecretKey: 'YaBand 收银员账号密钥，用于请求签名，请妥善保管、切勿外泄；如无需更换，保持原样直接提交即可',
  },
  renderers: {
    yabandpaySecretKey: secretRenderer('yabandpaySecretKey'),
  },
  notice:
    'YaBand 聚合收银台：开启后按子方式开关在收银台展示微信/支付宝选项，用户跳转 YaBand 收银台付款。',
};

const yunpayTab: PaymentTabDef = {
  key: 'yunpay',
  label: '云支付',
  title: '云支付',
  getApi: '/setting/config/yunPaySettings',
  saveApi: '/setting/config/saveYunPay',
  sections: [
    {
      title: '云支付设置',
      fields: ['useYunpay', 'yunpayUid', 'yunpaySecretKey', 'yunpayGatewayUrl'],
    },
  ],
  labels: {
    useYunpay: '是否开启',
    yunpayUid: '商户号',
    yunpaySecretKey: '商户密钥',
    yunpayGatewayUrl: '网关地址',
  },
  controls: { useYunpay: 'options' },
  options: { useYunpay: supportRadio('开启', '关闭') },
  rules: {
    yunpayUid: { visibleWhen: { field: 'useYunpay', equals: 1 } },
    yunpaySecretKey: { visibleWhen: { field: 'useYunpay', equals: 1 } },
    yunpayGatewayUrl: { visibleWhen: { field: 'useYunpay', equals: 1 } },
  },
  fieldHelp: {
    useYunpay: '是否开启云支付，如关闭则不显示云支付选项',
    yunpayUid: '云支付商户号，下单时随请求一并提交给网关',
    yunpaySecretKey: '云支付商户密钥，用于网关请求鉴权与回调验签，请妥善保管、切勿外泄；如无需更换，保持原样直接提交即可',
    yunpayGatewayUrl: '云支付网关下单地址（完整 URL），程序以 JSON POST 下单并期望返回支付跳转地址',
  },
  renderers: {
    yunpaySecretKey: secretRenderer('yunpaySecretKey'),
  },
  notice:
    '云支付聚合通道：开启后收银台展示微信/支付宝选项，下单走下方网关地址，异步通知以商户密钥验签后自动置已付。',
};

const allPaymentTabs = [
  baseTab,
  wechatTab,
  alipayTab,
  offlineTab,
  applePayTab,
  payPalTab,
  stripeTab,
  xenditTab,
  antomTab,
  huifuTab,
  lakalaTab,
  yeepayTab,
  epayTab,
  codepayTab,
  alipayF2fTab,
  yabandTab,
  yunpayTab,
];

type Translate = (key: string) => string;

type PaymentOption = { label: string; value: string | number; color?: string };

function translateTab(def: PaymentTabDef, t: Translate): PaymentTabDef {
  return {
    ...def,
    title: t(def.title),
    sections: def.sections.map((section) => ({ ...section, title: t(section.title) })),
    labels: Object.fromEntries(
      Object.entries(def.labels).map(([key, value]): [string, string] => [key, t(value)]),
    ),
    options: def.options
      ? Object.fromEntries(
          Object.entries(def.options).map(
            ([key, list]): [string, PaymentOption[]] => [
              key,
              list.map((item) => ({ ...item, label: t(item.label) })),
            ],
          ),
        )
      : undefined,
    fieldHelp: def.fieldHelp
      ? Object.fromEntries(
          Object.entries(def.fieldHelp).map(([key, value]): [string, string] => [key, t(value)]),
        )
      : undefined,
    notice: def.notice ? t(def.notice) : undefined,
  };
}

function renderTab(def: PaymentTabDef, t: Translate) {
  const localized = translateTab(def, t);
  return (
    <div className="payment-settings-tab">
      {localized.notice && <p className="payment-settings-notice">{localized.notice}</p>}
      <AutoConfigPage
        title={localized.title}
        getApi={localized.getApi}
        saveApi={localized.saveApi}
        sections={localized.sections}
        labels={localized.labels}
        controls={localized.controls}
        options={localized.options}
        rules={localized.rules}
        fieldHelp={localized.fieldHelp}
        hiddenFields={localized.hiddenFields}
        defaults={localized.defaults}
        renderers={localized.renderers}
      />
    </div>
  );
}

export default function PaymentSettings() {
  const { t } = useI18n();
  const [activeKey, setActiveKey] = useState('base');
  const activeTab = allPaymentTabs.find((item) => item.key === activeKey) || baseTab;
  useSearchTab(setActiveKey, allPaymentTabs.map((item) => item.key));

  return (
    <div className="payment-settings">
      <Tabs
        type="line"
        activeKey={activeKey}
        onChange={(next) => setActiveKey(String(next))}
        tabList={allPaymentTabs.map((item) => ({ tab: t(item.label), itemKey: item.key }))}
      />
      {renderTab(activeTab, t)}
    </div>
  );
}
