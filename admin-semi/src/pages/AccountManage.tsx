import { useEffect, useState } from 'react';
import { Avatar, Banner, Button, Input, Modal, Popconfirm, Select, Space, Table, Spin, Tag, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import { confirmDelete } from '../framework/confirm';
import { ListPager } from '../framework/ListControls';
import { Crown, Eye, EyeOff, KeyRound, Mail, Plus, Search, ShieldCheck, Smartphone, Trash2, Users } from 'lucide-react';
import accountArt from './account-security.svg';
import './AccountManage.css';
import TwoFactorPanel from './TwoFactorPanel';
import { useSearchTab } from '../search/navigation';

const { Text } = Typography;

interface AccountRow {
  adminId: number;
  username: string;
  avatar?: string;
  mobile?: string;
  email?: string;
  addTime?: string;
  isAdmin?: number;
  storeCount?: number;
  vendorCount?: number;
}

export default function AccountManage() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [tab, setTab] = useState('accounts');
  useSearchTab(setTab, ['accounts', 'apiToken', 'twoFactor']);
  const [editing, setEditing] = useState<AccountRow | null>(null);
  const [editValues, setEditValues] = useState({ username: '', mobile: '', email: '' });
  const [passwordRow, setPasswordRow] = useState<AccountRow | null>(null);
  const [password, setPassword] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState({ keyword: '', page: 1, size: 10 });
  const [reveal, setReveal] = useState(false);
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const keyword = search.trim();
    const timer = window.setTimeout(() => {
      setQuery(current => current.keyword === keyword ? current : { ...current, page: 1, keyword });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (isDemo()) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    apiGet<{ records: AccountRow[]; total: number }>('/admin/adminAccount/pageAdminUser', query)
      .then(result => {
        if (!active) return;
        const lastPage = Math.max(1, Math.ceil(result.total / query.size));
        if (query.page > lastPage) {
          setQuery({ ...query, page: lastPage });
          return;
        }
        setRows(result.records ?? []);
        setTotal(result.total);
      })
      .catch(reason => {
        if (!active) return;
        setRows([]);
        setTotal(0);
        setError(reason instanceof Error ? reason.message : '');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, reloadKey]);

  const tabs = [
    { key: 'accounts', label: t('账号列表'), icon: Users },
    { key: 'apiToken', label: t('API Token'), icon: KeyRound },
    { key: 'twoFactor', label: t('两步验证'), icon: ShieldCheck },
  ];


  const saveAccount = async () => {
    if (!editing || saving) return;
    if (!editValues.username.trim()) {
      Toast.warning({ content: t('请输入账号名称') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/admin/adminAccount/updateMainAccount', {
        adminId: editing.adminId,
        ...editValues,
        username: editValues.username.trim(),
      });
      Toast.success({ content: t('账号已更新') });
      setEditing(null);
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('更新失败') });
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async () => {
    if (!passwordRow || saving) return;
    if (!password) {
      Toast.warning({ content: t('请输入新密码') });
      return;
    }
    if (password !== pwdConfirm) {
      Toast.warning({ content: t('两次密码输入不一致') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/admin/adminAccount/updateMainAccountPwd', {
        adminId: passwordRow.adminId,
        password,
        pwdConfirm,
      });
      Toast.success({ content: t('密码已修改') });
      setPasswordRow(null);
      setPassword('');
      setPwdConfirm('');
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('修改密码失败') });
    } finally {
      setSaving(false);
    }
  };

  const removeAccount = (record: AccountRow) => {
    if (Number(record.isAdmin) === 1) return;
    confirmDelete({
      title: t('删除账号'),
      content: t('确定删除账号「{name}」？', { name: record.username }),
      onOk: async () => {
        try {
          await apiPost(`/admin/adminAccount/deleteAdminUser?adminId=${record.adminId}`, {});
          Toast.success({ content: t('删除成功') });
          setReloadKey((key) => key + 1);
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
        }
      },
    });
  };

  return (
    <>
      <div className="am-page">
        <header className="am-hero">
          <h1>{t('账号管理')}</h1>
          <p>{t('维护平台账号信息，管理接口访问与登录安全。')}</p>
          <img src={accountArt} alt="" />
        </header>
        <div className="am-tabs">
          {tabs.map(({ key, label, icon: Icon }) => (
            <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              <Icon size={17} />{label}
            </button>
          ))}
        </div>
        {tab === 'accounts' && (
          <section>
            <div className="am-tools">
              <strong>{query.keyword ? t('搜索结果') : t('全部账号')} <span>{total}</span></strong>
              <Input prefix={<Search size={17} />} showClear value={search} onChange={setSearch}
                aria-label={t('搜索账号名称或手机号')} placeholder={t('搜索账号名称或手机号')} />
              <button type="button" aria-pressed={reveal} onClick={() => setReveal(!reveal)}>
                {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
                {reveal ? t('隐藏手机号') : t('显示手机号')}
              </button>
            </div>
            <Spin spinning={loading}>
              <div className="am-row am-head">
                <span>{t('账号名称')}</span><span>{t('联系方式')}</span>
                <span>{t('门店数')}</span><span>{t('供应商数')}</span>
                <span>{t('添加时间')}</span><span>{t('操作')}</span>
              </div>
              {rows.map(record => {
                const { adminId, username, mobile, email, avatar, addTime } = record;
                const main = Number(record.isAdmin) === 1;
                const [date, time] = (addTime || '—').split(' ');
                const masked = mobile && mobile.length > 7 ? mobile.slice(0, 3) + ' **** ' + mobile.slice(-4) : '****';
                return (
                  <div className="am-row" key={adminId}>
                    <div className="am-person">
                      <Avatar src={avatar || undefined} size="small" className={main ? 'am-owner' : ''}>
                        {(username || 'A').slice(0, 1)}
                      </Avatar>
                      <div>
                        <div className="am-name">
                          <strong title={username}>{username}</strong>
                          {main && <span><Crown size={13} />{t('主账号')}</span>}
                        </div>
                        <small>ID {adminId}</small>
                      </div>
                    </div>
                    <div className="am-contact">
                      <div><Smartphone size={14} />{mobile ? (reveal ? mobile : masked) : '—'}</div>
                      <div><Mail size={14} /><small title={email}>{email || t('未填写')}</small></div>
                    </div>
                    <div><span>{t('门店数')} </span>{record.storeCount ?? 0}</div>
                    <div><span>{t('供应商数')} </span>{record.vendorCount ?? 0}</div>
                    <div className="am-date">{date} <small>{time}</small></div>
                    <div className="am-actions">
                      <button type="button" onClick={() => {
                        setEditing(record);
                        setEditValues({ username: username || '', mobile: mobile || '', email: email || '' });
                      }}>{t('修改账号')}</button>
                      <button type="button" onClick={() => {
                        setPasswordRow(record);
                        setPassword('');
                        setPwdConfirm('');
                      }}>{t('修改密码')}</button>
                      {!main && (
                        <button type="button" className="am-delete" title={t('删除账号')}
                          aria-label={t('删除账号')} onClick={() => removeAccount(record)}>
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {!loading && !rows.length && (
                <div className="am-empty" role="status">
                  {error !== null ? error || t('加载失败') : (query.keyword ? t('未找到匹配的账号') : t('暂无账号'))}
                  {error !== null ? <Button onClick={() => setReloadKey(key => key + 1)}>{t('重试')}</Button>
                    : query.keyword && <Button onClick={() => setSearch('')}>{t('清空搜索')}</Button>}
                </div>
              )}
            </Spin>
            <ListPager total={total} page={query.page} pageSize={query.size}
              onChange={page => setQuery({ ...query, page })}
              onSizeChange={size => setQuery({ ...query, size, page: 1 })} />
          </section>
        )}
        {tab === 'apiToken' && <ApiTokenPanel />}
        {tab === 'twoFactor' && <div className="am-security"><TwoFactorPanel /></div>}
      </div>


      <Modal
        title={t('修改账号信息')}
        visible={Boolean(editing)}
        onCancel={() => setEditing(null)}
        className="am-dialog"
        width="min(460px, 94vw)"
        footer={
          <Space>
            <Button onClick={() => setEditing(null)}>{t('取消')}</Button>
            <Button theme="solid" type="primary" loading={saving} onClick={saveAccount}>
              {t('保存')}
            </Button>
          </Space>
        }
      >
        <div className="account-form">
          <label>{t('账号名称')}</label>
          <Input value={editValues.username} onChange={(value) => setEditValues({ ...editValues, username: value })} />
          <label>{t('手机号')}</label>
          <Input value={editValues.mobile} onChange={(value) => setEditValues({ ...editValues, mobile: value })} />
          <label>{t('邮箱')}</label>
          <Input value={editValues.email} onChange={(value) => setEditValues({ ...editValues, email: value })} />
        </div>
      </Modal>

      <Modal
        title={t('修改密码：{name}', { name: passwordRow?.username || '' })}
        visible={Boolean(passwordRow)}
        onCancel={() => setPasswordRow(null)}
        className="am-dialog"
        width="min(460px, 94vw)"
        footer={
          <Space>
            <Button onClick={() => setPasswordRow(null)}>{t('取消')}</Button>
            <Button theme="solid" type="primary" loading={saving} onClick={savePassword}>
              {t('确认修改')}
            </Button>
          </Space>
        }
      >
        <div className="account-form">
          <label>{t('新密码')}</label>
          <Input mode="password" autoComplete="new-password" value={password} onChange={setPassword} />
          <label>{t('确认密码')}</label>
          <Input mode="password" autoComplete="new-password" value={pwdConfirm} onChange={setPwdConfirm} />
          <Text type="tertiary" size="small">
            {t('修改密码会影响该账号登录后台的所有角色账号。')}
          </Text>
        </div>
      </Modal>
    </>
  );
}

/* ============================== API Token（旧版 accountEditing/ApiToken.vue + GenerateToken.vue） ============================== */

interface ApiTokenRow {
  id: number;
  tokenPrefix: string;
  name: string;
  createdAt: number;
  lastUsedAt?: number | null;
  expiresAt?: number | null;
  isActive: number;
}

const tokenTime = (value: number | null | undefined): string => {
  if (!value) return '-';
  const date = new Date(Number(value) * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

const isTokenExpired = (expiresAt?: number | null): boolean =>
  Boolean(expiresAt) && Number(expiresAt) * 1000 < Date.now();

function ApiTokenPanel() {
  const { t } = useI18n();
  const [rows, setRows] = useState<ApiTokenRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [name, setName] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number | null>(30);
  const [generated, setGenerated] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadList = () => {
    setLoading(true);
    apiGet<ApiTokenRow[]>('/authority/adminUser/apiToken/list')
      .then((result) => setRows(Array.isArray(result) ? result : []))
      .catch((error) => Toast.error({ content: error instanceof Error ? error.message : t('获取 Token 列表失败') }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadList();
  }, []);

  const generate = async () => {
    setSaving(true);
    try {
      const result = await apiPost<{ token?: string }>('/authority/adminUser/apiToken/generate', {
        name: name.trim() || undefined,
        expiresInDays,
      });
      setGenerated(result?.token || '');
      setCopied(false);
      loadList();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('生成失败') });
    } finally {
      setSaving(false);
    }
  };

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(generated);
      setCopied(true);
    } catch {
      Toast.warning({ content: t('复制失败，请手动选择复制') });
    }
  };

  const revoke = async (row: ApiTokenRow) => {
    try {
      await apiPost('/authority/adminUser/apiToken/revoke', { id: row.id });
      Toast.success({ content: t('Token 已吊销') });
      loadList();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('吊销失败') });
    }
  };

  const tokenStatus = (row: ApiTokenRow): { text: string; color: string } => {
    if (row.isActive === 0) return { text: t('已吊销'), color: 'grey' };
    if (isTokenExpired(row.expiresAt)) return { text: t('已过期'), color: 'red' };
    return { text: t('有效'), color: 'green' };
  };

  return (
    <div className="am-tokens">
      <div className="am-tools">
        <strong>{t('API Token')}</strong>
        <Button icon={<Plus size={16} />} theme="solid" type="primary" onClick={() => {
        setName('');
        setExpiresInDays(30);
        setGenerated('');
        setGenerateOpen(true);
      }}>
        {t('生成 Token')}
      </Button>
      </div>
      <Table<ApiTokenRow>
        scroll={{ x: 940 }}
        loading={loading}
        dataSource={rows}
        rowKey="id"
        pagination={false}
        columns={[
          {
            title: t('名称'),
            dataIndex: 'tokenPrefix',
            render: (value: string, row: ApiTokenRow) => (
              <div className="am-token-name"><strong>{row.name || '—'}</strong><code>{value}…</code></div>
            ),
          },
          {
            title: t('创建时间'),
            dataIndex: 'createdAt',
            width: 170,
            render: (value: number) => tokenTime(value),
          },
          {
            title: t('最后使用'),
            dataIndex: 'lastUsedAt',
            width: 170,
            render: (value?: number | null) => (value ? tokenTime(value) : t('从未使用')),
          },
          {
            title: t('过期时间'),
            dataIndex: 'expiresAt',
            width: 170,
            render: (value?: number | null) => (value ? tokenTime(value) : t('永不过期')),
          },
          {
            title: t('状态'),
            dataIndex: 'isActive',
            width: 90,
            render: (_: unknown, row: ApiTokenRow) => {
              const status = tokenStatus(row);
              return <Tag color={status.color as never}>{status.text}</Tag>;
            },
          },
          {
            title: t('操作'),
            width: 90,
            render: (_: unknown, row: ApiTokenRow) =>
              row.isActive === 1 ? (
                <Popconfirm
                  title={t('确认要吊销此 Token 吗？吊销后将无法恢复。')}
                  onConfirm={() => void revoke(row)}
                >
                  <Button theme="borderless" type="danger" size="small">
                    {t('吊销')}
                  </Button>
                </Popconfirm>
              ) : null,
          },
        ]}
        empty={t('暂无 Token')}
      />

      <Modal
        title={t('生成 API Token')}
        visible={generateOpen}
        onCancel={() => setGenerateOpen(false)}
        className="am-dialog"
        width="min(460px, 94vw)"
        footer={
          generated ? (
            <Button theme="solid" type="primary" onClick={() => setGenerateOpen(false)}>
              {t('完成')}
            </Button>
          ) : (
            <Space>
              <Button onClick={() => setGenerateOpen(false)}>{t('取消')}</Button>
              <Button theme="solid" type="primary" loading={saving} onClick={() => void generate()}>
                {t('生成')}
              </Button>
            </Space>
          )
        }
      >
        {generated ? (
          <>
            <Banner
              type="warning"
              closeIcon={null}
              style={{ marginBottom: 14 }}
              description={t('请立即复制并保存此 Token，关闭后将无法再次查看完整内容。')}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <code style={{ flex: 1, wordBreak: 'break-all', padding: 8, background: 'var(--semi-color-fill-0)', borderRadius: 4 }}>
                {generated}
              </code>
              <Button theme="solid" size="small" onClick={() => void copyToken()}>
                {copied ? t('已复制') : t('复制')}
              </Button>
            </div>
          </>
        ) : (
          <div className="account-form">
            <label>{t('名称/备注')}</label>
            <Input value={name} onChange={setName} maxLength={50} placeholder={t('请输入 Token 用途备注')} />
            <label>{t('有效期')}</label>
            <Select
              value={expiresInDays ?? 0}
              optionList={[
                { label: t('7 天'), value: 7 },
                { label: t('30 天'), value: 30 },
                { label: t('60 天'), value: 60 },
                { label: t('90 天'), value: 90 },
                { label: t('永不过期'), value: 0 },
              ]}
              onChange={(next) => setExpiresInDays(Number(next) === 0 ? null : Number(next))}
              style={{ width: '100%' }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
