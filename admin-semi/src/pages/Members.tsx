import { useEffect, useState } from 'react';
import {
  Avatar,
  Button,
  Dropdown,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost, apiUpload, getToken, isDemo } from '../api';
import { resetUserTwoFactor } from '../twoFactor';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import { StatusBadge } from '../framework/ListControls';
import { formatListAmount } from '../framework/valueFormat';
import { BadgeCheck, UserCheck, Users } from 'lucide-react';
import TagFilter from '../framework/TagFilter';
import type { ColumnConfig } from '../framework/types';
import type { MemberRow } from '../types';
import {
  MemberAccountDrawer,
  MemberDetailDrawer,
  MemberFundModal,
  MemberOrdersDrawer,
  MemberTagsDrawer,
} from '../components/MemberDrawers';
import BlacklistAddModal from '../components/BlacklistAddModal';
import { confirmDelete } from '../framework/confirm';

const { Text } = Typography;

type MemberAction = 'detail' | 'tags' | 'orders' | 'account' | null;

function MemberStatusSwitch({ record, onToggle }: { record: MemberRow; onToggle: (enabled: boolean) => void }) {
  const { t } = useI18n();
  // 受控于行数据（原先 useState 只取挂载初值，翻页/筛选后行复用会回显上一行状态）
  const [checked, setChecked] = useState(record.status === 1);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    setChecked(record.status === 1);
  }, [record.userId, record.status]);

  const doToggle = async (next: boolean) => {
    if (pending || next === checked) return;
    setPending(true);
    try {
      await apiPost('/user/user/updateField', {
        id: record.userId,
        field: 'status',
        val: next ? 1 : 0,
      });
      setChecked(next);
      onToggle(next);
      Toast.success({ content: next ? t('已启用') : t('已禁用') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setPending(false);
    }
  };

  const toggle = async (next: boolean) => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    // 禁用方向影响该会员登录/下单，须二次确认；启用直通
    if (!next) {
      confirmDelete({
        title: t('禁用会员'),
        content: t('确定禁用会员「{name}」？禁用后该会员将无法登录与下单。', {
          name: record.username || String(record.userId),
        }),
        onOk: () => doToggle(false),
      });
      return;
    }
    await doToggle(true);
  };

  return <Switch loading={pending} aria-label={t('是否启用') + ' · ' + record.username} checked={checked} onChange={toggle} size="small" />;
}

const buildColumns = (
  t: (key: string, params?: Record<string, string | number>) => string,
  onToggle: (enabled: boolean) => void,
): ColumnConfig<MemberRow>[] => [
  {
    title: '客户',
    dataIndex: 'username',
    width: 250,
    render: (value: string, record) => (
      <div className="member-cell">
        {record.avatar ? (
          <Avatar src={record.avatar} size="small" />
        ) : (
          <Avatar style={{ color: 'var(--accent-ink)', background: 'var(--accent-soft)' }} size="small">
            {(record.nickname || value || 'U').slice(0, 1).toUpperCase()}
          </Avatar>
        )}
        <div>
          <div className="member-name-line">
            <span>{record.nickname || value}</span>
            {record.mark ? <Tag color="red" size="small">{t('标记')}</Tag> : null}
          </div>
          <Text type="tertiary" size="small">
            {record.mobile || `ID ${record.userId}`}
          </Text>
          {record.fromTagName && (
            <div>
              <Tag color="blue" size="small">
                {record.fromTagName}
              </Tag>
            </div>
          )}
        </div>
      </div>
    ),
  },
  {
    title: '等级 / 是否认证',
    dataIndex: 'rankName',
    width: 150,
    render: (value: string, record) => (
      <div className="member-rank-cell">
        <span>{value || t('普通会员')}</span>
        <StatusBadge tone={record.isCompanyAuth ? 'positive' : 'neutral'}>
          {record.isCompanyAuth ? t('已认证') : t('未认证')}
        </StatusBadge>
      </div>
    ),
  },
  {
    title: '资产',
    dataIndex: 'balance',
    width: 170,
    render: (value: string, record) => (
      <div className="member-asset-cell">
        <div className="money">{formatListAmount(value)}</div>
        {Number(record.frozenBalance || 0) > 0 && (
          <Text type="tertiary" size="small">
            {t('冻结 ¥ {amount}', { amount: Number(record.frozenBalance) || 0 })}
          </Text>
        )}
        <Text type="tertiary" size="small">
          {t('消费积分 {points}', { points: record.points ?? 0 })}
        </Text>
      </div>
    ),
  },
  {
    title: '累计消费金额 / 笔数',
    dataIndex: 'orderAmount',
    width: 190,
    render: (value: string, record) => (
      <div className="member-asset-cell">
        <div className="money">{formatListAmount(value)}</div>
        <Text type="tertiary" size="small">
          {t('{count} 笔', { count: record.orderCount ?? 0 })}
        </Text>
      </div>
    ),
  },
  { title: '注册日期', dataIndex: 'regTime', width: 160 },
  {
    title: '是否启用',
    dataIndex: 'status',
    width: 80,
    render: (_: unknown, record: MemberRow) => <MemberStatusSwitch record={record} onToggle={onToggle} />,
  },
];

