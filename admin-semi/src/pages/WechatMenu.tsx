import { useEffect, useRef, useState } from 'react';
import { Modal, Spin, Toast } from '@douyinfe/semi-ui';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AppWindow, Check, ChevronDown, ChevronLeft, ChevronRight, Eye, Folder, Globe2, GripVertical, Keyboard, Layers, Link, Menu, MessageSquare, MoreHorizontal, Plus, Redo2, Send, Smartphone, Trash2, Undo2, Wifi } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { confirmAction, confirmDelete } from '../framework/confirm';
import ImageUploader from '../components/ImageUploader';
import { makeItem, nameSize, newId, payload, problem, readMenu, validUrl, type Field, type MenuItem, type MenuResponse, type PublishResponse, type Rule } from './wechatMenuModel';
import './WechatMenu.css';

const actions = [
  ['view', Globe2, '跳转网页'], ['click', MessageSquare, '发送消息'], ['miniprogram', AppWindow, '小程序'],
] as const;
const flatten = (items: MenuItem[]) => items.flatMap(m => [m, ...m.children]);
type Snapshot = { items: MenuItem[]; selected: string };
type TreeProps = {
  list: MenuItem[]; selected: string; parent?: string;
  select: (id: string) => void; add: (item: MenuItem) => void;
  reorder: (list: MenuItem[], parent?: string) => void;
};

function Tree(props: TreeProps) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const { list, parent, reorder } = props;
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
    if (!over || active.id === over.id) return;
    reorder(arrayMove(list, list.findIndex(i => i.id === active.id), list.findIndex(i => i.id === over.id)), parent);
  }}>
    <SortableContext items={list} strategy={verticalListSortingStrategy}>
      {list.map(item => <Branch key={item.id} {...props} item={item} />)}
    </SortableContext>
  </DndContext>;
}

function Branch(props: TreeProps & {item: MenuItem}) {
  const { t } = useI18n();
  const { item, selected, select, parent, add } = props;
  const [closed, setClosed] = useState(false);
  const { setNodeRef, transform, transition, listeners, attributes, isDragging } = useSortable({ id: item.id, disabled: props.list.length < 2 });
  const group = !!item.children.length;
  const Icon = group ? Folder : actions.find(a => a[0] === item.rule.type)![1];
  useEffect(() => { if (item.children.some(c => c.id === selected)) setClosed(false); }, [selected, item.children]);
  return <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition, position: 'relative', zIndex: isDragging ? 5 : undefined }}>
    <div className={'wm-row ' + (selected === item.id ? 'chosen' : '')}>
      <button className="wm-grip" {...attributes} {...listeners} disabled={props.list.length < 2} aria-label={t('拖动排序') + item.name}><GripVertical /></button>
      <button className="wm-select" onClick={() => select(item.id)} aria-pressed={selected === item.id}>
        <Icon className={group ? 'folder' : item.rule.type} /><span>{item.name || t('未命名')}</span>
      </button>
      {!parent && item.children.length < 5 && <button title={t('添加子菜单')} onClick={() => add(item)}><Plus /></button>}
      {group && <button title={t(closed ? '展开' : '收起')} aria-expanded={!closed} onClick={() => setClosed(!closed)}>{closed ? <ChevronRight /> : <ChevronDown />}</button>}
    </div>
    {group && !closed && <div className="wm-children"><Tree {...props} parent={item.id} list={item.children} /></div>}
  </div>;
}

function Bubbles() {
  return <svg viewBox="0 0 84 76" aria-hidden="true" className="wm-bubbles">
    <path fill="#27c785" d="M17 50 7 55l3-12Q2 36 2 26C2 12 15 2 32 2s30 10 30 24-13 26-30 26q-8 0-15-2"/>
    <g fill="white"><circle cx="22" cy="23" r="3.3"/><circle cx="41" cy="23" r="3.3"/></g>
    <path fill="#109b73" stroke="var(--bubble-edge,white)" strokeWidth="2.6" d="M69 67l9 5-2-10q6-6 6-14c0-12-11-21-26-21S30 36 30 48s11 21 26 21q7 0 13-2Z"/>
    <g fill="white"><circle cx="48" cy="46" r="2.8"/><circle cx="64" cy="46" r="2.8"/></g>
  </svg>;
}

