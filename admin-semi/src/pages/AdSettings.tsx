/**
 * 平台「投流定价」设置（设置 > 商城设置，与价格显示同组同形态）。
 *
 * 配置存后端 config code `adSettings`（整块 JSON）：
 * - GET  /adminapi/setting/config/adSettings      读取生效配置
 * - POST /adminapi/setting/config/saveAdSettings  整块覆盖保存（后端清洗钳制）
 * 前台经 GET /api/common/config/adSettings 消费同一份配置。
 *
 * 本页已按样式收敛规范改为 AutoConfigPage 引擎 def：原页面保存提交的即是
 * 全量配置对象，引擎 save 同样提交 values 全量，payload 等价。嵌套对象
 * `prices`（各投放位单价）由引擎按 object 值原生走 JSON 文本编辑，保存时
 * JSON.parse 回写为对象，键与数值类型不变。
 */
import { useI18n } from '../i18n';
import AutoConfigPage, {
  type ConfigControlType,
  type ConfigFieldRule,
  type ConfigNumberLimit,
} from './AutoConfigPage';
import { AD_POSITIONS } from './adCampaignShared';

type ConfigOption = { label: string; value: string | number; color?: string };

const def: {
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  controls: Record<string, ConfigControlType>;
  options: Record<string, ConfigOption[]>;
  rules: Record<string, ConfigFieldRule>;
  fieldHelp: Record<string, string>;
  numberLimits: Record<string, ConfigNumberLimit>;
  defaults: Record<string, unknown>;
  validate: (values: Record<string, unknown>) => string | null;
} = {
  title: '投流定价',
  getApi: '/setting/config/adSettings',
  saveApi: '/setting/config/saveAdSettings',
  sections: [
    { title: '各投放位单价（元/天）', fields: ['prices'] },
    { title: '投放规则', fields: ['minDays', 'pinLimit', 'promotedPerPage'] },
    { title: '开关', fields: ['recommendEnabled', 'needAudit'] },
  ],
  labels: {
    prices: '各投放位单价',
    minDays: '最短购买天数',
    pinLimit: '置顶位上限',
    promotedPerPage: '每页推广上限',
    recommendEnabled: '智能推荐（千人千面）',
    needAudit: '投放需要审核',
  },
  controls: {
    recommendEnabled: 'switch',
    needAudit: 'switch',
  },
  options: {},
  rules: {},
  fieldHelp: {
    prices:
      '按投放位维护单价（元/天），键为投放位：shop_street 店铺街、product_search 商品搜索结果、product_list 商品列表、recommend_feed 推荐流。元/天（商家下单时快照，改价不影响已购投放）',
    minDays: '单位：天',
    pinLimit: '店铺街最多展示的平台置顶店铺数，0 = 关闭置顶',
    promotedPerPage: '店铺街每页最多插入的付费推广店铺数，溢出顺延到后续页',
    recommendEnabled: '关闭后店铺街推荐排序只走置顶/推广 + 店铺质量兜底，不再使用个人行为信号',
    needAudit: '开启时商家投放付款后需平台审核通过才生效；关闭则付款后直接排期',
  },
  numberLimits: {
    minDays: { min: 1, max: 30, precision: 0 },
    pinLimit: { min: 0, max: 10, precision: 0 },
    promotedPerPage: { min: 0, max: 10, precision: 0 },
  },
  defaults: {
    prices: { shop_street: 30, product_search: 20, product_list: 15, recommend_feed: 20 },
    minDays: 3,
    pinLimit: 3,
    promotedPerPage: 2,
    recommendEnabled: true,
    needAudit: true,
  },
  validate: (values) => {
    const prices = values.prices;
    if (!prices || typeof prices !== 'object' || Array.isArray(prices)) {
      return '各投放位单价配置不正确';
    }
    for (const position of AD_POSITIONS) {
      const value = Number((prices as Record<string, unknown>)[position.value]);
      if (!Number.isFinite(value) || value < 0) {
        return `${position.label}单价不正确`;
      }
    }
    return null;
  },
};

/** AutoConfigPage 只对 labels/sections 做 t()，options/fieldHelp 需在页面侧翻译。 */
const translateOptions = (
  source: Record<string, ConfigOption[]>,
  t: (key: string, params?: Record<string, string | number>) => string,
) =>
  Object.fromEntries(
    Object.entries(source).map(([key, list]): [string, ConfigOption[]] => [
      key,
      list.map((item) => ({ ...item, label: t(item.label) })),
    ]),
  );

const translateMap = (
  source: Record<string, string>,
  t: (key: string, params?: Record<string, string | number>) => string,
) =>
  Object.fromEntries(Object.entries(source).map(([key, value]): [string, string] => [key, t(value)]));

export default function AdSettingsPage() {
  const { t } = useI18n();
  return (
    <AutoConfigPage
      title={def.title}
      getApi={def.getApi}
      saveApi={def.saveApi}
      sections={def.sections}
      labels={def.labels}
      controls={def.controls}
      options={translateOptions(def.options, t)}
      rules={def.rules}
      fieldHelp={translateMap(def.fieldHelp, t)}
      numberLimits={def.numberLimits}
      defaults={def.defaults}
      validate={def.validate}
    />
  );
}
