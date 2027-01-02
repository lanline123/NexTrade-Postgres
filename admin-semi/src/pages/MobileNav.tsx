import { useEffect, useState } from 'react';
import { Button, ColorPicker, Input, Modal, Popconfirm, Select, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import {
  IconArrowLeft, IconCart, IconChevronLeft, IconChevronRight, IconComment, IconCopy,
  IconEdit, IconGridView, IconHome, IconPlus, IconQrCode, IconRefresh, IconSearch, IconTick, IconUser,
} from '@douyinfe/semi-icons';
import DeleteIcon from '../components/DeleteIcon';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import ImageUploader from '../components/ImageUploader';
import { toColorPickerValue } from '../utils/colorValue';
import type { LinkValue } from '../components/LinkPicker';
import '../../../shared/mobile-nav/avatar.css';
import './MobileNav.css';

type NavItem = {
  picTitle?: string;
  picUrl?: string;
  picThumb?: string;
  picActiveUrl?: string;
  picActiveThumb?: string;
  picLink?: LinkValue | string;
  entryType?: string;
  qrType?: string;
  qrImage?: string;
};

type NavModule = {
  navName: string;
  navStyle: 'classic' | 'aiFloating';
  aiAvatar: string;
  enableAnimation: boolean | number | string;
  backgroundColorType: number;
  backgroundColor: string;
  cornerStyle: number;
  iconColorType: number;
  selectedTextColor: string;
  unselectedTextColor: string;
  navList: NavItem[];
};

type NavRow = {
  decorateId: number;
  decorateTitle: string;
  status: number;
  isHome: number;
  updateTime?: number;
  data?: Partial<NavModule>;
};

const destinations = [
  { name: '首页', link: '/', url: '/pages/index/index', icon: IconHome },
  { name: '分类', link: 'list', url: '/pages/productCate/index', icon: IconGridView },
  { name: '购物车', link: 'cart', url: '/pages/cart/index', icon: IconCart },
  { name: '我的', link: 'member', url: '/pages/member/index', icon: IconUser },
  { name: '消息', link: '/pages/im/page', url: '/pages/im/page', icon: IconComment },
  { name: '搜索', link: 'search', url: '/pages/search/index', icon: IconSearch },
];

function targetOf(item: NavItem) {
  const link = item.picLink;
  return typeof link === 'string' ? link : link?.appLink || link?.link || '';
}

function destination(item: NavItem) {
  const target = targetOf(item);
  if (!target) return undefined;
  return destinations.find(d => d.link === target || d.url === target || '/' + d.link === target);
}

function emptyNav(): NavModule {
  return {
    navName: '', navStyle: 'classic', aiAvatar: '', enableAnimation: false,
    backgroundColorType: 1, backgroundColor: '#FFFFFF', cornerStyle: 1, iconColorType: 1,
    selectedTextColor: '#2365EA', unselectedTextColor: '#344B70',
    navList: destinations.slice(0, 4).map(d => ({ picTitle: d.name, picLink: { path: 'base', link: d.link, name: d.name } })),
  };
}

function readNav(row?: NavRow) {
  const defaults = emptyNav();
  const data = row?.data;
  return {
    ...defaults, ...data,
    navStyle: data?.navStyle === 'aiFloating' ? 'aiFloating' as const : 'classic' as const,
    navName: row?.decorateTitle || data?.navName || '',
    navList: data?.navList?.length ? data.navList : defaults.navList,
  };
}

const animated = (nav: NavModule) => [true, 1, '1'].includes(nav.enableAnimation);
const activeRow = (row: NavRow) => Number(row.isHome) === 1 && Number(row.status) === 1;
const api = '/decorate/decorate/';

function NavIcon({ item, active }: { item: NavItem; active: boolean }) {
  const src = (active && (item.picActiveThumb || item.picActiveUrl)) || item.picThumb || item.picUrl;
  const Icon = item.entryType === 'qrcode' ? IconQrCode : destination(item)?.icon;
  if (src) return <img src={src} alt="" />;
  return Icon ? <Icon size="large" /> : <b>{item.picTitle?.slice(0, 1) || '·'}</b>;
}

function Avatar({ src }: { src?: string }) {
  const [failed, setFailed] = useState('');
  return <span className="mn-avatar">
    {src && src !== failed ? <img src={src} alt="" onError={() => setFailed(src)} /> : <span className="nt-nav-avatar" />}
    <b>AI</b>
  </span>;
}

function NavPreview({ nav, active = 0, select, showAI }: {
  nav: NavModule; active?: number; select?: (index: number) => void; showAI?: () => void;
}) {
  const { t } = useI18n();
  const floating = nav.navStyle === 'aiFloating';
  const custom = Number(nav.iconColorType) === 2;
  const on = custom ? nav.selectedTextColor : floating ? '#2365ea' : '#ea3c2d';
  const off = custom ? nav.unselectedTextColor : floating ? '#344b70' : '#000';
  const radius = [0, 0, 8, 16][nav.cornerStyle] || 0;
  return <div className={'mn-preview' + (floating ? ' is-floating' : '')}>
    {floating && <button type="button" disabled={!showAI} aria-label={t('AI客服')} onClick={showAI}><Avatar src={nav.aiAvatar} /></button>}
    <div className="mn-pill" style={{
      backgroundColor: Number(nav.backgroundColorType) === 2 ? nav.backgroundColor : '#fff',
      borderRadius: floating ? 48 : radius + 'px ' + radius + 'px 0 0',
    }}>
      {nav.navList.map((item, index) => (
        <button type="button" key={index} disabled={!select} aria-pressed={active === index} onClick={() => select?.(index)}
          className={active === index && animated(nav) ? 'mn-pop' : ''} style={{ color: index === active ? on : off }}>
          <NavIcon item={item} active={active === index} />
          <span>{item.picTitle || t('菜单')}</span>
        </button>
      ))}
    </div>
  </div>;
}

function Segments({ labels, value, change }: { labels: string[]; value: number; change: (next: number) => void }) {
  return <div className="mn-segments">{labels.map((label, i) =>
    <button key={label} type="button" aria-pressed={value === i + 1} onClick={() => change(i + 1)}>{label}</button>
  )}</div>;
}

function ColorField({ value, resetValue, onChange }: { value: string; resetValue: string; onChange: (color: string) => void }) {
  const { t } = useI18n();
  return <div className="mn-color">
    <ColorPicker usePopover alpha={false} defaultFormat="hex" value={toColorPickerValue(value)} onChange={color => onChange(color.hex)}>
      <button type="button" aria-label={t('选择颜色')}><i style={{ backgroundColor: value }} />{value}</button>
    </ColorPicker>
    <Button icon={<IconRefresh />} size="small" theme="borderless" aria-label={t('重置颜色')} onClick={() => onChange(resetValue)} />
  </div>;
}

function ImageField({ label, value, change }: { label: string; value?: string; change: (value: string) => void }) {
  return <div className="mobile-nav-compact mn-image-field"><span>{label}</span>
    <ImageUploader single value={value ? [value] : []} onChange={urls => change(urls[0] || '')} />
  </div>;
}

function MenuFields({ item, patch }: { item: NavItem; patch: (patch: Partial<NavItem>) => void }) {
  const { t } = useI18n();
  const qr = item.entryType === 'qrcode';
  const link = item.picLink;
  const current = typeof link === 'object' && link?.path === 'custom' ? undefined : destination(item);
  const structured = typeof link === 'object' && link?.path && !['custom', 'default', 'base'].includes(link.path);
  return <div className="mn-fields">
    <div className="mn-field"><span>{t('菜单名称')}</span><Input value={item.picTitle || ''} placeholder={t('菜单名称')} onChange={picTitle => patch({ picTitle })} /></div>
    <div className="mn-field"><span>{t('入口类型')}</span>
      <Segments labels={[t('链接跳转'), t('扫码入口')]} value={qr ? 2 : 1} change={v => patch({ entryType: v === 2 ? 'qrcode' : 'link', qrType: item.qrType || 'wecom' })} />
    </div>
    {qr ? <>
      <div className="mn-field"><span>{t('二维码类型')}</span>
        <Segments labels={[t('企业微信'), t('公众号')]} value={item.qrType === 'official' ? 2 : 1} change={v => patch({ qrType: v === 2 ? 'official' : 'wecom' })} />
      </div>
      <div className="mn-field"><span>{t('二维码图')}</span><ImageField label="" value={item.qrImage} change={qrImage => patch({ qrImage })} /></div>
    </> : <div className="mn-field"><span>{t('跳转页面')}</span>
      <div className="mn-destination">
        <Select value={structured ? 'existing' : current?.url || 'custom'} style={{ width: '100%' }}
          optionList={[
            ...destinations.map(d => ({ label: t(d.name), value: d.url })),
            ...(structured ? [{ label: link.name || link.label || link.path, value: 'existing' }] : []),
            { label: t('自定义链接'), value: 'custom' },
          ]}
          onChange={v => { if (v !== 'existing') patch({ picLink: v === 'custom' ? { path: 'custom', appLink: '' } : String(v) }); }} />
        {!structured && !current && <Input value={targetOf(item)} placeholder={t('输入页面路径或完整网址')} onChange={v => patch({ picLink: { path: 'custom', appLink: v } })} />}
      </div>
    </div>}
    <div className="mn-field mn-icons"><span>{t('菜单图标')}</span><div>
      <ImageField label={t('未选中')} value={item.picUrl || item.picThumb} change={v => patch({ picUrl: v, picThumb: v })} />
      <ImageField label={t('选中')} value={item.picActiveUrl || item.picActiveThumb} change={v => patch({ picActiveUrl: v, picActiveThumb: v })} />
    </div></div>
  </div>;
}

function NavEditor({ row, back }: { row?: NavRow; back: (reload?: boolean) => void }) {
  const { t } = useI18n();
  const [id, setId] = useState(row?.decorateId || 0);
  const [nav, setNav] = useState(() => readNav(row));
  const [loading, setLoading] = useState(!!row);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [active, setActive] = useState(0);
  const [overlay, setOverlay] = useState<'qr' | 'ai' | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const item = nav.navList[active];
  const floating = nav.navStyle === 'aiFloating';

  useEffect(() => {
    if (!row) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    apiGet<NavRow>(api + 'detail', { id: row.decorateId, decorateType: 1, parentId: 0, localeId: 0 })
      .then(detail => {
        if (!detail?.decorateId) throw new Error(t('导航不存在'));
        if (!cancelled) setNav(readNav(detail));
      })
      .catch(e => { if (!cancelled) setError(e.message || t('加载失败')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [row, retry]);

  const patch = (fields: Partial<NavModule>) => {
    setDirty(true);
    setOverlay(null);
    setNav(prev => ({ ...prev, ...fields }));
  };

  const changeMenu = (index: number) => { setActive(index); setOverlay(null); };
  const move = (offset: number) => {
    const list = [...nav.navList];
    list.splice(active + offset, 0, ...list.splice(active, 1));
    patch({ navList: list });
    changeMenu(active + offset);
  };
  const goBack = () => dirty ? Modal.confirm({
    title: t('放弃未保存的修改？'), content: t('返回后，本次修改将丢失。'), okText: t('放弃修改'), cancelText: t('继续编辑'), onOk: () => back(!!id && !row),
  }) : back();

  const save = async () => {
    const name = nav.navName.trim();
    if (!name) return Toast.error(t('请填写导航名称'));
    for (const [i, entry] of nav.navList.entries()) {
      const qr = entry.entryType === 'qrcode';
      const hasLink = typeof entry.picLink === 'object' && entry.picLink?.path && !['base','custom','default'].includes(entry.picLink.path);
      const issue = !entry.picTitle?.trim() ? '请填写菜单名称' : qr && !entry.qrImage ? '扫码入口须上传二维码图' :
        !qr && !hasLink && !targetOf(entry).trim() ? '请设置跳转页面' : '';
      if (issue) {
        changeMenu(i);
        document.querySelector('.mn-tabs')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        Toast.error(t(issue));
        return;
      }
    }
    setSaving(true);
    try {
      let currentId = id;
      if (!currentId) {
        const result = await apiPost<{ decorateId: number }>(api + 'create', { decorateType: 1, pageType: 7, decorateTitle: name });
        currentId = Number(result.decorateId);
        if (!currentId) throw new Error(t('创建失败'));
        setId(currentId);
      }
      if (id && name !== row?.decorateTitle) {
        await apiPost(api + 'updateField', { id: currentId, field: 'decorateTitle', val: name });
      }
      const ok = await apiPost<boolean>(api + 'publish', { id: currentId, parentId: 0, localeId: 0, data: { ...nav, navName: name } });
      if (ok === false) throw new Error(t('发布失败'));
      Toast.success(row && Number(row.isHome) === 1 ? t('已发布，当前导航已更新') : t('已发布，可在列表中设为默认导航'));
      back(true);
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('保存失败'));
    } finally { setSaving(false); }
  };

  return <div className="mn-root">
    <div className="mn-head">
      <Button icon={<IconArrowLeft />} theme="borderless" onClick={goBack} disabled={saving}>{t('返回列表')}</Button>
      <h2>{row ? t('编辑导航') : t('新增导航')}</h2>
      {dirty && <small>{t('未保存')}</small>}
      <Button theme="solid" onClick={save} loading={saving} disabled={loading || !!error}>{t('保存并发布')}</Button>
    </div>
    {loading ? <Spin /> : error ? <div className="mn-card">{error} <Button onClick={() => setRetry(retry + 1)}>{t('重新加载')}</Button></div> :
    <div className="mn-workspace">
      <aside className="mn-stage">
        <div className="mn-stage-head"><strong>{t('实时预览')}</strong><span>H5</span></div>
        <div className="mn-phone">
          <div className="mn-status"><b>9:41</b><i /><span>▰</span></div>
          <strong>{item.picTitle || t('菜单')}</strong>
          <div className="mn-screen">
            <div className="mn-hero"><i /><i /><i /></div>
            <div className="mn-shortcuts">{[1, 2, 3, 4].map(i => <i key={i} />)}</div>
            <div className="mn-tiles">{[1, 2, 3, 4].map(i => <i key={i} />)}</div>
          </div>
          <NavPreview nav={nav} active={active} select={i => { changeMenu(i); if (nav.navList[i].entryType === 'qrcode') setOverlay('qr'); }} showAI={() => setOverlay('ai')} />
          <div className="mn-indicator" />
          {overlay && <button type="button" className="mn-overlay" aria-label={t('关闭预览')} onClick={() => setOverlay(null)}>
            <span>{overlay === 'ai' ? <><Avatar src={nav.aiAvatar} /><strong>{t('AI客服')}</strong>{t('点击后进入商城客服会话')}</> :
              <><strong>{item.picTitle || t('扫码')}</strong>{item.qrImage ? <img src={item.qrImage} alt="" /> : t('未上传二维码图')}{item.qrType === 'official' ? t('微信公众号') : t('企业微信')}</>}
            </span>
          </button>}
        </div>
        <small>{t('点击底部菜单，预览并编辑对应入口')}</small>
      </aside>
      <div className="mn-controls" style={saving ? { pointerEvents: 'none', opacity: .7 } : undefined}>
        <section className="mn-card">
          <h3>{t('导航外观')}</h3>
          <div className="mn-field"><span>{t('导航名称')}</span><Input maxLength={15} value={nav.navName} placeholder={t('请填写导航名称')} onChange={navName => patch({ navName })} /></div>
          <div className="mn-styles">{(['classic','aiFloating'] as const).map(style => (
            <button type="button" key={style} aria-pressed={nav.navStyle === style} onClick={() => patch({ navStyle: style })}>
              <span className={'mn-sample ' + style}>{style === 'aiFloating' && <Avatar />}<span>{[0,1,2,3].map(i => <i key={i} />)}</span></span>
              <strong>{style === 'classic' ? t('经典底栏') : t('AI 悬浮栏')}</strong>{nav.navStyle === style && <IconTick />}
            </button>
          ))}</div>
          {floating ? <div className="mn-field"><span>{t('客服头像')}</span><div className="mn-avatar-row">
            <ImageField label="" value={nav.aiAvatar} change={aiAvatar => patch({ aiAvatar })} />
            <small>{t('左侧独立进入商城客服，不占菜单名额。留空使用默认头像。')}</small>
          </div></div> : <div className="mn-field"><span>{t('背景圆角')}</span>
            <Segments labels={[t('直角'),t('圆角'),t('大圆角')]} value={Number(nav.cornerStyle)} change={cornerStyle => patch({ cornerStyle })} />
          </div>}
          <div className="mn-field"><span>{t('导航背景')}</span><div className="mn-options">
            <Segments labels={[t('系统色'), t('自定义')]} value={Number(nav.backgroundColorType)} change={backgroundColorType => patch({ backgroundColorType })} />
            {Number(nav.backgroundColorType) === 2 && <ColorField value={nav.backgroundColor} resetValue="#FFFFFF" onChange={backgroundColor => patch({ backgroundColor })} />}
          </div></div>
          <div className="mn-field"><span>{t('文字配色')}</span><div className="mn-options">
            <Segments labels={[t('系统色'), t('自定义')]} value={Number(nav.iconColorType)} change={iconColorType => patch({ iconColorType })} />
            {Number(nav.iconColorType) === 2 && <>{t('选中')}<ColorField value={nav.selectedTextColor} resetValue="#2365EA" onChange={selectedTextColor => patch({ selectedTextColor })} />
              {t('未选')}<ColorField value={nav.unselectedTextColor} resetValue="#344B70" onChange={unselectedTextColor => patch({ unselectedTextColor })} /></>}
          </div></div>
          <div className="mn-field"><span>{t('选中动效')}</span><Switch size="small" checked={animated(nav)} onChange={enableAnimation => patch({ enableAnimation })} /></div>
        </section>
        <section className="mn-card">
          <div className="mn-title"><h3>{t('菜单设置')}</h3><small>{nav.navList.length} / 5</small>
            <Button icon={<IconPlus />} theme="borderless" size="small" disabled={nav.navList.length >= 5} onClick={() => {
              patch({ navList: [...nav.navList, { picTitle: '', picLink: '', entryType: 'link' }] }); changeMenu(nav.navList.length);
            }}>{t('添加菜单')}</Button>
          </div>
          <div className="mn-tabs">
            {nav.navList.map((entry, i) => <button key={i} type="button" aria-pressed={i === active} onClick={() => changeMenu(i)}>
              <NavIcon item={entry} active={i === active} /><span>{entry.picTitle || t('未命名')}</span>
            </button>)}
          </div>
          <div className="mn-tools"><small>{t('调整顺序')}</small>
            <Button icon={<IconChevronLeft />} aria-label={t('左移')} size="small" theme="borderless" disabled={!active} onClick={() => move(-1)} />
            <Button icon={<IconChevronRight />} aria-label={t('右移')} size="small" theme="borderless" disabled={active === nav.navList.length - 1} onClick={() => move(1)} />
            <Popconfirm title={t('删除这个菜单？')} onConfirm={() => {
              patch({ navList: nav.navList.filter((_, i) => i !== active) }); changeMenu(Math.max(0, active - 1));
            }}><Button type="danger" icon={<DeleteIcon />} theme="borderless" size="small" disabled={nav.navList.length <= 1}>{t('删除')}</Button></Popconfirm>
          </div>
          <MenuFields key={active} item={item} patch={fields => patch({ navList: nav.navList.map((entry, i) => i === active ? { ...entry, ...fields } : entry) })} />
        </section>
      </div>
    </div>}
  </div>;
}

export function MobileNav() {
  const { t } = useI18n();
  const [editing, setEditing] = useState<NavRow | 'new' | null>(null);
  const [rows, setRows] = useState<NavRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const reload = () => setRefresh(n => n + 1);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      apiGet<{ records?: NavRow[]; list?: NavRow[]; total?: number }>(api + 'list', {
        decorateType: 1, pageType: 7, page, size: 12, keyword: query.trim(),
      }).then(result => {
        if (cancelled) return;
        const list = result.records || result.list || [];
        setRows(list);
        setTotal(Number(result.total ?? list.length));
      }).catch(e => { if (!cancelled) setError(e.message || t('加载失败')); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, query ? 220 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, page, refresh]);

  async function action(row: NavRow, op: 'copy' | 'setHome') {
    if (busy) return;
    setBusy(true);
    try {
      const result = await apiPost(api + op, { id: row.decorateId, ...(op === 'setHome' ? { pageType: 7 } : {}) });
      if (result === false) throw new Error(t('操作失败'));
      Toast.success(op === 'copy' ? t('复制成功') : t('已设为默认导航'));
      if (op === 'copy') { setQuery(''); setPage(1); }
      reload();
    } catch (e) { Toast.error(e instanceof Error ? e.message : t('操作失败')); }
    finally { setBusy(false); }
  }

  if (editing) return <NavEditor row={editing === 'new' ? undefined : editing} back={changed => {
    if (changed) { setQuery(''); setPage(1); reload(); }
    setEditing(null);
  }} />;

  return <div className="mn-root">
    <div className="mn-head">
      <h2>{t('主导航栏')}</h2>
      <Input prefix={<IconSearch />} showClear value={query} placeholder={t('搜索导航名称')} onChange={v => { setQuery(v); setPage(1); }} />
      <Button icon={<IconRefresh />} aria-label={t('刷新')} onClick={reload} loading={loading} />
      <Button theme="solid" icon={<IconPlus />} onClick={() => setEditing('new')}>{t('新增导航')}</Button>
    </div>
    <Spin spinning={loading}>
      {error ? <div className="mn-card mn-empty">{error}<Button onClick={reload}>{t('重新加载')}</Button></div> :
        !loading && !rows.length ? <div className="mn-card mn-empty"><IconGridView size="extra-large" />
          <strong>{query ? t('未找到相关导航') : t('还没有导航方案')}</strong>
          <Button onClick={() => query ? setQuery('') : setEditing('new')}>{query ? t('清空搜索') : t('创建导航')}</Button>
        </div> :
        <div className="mn-grid">{[...rows].sort((a,b) => Number(activeRow(b)) - Number(activeRow(a))).map(row => {
          const nav = readNav(row);
          const current = activeRow(row);
          const published = Number(row.status) === 1;
          const stamp = Number(row.updateTime);
          return <section key={row.decorateId} className={'mn-card mn-plan' + (current ? ' is-current' : '')}>
            <div className="mn-title"><h3>{nav.navName || t('主导航栏')}</h3>
              <span className={'mn-state' + (current ? ' current' : published ? ' published' : '')}>{current ? t('当前使用') : published ? t('已发布') : t('草稿')}</span>
            </div>
            <div className="mn-demo"><NavPreview nav={nav} /></div>
            <div className="mn-meta"><strong>{nav.navStyle === 'aiFloating' ? t('AI 悬浮栏') : t('经典底栏')}</strong>
              <small>{nav.navList.length} {t('个菜单')}</small>
              {!!stamp && <small>{new Date(stamp < 1e12 ? stamp * 1000 : stamp).toLocaleString('zh-CN', { hour12: false, dateStyle: 'medium', timeStyle: 'short' })}</small>}
            </div>
            <div className="mn-actions">
              <Button theme="borderless" icon={<IconCopy />} onClick={() => action(row, 'copy')} disabled={busy}>{t('复制')}</Button>
              {!current && published && <Popconfirm title={t('切换商城当前使用的主导航？')} onConfirm={() => action(row, 'setHome')}>
                <Button disabled={busy}>{t('设为默认')}</Button>
              </Popconfirm>}
              <Button icon={<IconEdit />} theme={current ? 'solid' : 'light'} onClick={() => setEditing(row)}>{t('编辑')}</Button>
            </div>
          </section>;
        })}</div>}
    </Spin>
    {total > 12 && <div className="mn-pagination">
      <Button icon={<IconChevronLeft />} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} aria-label={t('上一页')} />
      {page} / {Math.ceil(total / 12)}
      <Button icon={<IconChevronRight />} disabled={page * 12 >= total || loading} onClick={() => setPage(page + 1)} aria-label={t('下一页')} />
    </div>}
  </div>;
}
