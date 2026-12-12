import { useEffect, useState } from 'react';
import { Card, Table, Tag } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';

/**
 * 会员权益总览（原版有 · v6 MemberBenefitService 只读座位）：
 * 全部等级解析后的生效权益（折扣/赠分倍率/包邮），数据源
 * GET /user/memberBenefit/list。编辑仍走会员等级面三字段，
 * 本面板不提供第二套写入口。
 */
interface MemberBenefitRow {
  rankId: number;
  rankName: string;
  discount?: number | string | null;
  pointMultiplier: number | string;
  freeShipping: boolean;
  userRights: string;
}

export default function MemberBenefitPanel() {
  const { t } = useI18n();
  const [rows, setRows] = useState<MemberBenefitRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiGet<MemberBenefitRow[]>('/user/memberBenefit/list')
      .then((data) => {
        if (!cancelled) setRows(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Card shadows="hover" className="table-card" style={{ marginTop: 16 }}>
      <div style={{ fontWeight: 600, marginBottom: 12 }}>{t('会员权益总览')}</div>
      <Table
        loading={loading}
        dataSource={rows}
        rowKey={(row?: MemberBenefitRow) => String(row?.rankId ?? 0)}
        pagination={false}
        empty={loading ? undefined : t('暂无数据')}
        columns={[
          { title: t('会员等级'), dataIndex: 'rankName', width: 180 },
          {
            title: t('会员折扣'),
            dataIndex: 'discount',
            width: 140,
            render: (val: any) =>
              val !== null && val !== undefined && Number(val) > 0
                ? t('会员折扣{discount}折', { discount: Number(val) })
                : '--',
          },
          {
            title: t('多倍积分'),
            dataIndex: 'pointMultiplier',
            width: 140,
            render: (val: any) => t('{point}倍会员积分', { point: Number(val ?? 1) }),
          },
          {
            title: t('包邮'),
            dataIndex: 'freeShipping',
            width: 120,
            render: (val: any) =>
              val ? <Tag color="green">{t('享受会员包邮')}</Tag> : '--',
          },
          { title: t('会员权益'), dataIndex: 'userRights' },
        ]}
      />
    </Card>
  );
}
