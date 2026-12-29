import { useEffect, useState, type CSSProperties } from 'react';
import { Button, ColorPicker, Modal, Spin, TextArea, Toast } from '@douyinfe/semi-ui';
import {
  IconCart, IconChevronLeft, IconChevronRight, IconCopy, IconRefresh, IconTick, IconUpload,
  IconHome, IconClose, IconShoppingBag, IconGridView, IconCreditCard,
} from '@douyinfe/semi-icons';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { toColorPickerValue } from '../utils/colorValue';
import { THEME_PALETTES } from './themePalettes';
import productImage from '../../../shared/star-picks/example.webp';
import './ThemeStyle.css';

type ThemeVars = Record<string, string>;

const paletteVars = (item: Record<string, any>): ThemeVars => {
  const { themeId: _themeId, theme_id: _legacyId, check: _check, ...vars } = item;
  return vars as ThemeVars;
};

function buildCustomVars(main: string, vice: string): ThemeVars {
  return {
    '--general': main,
    '--main-bg': main,
    '--main-bg-gradient': main,
    '--main-text': '#ffffff',
    '--vice-bg': vice,
    '--vice-text': main,
    '--icon': main,
    '--price': main,
    '--tag-text': main,
    '--tag-bg': vice,
    '--primary-light-3': main,
    '--primary-light-5': main,
    '--primary-light-7': vice,
    '--primary-light-8': vice,
    '--primary-light-9': vice,
    '--primary-dark-2': main,
    '--ump-main-bg': main,
    '--ump-main-text': '#ffffff',
    '--ump-vice-bg': vice,
    '--ump-vice-text': main,
    '--ump-icon': main,
    '--ump-price': main,
    '--ump-tag-text': main,
    '--ump-tag-bg': vice,
    '--ump-coupon-bg': '#ffffff',
    '--ump-border': vice,
    '--ump-start-bg': main,
    '--ump-end-bg': main,
  };
}