function BatchMemberModal({
  visible,
  type,
  ids,
  onCancel,
  onSuccess,
}: {
  visible: boolean;
  type: 'rank' | 'points' | 'balance' | null;
  ids: number[];
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const [value, setValue] = useState<number | string>(0);
  const [rankId, setRankId] = useState<number | undefined>(undefined);
  const [ranks, setRanks] = useState<Array<{ rankId: number; rankName: string }>>([]);
  const [saving, setSaving] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    if (!visible || type !== 'rank' || ranks.length) return;
    apiGet<Array<{ rankId: number; rankName: string }>>('/user/userRank/list', { size: 200 })
      .then((result) => setRanks(Array.isArray(result) ? result : []))
      .catch(() => undefined);
  }, [visible, type, ranks.length]);

  const title =
    type === 'rank'
      ? t('批量修改客户等级')
      : type === 'points'
        ? t('批量增加客户积分')
        : t('批量增加客户余额');

  const submit = async () => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    if (type === 'rank' && !rankId) {
      Toast.warning({ content: t('请选择客户等级') });
      return;
    }
    // 积分/余额金额必须 > 0：原先默认 0 且无校验，忘填会提交一次 0 值「成功」，账面无变化难排查
    if ((type === 'points' || type === 'balance') && !(Number(value) > 0)) {
      Toast.warning({ content: type === 'points' ? t('请输入大于 0 的积分') : t('请输入大于 0 的金额') });
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, any> = {
        ids,
        type: type === 'rank' ? 'setRank' : type === 'points' ? 'incrPoints' : 'incrBalance',
      };
      if (type === 'rank') body.rankId = rankId;
      if (type === 'points') body.value = Number(value);
      if (type === 'balance') body.balance = Number(value);
      await apiPost('/user/user/batch', body);
      Toast.success({ content: t('批量操作成功') });
      onSuccess();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('批量操作失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={title}
      visible={visible}
      onCancel={onCancel}
      width={480}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('确认')}
          </Button>
        </Space>
      }
    >
      <div className="batch-member-form">
        <div>{t('已选择 {count} 位客户', { count: ids.length })}</div>
        {type === 'rank' && (
          <Select
            placeholder={t('请选择客户等级')}
            value={rankId}
            onChange={(next) => setRankId(Number(next))}
            optionList={ranks.map((rank) => ({ label: rank.rankName, value: rank.rankId }))}
            style={{ width: 260, marginTop: 12 }}
          />
        )}
        {type === 'points' && (
          <InputNumber
            value={value}
            min={1}
            precision={0}
            onChange={(next) => setValue(next as number)}
            style={{ width: 260, marginTop: 12 }}
          />
        )}
        {type === 'balance' && (
          <InputNumber
            value={value}
            min={0.01}
            precision={2}
            onChange={(next) => setValue(next as number)}
            style={{ width: 260, marginTop: 12 }}
          />
        )}
      </div>
    </Modal>
  );
}

