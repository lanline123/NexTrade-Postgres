import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, Button, Dropdown, Form, Modal, SideSheet, Spin, Toast } from '@douyinfe/semi-ui';
import { ArrowDownWideNarrow, ArrowUpWideNarrow, Ellipsis, Plus, RotateCcw, Search } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { ListPager } from '../framework/ListControls';
import ImageUploader from '../components/ImageUploader';
import { resetAdminTwoFactor } from '../twoFactor';
import { confirmDelete } from '../framework/confirm';
import './admin-users.css';

interface Admin {
  adminId: number;
  username: string;
  avatar?: string;
  email?: string;
  mobile?: string;
  roleId: number;
  roleName?: string;
  loginLocked?: boolean;
  addTime?: string;
}
interface Lock {
  enabled: boolean;
  locked: boolean;
  remainingSeconds: number;
  failCount: number;
  maxFailures: number;
}
const base = '/authority/adminUser/';
const report = (e: unknown) => Toast.error(e instanceof Error ? e.message : String(e));

// 页签计数和组合筛选需要覆盖整个目录，服务端每次最多返回 100 条。
async function directory<T>(path: string, signal: AbortSignal) {
  const rows: T[] = [];
  for (let page = 1; !signal.aborted; page++) {
    const result = await apiGet<{ records: T[]; total: number }>(path, {
      page,
      size: 100,
      ...(path === base + 'list' ? { directory: true } : {}),
    });
    rows.push(...result.records);
    if (!result.records.length || rows.length >= result.total) break;
  }
  return rows;
}

function Editor({
  record,
  close,
  saved,
}: {
  record: Partial<Admin>;
  close: () => void;
  saved: () => void;
}) {
  const { t } = useI18n();
  type Role = Pick<Admin, 'roleId' | 'roleName'>;
  const [roles, setRoles] = useState<Role[]>([]);
  const [saving, setSaving] = useState(false);
  const [avatar, setAvatar] = useState(record.avatar);
  useEffect(() => {
    const control = new AbortController();
    directory<Role>('/authority/adminRole/list', control.signal).then(setRoles).catch(report);
    return () => control.abort();
  }, []);
  async function submit(values: Record<string, unknown>) {
    if (!record.adminId && values.password !== values.pwdConfirm) {
      Toast.error(t('两次输入的密码不一致'));
      return;
    }
    setSaving(true);
    try {
      await apiPost(base + (record.adminId ? 'update' : 'create'), { ...record, ...values, avatar });
      Toast.success(t('保存成功'));
      saved();
    } catch (e) {
      report(e);
    } finally {
      setSaving(false);
    }
  }
  const required = [{ required: true, message: t('必填') }];
  return (
    <SideSheet
      visible
      title={t(record.adminId ? '编辑管理员' : '添加管理员')}
      width="min(460px,100vw)"
      onCancel={() => !saving && close()}
      footer={
        <div className="modal-footer">
          <Button onClick={close} disabled={saving}>
            {t('取消')}
          </Button>
          <Button htmlType="submit" form="admin-editor" theme="solid" loading={saving}>
            {t('保存')}
          </Button>
        </div>
      }
    >
      <Form id="admin-editor" initValues={record} onSubmit={submit}>
        <Form.Slot label={t('头像')}>
          <ImageUploader
            max={1}
            value={avatar ? [avatar] : []}
            onChange={(urls) => setAvatar(urls[0] || '')}
          />
        </Form.Slot>
        <Form.Input field="username" label={t('管理员名称')} rules={required} maxLength={30} />
        <Form.Input field="mobile" label={t('手机号')} rules={required} />
        <Form.Input field="email" label={t('邮箱')} type="email" />
        <Form.Select
          field="roleId"
          label={t('管理员角色')}
          style={{ width: '100%' }}
          optionList={[
            { value: 0, label: t('自定义权限') },
            ...roles
              .filter((r) => r.roleId > 0)
              .map((r) => ({ value: r.roleId, label: r.roleName || String(r.roleId) })),
          ]}
        />
        {!record.adminId && (
          <>
            <Form.Input
              field="password"
              mode="password"
              autoComplete="new-password"
              label={t('设置密码')}
              rules={required}
            />
            <Form.Input
              field="pwdConfirm"
              mode="password"
              autoComplete="new-password"
              label={t('确认密码')}
              rules={required}
            />
          </>
        )}
      </Form>
    </SideSheet>
  );
}