function Phone({ items, selected, select }: Snapshot & {select?: (id:string) => void}) {
  const { t } = useI18n();
  const [opened, setOpened] = useState('');
  const [response, setResponse] = useState<MenuItem>();
  const root = items.find(i => i.id === selected || i.children.some(c => c.id === selected));
  useEffect(() => { if (select) setOpened(root?.id || ''); }, [selected, root?.id, !!select]);
  function press(item: MenuItem) {
    setOpened(item.children.length && opened !== item.id ? item.id : '');
    if (select) select(item.id);
    else setResponse(item.children.length ? undefined : item);
  }
  const rule = response?.rule;
  const link = rule?.type === 'view' ? rule.url : rule?.type === 'click' ? rule.newsUrl : rule?.miniprogramUrl;
  return <div className="wm-device">
    <div className="wm-side-keys" aria-hidden="true"><i/><i/><i/><i/><i/></div>
    <div className="wm-glass">
      <div className="wm-status" aria-hidden="true">
        <span>9:41</span>
        <div className="wm-island"/>
        <div className="wm-indicators">
          <svg viewBox="0 0 18 12" fill="currentColor">
            <rect y="8" width="3.5" height="4" rx="1"/>
            <rect x="4.8" y="5.5" width="3.5" height="6.5" rx="1"/>
            <rect x="9.6" y="3" width="3.5" height="9" rx="1"/>
            <rect x="14.4" width="3.5" height="12" rx="1"/>
          </svg>
          <Wifi/>
          <svg viewBox="0 0 27 13" fill="currentColor">
            <rect x=".6" y=".6" width="23" height="11.8" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.2" opacity=".45"/>
            <rect x="2" y="2" width="20.2" height="9" rx="2.3"/>
            <path d="M25 4.3a2.4 2.4 0 0 1 0 4.4Z" opacity=".5"/>
          </svg>
        </div>
      </div>
      <div className="wm-chat-title"><ChevronLeft/>{t('微信公众号')}<MoreHorizontal/></div>
      <div className="wm-screen" onClick={() => setOpened('')}>
        {rule ? <div className="wm-message">
          {rule.type === 'click' && rule.msgType !== 2 ? rule.content || t('暂无内容') :
            <>{rule.type === 'click' && rule.newsCoverUrl && <img src={rule.newsCoverUrl} alt="" />}
              <strong>{rule.type === 'click' ? rule.newsTitle : rule.type === 'view' ? t('跳转网页') : t('小程序')}</strong>
              <p>{rule.type === 'click' ? rule.newsDescription : rule.type === 'miniprogram' ? rule.pagepath : ''}</p>
              {validUrl(link) && <a target="_blank" rel="noopener noreferrer" href={link}>{link}</a>}
            </>}
        </div> : <div className="wm-guide"><div><Bubbles/></div>{t(!items.length ? '添加菜单后即可预览' : select ? '点击底部菜单进行编辑' : '点击底部菜单体验效果')}</div>}
      </div>
      <div className="wm-nav"><Keyboard/>
        {items.map(i => <div key={i.id}>
          {opened === i.id && i.children.length > 0 && <aside>{i.children.map(c => <button key={c.id} aria-pressed={selected === c.id} onClick={() => { if (select) select(c.id); else press(c); }}>{c.name || t('未命名')}</button>)}</aside>}
          <button aria-pressed={root === i || opened === i.id} onClick={() => press(i)}>{!!i.children.length && <Menu/>}{i.name || t('未命名')}</button>
        </div>)}
      </div><div className="wm-home"/>
    </div>
  </div>;
}