function BatchTagModal({
  visible,
  userIds,
  onCancel,
  onSuccess,
}: {
  visible: boolean;
  userIds: number[];
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const [tagIds, setTagIds] = useState<Array<string | number>>([]);
  const [saving, setSaving] = useState(false);
  const { t } = useI18n();

  const submit = async () => {
    if (!tagIds.length) {
      Toast.warning({ content: t('请选择标签') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/user/userMemberTag/batchBindTags', {
        userIds,
        tagIds: tagIds.map(Number),
      });
      Toast.success({ content: t('批量打标签成功') });
      onSuccess();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('批量打标签失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t('批量打标签')}
      visible={visible}
      onCancel={onCancel}
      width={520}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('确认')}
          </Button>
        </Space>
      }
    >
      <div style={{ marginBottom: 8 }}>{t('已选择 {count} 位客户', { count: userIds.length })}</div>
      <TagFilter value={tagIds} onChange={setTagIds} width={360} />
    </Modal>
  );
}

export default function Members() {
  const { t } = useI18n();
  const [activeMember, setActiveMember] = useState<MemberRow | null>(null);
  const [action, setAction] = useState<MemberAction>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [batchType, setBatchType] = useState<'rank' | 'points' | 'balance' | null>(null);
  const [batchIds, setBatchIds] = useState<number[]>([]);
  const [batchClear, setBatchClear] = useState<(() => void) | null>(null);
  const [summary, setSummary] = useState({ total: 0, enabled: 0, certified: 0 });
  const [editRequest, setEditRequest] = useState<MemberRow | null>(null);
  const [fundMember, setFundMember] = useState<MemberRow | null>(null);
  const [batchTagVisible, setBatchTagVisible] = useState(false);
  const [batchTagIds, setBatchTagIds] = useState<number[]>([]);
  /** 加入黑名单：批量（会员列表勾选）与单个（行操作）共用 BlacklistAddModal。 */
  const [blacklistBatchIds, setBlacklistBatchIds] = useState<number[] | null>(null);
  const [blacklistSingle, setBlacklistSingle] = useState<MemberRow | null>(null);
  /** 批量导入会员（对齐旧版 ImportUser.vue：下载模板 + 上传 Excel + 错误数据下载）。 */
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);

  const startBatch = (type: 'rank' | 'points' | 'balance', rows: MemberRow[], clear: () => void) => {
    setBatchType(type);
    setBatchIds(rows.map((row) => row.userId));
    setBatchClear(() => clear);
  };

  const closeBatch = () => {
    setBatchType(null);
    setBatchIds([]);
  };

  const open = (next: MemberAction, record: MemberRow) => {
    setActiveMember(record);
    setAction(next);
  };

  const close = () => {
    setAction(null);
    setActiveMember(null);
  };

  return (
    <>
      <div className="member-overview">
        <div className="member-overview-item">
          <span><Users size={16} aria-hidden="true" />{t('客户总数')}</span>
          <b>{summary.total.toLocaleString()}</b>
        </div>
        <div className="member-overview-item">
          <span><UserCheck size={16} aria-hidden="true" />{t('当前页启用')}</span>
          <b>{summary.enabled}</b>
        </div>
        <div className="member-overview-item">
          <span><BadgeCheck size={16} aria-hidden="true" />{t('当前页企业认证')}</span>
          <b>{summary.certified}</b>
        </div>
      </div>

      <ListPage<MemberRow>
        key={reloadKey}
        api="/user/user/list"
        rowKey="userId"
        pageSize={10}
        showEdit={false}
        actionWidth={184}
        selectable
        filterLayout="popover"
        onDataLoaded={({ total, rows }) =>
          setSummary({
            total,
            enabled: rows.filter((row) => row.status === 1).length,
            certified: rows.filter((row) => row.isCompanyAuth === 1).length,
          })
        }
        editRequest={editRequest}
        onEditRequestHandled={() => setEditRequest(null)}
        batchActions={(rows, clear) => (
          <Space>
            <Button
              size="small"
              onClick={() => {
                setBatchTagIds(rows.map((row) => row.userId));
                setBatchTagVisible(true);
              }}
            >
              {t('批量打标签')}
            </Button>
            <Button size="small" onClick={() => startBatch('rank', rows, clear)}>
              {t('批量改等级')}
            </Button>
            <Button size="small" onClick={() => startBatch('points', rows, clear)}>
              {t('批量加积分')}
            </Button>
            <Button size="small" onClick={() => startBatch('balance', rows, clear)}>
              {t('批量加余额')}
            </Button>
            <Button
              size="small"
              type="danger"
              onClick={() => setBlacklistBatchIds(rows.map((row) => row.userId))}
            >
              {t('加入黑名单')}
            </Button>
          </Space>
        )}
        toolbarExtra={
          <Button onClick={() => setImportOpen(true)}>{t('导入会员')}</Button>
        }
        filters={[
          {
            field: 'keyword',
            label: '客户信息',
            type: 'input',
            placeholder: '客户名称 / 手机号 / 邮箱',
            width: 260,
          },
          {
            field: 'fromTag',
            label: '客户筛选',
            type: 'select',
            width: 140,
            options: [
              { label: '微信公众号', value: 1 },
              { label: '微信小程序', value: 2 },
              { label: 'H5', value: 3 },
              { label: 'PC', value: 4 },
              { label: 'APP', value: 5 },
            ],
          },
          {
            field: 'balance',
            label: '余额大于',
            type: 'number',
            width: 130,
          },
          {
            field: 'pointsGt',
            label: '积分大于',
            type: 'number',
            width: 130,
          },
          {
            field: 'pointsLt',
            label: '积分小于',
            type: 'number',
            width: 130,
          },
          {
            field: 'tagIds',
            label: '客户标签',
            type: 'tags',
            width: 240,
          },
        ]}
        columns={buildColumns(t, (enabled) => setSummary(current => ({
          ...current, enabled: current.enabled + (enabled ? 1 : -1),
        })))}
        rowActions={(record) => (
          <Space spacing={2}>
            <Button theme="borderless" size="small" onClick={() => open('detail', record)}>
              {t('查看')}
            </Button>
            <Dropdown
              trigger="click"
              position="bottomRight"
              menu={[
                { node: 'item', name: t('标签'), onClick: () => open('tags', record) },
                { node: 'item', name: t('查看订单'), onClick: () => open('orders', record) },
                { node: 'item', name: t('账目明细'), onClick: () => open('account', record) },
                { node: 'item', name: t('加入黑名单'), onClick: () => setBlacklistSingle(record) },
                {
                  node: 'item',
                  name: t('重置两步验证'),
                  onClick: () =>
                    confirmDelete({
                      title: t('重置两步验证'),
                      content: t('确定重置该会员的两步验证绑定？重置后该账号登录不再要求动态码。'),
                      onOk: async () => {
                        try {
                          await resetUserTwoFactor(record.userId);
                          Toast.success({ content: t('已重置') });
                        } catch (error) {
                          Toast.error({
                            content: error instanceof Error ? error.message : t('重置失败'),
                          });
                        }
                      },
                    }),
                },
              ]}
            >
              <Button theme="borderless" size="small">
                {t('更多')}
              </Button>
            </Dropdown>
          </Space>
        )}
        drawer={{
          title: '客户',
          addText: '添加客户',
          width: 560,
          labelWidth: 'auto',
          inputWidth: 420,
          createApi: '/user/user/create',
          updateApi: '/user/user/update',
          idField: 'userId',
          sections: [
            {
              key: 'basic',
              title: '客户信息',
              fields: [
                {
                  field: 'username',
                  label: t('客户名称'),
                  required: true,
                  placeholder: t('请输入客户名称'),
                  visibleWhen: (mode) => mode === 'create',
                },
                { field: 'mobile', label: t('手机号码'), placeholder: t('请输入手机号码') },
                { field: 'email', label: t('邮箱地址'), placeholder: t('请输入邮箱地址') },
                {
                  field: 'password',
                  label: t('新密码'),
                  placeholder: t('新增时必填，编辑留空不修改'),
                  requiredWhen: (mode) => mode === 'create',
                },
                {
                  field: 'pwdConfirm',
                  label: t('确认密码'),
                  placeholder: t('请再次输入密码'),
                  requiredWhen: (mode) => mode === 'create',
                },
                {
                  field: 'rankId',
                  label: t('客户等级'),
                  type: 'select',
                  placeholder: t('请选择客户等级'),
                  optionsApi: '/user/userRank/list',
                  optionsParams: { size: 200 },
                  optionLabel: 'rankName',
                  optionValue: 'rankId',
                },
              ],
            },
          ],
        }}
      />

      <MemberDetailDrawer
        visible={action === 'detail'}
        member={activeMember}
        onCancel={close}
        onEdit={() => {
          setEditRequest(activeMember);
          close();
        }}
        onFund={() => setFundMember(activeMember)}
      />
      <MemberTagsDrawer
        visible={action === 'tags'}
        member={activeMember}
        onCancel={close}
        onSaved={() => setReloadKey((key) => key + 1)}
      />
      <MemberOrdersDrawer visible={action === 'orders'} member={activeMember} onCancel={close} />
      <MemberAccountDrawer
        visible={action === 'account'}
        member={activeMember}
        onCancel={close}
        onFund={() => setFundMember(activeMember)}
      />

      <MemberFundModal
        visible={fundMember !== null}
        member={fundMember}
        onCancel={() => setFundMember(null)}
        onSuccess={() => {
          setFundMember(null);
          setReloadKey((key) => key + 1);
        }}
      />

      <BatchTagModal
        visible={batchTagVisible}
        userIds={batchTagIds}
        onCancel={() => setBatchTagVisible(false)}
        onSuccess={() => {
          setBatchTagVisible(false);
          setBatchTagIds([]);
          setReloadKey((key) => key + 1);
        }}
      />

      <BatchMemberModal
        visible={batchType !== null}
        type={batchType}
        ids={batchIds}
        onCancel={closeBatch}
        onSuccess={() => {
          batchClear?.();
          closeBatch();
          setReloadKey((key) => key + 1);
        }}
      />

      <BlacklistAddModal
        visible={blacklistBatchIds !== null}
        userIds={blacklistBatchIds || []}
        source={1}
        onCancel={() => setBlacklistBatchIds(null)}
        onSuccess={() => setBlacklistBatchIds(null)}
      />
      <BlacklistAddModal
        visible={blacklistSingle !== null}
        initialUser={
          blacklistSingle
            ? {
                userId: blacklistSingle.userId,
                username: blacklistSingle.username,
                nickname: blacklistSingle.nickname,
                mobile: blacklistSingle.mobile,
              }
            : null
        }
        source={0}
        onCancel={() => setBlacklistSingle(null)}
        onSuccess={() => setBlacklistSingle(null)}
      />

      <Modal
        title={t('导入会员')}
        visible={importOpen}
        onCancel={() => setImportOpen(false)}
        footer={null}
        width={520}
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <Button
            onClick={async () => {
              try {
                const res = await fetch('/adminapi/user/user/downloadUserImportTemplate', {
                  headers: { Authorization: `Bearer ${getToken()}` },
                });
                if (!res.ok) throw new Error(t('模板下载失败'));
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = '会员导入模板.xlsx';
                link.click();
                URL.revokeObjectURL(url);
              } catch (error) {
                Toast.error({ content: error instanceof Error ? error.message : t('模板下载失败') });
              }
            }}
          >
            {t('下载导入模板')}
          </Button>
          <label className="semi-upload-file" style={{ cursor: 'pointer' }}>
            <input
              type="file"
              accept=".xlsx,.xls"
              style={{ display: 'none' }}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                setImporting(true);
                try {
                  await apiUpload('/user/user/batchImport', file);
                  Toast.success({ content: t('导入成功') });
                  setImportOpen(false);
                  setReloadKey((key) => key + 1);
                } catch (error) {
                  Toast.error({ content: error instanceof Error ? error.message : t('导入失败') });
                } finally {
                  setImporting(false);
                }
              }}
            />
            <Button theme="solid" type="primary" loading={importing}>
              {t('选择 Excel 文件并导入')}
            </Button>
          </label>
          <Text type="tertiary" size="small">
            {t('按模板填写会员信息后导入。')}
          </Text>
        </div>
      </Modal>
    </>
  );
}