type Scheme = { id: number; vars: ThemeVars };
const schemes = THEME_PALETTES.map(({ themeId, vars }) => ({ id: themeId, vars }));
const keyOf = (s: Scheme) => JSON.stringify([s.id, Object.entries(s.vars).sort()]);
const serialize = (s: Scheme) => JSON.stringify({ ...s.vars, themeId: s.id });
const isColor = (v: unknown): v is string => typeof v === 'string' && CSS.supports('color', v) && !/var\(|currentcolor|inherit|initial|unset/i.test(v);

function parseScheme(value: unknown): Scheme {
  const parse = (v: unknown) => typeof v === 'string' ? JSON.parse(v) : v;
  const wrapper = parse(value);
  const raw = parse(wrapper?.themeStyle ?? wrapper);
  const main = raw?.['--main-bg'];
  const vice = raw?.['--vice-bg'] ?? main;
  if (!isColor(main) || !isColor(vice)) throw new Error('Invalid palette');
  const match = schemes.find(s => s.vars['--main-bg'].toLowerCase() === main.toLowerCase()
    && s.vars['--vice-bg'].toLowerCase() === vice.toLowerCase());
  const id = Number(raw.themeId ?? raw.theme_id) === 0 ? 0 : match?.id ?? 0;
  return { id, vars: { ...(id && match ? match.vars : buildCustomVars(main, vice)), ...paletteVars(raw) } };
}

function ColorControl({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  function commit() {
    const next = text.trim().replace(/^([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i, '#$1');
    if (next === value) return setText(value);
    if (isColor(next)) change(next);
    else { setText(value); Toast.error(t('请输入有效的颜色值')); }
  }
  return <div className="ts-color">
    <span>{label}</span>
    <div>
      <ColorPicker usePopover alpha={false} defaultFormat="hex" value={toColorPickerValue(value)} onChange={c => change(c.hex)}>
        <button aria-label={t('选择颜色') + ' ' + label} style={{ backgroundColor: value }} />
      </ColorPicker>
      <input aria-label={label} value={text} spellCheck={false} onBlur={commit} onChange={e => {
          const next = e.target.value;
          setText(next);
          if (/^#[\da-f]{6}$/i.test(next) && next !== value) change(next);
        }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setText(value); }} />
    </div>
  </div>;
}

const scenes = [
  { name: '商品详情', icon: IconShoppingBag },
  { name: '选择规格', icon: IconGridView },
  { name: '订单结算', icon: IconCreditCard },
];
const finishes = ['冰川蓝', '星云紫', '青柠绿', '日落橙', '深海蓝'];
function StorePreview({ vars, comparing }: { vars: ThemeVars; comparing: boolean }) {
  const { t } = useI18n();
  const [scene, setScene] = useState(0);
  const [color, setColor] = useState(0);
  const [capacity, setCapacity] = useState(256);
  const price = capacity === 256 ? 3299 : 3799;
  const title = t('轻薄影像手机') + ' 5G';
  const sku = t(finishes[color]) + ' · ' + capacity + ' GB';
  const image = <div className="ts-product" style={{ backgroundImage: `url(${productImage})`, backgroundPosition: color * 25 + '% center' }} />;
  const style = {
    '--ts-main': vars['--main-bg'], '--ts-text': vars['--main-text'], '--ts-price': vars['--price'],
    '--ts-vice': vars['--vice-bg'], '--ts-secondary': vars['--vice-text'],
    '--ts-cart': vars['--product-cart-bg'], '--ts-buy': vars['--product-buy-bg'],
    '--ts-tag': vars['--tag-bg'], '--ts-label': vars['--tag-text'],
  } as CSSProperties;
  return <div className="ts-view" style={style}>
    <div className="ts-preview-heading">
      <h3>{t('实时预览')}</h3>
      <div className="ts-scenes" role="group" aria-label={t('预览场景')}>
        {scenes.map(({ name, icon: Icon }, i) =>
          <button key={name} aria-label={t(name)} title={t(name)} aria-pressed={scene === i} onClick={() => setScene(i)}>
            <Icon /><span>{t(name)}</span>
          </button>)}
      </div>
    </div>
    <div className="ts-stage">
      {comparing && <div className="ts-comparing" role="status">{t('正在预览已保存配色')}</div>}
      <div className="ts-device">
        <div className="ts-phone">
          <div className="ts-status"><b>9:41</b><i/><svg width="48" height="15" viewBox="0 0 36 11" fill="currentColor" aria-hidden="true">
            <path d="M0 9V7h1.6v2zm2.5 0V5h1.6v4zM5 9V3h1.6v6zm2.5 0V1h1.6v8zM11 3q5-4 10 0l-5 6z"/>
            <rect x="23" y="2" width="12" height="7" rx="2" fill="none" stroke="currentColor"/><rect x="24.5" y="3.5" width="8" height="4" rx="1"/>
          </svg></div>
          <div className="ts-nav">
            {scene > 0 && <button aria-label={t('返回')} onClick={() => setScene(scene - 1)}><IconChevronLeft /></button>}
            {t(scenes[scene].name)}
          </div>
          {scene !== 2 ? <>
            <div className="ts-scroll">
              <div className="ts-hero">{image}<div>{finishes.map((name, i) =>
                <button key={name} aria-label={t(name)} aria-pressed={color === i} onClick={() => setColor(i)} />)}</div></div>
              <div className="ts-details">
                <strong><small>¥</small>{price}</strong> <s>¥{price + 400}</s>
                <h4><em>{t('自营')}</em>{title}</h4>
                <div className="ts-tags"><span>{t('满千减百')}</span><span>{t('免运费')}</span></div>
              </div>
              <div className="ts-info">
                <button className="ts-selection" onClick={() => setScene(1)}>{t('已选')}<b>{sku}</b><IconChevronRight /></button>
                <div>{t('配送')}<b>{t('普通快递')} · {t('免运费')}</b></div>
                <div>{t('服务')}<b>{t('正品保障')} · {t('七天无理由退货')}</b></div>
              </div>
            </div>
            <div className="ts-buy">
              <span><IconHome />{t('首页')}</span><span><IconCart />{t('购物车')}</span>
              <button onClick={() => setScene(1)}>{t('加入购物车')}</button><button onClick={() => setScene(1)}>{t('立即购买')}</button>
            </div>
            {scene === 1 && <div className="ts-shade"><div className="ts-sheet">
              <button className="ts-close" aria-label={t('关闭')} onClick={() => setScene(0)}><IconClose /></button>
              <div className="ts-mini">{image}<div><strong>¥{price}</strong><br/>{sku}</div></div>
              <h4>{t('颜色分类')}</h4>
              {finishes.map((name, i) => <button className="ts-option" key={name} aria-pressed={color === i} onClick={() => setColor(i)}>{t(name)}</button>)}
              <h4>{t('存储容量')}</h4>
              {[256,512].map(n => <button className="ts-option" key={n} aria-pressed={n === capacity} onClick={() => setCapacity(n)}>{n} GB</button>)}
              <button className="ts-next" onClick={() => setScene(2)}>{t('确认规格')}</button>
            </div></div>}
          </> : <div className="ts-checkout">
            <div className="ts-scroll">
              <section><b>{t('林女士')}　138 **** 0888</b><p>{t('上海市浦东新区世纪大道 88 号')}</p></section>
              <section><b>{t('自营商城')}</b><div className="ts-mini">{image}<div>{title}<p>{sku}</p><strong>¥{price}</strong></div></div>
                <div>{t('配送方式')}<span>{t('普通快递')}</span></div>
                <div>{t('运费')}<span>{t('免运费')}</span></div></section>
              <section><div>{t('商品金额')}<span>¥{price}</span></div><div>{t('优惠券')}<strong>− ¥100</strong></div></section>
            </div>
            <footer>{t('合计')} <strong>¥{price - 100}</strong><span>{t('提交订单')}</span></footer>
          </div>}
        </div>
      </div>
    </div>
  </div>;
}

export function ThemeStyle() {
  const { t } = useI18n();
  const [cards, setCards] = useState(() => {
    try { return localStorage.getItem('admin.themeStyle.view') === 'cards'; }
    catch { return false; }
  });
  function switchView(showCards: boolean) {
    setCards(showCards);
    try { localStorage.setItem('admin.themeStyle.view', showCards ? 'cards' : 'swatches'); }
    catch { /* 禁用本地存储时仍可切换本页视图。 */ }
  }
  const [saved, setSaved] = useState<Scheme | null>(null);
  const [draft, setDraft] = useState<Scheme>(schemes[0]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [compare, setCompare] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const dirty = !saved || keyOf(draft) !== keyOf(saved);
  const main = draft.vars['--main-bg'], vice = draft.vars['--vice-bg'];
  function select(scheme: Scheme) {
    setDraft(scheme);
    setCompare(false);
  }
  async function load() {
    setLoading(true);
    setFailed(false);
    try {
      const result = await apiGet<{ themeStyle?: unknown }>('/setting/config/themeStyleSettings');
      const raw = result?.themeStyle;
      const next = !raw || raw === '{}' || (typeof raw === 'object' && !Object.keys(raw).length) ? null : parseScheme(raw);
      setSaved(next);
      select(next ?? schemes[0]);
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  async function save() {
    setSaving(true);
    try {
      const ok = await apiPost('/setting/config/saveThemeStyle', { themeStyle: serialize(draft) });
      if (ok === false) throw new Error(t('保存失败'));
      setSaved(draft);
      setCompare(false);
      Toast.success(t('主题配色已保存'));
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('保存失败'));
    } finally { setSaving(false); }
  }
  function customize(a: string, b: string) {
    const vars = { ...draft.vars, ...buildCustomVars(a,b) };
    // 微调后按钮跟随新的主辅色，不能继续覆盖为预设的渐变。
    for (const key of ['--product-cart-bg', '--product-buy-bg', '--product-cart-text', '--product-cart-border']) delete vars[key];
    select({ id: 0, vars });
  }
  function applyCode() {
    try {
      select(parseScheme(code));
      setCode(null);
    } catch { setInvalid(true); }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(serialize(draft));
      Toast.success(t('配色码已复制'));
    } catch { setInvalid(false); setCode(serialize(draft)); Toast.info(t('请手动复制配色码')); }
  }
  if (loading) return <div className="ts-loader"><Spin size="large" /></div>;
  if (failed) return <div className="ts-loader">{t('无法读取主题配色')}<Button onClick={load}>{t('重新加载')}</Button></div>;
  const shown = compare && saved ? saved : draft;
  const title = (s: Scheme) => t(THEME_PALETTES.find(item => item.themeId === s.id)?.name || '自定义配色');
  return <div className="theme-studio">
    <div className="ts-toolbar">
      <span role="status" className={dirty ? 'ts-pending' : ''}>{t(!saved ? '待设置' : dirty ? '未保存' : '已保存')}</span>
      <div>
        <Button theme="borderless" type="tertiary" icon={<IconUpload />} onClick={() => { setCode(''); setInvalid(false); }}>{t('导入配色码')}</Button>
        <Button theme="borderless" type="tertiary" icon={<IconCopy />} onClick={copy}>{t('复制配色码')}</Button>
        <Button icon={<IconRefresh />} disabled={!dirty || saving} onClick={() => select(saved ?? schemes[0])}>{t('还原')}</Button>
        <Button theme="solid" loading={saving} disabled={!dirty || compare} onClick={save}>{t('保存设置')}</Button>
      </div>
    </div>
    <div className="ts-layout">
      <div className="ts-controls">
        <div className="ts-heading">
          <h3>{t('配色方案')}</h3>
          <div className="ts-mode" role="group" aria-label={t('配色展示方式')}>
            <button type="button" aria-pressed={!cards} onClick={() => switchView(false)}>{t('色块')}</button>
            <button type="button" aria-pressed={cards} onClick={() => switchView(true)}>{t('卡片')}</button>
          </div>
          {saved && dirty && <button aria-pressed={compare} onClick={() => setCompare(!compare)}>{t(compare ? '返回新配色' : '查看已保存配色')}</button>}
          <span><i style={{ background: main }} />{t('当前选择')} · {title(draft)}</span>
        </div>
        <div className={cards ? 'ts-grid ts-cards' : 'ts-grid'}>
          {schemes.map(s => {
            const primary = s.vars['--main-bg'], secondary = s.vars['--vice-bg'], tag = s.vars['--tag-bg'];
            const buy = s.vars['--product-buy-bg'] || primary, cart = s.vars['--product-cart-bg'] || secondary;
            return <button key={s.id} aria-label={title(s)} aria-pressed={draft.id === s.id} onClick={() => select(s)}
              title={`${title(s)} · ${primary} / ${secondary} / ${tag}`}>
              {!cards && <span className="ts-swatches" aria-hidden="true">
                <span style={{ background: buy }} />
                <span style={{ background: cart }} />
                <span style={{ backgroundColor: tag }} />
              </span>}
              <span className="ts-name">{cards && <i style={{ background: primary }} />}{title(s)}{draft.id === s.id && <IconTick />}</span>
              {cards ? <>
                <span className="ts-card-price" aria-hidden="true" style={{ color: s.vars['--tag-text'] }}>
                  <strong style={{ color: s.vars['--price'] }}>¥ 299</strong>
                  <span style={{ background: tag }}>{t('满减优惠')}</span>
                  <span style={{ background: tag }}>{t('免运费')}</span>
                </span>
                <span className="ts-card-actions" aria-hidden="true">
                  <span style={{ background: cart, color: s.vars['--product-cart-text'] || s.vars['--vice-text'] }}>{t('加入购物车')}</span>
                  <span style={{ background: buy, color: s.vars['--main-text'] }}>{t('立即购买')}</span>
                </span>
              </> : <span className="ts-codes"><span>{primary}</span><span>{secondary.replace(/^(#.{6})ff$/i, '$1')}</span></span>}
            </button>;
          })}
          <ColorPicker usePopover alpha={false} defaultFormat="hex" value={toColorPickerValue(main)} onChange={c => customize(c.hex, vice)}>
            <button className="ts-custom" aria-pressed={!draft.id}>
              <i />{t('自定义配色')}{!draft.id && <IconTick />}
            </button>
          </ColorPicker>
        </div>
        <div className="ts-tune">
          <h3>{t('微调颜色')}</h3>
          <div><ColorControl label={t('主题颜色')} value={main} change={v => customize(v,vice)} />
            <ColorControl label={t('辅助颜色')} value={vice} change={v => customize(main,v)} /></div>
          <p>{t('修改颜色会生成自定义配色，系统方案保持不变。')}</p>
        </div>
      </div>
      <StorePreview vars={shown.vars} comparing={compare} />
    </div>
    <Modal visible={code !== null} title={t('导入配色码')} okText={t('应用到预览')} okButtonProps={{ disabled: !code?.trim() }}
      onOk={applyCode} onCancel={() => setCode(null)}>
      <p>{t('粘贴配色码，确认预览效果后再保存设置。')}</p>
      <TextArea value={code ?? ''} onChange={v => { setCode(v); setInvalid(false); }} autosize={{ minRows: 6, maxRows: 12 }}
        placeholder='{"--main-bg":"#4a90e2","--vice-bg":"#D6E9FC"}' />
      {invalid && <p role="alert" style={{color:'var(--semi-color-danger)'}}>{t('配色码格式不正确，请检查 JSON 和颜色值。')}</p>}
    </Modal>
  </div>;
}
