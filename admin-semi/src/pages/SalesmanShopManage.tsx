import { useEffect, useState } from 'react';
import { Button, Input, Pagination, SideSheet, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { ChevronRight, Info, LayoutGrid, List, RefreshCw, Search, Store } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import AdminPage from '../framework/AdminPage';
import { confirmAction } from '../framework/confirm';
import './salesman-shop-manage.css';

/**
 * 分销小店（店中店，我方新增，论坛帖 257876041323848173）。
 * 平台查看全部分销员的外壳店（店名 / 店招 / 简介）并启停其展示。
 * 禁用只关外壳展示：不动分销员身份、客户绑定与佣金（后端 salesman_shop
 * 表独立开关，与分销员禁用是两套概念）。
 */

interface ShellShopItem {
  salesmanId: number;
  userId: number;
  nickname: string;
  mobile: string;
  salesmanShopId: number;
  shopName: string;
  banner: string;
  intro: string;
  enabled: boolean;
  customized: boolean;
  updateTime: number;
}

interface PageResult<T> {
  records: T[];
  total: number;
}

function formatTs(sec: number): string {
  if (!sec) return '-';
  const d = new Date(sec * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const size = 20;
const filters = ['全部小店', '展示中', '已禁用'] as const;
type Filter = typeof filters[number];

function Banner({ row }: { row: ShellShopItem }) {
  const [failed, setFailed] = useState('');
  return row.banner && row.banner !== failed ? (
    <img className="ssm-banner" loading="lazy" src={row.banner} alt="" onError={() => setFailed(row.banner)} />
  ) : (
    <div className="ssm-banner" data-tone={row.salesmanId % 4} aria-hidden="true">
      <svg viewBox="0 0 100 56" height="100%" fill="currentColor">
        <circle cx="50" cy="33" r="30" opacity=".09" />
        <path opacity=".3" d="M13 44h74v2H13zM18 42q-8-17 4-11 3-14 8 0v12zm53 0V31q7-11 9 2 11-2 2 10z"/>
        <rect x="30" y="19" width="40" height="25" fill="white" rx="2"/>
        <path d="M34 28h16v12H34zM54 28h12v16H54z" opacity=".45"/>
        <path d="M35 37l8-8h4l-10 10h-2z" fill="white" opacity=".65"/>
        <path d="M31 12h38l5 9H26z"/>
        <path fill="white" d="M38 12h8l-1 9H35zm16 0h8l3 9H55z" opacity=".85"/>
        <path d="M26 21h48a5 5 0 0 1-9.6 0 5 5 0 0 1-9.6 0 5 5 0 0 1-9.6 0 5 5 0 0 1-9.6 0 5 5 0 0 1-9.6 0"/>
      </svg>
    </div>
  );
}

export default function SalesmanShopManage() {
  const { t } = useI18n();
  const [rows, setRows] = useState<ShellShopItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [filter, setFilter] = useState<Filter>('全部小店');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<number[]>([]);
  const [grid, setGrid] = useState(false);
  const [selected, setSelected] = useState<ShellShopItem>();
  const refresh = () => setRevision(n => n + 1);
  const name = (row: ShellShopItem) => row.shopName?.trim() || row.nickname?.trim() || t('分销员小店');
  const note = t('禁用仅隐藏小店，不影响分销员身份、客户绑定与佣金。');

  useEffect(() => {
    if (draft.trim() === keyword) return;
    const timer = window.setTimeout(() => {
      setKeyword(draft.trim());
      setPage(1);
    }, draft.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [draft, keyword]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiGet<PageResult<ShellShopItem>>('/salesman/shop/list', {
      page, size, keyword: keyword || undefined,
      enabled: filter === '全部小店' ? undefined : Number(filter === '展示中'),
    }).then(data => {
      if (!active) return;
      const count = Number(data.total || 0);
      const last = Math.max(1, Math.ceil(count / size));
      if (page > last) {
        setPage(last);
        return;
      }
      setRows(data.records || []);
      setTotal(count);
      setLoading(false);
    }).catch(reason => {
      if (!active) return;
      setError(reason instanceof Error ? reason.message : t('加载失败'));
      setLoading(false);
    });
    return () => { active = false; };
  }, [page, keyword, filter, revision, t]);

  function changeDisplay(row: ShellShopItem) {
    const { salesmanId } = row;
    const enabled = !row.enabled;
    async function save() {
      setPending(ids => [...ids, salesmanId]);
      try {
        await apiPost('/salesman/shop/setEnabled', { salesmanId, enabled });
        Toast.success({ duration: 1.5, content: enabled ? t('已启用展示') : t('已禁用展示') });
        setSelected(current => current?.salesmanId === salesmanId ? { ...current, enabled } : current);
        refresh();
      } catch (reason) {
        Toast.error({ duration: 2, content: reason instanceof Error ? reason.message : t('操作失败') });
      } finally {
        setPending(ids => ids.filter(id => id !== salesmanId));
      }
    }
    if (enabled) return void save();
    confirmAction({
      title: t('禁用小店展示？'), content: <><strong>{name(row)}</strong><p>{note}</p></>,
      okText: t('确认禁用'), cancelText: t('取消'), danger: true, onOk: save,
    });
  }

  return (
    <AdminPage variant="list">
      <section className="ssm">
        <div className="ssm-toolbar">
          <div className="ssm-tabs">
            {filters.map(item => (
              <button key={item} aria-pressed={filter === item} onClick={() => {
                setFilter(item);
                setKeyword(draft.trim());
                setPage(1);
              }}>{t(item)}</button>
            ))}
          </div>
          <div className="ssm-actions">
            <Input prefix={<Search size={16} />} placeholder={t('分销员昵称 / 手机号 / 店名')}
              showClear value={draft} onChange={setDraft}
              onEnterPress={() => { setKeyword(draft.trim()); setPage(1); }} />
            <button title={t('刷新')} aria-label={t('刷新')} onClick={refresh} disabled={loading}><RefreshCw size={16} /></button>
            <div className="ssm-views">
              {[List, LayoutGrid].map((Icon, i) => {
                const label = i ? t('卡片视图') : t('列表视图');
                return <button key={label} title={label} aria-label={label} aria-pressed={grid === Boolean(i)}
                  onClick={() => setGrid(Boolean(i))}><Icon size={17} /></button>;
              })}
            </div>
          </div>
        </div>
        <div className="ssm-note"><Info size={15} />{note}</div>
        <div aria-busy={loading} className={grid ? 'ssm-content is-grid' : 'ssm-content'}>
          {error || (!loading && !rows.length) ? (
            <div className="ssm-empty" role="status">
              <Store size={32} />
              <span>{error || (keyword || filter !== '全部小店' ? t('没有匹配的小店') : t('暂无分销小店'))}</span>
              {error ? <Button onClick={refresh}>{t('重试')}</Button> : (keyword || filter !== '全部小店') &&
                <Button onClick={() => { setDraft(''); setKeyword(''); setFilter('全部小店'); setPage(1); }}>{t('清空筛选')}</Button>}
            </div>
          ) : !rows.length ? <div className="ssm-empty"><Spin /></div> : (
            <>
              <div className="ssm-head"><span>{t('小店信息')}</span><span>{t('分销员')}</span>
                <span>{t('更新时间')}</span><span>{t('展示状态')}</span><span>{t('操作')}</span></div>
              <div className="ssm-rows">
                {rows.map(row => (
                  <article key={row.salesmanId} className="ssm-row">
                    <button className="ssm-shop" onClick={() => setSelected(row)}>
                      <Banner row={row} />
                      <span><strong>{name(row)}</strong><small>{row.intro || t('暂无简介')}</small></span>
                    </button>
                    <div className="ssm-owner"><span>{row.nickname || '—'}</span><small>ID {row.salesmanId}{row.mobile && ' · ' + row.mobile}</small></div>
                    <div className="ssm-date">{formatTs(row.updateTime).split(' ')[0]}<small>{formatTs(row.updateTime).split(' ')[1]}</small></div>
                    <div className="ssm-state">
                      <Switch checked={row.enabled} disabled={loading || pending.includes(row.salesmanId)}
                        loading={pending.includes(row.salesmanId)} aria-label={name(row) + ' ' + t('展示状态')}
                        onChange={() => changeDisplay(row)} />
                      {row.enabled ? t('展示中') : t('已禁用')}
                    </div>
                    <button className="ssm-detail" onClick={() => setSelected(row)}>{t('详情')}<ChevronRight size={15} /></button>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
        {!error && total > 0 && <footer><span>{t('共 {count} 家小店', { count: total })}</span>
          {total > size && <Pagination size="small" currentPage={page} total={total} pageSize={size} onPageChange={setPage} />}</footer>}
      </section>
      <SideSheet title={t('小店详情')} width="min(440px, 100vw)" visible={!!selected} onCancel={() => setSelected(undefined)}>
        {selected && <div className="ssm-preview">
          <Banner row={selected} />
          <h2>{name(selected)}</h2>
          <p>{selected.intro || t('暂无简介')}</p>
          <dl>
            <dt>{t('展示状态')}</dt><dd>{selected.enabled ? t('展示中') : t('已禁用')}</dd>
            <dt>{t('小店店名')}</dt><dd>{selected.shopName?.trim() || t('未自定义（回退昵称）')}</dd>
            <dt>{t('分销员')}</dt><dd>{selected.nickname || '—'} · ID {selected.salesmanId}</dd>
            <dt>{t('手机号')}</dt><dd>{selected.mobile || '—'}</dd>
            <dt>{t('更新时间')}</dt><dd>{formatTs(selected.updateTime)}</dd>
          </dl>
        </div>}
      </SideSheet>
    </AdminPage>
  );
}
