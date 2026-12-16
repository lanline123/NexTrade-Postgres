/**
 * AI 导购配置（一级 AI → 二级 AI 助手 → 三级「导购配置」，我方新增）。
 *
 * 导购与运营助手共用同一 AI 底座（渠道/密钥/用量台账），本页只配导购
 * 引擎真实消费的旋钮：总开关 + 三级 Token 预算，存 config.aiGuideSettings
 * （GET/POST /ai/guide/settings）。引擎每回合现读配置、无缓存，保存后
 * 买家下一回合即按新值执行。
 * 渠道/模型跟随平台默认渠道（在「渠道与模型」中设置），本页不单独指定；
 * 引擎没有欢迎语下发机制，本页不设欢迎语字段。
 *
 * 已按样式收敛规范 A2 转 AutoConfigPage 引擎 def：原页 GET 后以
 * { ...DEFAULTS, ...data } 合并、保存提交 settings 全量对象，与引擎
 * 「defaults 合并回读值、保存提交 values 全量」语义等价；原保存前
 * 「预算必须为正整数」逐字段校验由 def.validate 复刻。
 * 原页写死色值（#fff/#e4e7ec/#f0f1f2/#444/#8a8f99）均为样式硬编码，
 * 随引擎转换整体消除、改走引擎主题令牌；本页无被编辑的数据色值字段。
 */
import AutoConfigPage, {
  type ConfigControlType,
  type ConfigNumberLimit,
} from './AutoConfigPage';

const BUDGET_LABELS: Record<string, string> = {
  sessionTokens: '单会话 Token 预算',
  userDailyTokens: '单用户每日 Token 预算',
  globalDailyTokens: '全局每日 Token 预算',
};

const BUDGET_KEYS = ['sessionTokens', 'userDailyTokens', 'globalDailyTokens'] as const;

// 成本守卫（AI3 子线2，【原版有·v6.0.1】AiCostGuard 口径）：与导购四键
// 同存 config.aiGuideSettings。预算 0 = 不限（默认，保持现行）；
// 限流 0 = 不限流。覆盖导购/AI 帮回/消息翻译/AI 接待用量合计。
const COST_LABELS: Record<string, string> = {
  platformDailyTokens: '平台每日 Token 上限',
  platformMonthlyTokens: '平台每月 Token 上限',
  shopDailyTokens: '单店每日 Token 上限',
  shopMonthlyTokens: '单店每月 Token 上限',
  suggestPerMinute: 'AI 帮回每分钟上限（每客服）',
  translatePerMinute: '消息翻译每分钟上限（每客服）',
  receptionPerMinute: 'AI 接待每分钟上限（每买家）',
  guidePerMinute: '买家导购每分钟上限（每买家）',
  shopAiPerMinute: '单店 AI 调用每分钟上限',
};

const COST_KEYS = Object.keys(COST_LABELS);

