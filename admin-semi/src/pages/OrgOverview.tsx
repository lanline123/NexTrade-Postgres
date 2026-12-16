// 我方新增（万象互联 P1）：组织概览页（万象互联 → 组织概览）。
// 样式收敛（2026-12-16）：接入 AdminPage 基座；标题行与外部留白归
// AdminLayout（.page-heading + .page-content 15/20/20），本页不再自带
// 标题与 padding，与其他页面同形。
import { useEffect, useState } from 'react';
import { Card, Descriptions, Tag, Toast } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import { normalizeFederationSettings } from '../federation';
import AdminPage from '../framework/AdminPage';

interface HubOverview {
  settings?: Record<string, any>;
  linksPending?: number;
  linksActive?: number;
  linksDisabled?: number;
  credentials?: number;
  aggregationProducts?: number;
}

/** 组织概览：GET /hub/overview 计数卡片 + 当前联邦设置摘要。 */
export default function OrgOverview() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<HubOverview | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await apiGet<HubOverview>('/hub/overview');
        setOverview(data || {});
      } catch (error) {
        Toast.error({ content: error instanceof Error ? error.message : t('加载组织概览失败') });
      } finally {
        setLoading(false);
      }
    })();
  }, [t]);

  const settings = normalizeFederationSettings(overview?.settings);
  const cards: Array<{ label: string; value: number; color: string }> = [
    { label: '待审批连接', value: overview?.linksPending || 0, color: 'orange' },
    { label: '已激活连接', value: overview?.linksActive || 0, color: 'green' },
    { label: '已停用连接', value: overview?.linksDisabled || 0, color: 'grey' },
    { label: 'API 凭证', value: overview?.credentials || 0, color: 'blue' },
    { label: '聚合商品', value: overview?.aggregationProducts || 0, color: 'violet' },
  ];
  const boolTag = (value: boolean) => (
    <Tag color={value ? 'green' : 'grey'}>{value ? t('开') : t('关')}</Tag>
  );

  return (
    <AdminPage variant="detail" state={loading ? 'loading' : 'ready'}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 16,
        }}
      >
        {cards.map((card) => (
          <Card key={card.label} style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 28, fontWeight: 600 }}>{card.value}</div>
            <Tag color={card.color as any} style={{ marginTop: 8 }}>
              {t(card.label)}
            </Tag>
          </Card>
        ))}
      </div>

      <Card title={t('当前联邦设置')}>
        <Descriptions
          row
          data={[
            { key: t('总开关'), value: boolTag(settings.enabled) },
            { key: t('实例名称'), value: settings.instanceName || '-' },
            { key: t('实例 UUID'), value: settings.instanceUuid || '-' },
            { key: t('对外地址'), value: settings.instanceBaseUrl || '-' },
            { key: t('对外供货'), value: boolTag(settings.capabilities.supplyOut) },
            { key: t('接入供货'), value: boolTag(settings.capabilities.supplyIn) },
            { key: t('全联邦'), value: boolTag(settings.capabilities.federation) },
            { key: t('商品模块'), value: boolTag(settings.modules.product) },
            { key: t('会员模块'), value: boolTag(settings.modules.member) },
            { key: t('订单模块'), value: boolTag(settings.modules.order) },
          ]}
        />
      </Card>
    </AdminPage>
  );
}
