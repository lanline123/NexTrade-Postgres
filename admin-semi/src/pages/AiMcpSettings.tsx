/**
 * AI 运营 MCP 设置（一级 AI → 二级 MCP 管理 → 三级「商品 MCP 设置」）。
 *
 * 所有开关都落库到 config.aiMcpSettings；MCP 总开关关闭时 /adminapi/ai/mcp 直接 403。
 *
 * 样式收敛（B 批）：整页转 AutoConfigPage 引擎 def。两个连接行用 renderer 复刻：
 * - endpoint：原页面是只读展示行（origin + endpoint 路径）+ 复制按钮，并非可编辑
 *   字段；renderer 只读渲染且不回写，payload 中 endpoint 仍按加载值原样提交
 *   （与原页面 settings 含 endpoint 一并提交一致）。GET 未返回 endpoint 时该行
 *   不出现（原页面会以缺省路径 /adminapi/ai/mcp 拼出该行，属纯展示差异）。
 * - token：key 命中引擎密钥启发式（/(secret|password|pass|token|key$)/i），默认
 *   会渲染成可编辑的 SecretInput（mode=password 密文框）；原页面是只读明文 Input
 *   + 复制 + 重新生成，语义完全不同，故用 renderer 复刻原形态，不走 SecretInput。
 */
import { useState, type ReactNode } from 'react';
import { Button, Input, Toast } from '@douyinfe/semi-ui';
import { apiPost } from '../api';
import { useI18n } from '../i18n';
import AutoConfigPage, {
  type ConfigNumberLimit,
  type ConfigRendererContext,
} from './AutoConfigPage';

/** 与原页面 copy 逐字一致：空值不复制，成功/失败 Toast 文案不变。 */
const copyText = (text: string) => {
  if (!text) return;
  void navigator.clipboard?.writeText(text).then(
    () => Toast.success({ content: '已复制' }),
    () => Toast.error({ content: '复制失败，请手动选择复制' }),
  );
};

/** MCP 地址行（只读）：值 = origin + (endpoint || 缺省路径)，与原页面拼法一致。 */
function EndpointField({ value }: ConfigRendererContext) {
  const endpointUrl = `${window.location.origin}${String(value || '/adminapi/ai/mcp')}`;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <Input value={endpointUrl} readOnly style={{ flex: 1 }} />
      <Button onClick={() => copyText(endpointUrl)}>复制</Button>
    </div>
  );
}

/** 访问 Token 行（只读明文）：复制 + 重新生成（POST /ai/mcp/settings/token，成功后回填新 token）。 */
function TokenField({ value, update }: ConfigRendererContext) {
  const [regenerating, setRegenerating] = useState(false);
  const token = String(value ?? '');
  const regenerate = async () => {
    setRegenerating(true);
    try {
      const res = await apiPost<{ token: string }>('/ai/mcp/settings/token');
      update('token', res.token);
      Toast.success({ content: '已生成新 Token，旧 Token 立即失效' });
    } catch (e) {
      Toast.error({ content: (e as Error).message || '生成失败' });
    } finally {
      setRegenerating(false);
    }
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <Input value={token} readOnly style={{ flex: 1 }} />
      <Button onClick={() => copyText(token)}>复制</Button>
      <Button loading={regenerating} onClick={() => void regenerate()}>
        重新生成
      </Button>
    </div>
  );
}