const def: {
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  controls: Record<string, ConfigControlType>;
  fieldHelp: Record<string, string>;
  numberLimits: Record<string, ConfigNumberLimit>;
  defaults: Record<string, unknown>;
  validate: (values: Record<string, unknown>) => string | null;
} = {
  title: '导购配置',
  getApi: '/ai/guide/settings',
  saveApi: '/ai/guide/settings',
  sections: [
    { title: '导购开关', fields: ['enabled'] },
    {
      title: '用量预算（Token）',
      fields: ['sessionTokens', 'userDailyTokens', 'globalDailyTokens'],
    },
    {
      title: '成本守卫预算（Token，0 = 不限）',
      fields: [
        'platformDailyTokens',
        'platformMonthlyTokens',
        'shopDailyTokens',
        'shopMonthlyTokens',
      ],
    },
    {
      title: 'AI 调用限流（每分钟，0 = 不限流）',
      fields: [
        'suggestPerMinute',
        'translatePerMinute',
        'receptionPerMinute',
        'guidePerMinute',
        'shopAiPerMinute',
      ],
    },
  ],
  labels: {
    enabled: '启用导购',
    ...BUDGET_LABELS,
    ...COST_LABELS,
  },
  controls: {
    enabled: 'switch',
  },
  fieldHelp: {
    enabled:
      '关闭时买家提问将收到「导购功能暂未开放，敬请期待。」的回复，不调用模型、不消耗预算；历史会话仍可查看。渠道与模型：导购跟随平台默认渠道与其对话模型，在「渠道与模型」中设置默认渠道即对导购生效，本页不单独指定。未保存过时使用内置默认：开启，预算 60000 / 200000 / 5000000。',
    sessionTokens: '单个导购会话累计（输入 + 输出）上限；达到后提示买家开启新会话继续咨询',
    userDailyTokens: '单个买家按北京时间自然日累计上限；达到后当日不再为其调用模型',
    globalDailyTokens:
      '全平台买家按北京时间自然日合计上限；达到后当日导购整体熔断。预算必须为正整数；如需停用导购请关闭上方总开关（预算填 0 不会生效）。',
    platformDailyTokens:
      '导购 + AI 帮回 + 消息翻译 + AI 接待按北京时间自然日合计上限；达到后 AI 入口置灰并提示转人工（转人工/退款代办不受影响）。0 = 不限（默认）。',
    platformMonthlyTokens: '同上按北京时间自然月合计；0 = 不限（默认）。',
    shopDailyTokens:
      '单个店铺的 AI 帮回/翻译/接待按日合计上限；达到后该店 AI 入口置灰。0 = 不限（默认）。',
    shopMonthlyTokens: '同上按月合计；0 = 不限（默认）。',
    suggestPerMinute: '单个客服每分钟 AI 帮回次数上限，超限提示操作太频繁。默认 10，0 = 不限流。',
    translatePerMinute: '单个客服每分钟消息翻译+回复翻译合计上限。默认 20，0 = 不限流。',
    receptionPerMinute: '单个买家每分钟 AI 接待回复上限。默认 10，0 = 不限流。',
    guidePerMinute: '单个买家每分钟导购提问上限，超限提示稍后再试并可转人工。默认 10，0 = 不限流。',
    shopAiPerMinute: '单个店铺每分钟 AI 调用（帮回+翻译+接待）合计上限。默认 60，0 = 不限流。',
  },
  numberLimits: {
    sessionTokens: { min: 1, step: 1000 },
    userDailyTokens: { min: 1, step: 1000 },
    globalDailyTokens: { min: 1, step: 1000 },
    platformDailyTokens: { min: 0, step: 1000 },
    platformMonthlyTokens: { min: 0, step: 1000 },
    shopDailyTokens: { min: 0, step: 1000 },
    shopMonthlyTokens: { min: 0, step: 1000 },
    suggestPerMinute: { min: 0, step: 1 },
    translatePerMinute: { min: 0, step: 1 },
    receptionPerMinute: { min: 0, step: 1 },
    guidePerMinute: { min: 0, step: 1 },
    shopAiPerMinute: { min: 0, step: 1 },
  },
  // 与后端引擎内置默认逐字一致（config 无行时的生效值）。
  defaults: {
    enabled: true,
    sessionTokens: 60000,
    userDailyTokens: 200000,
    globalDailyTokens: 5000000,
    // 成本守卫默认与后端 CostSettings::default 逐字一致。
    platformDailyTokens: 0,
    platformMonthlyTokens: 0,
    shopDailyTokens: 0,
    shopMonthlyTokens: 0,
    suggestPerMinute: 10,
    translatePerMinute: 20,
    receptionPerMinute: 10,
    guidePerMinute: 10,
    shopAiPerMinute: 60,
  },
  validate: (values) => {
    // 前端先行校验（后端仍会严格校验并指明字段）：预算必须为正整数——
    // 填 0 不会生效（后端引擎将 0 视为未配置、回退默认值）。
    for (const key of BUDGET_KEYS) {
      const value = Number(values[key]);
      if (!Number.isInteger(value) || value <= 0) {
        return `${BUDGET_LABELS[key]}必须为正整数`;
      }
    }
    // 成本守卫键 0 合法（不限/不限流），只拒绝负数与非整数。
    for (const key of COST_KEYS) {
      const value = Number(values[key]);
      if (!Number.isInteger(value) || value < 0) {
        return `${COST_LABELS[key]}必须为非负整数（0 表示不限）`;
      }
    }
    return null;
  },
};

export default function AiGuideSettings() {
  return (
    <AutoConfigPage
      title={def.title}
      getApi={def.getApi}
      saveApi={def.saveApi}
      sections={def.sections}
      labels={def.labels}
      controls={def.controls}
      fieldHelp={def.fieldHelp}
      numberLimits={def.numberLimits}
      defaults={def.defaults}
      validate={def.validate}
    />
  );
}
