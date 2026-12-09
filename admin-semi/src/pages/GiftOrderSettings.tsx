import AutoConfigPage, {
  type ConfigNumberLimit,
} from './AutoConfigPage';

/**
 * 送礼物设置（设置 → 商城设置 → 送礼物设置，我方新增）。
 *
 * 买家在结算时选「送礼物」：付款后订单进入待领取，好友在领取
 * 有效期内登录并填写自己的收货地址领取；超时未领取自动原路
 * 退款给买家。本页只配领取有效期（天），存后端 config code
 * `giftOrderSettings`（默认 7 天，合法区间 1–90 天）。
 *
 * 已按样式收敛规范 A2 转 AutoConfigPage 引擎 def：原页 GET 回读
 * 单字段对象、保存提交全量对象 { claimExpireDays }，与引擎
 * 「defaults 合并回读值、保存提交 values 全量」语义等价；
 * 原保存前 1–90 校验由 def.validate 复刻。
 */
const def: {
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  fieldHelp: Record<string, string>;
  numberLimits: Record<string, ConfigNumberLimit>;
  defaults: Record<string, unknown>;
  validate: (values: Record<string, unknown>) => string | null;
} = {
  title: '送礼物设置',
  getApi: '/setting/config/giftOrderSettings',
  saveApi: '/setting/config/saveGiftOrderSettings',
  sections: [{ title: '送礼物设置', fields: ['claimExpireDays'] }],
  labels: {
    claimExpireDays: '领取有效期',
  },
  fieldHelp: {
    claimExpireDays:
      '天（付款成功后起算，默认 7 天）。买家结算时可选「送礼物」：不填收货地址、付款后把领取链接分享给好友，好友登录填写自己的地址领取。超时未领取将自动原路退款给买家。有效期只影响新付款的礼物订单；已在待领取中的订单仍按其付款时起算的截止时间执行。修改后请保存。',
  },
  numberLimits: {
    claimExpireDays: { min: 1, max: 90, step: 1, precision: 0 },
  },
  defaults: {
    claimExpireDays: 7,
  },
  validate: (values) => {
    const days = Math.trunc(Number(values.claimExpireDays ?? 0) || 0);
    if (!days || days < 1 || days > 90) {
      return '领取有效期需在 1–90 天之间';
    }
    return null;
  },
};

export default function GiftOrderSettings() {
  return (
    <AutoConfigPage
      title={def.title}
      getApi={def.getApi}
      saveApi={def.saveApi}
      sections={def.sections}
      labels={def.labels}
      fieldHelp={def.fieldHelp}
      numberLimits={def.numberLimits}
      defaults={def.defaults}
      validate={def.validate}
    />
  );
}