const def: {
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  fieldHelp: Record<string, string>;
  numberLimits: Record<string, ConfigNumberLimit>;
  defaults: Record<string, unknown>;
  renderers: Record<string, (context: ConfigRendererContext) => ReactNode>;
} = {
  title: 'AI 运营 MCP 设置',
  getApi: '/ai/mcp/settings',
  saveApi: '/ai/mcp/settings',
  sections: [
    { title: 'MCP 服务', fields: ['enabled', 'endpoint', 'token'] },
    {
      title: '权限范围',
      fields: [
        'productEnabled',
        'decorateEnabled',
        'analyticsEnabled',
        'orderEnabled',
        'memberEnabled',
        'contentEnabled',
      ],
    },
    {
      title: '风控阈值',
      fields: [
        'approvalExempt',
        'priceChangePct',
        'priceChangeAmount',
        'stockChangeCap',
        'requireApprovalPrice',
        'requireApprovalPublish',
        'requireApprovalBatch',
        'requireApprovalImport',
      ],
    },
  ],
  labels: {
    enabled: '启用 MCP',
    endpoint: 'MCP 地址',
    token: '访问 Token',
    productEnabled: '商品管理',
    decorateEnabled: '装修管理',
    analyticsEnabled: '报表分析（只读）',
    orderEnabled: '订单管理',
    memberEnabled: '会员查询（只读）',
    contentEnabled: '内容查询（只读）',
    approvalExempt: '免审核（总开关）',
    priceChangePct: '改价幅度阈值（%）',
    priceChangeAmount: '改价金额阈值',
    stockChangeCap: '库存单次变更上限',
    requireApprovalPrice: '改价需审批',
    requireApprovalPublish: '发布装修需审批',
    requireApprovalBatch: '批量回收站/删除需审批',
    requireApprovalImport: '商品导入需审批',
  },
  fieldHelp: {
    enabled: '关闭时 /adminapi/ai/mcp 直接拒绝访问',
    token: '客户端请求头：Authorization: Bearer <Token>；MCP 客户端填上面地址即可。',
    productEnabled: '搜索/详情/字段/价格/库存/上下架/批量操作/商品导入',
    decorateEnabled: '装修页列表/详情/保存草稿/发布',
    analyticsEnabled: '销售汇总、销量 Top、库存预警',
    orderEnabled: '订单查询/详情、后台备注（不含退款/取消）',
    memberEnabled: '会员搜索、会员详情',
    contentEnabled: '文章/公告列表与详情',
    approvalExempt:
      '开启后所有 MCP 操作免审批直接执行，下方各项审批开关被覆盖；与审批中心页的「免审核」开关是同一状态',
    priceChangePct: '0 表示不限制；超过则转审批',
    priceChangeAmount: '单次价格变动金额上限',
    stockChangeCap: '0 表示不限制；超过则转审批',
    requireApprovalBatch: '商品批量移入回收站、彻底删除前需审批',
    requireApprovalImport: '批量创建商品前需审批',
  },
  numberLimits: {
    priceChangePct: { min: 0 },
    priceChangeAmount: { min: 0 },
    stockChangeCap: { min: 0 },
  },
  defaults: {
    enabled: false,
    token: '',
    productEnabled: true,
    decorateEnabled: false,
    analyticsEnabled: true,
    orderEnabled: false,
    memberEnabled: false,
    contentEnabled: false,
    priceChangePct: 10,
    priceChangeAmount: 1000,
    stockChangeCap: 1000,
    requireApprovalPrice: true,
    requireApprovalPublish: true,
    requireApprovalBatch: true,
    requireApprovalImport: true,
    approvalExempt: false,
  },
  renderers: {
    endpoint: (context) => <EndpointField {...context} />,
    token: (context) => <TokenField {...context} />,
  },
};

/** AutoConfigPage 只对 labels/sections 做 t()，fieldHelp 需在页面侧翻译（原页面文案为中文原文，t() 后备即原文）。 */
const translateMap = (
  source: Record<string, string>,
  t: (key: string, params?: Record<string, string | number>) => string,
) =>
  Object.fromEntries(Object.entries(source).map(([key, value]): [string, string] => [key, t(value)]));

export default function AiMcpSettings() {
  const { t } = useI18n();
  return (
    <AutoConfigPage
      title={def.title}
      getApi={def.getApi}
      saveApi={def.saveApi}
      sections={def.sections}
      labels={def.labels}
      fieldHelp={translateMap(def.fieldHelp, t)}
      numberLimits={def.numberLimits}
      defaults={def.defaults}
      renderers={def.renderers}
    />
  );
}
