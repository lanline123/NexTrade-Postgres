import { useEffect, useMemo, useState } from 'react';
import { Button, Input, Modal, Select, Spin, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import {
  DEFAULT_FONT_SETTINGS,
  FONT_REGISTRY,
  buildFontStack, STOREFRONT_SYSTEM_FONT_STACK,
  ensureFontCss,
  applyAdminFont,
  type CustomFont,
  type FontSettingsConfig,
} from '../fontRegistry';

import { Check, Globe2, Languages, Monitor, Plus, RotateCcw, Search, Type } from 'lucide-react';
import './FontSettings.css';

/**
 * 网站字体（设置 → 商城设置 → 网站字体）。
 *
 * 前台字体按语言分别配置（PC locale code），另有全站默认与后台（admin）
 * 字体。配置存后端 config code `fontSettings`，前台通过
 * GET /api/common/config/fontSettings 读取并注入字体栈。字体文件自托管
 * （主站 /fonts/ 切片 CSS），注册表见 src/fontRegistry.ts。
 */

const LOCALES: Array<{ code: string; label: string; preview: string }> = [
  { code: 'zh-CN', label: '简体中文', preview: '万物新生 · 动力电池回收装备 0123456789' },
  { code: 'zh-Hant', label: '繁体中文', preview: '萬物新生 · 動力電池回收裝備 0123456789' },
  { code: 'en-US', label: '英语', preview: 'Battery Recycling Equipment 0123456789' },
  { code: 'fr', label: '法语', preview: 'Équipement de recyclage de batteries 0123456789' },
  { code: 'de', label: '德语', preview: 'Batterie-Recycling Anlagen 0123456789' },
  { code: 'es', label: '西班牙语', preview: 'Equipos de reciclaje de baterías 0123456789' },
  { code: 'it', label: '意大利语', preview: 'Impianti di riciclo batterie 0123456789' },
  { code: 'pt', label: '葡萄牙语', preview: 'Equipamentos de reciclagem 0123456789' },
  { code: 'ru', label: '俄语', preview: 'Оборудование для переработки 0123456789' },
  { code: 'ja', label: '日语', preview: 'バッテリー回収設備 0123456789' },
  { code: 'ko', label: '韩语', preview: '배터리 재활용 장비 0123456789' },
];

/** 与后端 recommended_font_id 一致的出厂推荐。 */
function recommendedFor(code: string): string {
  if (code === 'ko') return 'noto-sans-kr';
  if (code === 'ja') return 'noto-sans-jp';
  if (code === 'ru') return 'roboto';
  if (['en-US', 'fr', 'de', 'es', 'it', 'pt'].includes(code)) return 'inter';
  return 'alibaba-puhuiti';
}

export default function FontSettings() {
  const [saved, setSaved] = useState(DEFAULT_FONT_SETTINGS);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [size, setSize] = useState(16);
  const [draft, setDraft] = useState<CustomFont | null>(null);
  const [editing, setEditing] = useState(-1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cfg, setCfg] = useState<FontSettingsConfig>(DEFAULT_FONT_SETTINGS);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiGet<Record<string, any>>('/setting/config/fontSettings');
        if (!active) return;
        if (data && typeof data === 'object') {
          const initial = {
            version: 2,
            storefront: {
              default: { fontId: data.storefront?.default?.fontId || 'system' },
              locales: { ...(data.storefront?.locales || {}) },
            },
            admin: { fontId: data.admin?.fontId || 'system' },
            customFonts: Array.isArray(data.customFonts) ? data.customFonts : [],
          };
          setCfg(initial);
          setSaved(initial);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [attempt]);

  const fontOptions = useMemo(() => {
    const opts = FONT_REGISTRY.map((f) => ({ value: f.id, label: f.name }));
    for (const c of cfg.customFonts) {
      if (c.id && !opts.some((o) => o.value === c.id)) {
        opts.push({ value: c.id, label: `${c.name || c.id}（自备）` });
      }
    }
    return opts;
  }, [cfg.customFonts]);

  // 预览需要所选字体真实加载：把当前配置涉及的字体 CSS 全部按需插入
  useEffect(() => {
    const ids = new Set<string>([
      cfg.storefront.default.fontId,
      cfg.admin.fontId,
      ...Object.values(cfg.storefront.locales).map((s) => s.fontId),
    ]);
    for (const id of ids) {
      const def = FONT_REGISTRY.find((f) => f.id === id);
      if (def?.cssUrl) ensureFontCss([def.cssUrl]);
      const custom = cfg.customFonts.find((c) => c.id === id);
      if (custom?.cssUrl) ensureFontCss([custom.cssUrl]);
    }
  }, [cfg]);


  const { storefront, admin, customFonts } = cfg;
  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);
  const inUse = (id: string) => [admin, storefront.default, ...Object.values(storefront.locales)]
    .some(slot => slot.fontId === id);

  function setLocale(code: string, fontId: string) {
    const locales = { ...storefront.locales };
    if (fontId) locales[code] = { fontId };
    else delete locales[code];
    setCfg({ ...cfg, storefront: { ...storefront, locales } });
  }

  function editFont(index: number) {
    setEditing(index);
    setError('');
    setDraft(customFonts[index] ?? { id: '', name: '', family: '', cssUrl: '' });
  }

  function confirmFont() {
    if (!draft) return;
    const id = draft.id.trim();
    const family = draft.family.trim();
    const cssUrl = draft.cssUrl.trim();
    if (!/^[a-z0-9-]{1,32}$/.test(id)) return setError('字体 ID 只能包含小写字母、数字和连字符');
    if (FONT_REGISTRY.some(f => f.id === id) || customFonts.some((f, i) => i !== editing && f.id === id))
      return setError('该字体 ID 已存在，请更换');
    if (!family || /[;{}<>"\\]/.test(family)) return setError('请输入有效的 font-family 名称，无需引号');
    if (!/^https:\/\/[^\s;{}<>]+$/.test(cssUrl) || !URL.canParse(cssUrl))
      return setError('请输入有效的 HTTPS 字体样式表地址');
    const fonts = [...customFonts];
    fonts[editing < 0 ? fonts.length : editing] = { id, family, cssUrl, name: draft.name.trim() || family };
    setCfg({ ...cfg, customFonts: fonts });
    setDraft(null);
  }

  async function save() {
    setSaving(true);
    try {
      await apiPost('/setting/config/saveFontSettings', cfg);
      setSaved(cfg);
      applyAdminFont(cfg);
      Toast.success('已保存。后台字体立即生效，前台缓存最多 5 分钟后更新。');
    } catch {
      Toast.error('保存失败，修改已保留，请重试');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="fs-status"><Spin size="large" /></div>;
  if (failed) return <div className="fs-status">字体配置加载失败
    <Button onClick={() => { setLoading(true); setFailed(false); setAttempt(attempt + 1); }}>重新加载</Button>
  </div>;

  const visible = LOCALES.filter(l => (l.label + ' ' + l.code).toLowerCase().includes(query.trim().toLowerCase()));
  const globalId = storefront.default.fontId;
  return (
    <div className="font-settings">
      <div className="fs-pair">
        {[
          { title: '前台默认字体', id: globalId, icon: Globe2, sample: '万物新生', caption: 'Battery Recycling', back: false },
          { title: '后台字体', id: admin.fontId, icon: Monitor, sample: '商品管理', caption: 'Product Management', back: true },
        ].map(({ title, id, icon: Icon, sample, caption, back }) => (
          <section key={title} className="fs-panel">
            <div className="fs-heading">
              <h3><Icon size={18} />{title}</h3>
              <Select aria-label={title} value={id} optionList={fontOptions}
                onChange={v => {
                  const slot = { fontId: String(v) };
                  setCfg(back ? { ...cfg, admin: slot } : { ...cfg, storefront: { ...storefront, default: slot } });
                }} />
            </div>
            <div className={'fs-specimen' + (back ? ' fs-back' : '')}
              style={{ fontFamily: buildFontStack(id, customFonts, back ? undefined : STOREFRONT_SYSTEM_FONT_STACK) }}>
              <strong>{sample}</strong><span>{caption} · 0123456789</span>
              <b aria-hidden="true">Aa</b>
            </div>
          </section>
        ))}
      </div>

      <section className="fs-panel">
        <div className="fs-heading">
          <div>
            <h3><Languages size={19} />前台语言字体</h3>
            <p>未单独设置的语言跟随前台默认字体，缺字时使用系统字体。</p>
          </div>
          <div className="fs-tools">
            <label>预览字号
              <input type="range" min="12" max="28" value={size} onChange={e => setSize(Number(e.target.value))} />
              <output>{size}px</output>
            </label>
            <Input prefix={<Search size={15} />} placeholder="搜索语言或代码" showClear value={query} onChange={setQuery} />
          </div>
        </div>
        <div className="fs-row fs-labels"><span>语言</span><span>使用字体</span><span>实时预览</span><span>推荐字体</span></div>
        {visible.map(({ code, label, preview }) => {
          const selected = storefront.locales[code]?.fontId;
          const actual = selected || globalId;
          const rec = recommendedFor(code);
          const name = FONT_REGISTRY.find(f => f.id === rec)?.name;
          const shortName = name?.split('（')[0].replace('阿里巴巴普惠体 3.0', '普惠体');
          return (
            <div className="fs-row" key={code}>
              <div className="fs-language">{label}<small>{code}</small></div>
              <Select aria-label={label + '字体'} value={selected || '__inherit__'}
                optionList={[{ value: '__inherit__', label: '跟随前台默认' }, ...fontOptions]}
                onChange={v => setLocale(code, v === '__inherit__' ? '' : String(v))} />
              <span className="fs-sample" lang={code}
                style={{ fontSize: size, fontFamily: buildFontStack(actual, customFonts, STOREFRONT_SYSTEM_FONT_STACK) }}>
                {preview}
              </span>
              {actual === rec
                ? <span className="fs-match" title={name}><Check size={14} />{shortName}</span>
                : <Button size="small" theme="borderless" aria-label={'为' + label + '使用推荐字体' + name} title={'使用' + name}
                    onClick={() => setLocale(code, rec)}>{shortName}</Button>}
            </div>
          );
        })}
        {!visible.length && <div className="fs-status">未找到匹配的语言<Button onClick={() => setQuery('')}>清空搜索</Button></div>}
      </section>

      <section className="fs-panel">
        <div className="fs-heading">
          <div><h3><Type size={18} />自备字体 <small>{customFonts.length} / 8</small></h3>
            <p>通过 HTTPS 样式表接入字体，添加后可在上方选择。</p></div>
          <Button icon={<Plus size={16} />} disabled={customFonts.length >= 8} onClick={() => editFont(-1)}>添加自备字体</Button>
        </div>
        {customFonts.map((font, i) => (
          <div key={font.id} className="fs-font">
            <div>{font.name} <small>{font.id}</small><p>{font.cssUrl}</p></div>
            <Button theme="borderless" onClick={() => editFont(i)}>编辑</Button>
            <Button type="danger" theme="borderless" disabled={inUse(font.id)}
              onClick={() => setCfg({ ...cfg, customFonts: customFonts.filter(f => f.id !== font.id) })}>
              {inUse(font.id) ? '使用中' : '删除'}
            </Button>
          </div>
        ))}
      </section>
      <div className="fs-panel fs-actions">
        <span>{dirty ? '未保存' : '已同步'}</span>
        <Button disabled={!dirty || saving} icon={<RotateCcw size={14} />} onClick={() => setCfg(saved)}>撤销修改</Button>
        <Button theme="solid" disabled={!dirty} loading={saving} onClick={save}>保存设置</Button>
      </div>
      <Modal title={editing < 0 ? '添加自备字体' : '编辑自备字体'} visible={!!draft} width="min(460px, 94vw)"
        onCancel={() => setDraft(null)} onOk={confirmFont} okText="确定">
        {draft && ([
          ['id', '字体 ID', 'my-font', 32], ['name', '显示名称（可选）', '默认使用字体族名称', 64],
          ['family', '字体族名称', '与 CSS 中的 font-family 一致', 64], ['cssUrl', '样式表地址', 'https://example.com/font.css', 1024],
        ] as const).map(([key, label, placeholder, max]) => (
          <label key={key} className="fs-field">{label}
            <Input value={draft[key]} placeholder={placeholder} maxLength={max}
              disabled={key === 'id' && editing >= 0 && inUse(customFonts[editing].id)}
              onChange={v => { setError(''); setDraft({ ...draft, [key]: v }); }} />
          </label>
        ))}
        {error && <div role="alert" style={{ color: 'var(--semi-color-danger)' }}>{error}</div>}
      </Modal>
    </div>
  );
}