export default function AdminUsers() {
  const { t } = useI18n();
  const [data, setData] = useState<Admin[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [tab, setTab] = useState(0);
  const [desc, setDesc] = useState(true);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [ids, setIds] = useState<number[]>([]);
  const [editor, setEditor] = useState<Partial<Admin> | null>(null);
  const [target, setTarget] = useState<Admin | null>(null);
  const [lock, setLock] = useState<Lock | null>(null);
  const [failed, setFailed] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const request = useRef(0);
  function first() {
    setPage(1);
    setIds([]);
  }
  function reset() {
    first();
    setRole('');
    setQuery('');
    setTab(0);
    setDesc(true);
  }
  function reload() {
    setVersion((v) => v + 1);
    setIds([]);
  }
  useEffect(() => {
    const control = new AbortController();
    setLoading(true);
    setError('');
    directory<Admin>(base + 'list', control.signal)
      .then((rows) => {
        if (!control.signal.aborted) setData(rows);
      })
      .catch((e) => {
        if (!control.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!control.signal.aborted) setLoading(false);
      });
    return () => control.abort();
  }, [version]);

  const roleLabel = (x: Admin) => (x.roleId === 0 ? t('自定义权限') : x.roleName || '—');
  const roles = new Map(data.map((x) => [x.roleId, roleLabel(x)]));
  const filtered = useMemo(() => {
    const key = query.trim().toLowerCase();
    return data
      .filter(
        (x) =>
          (!tab || (tab === 1 ? x.roleId === 0 : x.loginLocked)) &&
          (!role || String(x.roleId) === role) &&
          [x.username, x.email, x.mobile].some((v) => v?.toLowerCase().includes(key)),
      )
      .sort(
        (a, b) =>
          ((a.addTime || '').localeCompare(b.addTime || '') || a.adminId - b.adminId) * (desc ? -1 : 1),
      );
  }, [data, query, role, tab, desc]);
  const current = Math.min(page, Math.ceil(filtered.length / size) || 1);
  const rows = filtered.slice((current - 1) * size, current * size);
  const selected = rows.filter((x) => ids.includes(x.adminId)).length;
  const unknown = data.some((x) => x.loginLocked == null);

  async function security(x: Admin) {
    const id = ++request.current;
    setTarget(x);
    setLock(null);
    setFailed(false);
    try {
      const status = await apiGet<Lock>(base + 'loginLockStatus', { id: x.adminId });
      if (request.current !== id) return;
      setLock(status);
      setData((prev) =>
        prev.map((item) =>
          item.adminId === x.adminId ? { ...item, loginLocked: status.locked } : item,
        ),
      );
    } catch (e) {
      if (request.current === id) {
        setFailed(true);
        report(e);
      }
    }
  }
  async function unlock(x: Admin) {
    setUnlocking(true);
    try {
      await apiPost(base + 'unlockLogin', { id: x.adminId });
      Toast.success(t('已解除登录锁定'));
      await security(x);
    } catch (e) {
      report(e);
    } finally {
      setUnlocking(false);
    }
  }
  function remove(items: number[], batch = false) {
    confirmDelete({
      title: t(batch ? '批量删除管理员' : '删除管理员'),
      content:
        t('确定删除以下管理员？') +
        ' ' +
        data
          .filter((x) => items.includes(x.adminId))
          .map((x) => x.username)
          .join('、'),
      onOk: async () => {
        try {
          await apiPost(
            base + (batch ? 'batch' : 'del'),
            batch ? { ids: items, type: 'del' } : { id: items[0] },
          );
          Toast.success(t('删除成功'));
          reload();
        } catch (e) {
          report(e);
        }
      },
    });
  }
  function resetFactor(x: Admin) {
    confirmDelete({
      title: t('重置两步验证'),
      content: t('确定重置管理员「{name}」的两步验证绑定？重置后该账号登录不再要求动态码。', {
        name: x.username,
      }),
      onOk: async () => {
        try {
          await resetAdminTwoFactor(x.adminId);
          Toast.success(t('已重置'));
        } catch (e) {
          report(e);
        }
      },
    });
  }
  async function edit(x: Admin) {
    try {
      setEditor(await apiGet<Admin>(base + 'detail', { id: x.adminId }));
    } catch (e) {
      report(e);
    }
  }
  function logs(x: Admin) {
    const url = new URL(location.href);
    url.searchParams.set('page', 'adminLogManage');
    url.searchParams.set('keyword', x.username);
    location.assign(url);
  }
  const counts = [
    data.length,
    data.filter((x) => x.roleId === 0).length,
    unknown ? '—' : data.filter((x) => x.loginLocked).length,
  ];
  return (
    <section className="aud">
      <div className="aud-top">
        {['全部管理员', '自定义权限', '登录锁定'].map((label, i) => (
          <button
            key={label}
            aria-pressed={tab === i}
            onClick={() => {
              setTab(i);
              setRole('');
              first();
            }}
          >
            {t(label)}
            <small>{counts[i]}</small>
          </button>
        ))}
        <Button
          theme="solid"
          icon={<Plus size={17} />}
          aria-label={t('添加管理员')}
          onClick={() => setEditor({})}
        >
          <span>{t('添加管理员')}</span>
        </Button>
      </div>
      <div className="aud-tools">
        <label>
          <Search size={17} />
          <input
            type="search"
            aria-label={t('搜索管理员名称、邮箱或手机号')}
            placeholder={t('搜索管理员名称、邮箱或手机号')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              first();
            }}
          />
        </label>
        {tab !== 1 && (
          <select
            aria-label={t('权限组')}
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              first();
            }}
          >
            <option value="">{t('全部权限组')}</option>
            {[...roles].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={() => {
            reset();
            reload();
          }}
        >
          <RotateCcw size={15} />
          {t('重置')}
        </button>
        <div className="aud-end" />
        {!!ids.length && (
          <Button type="danger" theme="borderless" onClick={() => remove(ids, true)}>
            {t('批量删除')} ({ids.length})
          </Button>
        )}
        <button
          className="aud-sort"
          onClick={() => {
            setDesc(!desc);
            first();
          }}
        >
          {desc ? <ArrowDownWideNarrow size={16} /> : <ArrowUpWideNarrow size={16} />}
          {t(desc ? '最新添加' : '最早添加')}
        </button>
      </div>
      {loading ? (
        <div className="aud-empty">
          <Spin />
        </div>
      ) : error ? (
        <div className="aud-empty">
          {error}
          <Button onClick={reload}>{t('重试')}</Button>
        </div>
      ) : (
        <>
          {unknown && tab === 2 && (
            <div className="aud-empty">
              {t('部分登录状态不可用，请在登录安全中查看')}
              <Button onClick={reload}>{t('重试')}</Button>
            </div>
          )}
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label={t('全选本页')}
                    ref={(el) => {
                      if (el) el.indeterminate = selected > 0 && selected < rows.length;
                    }}
                    checked={!!selected && selected === rows.length}
                    onChange={(e) =>
                      setIds(
                        e.target.checked
                          ? [...new Set([...ids, ...rows.map((x) => x.adminId)])]
                          : ids.filter((id) => !rows.some((x) => x.adminId === id)),
                      )
                    }
                  />
                </th>
                {['管理员名称', '权限组', '联系方式', '登录状态', '添加时间', '操作'].map((k) => (
                  <th key={k}>{t(k)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => {
                const id = x.adminId,
                  checked = ids.includes(id);
                return (
                  <tr key={id} aria-selected={checked}>
                    <td>
                      <input
                        aria-label={x.username}
                        type="checkbox"
                        checked={checked}
                        onChange={() => setIds(checked ? ids.filter((v) => v !== id) : [...ids, id])}
                      />
                    </td>
                    <td>
                      <div className="aud-user">
                        <Avatar
                          size="small"
                          src={x.avatar}
                          color={(['blue', 'purple', 'green', 'orange', 'cyan'] as const)[id % 5]}
                        >
                          {x.username?.slice(0, 1)}
                        </Avatar>
                        <div>
                          <b>{x.username}</b>
                          <small>ID {id}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="aud-role" data-tone={x.roleId % 5}>
                        {roleLabel(x)}
                      </span>
                    </td>
                    <td>
                      {x.email || '—'}
                      <small>{x.mobile || '—'}</small>
                    </td>
                    <td>
                      <button
                        className="aud-state"
                        data-locked={String(x.loginLocked)}
                        onClick={() => security(x)}
                      >
                        {t(x.loginLocked == null ? '查看状态' : x.loginLocked ? '已锁定' : '未锁定')}
                      </button>
                    </td>
                    <td>
                      {x.addTime?.slice(0, 10) || '—'}
                      <small>{x.addTime?.slice(11, 16)}</small>
                    </td>
                    <td>
                      <div className="aud-actions">
                        <button onClick={() => edit(x)}>{t('编辑')}</button>
                        <button onClick={() => security(x)}>{t('登录安全')}</button>
                        <Dropdown
                          trigger="click"
                          position="bottomRight"
                          render={
                            <Dropdown.Menu>
                              <Dropdown.Item onClick={() => logs(x)}>{t('操作日志')}</Dropdown.Item>
                              <Dropdown.Item onClick={() => resetFactor(x)}>
                                {t('重置两步验证')}
                              </Dropdown.Item>
                              <Dropdown.Item type="danger" onClick={() => remove([id])}>
                                {t('删除管理员')}
                              </Dropdown.Item>
                            </Dropdown.Menu>
                          }
                        >
                          <button aria-label={t('更多操作')}>
                            <Ellipsis size={18} />
                          </button>
                        </Dropdown>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && (
            <div className="aud-empty">
              {t('没有符合条件的管理员')}
              <Button onClick={reset}>{t('清空筛选')}</Button>
            </div>
          )}
          <ListPager
            total={filtered.length}
            page={current}
            pageSize={size}
            onChange={setPage}
            onSizeChange={(n) => {
              setSize(n);
              first();
            }}
          />
        </>
      )}
      {editor && (
        <Editor
          record={editor}
          close={() => setEditor(null)}
          saved={() => {
            if (!editor.adminId) reset();
            setEditor(null);
            reload();
          }}
        />
      )}
      <Modal
        visible={!!target}
        title={t('登录安全')}
        footer={null}
        width="min(420px,96vw)"
        onCancel={() => {
          if (!unlocking) {
            request.current++;
            setTarget(null);
          }
        }}
      >
        {target && (
          <div className="aud-security">
            <b>{target.username}</b>
            {failed ? (
              <Button onClick={() => security(target)}>{t('重试')}</Button>
            ) : !lock ? (
              <Spin />
            ) : lock.locked ? (
              <>
                <p>
                  {t('登录已锁定')} · {t('约')} {Math.ceil(lock.remainingSeconds / 60)}{' '}
                  {t('分钟后自动解除')}
                </p>
                <Button theme="solid" loading={unlocking} onClick={() => unlock(target)}>
                  {t('手动解除锁定')}
                </Button>
              </>
            ) : (
              <p>
                {lock.enabled
                  ? t('未锁定') +
                    ' · ' +
                    t('当前窗口内失败') +
                    ' ' +
                    lock.failCount +
                    ' / ' +
                    lock.maxFailures
                  : t('登录失败锁定未启用')}
              </p>
            )}
            <Button theme="borderless" onClick={() => resetFactor(target)}>
              {t('重置两步验证')}
            </Button>
          </div>
        )}
      </Modal>
    </section>
  );
}
