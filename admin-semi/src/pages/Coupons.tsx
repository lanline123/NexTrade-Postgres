import { useEffect, useState } from 'react';
import {
  Avatar,
  Button,
  DatePicker,
  Pagination,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Radio,
  RadioGroup,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { ArrowRight, CircleAlert, Crown, Gift, JapaneseYen, Percent, RefreshCw, Search, Tickets, Trash2 } from 'lucide-react';
import './Coupons.css';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import AdminPage from '../framework/AdminPage';
import FormDrawer from '../framework/FormDrawer';
import type { FormDrawerConfig } from '../framework/types';
import ProductPicker from '../components/ProductPicker';
import SendUserSelector from '../components/SendUserSelector';
import MultilingualField from '../components/MultilingualField';
import { confirmAction, confirmDelete } from '../framework/confirm';

const { Text } = Typography;

interface CouponRow {
  couponId: number;
  couponName?: string;
  couponType?: number;
  isNewUser?: number;
  couponMoney?: number;
  couponDiscount?: number;
  reduceType?: number;
  couponUnit?: number;
  minOrderAmount?: number;
  isShow?: number;
  sendType?: number;
  delayDay?: number;
  useDay?: number;
  useStartDate?: string | number;
  useEndDate?: string | number;
  receiveNum?: number;
  sendNum?: number;
  status?: number;
  limitUserRank?: number[];
}

interface CouponUser {
  userId: number;
  username?: string;
  nickname?: string;
  mobile?: string;
}

const statuses = ['全部', '进行中', '未开始', '已过期'];
const pageSize = 10;
const initialQuery = { page: 1, status: 0, keyword: '' };

// The backend parses coupon dates as UTC+8.
function couponDate(value?: string | number) {
  if (!value || value === '0') return '';
  if (isNaN(Number(value))) return String(value);
  return new Date((Number(value) + 8 * 3600) * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

const QUICK_CARDS = [
  { title: '满减券', desc: '满 100 元减 20 元', icon: JapaneseYen, preset: { couponType: 1, isNewUser: 0 } },
  { title: '折扣券', desc: '满 100 元享 8 折', icon: Percent, preset: { couponType: 2, isNewUser: 0 } },
  { title: '新人专享券', desc: '新客专享，每人限领一张', icon: Gift, preset: { couponType: 1, isNewUser: 1 } },
  { title: '会员专享券', desc: '按会员等级设置权益', icon: Crown, preset: { couponType: 1, isNewUser: 2 } },
];

const DEFAULT_FORM = {
  couponType: 1,
  isNewUser: 0,
  couponName: '',
  couponUnit: 1,
  reduceType: 1,
  minOrderAmount: 100,
  couponMoney: 20,
  couponDiscount: 8,
  maxOrderAmount: 0,
  sendType: 1,
  useStartDate: '',
  useEndDate: '',
  delayDay: 0,
  useDay: 30,
  sendNum: 1000,
  limitNum: 0,
  limitUserRank: [] as number[],
  sendUserTarget: { scope: 0, userIds: [], users: [], rankIds: [], tagIds: [], tagMatchMode: 0 },
  sendRange: 0,
  sendRangeData: [] as number[],
  isShow: 1,
  couponDesc: '',
};

export default function Coupons() {
  const { t } = useI18n();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<CouponRow[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updating, setUpdating] = useState<number[]>([]);
  const [editing, setEditing] = useState<number>();
  const filtered = !!(query.keyword || query.status);
  const reload = () => setQuery(q => ({ ...q }));
  const reset = () => { setSearch(''); setQuery(initialQuery); };

  useEffect(() => {
    const timer = setTimeout(() => {
      const keyword = search.trim();
      setQuery(q => keyword === q.keyword ? q : { ...q, keyword, page: 1 });
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setSelected([]);
    setError('');
    apiGet<{ records: CouponRow[]; total: number }>('/promotion/coupon/list', {
      ...query, status: query.status || undefined, pageSize,
    }).then(result => {
      if (!current) return;
      const lastPage = Math.max(1, Math.ceil(result.total / pageSize));
      if (query.page > lastPage) {
        setQuery({ ...query, page: lastPage });
        return;
      }
      setRows(result.records);
      setTotal(result.total);
    }).catch(err => {
      if (current) setError(err.message || t('加载失败'));
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [query]);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [drawerInitial, setDrawerInitial] = useState<Record<string, any>>({ ...DEFAULT_FORM });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [rankOptions, setRankOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [issueTarget, setIssueTarget] = useState<CouponRow | null>(null);
  const [issueType, setIssueType] = useState<'USER' | 'RANK'>('USER');
  const [issueUserKeyword, setIssueUserKeyword] = useState('');
  const [issueUsers, setIssueUsers] = useState<CouponUser[]>([]);
  const [issueUserIds, setIssueUserIds] = useState<number[]>([]);
  const [issueRankIds, setIssueRankIds] = useState<number[]>([]);
  const [issueSubmitting, setIssueSubmitting] = useState(false);
  const [logTarget, setLogTarget] = useState<CouponRow | null>(null);
  const [logRows, setLogRows] = useState<any[]>([]);
  const [logLoading, setLogLoading] = useState(false);

  useEffect(() => {
    apiGet<any>('/promotion/coupon/config')
      .then((result) => {
        const ranks = result?.rankList || [];
        setRankOptions(ranks.map((rank: any) => ({ label: rank.rankName, value: rank.rankId })));
      })
      .catch(() => undefined);
  }, []);


  const openCreate = (preset: Record<string, any>) => {
    setDrawerMode('create');
    setEditingId(null);
    setDrawerInitial({ ...DEFAULT_FORM, ...preset, limitNum: preset.isNewUser === 1 ? 1 : 0 });
    setDrawerOpen(true);
  };

  const openEdit = async (row: CouponRow) => {
    setEditing(row.couponId);
    try {
      const detail = await apiGet<CouponRow>('/promotion/coupon/detail', { id: row.couponId });
      setDrawerMode('edit');
      setEditingId(row.couponId);
      setDrawerInitial({ ...DEFAULT_FORM, ...detail,
        useStartDate: couponDate(detail.useStartDate), useEndDate: couponDate(detail.useEndDate) });
      setDrawerOpen(true);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载失败') });
    } finally {
      setEditing(undefined);
    }
  };

  const drawerConfig: FormDrawerConfig = {
      title: drawerMode === 'create' ? '添加优惠券' : '优惠券',
      width: 760,
      labelWidth: 130,
      createApi: '/promotion/coupon/create',
      updateApi: '/promotion/coupon/update',
      idField: 'couponId',
      sections: [
        {
          key: 'basic',
          title: '基础信息',
          fields: [
            {
              field: 'couponType',
              label: t('优惠券类型'),
              type: 'radio',
              options: [
                { label: t('满减券（例：满100减20）'), value: 1 },
                { label: t('折扣券（例：满100打8折）'), value: 2 },
              ],
            },
            {
              field: 'couponName',
              label: t('优惠券名称'),
              required: true,
              placeholder: t('请输入优惠券名称'),
              type: 'custom',
              render: ({ formApi, values }) => (
                <MultilingualField
                  value={values.couponName}
                  onChange={(next) => formApi?.setValue('couponName', next)}
                  dataId={editingId ?? 0}
                  dataType={10}
                  maxlength={60}
                  placeholder={t('请输入优惠券名称')}
                />
              ),
            },
            {
              field: 'reduceType',
              label: t('优惠内容'),
              type: 'custom',
              render: ({ formApi, values }) => (
                <div className="coupon-form-content">
                  <Space>
                    <Radio
                      checked={Number(values.reduceType) === 1}
                      onChange={() => formApi?.setValue('reduceType', 1)}
                    >
                      {t('满')}
                    </Radio>
                    <InputNumber
                      size="small"
                      min={0}
                      style={{ width: 130 }}
                      disabled={Number(values.reduceType) === 2}
                      value={Number(values.minOrderAmount ?? 0)}
                      onChange={(next) => formApi?.setValue('minOrderAmount', Number(next ?? 0))}
                    />
                    <Select
                      size="small"
                      style={{ width: 90 }}
                      disabled={Number(values.reduceType) === 2}
                      value={Number(values.couponUnit ?? 1)}
                      optionList={[
                        { label: t('元'), value: 1 },
                        { label: t('件'), value: 2 },
                      ]}
                      onChange={(next) => formApi?.setValue('couponUnit', Number(next))}
                    />
                    <Text>{Number(values.couponType) === 1 ? t('减') : t('打')}</Text>
                    {Number(values.couponType) === 1 ? (
                      <InputNumber
                        size="small"
                        min={0}
                        style={{ width: 130 }}
                        disabled={Number(values.reduceType) === 2}
                        value={Number(values.couponMoney ?? 0)}
                        onChange={(next) => formApi?.setValue('couponMoney', Number(next ?? 0))}
                      />
                    ) : (
                      <InputNumber
                        size="small"
                        min={0}
                        max={9.9}
                        precision={1}
                        style={{ width: 130 }}
                        disabled={Number(values.reduceType) === 2}
                        value={Number(values.couponDiscount ?? 0)}
                        onChange={(next) => formApi?.setValue('couponDiscount', Number(next ?? 0))}
                      />
                    )}
                    {Number(values.couponType) === 1 ? <Text>{t('元')}</Text> : <Text>{t('折')}</Text>}
                  </Space>
                  <Space>
                    <Radio
                      checked={Number(values.reduceType) === 2}
                      onChange={() => formApi?.setValue('reduceType', 2)}
                    >
                      {t('无门槛，')}{Number(values.couponType) === 1 ? t('减') : t('打')}
                    </Radio>
                    {Number(values.couponType) === 1 ? (
                      <InputNumber
                        size="small"
                        min={0}
                        style={{ width: 130 }}
                        disabled={Number(values.reduceType) === 1}
                        value={Number(values.couponMoney ?? 0)}
                        onChange={(next) => formApi?.setValue('couponMoney', Number(next ?? 0))}
                      />
                    ) : (
                      <InputNumber
                        size="small"
                        min={0}
                        max={9.9}
                        precision={1}
                        style={{ width: 130 }}
                        disabled={Number(values.reduceType) === 1}
                        value={Number(values.couponDiscount ?? 0)}
                        onChange={(next) => formApi?.setValue('couponDiscount', Number(next ?? 0))}
                      />
                    )}
                    {Number(values.couponType) === 1 ? <Text>{t('元')}</Text> : <Text>{t('折')}</Text>}
                  </Space>
                </div>
              ),
            },
            {
              field: 'maxOrderAmount',
              label: t('优惠上限'),
              type: 'custom',
              visibleWhen: (_, values) => Number(values.couponType) === 2,
              render: ({ formApi, values }) => (
                  <div className="coupon-form-content">
                    <InputNumber
                      style={{ width: 180 }}
                      min={0}
                      value={Number(values.maxOrderAmount ?? 0)}
                      onChange={(next) => formApi?.setValue('maxOrderAmount', Number(next ?? 0))}
                    />
                    <Text type="tertiary" size="small">
                      {t('最多可打折的金额, 默认 0 表示无限制')}
                    </Text>
                  </div>
                ),
            },
            {
              field: 'sendType',
              label: t('用券时间'),
              type: 'custom',
              render: ({ formApi, values }) => (
                <div className="coupon-form-content">
                  <Space>
                    <Radio
                      checked={Number(values.sendType) === 1}
                      onChange={() => formApi?.setValue('sendType', 1)}
                    >
                      {t('固定时间段')}
                    </Radio>
                    <DatePicker
                      type="dateTimeRange"
                      format="yyyy-MM-dd HH:mm:ss"
                      placeholder={[t('开始时间'), t('结束时间')]}
                      disabled={Number(values.sendType) === 0}
                      value={values.useStartDate && values.useEndDate ? [values.useStartDate, values.useEndDate] : []}
                      onChange={(_, formatted) => {
                        const [start, end] = Array.isArray(formatted) ? formatted : [];
                        formApi?.setValue('useStartDate', start || '');
                        formApi?.setValue('useEndDate', end || '');
                      }}
                    />
                  </Space>
                  <Space>
                    <Radio
                      checked={Number(values.sendType) === 0}
                      onChange={() => formApi?.setValue('sendType', 0)}
                    >
                      {t('领券后')}
                    </Radio>
                    <InputNumber
                      size="small"
                      min={0}
                      precision={0}
                      style={{ width: 100 }}
                      disabled={Number(values.sendType) === 1}
                      value={Number(values.delayDay ?? 0)}
                      onChange={(next) => formApi?.setValue('delayDay', Number(next ?? 0))}
                    />
                    <Text>{t('天生效，有效期')}</Text>
                    <InputNumber
                      size="small"
                      min={0}
                      precision={0}
                      style={{ width: 120 }}
                      disabled={Number(values.sendType) === 1}
                      value={Number(values.useDay ?? 0)}
                      onChange={(next) => formApi?.setValue('useDay', Number(next ?? 0))}
                    />
                    <Text>{t('天')}</Text>
                  </Space>
                  <Text type="tertiary" size="small">
                    {t('领券后默认0天生效, 表示立即生效')}
                  </Text>
                </div>
              ),
            },
            {
              field: 'sendNum',
              label: t('发放总量'),
              type: 'number',
              initValue: 1000,
              extraText: t('修改优惠券总量时只能增加不能减少，请谨慎设置。'),
            },
            {
              field: 'limitNum',
              label: t('领取次数限制'),
              type: 'number',
              initValue: 0,
              extraText: t('限制每个用户最多可领次数, 默认 0 表示无领取限制（新人专享券仅限领取一次）'),
            },
            {
              field: 'isNewUser',
              label: t('领取客户限制'),
              type: 'radio',
              options: [
                { label: t('无限制'), value: 0 },
                { label: t('新人专享'), value: 1 },
                { label: t('会员专享'), value: 2 },
              ],
            },
            {
              field: 'limitUserRank',
              label: t('会员等级'),
              type: 'custom',
              visibleWhen: (_, values) => Number(values.isNewUser) === 2,
              render: ({ formApi, values }) => (
                  <Select
                    placeholder={t('请选择')}
                    multiple
                    style={{ width: 300 }}
                    optionList={rankOptions}
                    value={(values.limitUserRank as number[]) || []}
                    onChange={(next) => formApi?.setValue('limitUserRank', (next as number[]) || [])}
                  />
                ),
            },
            {
              field: 'sendRange',
              label: t('适用商品'),
              type: 'custom',
              render: ({ formApi, values }) => (
                <div className="coupon-form-content">
                  <RadioGroup
                    value={Number(values.sendRange ?? 0)}
                    onChange={(event) => formApi?.setValue('sendRange', Number(event.target.value))}
                  >
                    <Radio value={0}>{t('全部商品')}</Radio>
                    <Radio value={1}>{t('指定商品')}</Radio>
                  </RadioGroup>
                  {Number(values.sendRange) === 1 ? (
                    <ProductPicker
                      value={(values.sendRangeData as number[]) || []}
                      onChange={(ids) => formApi?.setValue('sendRangeData', ids)}
                      max={200}
                    />
                  ) : null}
                </div>
              ),
            },
            {
              field: 'isShow',
              label: t('是否公开展示'),
              type: 'radio',
              options: [
                { label: t('是'), value: 1 },
                { label: t('否'), value: 0 },
              ],
            },
            {
              field: 'couponDesc',
              label: t('券使用说明'),
              type: 'custom',
              render: ({ formApi, values }) => (
                <MultilingualField
                  value={values.couponDesc}
                  onChange={(next) => formApi?.setValue('couponDesc', next)}
                  dataId={editingId ?? 0}
                  dataType={11}
                  type="textarea"
                  placeholder={t('请输入券使用说明')}
                />
              ),
            },
            {
              field: 'sendUserTarget',
              label: t('领取人群'),
              type: 'custom',
              render: ({ formApi, values }) => (
                <SendUserSelector
                  value={values.sendUserTarget}
                  onChange={(next) => formApi?.setValue('sendUserTarget', next)}
                />
              ),
            },
          ],
        },
      ],
};

  const saveCoupon = async (payload: Record<string, any>) => {
    if (!String(payload.couponName || '').trim()) {
      Toast.error({ content: t('优惠券名称不能为空') });
      return;
    }
    if (Number(payload.sendType) === 1 && (!payload.useStartDate || !payload.useEndDate)) {
      Toast.warning({ content: t('请选择有效期') });
      return;
    }
    setSaving(true);
    try {
      const body = {
        ...payload,
        couponType: Number(payload.couponType),
        isNewUser: Number(payload.isNewUser || 0),
        reduceType: Number(payload.reduceType),
        couponUnit: Number(payload.couponUnit || 1),
        minOrderAmount: Number(payload.minOrderAmount ?? 0),
        couponMoney: Number(payload.couponMoney ?? 0),
        couponDiscount: Number(payload.couponDiscount ?? 0),
        maxOrderAmount: Number(payload.maxOrderAmount ?? 0),
        sendType: Number(payload.sendType),
        sendNum: Number(payload.sendNum ?? 0),
        limitNum: Number(payload.isNewUser) === 1 ? 1 : Number(payload.limitNum ?? 0),
        isShow: Number(payload.isShow ?? 1),
        sendRange: Number(payload.sendRange ?? 0),
        sendRangeData: Number(payload.sendRange) === 1 ? payload.sendRangeData || [] : [],
        limitUserRank: Number(payload.isNewUser) === 2 ? payload.limitUserRank || [] : [],
        // 领取人群（对齐旧版 SendUserSelector → memberRange/memberMarks/sendUserTarget）
        sendUserTarget: payload.sendUserTarget || { scope: 0, userIds: [], users: [], rankIds: [], tagIds: [], tagMatchMode: 0 },
        memberRange: payload.sendUserTarget?.scope === 1 ? 1 : 0,
        memberMarks: payload.sendUserTarget?.scope === 1 ? payload.sendUserTarget?.tagIds || [] : [],
      };
      if (drawerMode === 'edit' && editingId) {
        await apiPost('/promotion/coupon/update', { ...body, couponId: editingId });
      } else {
        await apiPost('/promotion/coupon/create', body);
      }
      Toast.success({ content: drawerMode === 'edit' ? t('更新成功') : t('创建成功') });
      setDrawerOpen(false);
      reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const updateField = async (row: CouponRow, field: string, value: unknown) => {
    setUpdating(ids => [...ids, row.couponId]);
    try {
      await apiPost('/promotion/coupon/updateField', { id: row.couponId, field, value });
      setRows(items => items.map(item => item.couponId === row.couponId ? { ...item, [field]: value } : item));
      Toast.success({ content: t('修改成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('修改失败') });
    } finally {
      setUpdating(ids => ids.filter(id => id !== row.couponId));
    }
  };

  const deleteCoupon = (row: CouponRow) => {
    confirmDelete({
      title: t('确认删除该优惠券吗？'),
      onOk: async () => {
        try {
          await apiPost('/promotion/coupon/del', { id: row.couponId });
          Toast.success({ content: t('删除成功') });
          reload();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
        }
      },
    });
  };

  const openIssue = (row: CouponRow) => {
    setIssueType('USER');
    setIssueUserIds([]);
    setIssueRankIds([]);
    setIssueUserKeyword('');
    setIssueUsers([]);
    setIssueTarget(row);
  };

  const searchIssueUsers = (keyword = '') => {
    apiGet<{ records?: CouponUser[] }>('/user/user/list', { page: 1, size: 20, keyword })
      .then((result) => setIssueUsers(result.records || []))
      .catch(() => undefined);
  };

  const submitIssue = async () => {
    if (!issueTarget) return;
    const payload: Record<string, any> = { couponId: issueTarget.couponId, issueType };
    if (issueType === 'USER') {
      if (!issueUserIds.length) {
        Toast.warning({ content: t('请选择发放会员') });
        return;
      }
      payload.userIds = issueUserIds;
    } else {
      if (!issueRankIds.length) {
        Toast.warning({ content: t('请选择会员等级') });
        return;
      }
      payload.rankIds = issueRankIds;
    }
    setIssueSubmitting(true);
    try {
      const preview = await apiPost<any>('/promotion/coupon/issue/preview', payload);
      confirmAction({
        title: t('确认发放'),
        content: preview?.failCount
          ? t('优惠券发放总量总计：{count} 张，预计失败 {fail} 张。请确认是否发放？', { count: preview?.couponCount ?? '?', fail: preview.failCount })
          : t('优惠券发放总量总计：{count} 张。请确认是否发放？', { count: preview?.couponCount ?? '?' }),
        onOk: async () => {
          try {
            const result = await apiPost<any>('/promotion/coupon/issue/send', payload);
            if (result?.failCount > 0) {
              Toast.warning({
                content: t('优惠券发放完成，成功 {success} 张，失败 {fail} 张', { success: result.successCount, fail: result.failCount }),
              });
            } else {
              Toast.success({ content: t('发放成功') });
            }
            setIssueTarget(null);
            reload();
          } catch (error) {
            Toast.error({ content: error instanceof Error ? error.message : t('发放失败') });
          }
        },
      });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('预览失败') });
    } finally {
      setIssueSubmitting(false);
    }
  };

  const [logError, setLogError] = useState('');
  useEffect(() => {
    if (!logTarget) return;
    let current = true;
    setLogError('');
    setLogRows([]);
    setLogLoading(true);
    apiGet<any>('/promotion/coupon/issue/log', { couponId: logTarget.couponId, page: 1, size: 50 })
      .then(result => { if (current) setLogRows(result?.records || result?.list || []); })
      .catch(err => { if (current) setLogError(err.message || t('加载失败')); })
      .finally(() => { if (current) setLogLoading(false); });
    return () => { current = false; };
  }, [logTarget]);

  const batchDelete = () => confirmDelete({
    title: t('确认删除选中的 {count} 张优惠券吗？', { count: selected.length }),
    onOk: async () => {
      try {
        await apiPost('/promotion/coupon/batch', { ids: selected, type: 'del' });
        Toast.success({ content: t('批量删除成功') });
        reload();
      } catch (error) {
        Toast.error({ content: error instanceof Error ? error.message : t('批量删除失败') });
      }
    },
  });

  return (
    <AdminPage variant="list" width="fluid">
      <div className="coupons">
        <section className="cp-presets" aria-label={t('快速创建')}>
          {QUICK_CARDS.map(({ title, desc, icon: Icon, preset }) => (
            <button key={title} onClick={() => openCreate(preset)} disabled={!!editing}>
              <span className="cp-art"><Icon size={26} strokeWidth={2.4} /></span>
              <strong>{t(title)}</strong>
              <small>{t(desc)}</small>
              <span className="cp-create">{t('立即新建')} <ArrowRight size={15} /></span>
            </button>
          ))}
        </section>
        <section className="cp-panel">
          <header>
            <div className="cp-tabs">
              {statuses.map((label, status) => (
                <button key={status} aria-pressed={query.status === status}
                  onClick={() => setQuery({ status, keyword: search.trim(), page: 1 })}>
                  {t(label)}
                </button>
              ))}
            </div>
            <div className="cp-tools">
              <Input prefix={<Search size={16} />} showClear placeholder={t('搜索优惠券名称')}
                value={search} onChange={setSearch}
                onEnterPress={() => setQuery({ ...query, keyword: search.trim(), page: 1 })} />
              <Button theme="borderless" type="tertiary" icon={<RefreshCw size={16} />}
                title={t('刷新')} aria-label={t('刷新')} onClick={reload} disabled={loading} />
            </div>
          </header>
          <Spin spinning={loading}>
            {!error && rows.length > 0 ? <>
              <div className="cp-grid cp-head">
                <Checkbox aria-label={t('全选本页')} checked={selected.length === rows.length}
                  indeterminate={selected.length > 0 && selected.length < rows.length}
                  onChange={e => setSelected(e.target.checked ? rows.map(r => r.couponId) : [])} />
                {selected.length ? <div className="cp-batch">
                  {t('已选 {count} 项', { count: selected.length })}
                  <Button size="small" type="danger" onClick={batchDelete}>{t('批量删除')}</Button>
                  <Button size="small" theme="borderless" onClick={() => setSelected([])}>{t('取消选择')}</Button>
                </div> : ['优惠券', '有效期', '已领 / 总量', '状态', '公开展示', '操作'].map(label =>
                  <span key={label}>{t(label)}</span>)}
              </div>
              {rows.map(row => {
                const { couponId: id, couponName, receiveNum = 0, sendNum = 0 } = row;
                const discount = Number(row.couponType) === 2;
                const status = Number(row.status);
                const checked = selected.includes(id);
                const audience = row.isNewUser === 1 ? '新人专享' : row.isNewUser === 2 || row.limitUserRank?.length ? '会员专享' : '';
                return <article key={id} className="cp-grid cp-row" data-selected={checked}>
                  <Checkbox checked={checked} aria-label={couponName} onChange={e =>
                    setSelected(ids => e.target.checked ? [...ids, id] : ids.filter(item => item !== id))} />
                  <div className="cp-info">
                    <div className="cp-ticket" data-discount={discount}>
                      <b>{discount ? <>{Number(row.couponDiscount)}<small>{t('折')}</small></> : <><small>¥</small>{Number(row.couponMoney)}</>}</b>
                      {t(discount ? '折扣券' : '满减券')}
                    </div>
                    <div>
                      <strong title={couponName}>{couponName || '—'}</strong>
                      <small>{row.reduceType === 1 ? <>{t('满')} {Number(row.minOrderAmount)} {t(row.couponUnit === 2 ? '件' : '元')}{t('可用')}</> : t('无门槛')}
                        {audience && <em>{t(audience)}</em>}
                      </small>
                    </div>
                  </div>
                  <div className="cp-date">
                    {row.sendType === 0 ? <>
                      {row.delayDay ? t('领券后{delay}天生效', { delay: row.delayDay }) : t('领券后立即生效')}
                      <small>{t('有效期{day}天', { day: row.useDay ?? 0 })}</small>
                    </> : <>{couponDate(row.useStartDate) || '—'}<small>{t('至')} {couponDate(row.useEndDate) || '—'}</small></>}
                  </div>
                  <div className="cp-claims">
                    <span><b>{receiveNum}</b> / {sendNum || t('不限量')}</span>
                    {sendNum > 0 && <progress value={receiveNum} max={sendNum} aria-label={t('领取进度')} />}
                  </div>
                  <span className="cp-state" data-status={status}>{t(statuses[status] || '未知')}</span>
                  <div className="cp-switch">
                    <span>{t('公开展示')}</span>
                    <Switch aria-label={t('公开展示')} checked={Number(row.isShow) === 1}
                      loading={updating.includes(id)} onChange={next => updateField(row, 'isShow', next ? 1 : 0)} />
                  </div>
                  <div className="cp-actions">
                    <Button theme="borderless" size="small" loading={editing === id} disabled={!!editing} onClick={() => openEdit(row)}>{t('编辑')}</Button>
                    {status !== 3 && <Button theme="borderless" size="small" onClick={() => openIssue(row)}>{t('发放')}</Button>}
                    <Button theme="borderless" size="small" onClick={() => setLogTarget(row)}>{t('发放记录')}</Button>
                    <Button theme="borderless" size="small" type="danger" title={t('删除')} aria-label={t('删除')}
                      icon={<Trash2 size={15} />} onClick={() => deleteCoupon(row)} />
                  </div>
                </article>;
              })}
              <footer>
                {t('共 {count} 条', { count: total })}
                <Pagination size="small" currentPage={query.page} pageSize={pageSize} total={total}
                  onPageChange={page => setQuery({ ...query, page })} />
              </footer>
            </> : <div className="cp-empty">
              {!loading && <>
                {error ? <CircleAlert /> : <Tickets size={48} strokeWidth={1.4} />}
                <strong>{error || t(filtered ? '没有符合条件的优惠券' : '暂无优惠券')}</strong>
                {error ? <Button onClick={reload}>{t('重试')}</Button> : filtered
                  ? <Button onClick={reset}>{t('清空筛选')}</Button>
                  : <span>{t('选择上方券种，创建第一张优惠券')}</span>}
              </>}
            </div>}
          </Spin>
        </section>
      </div>

      <FormDrawer
        visible={drawerOpen}
        mode={drawerMode}
        initialValues={drawerInitial}
        config={drawerConfig}
        saving={saving}
        onCancel={() => setDrawerOpen(false)}
        onSubmit={saveCoupon}
      />

      <Modal
        title={issueTarget ? `${t('优惠券发放')}：${issueTarget.couponName || ''}` : t('优惠券发放')}
        visible={Boolean(issueTarget)}
        confirmLoading={issueSubmitting}
        onOk={submitIssue}
        onCancel={() => setIssueTarget(null)}
        width="min(620px, 95vw)"
        okText={t('预览发放')}
      >
        <div className="coupon-issue-form">
          <label>{t('发放对象')}</label>
          <RadioGroup
            value={issueType}
            onChange={(event) => setIssueType(event.target.value as 'USER' | 'RANK')}
          >
            <Radio value="USER">{t('指定会员')}</Radio>
            <Radio value="RANK">{t('会员等级')}</Radio>
          </RadioGroup>
          {issueType === 'USER' ? (
            <>
              <Space>
                <Input
                  placeholder={t('会员名称/手机号')}
                  value={issueUserKeyword}
                  onChange={setIssueUserKeyword}
                  onEnterPress={() => searchIssueUsers(issueUserKeyword)}
                  style={{ width: 'min(240px, 55vw)' }}
                />
                <Button onClick={() => searchIssueUsers(issueUserKeyword)}>{t('搜索')}</Button>
              </Space>
              <div className="coupon-issue-users">
                {issueUsers.map((user) => (
                  <label key={user.userId} className="coupon-issue-user">
                    <Checkbox
                      checked={issueUserIds.includes(user.userId)}
                      onChange={(event) =>
                        setIssueUserIds((current) =>
                          event.target.checked
                            ? [...current, user.userId]
                            : current.filter((id) => id !== user.userId),
                        )
                      }
                    />
                    <Avatar size="small">
                      {(user.nickname || user.username || '?').slice(0, 1)}
                    </Avatar>
                    <span>{user.nickname || user.username || '-'}</span>
                    <Text type="tertiary" size="small">
                      {user.mobile || ''}
                    </Text>
                  </label>
                ))}
                {!issueUsers.length ? <Text type="tertiary">{t('输入关键词搜索会员')}</Text> : null}
              </div>
              <Text type="tertiary" size="small">
                {t('已选 {count} 位会员', { count: issueUserIds.length })}
              </Text>
            </>
          ) : (
            <Select
              placeholder={t('请选择会员等级')}
              multiple
              optionList={rankOptions}
              value={issueRankIds}
              onChange={(next) => setIssueRankIds((next as number[]) || [])}
              style={{ width: '100%' }}
            />
          )}
        </div>
      </Modal>

      <Modal
        title={logTarget ? `${t('发放记录')}：${logTarget.couponName || ''}` : t('发放记录')}
        visible={Boolean(logTarget)}
        footer={null}
        onCancel={() => setLogTarget(null)}
        width="min(640px, 95vw)"
      >
        <Spin spinning={logLoading}>
          <Table
            size="small"
            pagination={false}
            rowKey={(record: any) => String(record.logId ?? record.id ?? record.userId)}
            dataSource={logRows}
            empty={logLoading ? ' ' : logError || t('暂无发放记录')}
            scroll={{ x: 510, y: 420 }}
            columns={[
              { title: t('会员'), dataIndex: 'nickname', render: (v: any, r: any) => v || r.username || r.userId },
              { title: t('手机号'), dataIndex: 'mobile' },
              { title: t('发放时间'), dataIndex: 'issueTime', width: 174, render: (v: number, r: any) => couponDate(v) || r.createTime || r.sendTime || '-' },
              { title: t('状态'), dataIndex: 'used', render: (v: number, r: any) => v == null ? r.statusText || r.status || '-' : t(v ? '已使用' : '未使用') },
            ]}
          />
        </Spin>
      </Modal>
    </AdminPage>
  );
}
