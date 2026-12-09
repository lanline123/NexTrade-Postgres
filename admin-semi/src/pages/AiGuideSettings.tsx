/**
 * AI 导购配置（一级 AI → 二级 AI 助手 → 三级「导购配置」，我方新增）。
 *
 * 导购与运营助手共用同一 AI 底座（渠道/密钥/用量台账），本页只配导购
 * 引擎真实消费的旋钮：总开关 + 三级 Token 预算，存 config.aiGuideSettings
 * （GET/POST /ai/guide/settings）。引擎每回合现读配置、无缓存，保存后
 * 买家下一回合即按新值执行。
 * 渠道/模型跟随平台默认渠道（在「渠道配置」中设置），本页不单独指定；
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
  ],
  labels: {
    enabled: '启用导购',
    ...BUDGET_LABELS,
  },
  controls: {
    enabled: 'switch',
  },
  fieldHelp: {
    enabled:
      '关闭时买家提问将收到「导购功能暂未开放，敬请期待。」的回复，不调用模型、不消耗预算；历史会话仍可查看。渠道与模型：导购跟随平台默认渠道与其对话模型，在「渠道配置」中设置默认渠道即对导购生效，本页不单独指定。未保存过时使用内置默认：开启，预算 60000 / 200000 / 5000000。',
    sessionTokens: '单个导购会话累计（输入 + 输出）上限；达到后提示买家开启新会话继续咨询',
    userDailyTokens: '单个买家按北京时间自然日累计上限；达到后当日不再为其调用模型',
    globalDailyTokens:
      '全平台买家按北京时间自然日合计上限；达到后当日导购整体熔断。预算必须为正整数；如需停用导购请关闭上方总开关（预算填 0 不会生效）。',
  },
  numberLimits: {
    sessionTokens: { min: 1, step: 1000 },
    userDailyTokens: { min: 1, step: 1000 },
    globalDailyTokens: { min: 1, step: 1000 },
  },
  // 与后端引擎内置默认逐字一致（config 无行时的生效值）。
  defaults: {
    enabled: true,
    sessionTokens: 60000,
    userDailyTokens: 200000,
    globalDailyTokens: 5000000,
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