export default function WechatMenu() {
  const { t } = useI18n();
  const [doc, setDoc] = useState<Snapshot>({ items: [], selected: '' });
  const { items, selected } = doc;
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const [saved, setSaved] = useState('');
  const [published, setPublished] = useState<string | null>(null);
  const [warning, setWarning] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [validate, setValidate] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const all = flatten(items);
  const active = all.find(i => i.id === selected);
  const parent = items.find(i => i.children.some(c => c.id === selected));
  const dirty = !!saved && saved !== JSON.stringify(payload(items));
  useEffect(() => {
    let live = true;
    setLoading(true);
    apiGet<MenuResponse>('/wechat/menu').then(result => {
      if (!live) return;
      const list = readMenu(result);
      setDoc({ items: list, selected: list[0]?.id || '' });
      setSaved(JSON.stringify(payload(list)));
      setPublished(result.publishedAt || null);
    }).catch(() => { if (live) Toast.error(t('菜单加载失败')); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [retry]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  function change(list: MenuItem[], id = selected) {
    setPast([...past.slice(-59), doc]);
    setFuture([]);
    setDoc({ items: list, selected: id });
  }
  function select(id: string) {
    setDoc({ items, selected: id });
    requestAnimationFrame(() => {
      const panel = nameInput.current?.closest('.wm-config');
      if (panel && getComputedStyle(panel.parentElement!).display === 'flex') {
        panel.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    });
  }
  function replace(item: MenuItem, id = selected) {
    change(items.map(m => m.id === item.id ? item : m.children.some(c => c.id === item.id)
      ? { ...m, children: m.children.map(c => c.id === item.id ? item : c) } : m), id);
  }
  function add(root?: MenuItem) {
    const insert = () => {
      const item = makeItem(t('新菜单').slice(0, 8));
      if (root) replace({ ...root, rule: { type: 'view' }, children: [...root.children, item] }, item.id);
      else change([...items, item], item.id);
      requestAnimationFrame(() => { nameInput.current?.focus(); nameInput.current?.select(); });
    };
    if (root && !root.children.length && (root.rule.type !== 'view' || root.rule.url))
      confirmAction({ title: t('添加子菜单'), content: t('添加后，主菜单将只展开子菜单，原有点击动作会被移除。'), onOk: insert });
    else insert();
  }
  function remove(item: MenuItem) {
    confirmDelete({ title: t('删除菜单'), content: t('确定删除「{name}」及其子菜单吗？', { name: item.name }), onOk: () => {
      if (parent) replace({ ...parent, children: parent.children.filter(c => c.id !== item.id) }, parent.id);
      else {
        const list = items.filter(m => m.id !== item.id);
        change(list, list[0]?.id || '');
      }
    } });
  }
  function publish() {
    setValidate(true);
    const issue = all.map(i => problem(i, !items.includes(i))).find(Boolean);
    if (issue) {
      select(issue.id);
      Toast.warning(t(issue.message));
      requestAnimationFrame(() => document.getElementById('wm-' + issue.field)?.focus());
      return;
    }
    confirmAction({ title: t('保存并发布'), content: t('发布后，微信端的菜单将更新为当前版本。'), okText: t('确认发布'), onOk: async () => {
      setBusy(true);
      try {
        const result = await apiPost<PublishResponse>('/wechat/menu/saveAndPublish', payload(items));
        if (typeof result?.published !== 'boolean') throw new Error(t('发布失败'));
        setSaved(JSON.stringify(payload(items)));
        setPublished(result.published ? result.publishedAt || '' : null);
        setWarning(result.published ? '' : result.errMsg || t('微信同步失败，请重新发布'));
        if (result.published) Toast.success(t('发布成功'));
        else Toast.warning(t('草稿已保存，未发布到微信'));
      } catch (e) { Toast.error(e instanceof Error ? e.message : t('发布失败')); }
      finally { setBusy(false); }
    } });
  }
  if (loading) return <div className="wm-loading"><Spin /></div>;
  if (!saved) return <div className="wm-loading">{t('菜单加载失败')} <button onClick={() => setRetry(retry + 1)}>{t('重试')}</button></div>;
  const r = active?.rule;
  const update = (patch: Partial<Rule>) => active && replace({ ...active, rule: { ...active.rule, ...patch } });
  const issue = active && problem(active, !!parent);
  const error = (key: Field) => issue?.field === key && (validate || key === 'name') && <small className="wm-error">{t(issue.message)}</small>;
  function field(key: Exclude<Field,'name'>, label: string, hint = '', multiline = false) {
    const props = { id: 'wm-' + key, value: r?.[key] || '', placeholder: hint, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update({ [key]: e.target.value }) };
    return <label className="wm-field"><span>{t(label)}{key !== 'miniprogramUrl' && <em>*</em>}</span>
      {multiline ? <textarea {...props} rows={4}/> : <div className="wm-input">{/url/i.test(key) && <Link/>}<input {...props}/></div>}{error(key)}</label>;
  }
  const addRoot = <button className="wm-add" disabled={items.length >= 3} onClick={() => add()}><Plus/>{t('添加主菜单')}</button>;
  return <div className="wm-editor">
    <fieldset disabled={busy}>
      <header className="wm-toolbar">
        <div className="wm-logo"><Bubbles/></div>
        <div className="wm-heading"><strong>{t('公众号菜单')}</strong>
          <small className={dirty ? 'dirty' : published !== null ? 'published' : ''}>{t(dirty ? '有未保存的修改' : published !== null ? '已发布' : items.length ? '已存草稿' : '尚未创建菜单')}
            {!dirty && published && ' · ' + published.replace('T', ' ').slice(0,16)}</small>
        </div>
        <div className="wm-tools">
          <button title={t('撤销')} disabled={!past.length} onClick={() => { setFuture([doc, ...future]); setDoc(past[past.length-1]); setPast(past.slice(0,-1)); }}><Undo2/></button>
          <button title={t('重做')} disabled={!future.length} onClick={() => { setPast([...past, doc]); setDoc(future[0]); setFuture(future.slice(1)); }}><Redo2/></button>
          <i/><button className="wm-outline" disabled={!items.length} onClick={() => setPreview(true)}><Eye/>{t('预览')}</button>
          <button className="wm-primary" disabled={!items.length || busy} onClick={publish}><Send/>{t(busy ? '发布中' : '保存并发布')}</button>
        </div>
      </header>
      {warning && <div role="alert" className="wm-warning">{t('草稿已保存，未发布到微信')} · {warning}</div>}
      <div className="wm-grid">
        <section className="wm-tree">
          <h3><Layers/>{t('菜单结构')}<small>{items.length} / 3</small></h3>
          <div className="wm-list">
            <Tree list={items} selected={selected} select={select} add={add} reorder={(list, id) => id ? replace({ ...items.find(m => m.id === id)!, children: list }) : change(list)}/>
            {addRoot}
          </div>
          <footer><GripVertical/>{t('拖动手柄调整同级菜单顺序')}</footer>
        </section>
        <section className="wm-canvas">
          <h3><Smartphone/>{t('手机预览')}</h3>
          <Phone {...doc} select={select}/>
        </section>
        <section className="wm-config">
          <h3>{t('菜单设置')}{active && <><b>{t(parent ? '子菜单' : '主菜单')}</b><button title={t('删除菜单')} onClick={() => remove(active)}><Trash2/></button></>}</h3>
          {active && r ? <div className="wm-form" key={active.id}>
            {parent && <button className="wm-back" onClick={() => select(parent.id)}><ChevronLeft/>{parent.name}</button>}
            <label className="wm-field"><span>{t('菜单名称')}<em>*</em></span>
              <div className="wm-input"><input ref={nameInput} id="wm-name" value={active.name} onChange={e => replace({ ...active, name: e.target.value })}/><small>{nameSize(active.name)} / {parent ? 16 : 8}</small></div>
              {error('name')}<small>{t(parent ? '最多 8 个汉字或 16 个英文字母' : '最多 4 个汉字或 8 个英文字母')}</small>
            </label>
            {active.children.length ? <>
              <strong>{t('子菜单')} · {active.children.length} / 5</strong>
              <small>{t('点击主菜单时展开以下子菜单')}</small>
              {active.children.map(c => <button className="wm-child" key={c.id} onClick={() => select(c.id)}>{c.name}<ChevronRight/></button>)}
            </> : <>
              <span>{t('点击动作')}<em>*</em></span>
              <div className="wm-actions">{actions.map(([type, Icon, label]) => <button key={type} aria-pressed={r.type === type} onClick={() => update({ type, ...(type === 'click' && !r.eventKey ? { eventKey: newId() } : {}) })}>
                <Icon/>{t(label)}{r.type === type && <Check/>}</button>)}</div>
              {r.type === 'view' ? <>{field('url','网页链接','https://')}<small>{t('用户点击菜单后将在微信内打开此链接')}</small></> :
                r.type === 'miniprogram' ? <>{field('appid','小程序 AppID','wx…')}{field('pagepath','小程序路径','pages/index/index')}{field('miniprogramUrl','备用网页链接','https://')}</> :
                <><div className="wm-mode">{[1,2].map(n => <button key={n} aria-pressed={(r.msgType || 1) === n} onClick={() => update({ msgType: n })}>{t(n === 1 ? '文字' : '图文')}</button>)}</div>
                  {r.msgType === 2 ? <>{field('newsTitle','图文标题')}{field('newsDescription','图文摘要','',true)}
                    <span>{t('封面图片')}<em>*</em></span><ImageUploader single value={r.newsCoverUrl ? [r.newsCoverUrl] : []} onChange={urls => update({ newsCoverUrl: urls[0] || '' })}/>{error('newsCoverUrl')}{field('newsUrl','图文链接','https://')}</> :
                    field('content','消息内容',t('最多 600 个字符'),true)}
                  {field('eventKey','事件 Key')}</>}
            </>}
            {!parent && <div className="wm-sub"><button className="wm-add" disabled={active.children.length >= 5} onClick={() => add(active)}><Plus/>{t('添加子菜单')}</button></div>}
          </div> : <div className="wm-empty"><Layers/><strong>{t('创建第一个菜单')}</strong><p>{t('最多可添加 3 个主菜单，每个主菜单下可添加 5 个子菜单。')}</p>{addRoot}</div>}
        </section>
      </div>
    </fieldset>
    <Modal visible={preview} onCancel={() => setPreview(false)} footer={null} width='min(380px, calc(100vw - 24px))' title={t('菜单预览')} className="wm-modal">
      {preview && <Phone items={items} selected="" />}
    </Modal>
  </div>;
}
