import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Button, ColorPicker, Input, InputNumber, Radio, RadioGroup, Slider, Space, Spin, Toast, Typography } from '@douyinfe/semi-ui';
import { Check, Eye, EyeOff, Monitor, Settings2, Smartphone } from 'lucide-react';
import './BuyStyleSettings.css';
import { apiGet, apiPost } from '../api';
import { toColorPickerValue } from '../utils/colorValue';
import { useI18n } from '../i18n';
import GalleryPickerModal from '../components/GalleryPickerModal';
import BuyBtnStylePicker, { H5_BUY_BTN_TYPE_OPTIONS } from '../components/BuyBtnStylePicker';
import { DEFAULT_OBJ_STYLE, sanitizeObjStyle, type ObjBuyStyle } from '../components/buyStyleObj';
import { PcBuyButtonVisual, resolvePcBuyBtn } from './decoratePc/previews/shared/PcBuyButton';
import { BuyBtnTypeIcon } from './decorateEditorH5/shared/BuyButton';
import AdminPage from '../framework/AdminPage';

const { Text } = Typography;

/**
 * 全站购买按钮样式（设置 → 商城设置 → 购买按钮样式；2026-11-21 由
 * 「购买按钮样式设置」改名，用户口径：名字太长）。
 *
 * 商品类模块（商品/商品分组/拼团/秒杀/搜索结果）的购买按钮统一枚举 0–18，
 * 模块可单独选样式，也可设「跟随全局」用这里的配置。配置存后端 config code
 * `buyStyle`，前台通过 GET /api/common/config/buyStyle 读取。自定义图片（样式 10）
 * 从素材库选图（支持 SVG），模块自带图标优先、全局图标兜底。
 * 11–18 为 2026-11-21 扩充（图标源自 IconPark 电商类目）。
 *
 * 全局样式与移动端对象型样式分别编辑、一次保存。隐藏样式只约束编辑器选项。
 */
interface BuyStyleConfig {
  style: number;
  customIcon: { picUrl: string; picThumb: string };
  iconColor: string;
  hiddenStyles: number[];
  objStyle: ObjBuyStyle;
}

const STYLE_OPTIONS: Array<{ value: number; label: string; short: string }> = [
  { value: 0, label: '不显示购买按钮', short: '不显示' },
  { value: 1, label: '购物车（描边）', short: '购物车·描边' },
  { value: 2, label: '购物车（实心）', short: '购物车·实心' },
  { value: 3, label: '加号（描边）', short: '加号·描边' },
  { value: 4, label: '加号（实心）', short: '加号·实心' },
  { value: 5, label: '“购买”（描边）', short: '购买·描边' },
  { value: 6, label: '“购买”（实心）', short: '购买·实心' },
  { value: 7, label: '“马上抢”（描边）', short: '马上抢·描边' },
  { value: 8, label: '“马上抢”（实心）', short: '马上抢·实心' },
  { value: 9, label: '圆圈购物车', short: '圆圈购物车' },
  { value: 10, label: '自定义图片', short: '自定义图片' },
  { value: 11, label: '购物袋（描边）', short: '购物袋·描边' },
  { value: 12, label: '购物袋（实心）', short: '购物袋·实心' },
  { value: 13, label: '圆圈购物袋', short: '圆圈购物袋' },
  { value: 14, label: '圆圈加号', short: '圆圈加号' },
  { value: 15, label: '加购购物车', short: '加购购物车' },
  { value: 16, label: '闪电', short: '闪电' },
  { value: 17, label: '“立即购买”（描边）', short: '立即购买·描边' },
  { value: 18, label: '“立即购买”（实心）', short: '立即购买·实心' },
];

const DEFAULT_CFG: BuyStyleConfig = {
  style: 1,
  customIcon: { picUrl: '', picThumb: '' },
  iconColor: '',
  hiddenStyles: [],
  objStyle: { ...DEFAULT_OBJ_STYLE },
};

/** 清洗隐藏列表：0–18 整数、去重升序、剔除当前全局样式（与后端清洗同口径）。 */
function cleanHiddenStyles(input: unknown, currentStyle: number): number[] {
  if (!Array.isArray(input)) return [];
  const set = new Set<number>();
  for (const v of input) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 0 && n <= 18 && n !== currentStyle) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

/**
 * 把存量 iconColor 归一为 ColorPicker 可解析的 6 位 hex（仅喂给控件显示，
 * 不改表单原值）：8 位 hex 去 alpha、rgba() 提取 rgb、其余原样返回。
 */
function toPickerHex(color: string): string {
  const text = String(color || '').trim();
  const hex8 = text.match(/^#([0-9a-f]{8})$/i);
  if (hex8) return `#${hex8[1].slice(0, 6)}`;
  const rgba = text.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgba) {
    return `#${[1, 2, 3].map((i) => Math.min(255, Number(rgba[i]) || 0).toString(16).padStart(2, '0')).join('')}`;
  }
  return text;
}

/** PC 主题色兜底（与 pc-semi --pc-primary 的回落值、编辑器预览兜底一致）。 */
const FALLBACK_THEME_COLOR = '#65c4aa';

/**
 * 从后台「主题风格」themeStyle 取 PC 主题色。PC 前台的主色变量 --pc-primary
 * 直接消费 --general，故默认色取 --general；个别存量主题只写了 --main-bg 时
 * 以其兜底。解析口径与 PC 装修编辑器画布一致（themeStyle 可为字符串化 JSON；
 * 值含危险字符直接弃用，防 CSS 注入），最终必须是合法 hex 才采用。
 */
function pickPcThemeColor(data: { themeStyle?: string | Record<string, any> } | null | undefined): string {
  try {
    const parsed = typeof data?.themeStyle === 'string' ? JSON.parse(data.themeStyle) : data?.themeStyle;
    if (!parsed || typeof parsed !== 'object') return FALLBACK_THEME_COLOR;
    for (const key of ['--general', '--main-bg']) {
      const raw = (parsed as Record<string, unknown>)[key];
      if (typeof raw !== 'string' && typeof raw !== 'number') continue;
      const text = String(raw).trim();
      if (!text || /[;{}<>\\]/.test(text)) continue;
      if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text)) return text;
    }
  } catch {
    /* 解析失败走兜底色 */
  }
  return FALLBACK_THEME_COLOR;
}

/**
 * 对象型按钮预览（本页本地镜像）：复刻 compat BuyButton 的内联样式口径
 * （高度 = paddingTopBottom + 24、渐变空值/历史 #333 视为跟随主题色），
 * 不 import 编辑器组件本体——其 .goods-btn 类样式只存在于装修编辑器 CSS，
 * 本页不加载（同图标颜色控件改 Semi ColorPicker 的教训）。主题色在本页以
 * themeColor 实值代入 var(--general)。
 */
function ObjBuyButtonPreview({ obj, themeColor }: { obj: ObjBuyStyle; themeColor: string }) {
  const isLegacyBg = (v?: string) => {
    const s = String(v ?? '').trim().toLowerCase();
    return s === '' || s === '#333333' || s === '#333';
  };
  let background: CSSProperties = {};
  if (obj.gradientType !== 'purity') {
    const followTheme = isLegacyBg(obj.gradientColorA) && isLegacyBg(obj.gradientColorB);
    const a = followTheme ? themeColor : obj.gradientColorA;
    const b = followTheme ? themeColor : obj.gradientColorB;
    const dir = obj.gradientType === 'upDown' ? 'to bottom' : obj.gradientType === 'diagonal' ? 'to right bottom' : 'to right';
    background = { backgroundImage: `linear-gradient(${dir}, ${a}, ${b})` };
  } else {
    background = { backgroundColor: isLegacyBg(obj.gradientColorA) ? themeColor : obj.gradientColorA };
  }
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        height: obj.paddingTopBottom + 24,
        paddingLeft: obj.text ? (obj.btnType ? obj.paddingLeftRight : obj.paddingLeftRight + 10) : 0,
        paddingRight: obj.text ? obj.paddingLeftRight + 10 : 0,
        borderRadius: obj.radius,
        color: obj.textColor,
        ...background,
      }}
    >
      {obj.btnType ? (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginLeft: obj.text ? 5 : 0,
            marginRight: obj.text ? -2 : 0,
            width: Math.max(obj.iconSize, 24),
          }}
        >
          <BuyBtnTypeIcon btnType={obj.btnType} color={obj.iconColor} customIcon={obj.iconImage} size={obj.iconSize} />
        </span>
      ) : null}
      {obj.text ? <span style={{ fontSize: obj.textSize }}>{obj.text}</span> : null}
    </span>
  );
}

/** 对象型分节的一行：固定宽标签 + 控件（与模块设置面的行形态对齐）。 */
function ObjRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="buy-row">
      <span>{label}</span>
      <div>{children}</div>
    </div>
  );
}

/** 对象型分节的数值行：滑杆 + 数字框（模块设置面 RangeField 同形态）。 */
function ObjRange({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <>
      <Slider style={{ width: 180 }} min={min} max={max} value={value} onChange={(v) => onChange(Number(v))} />
      <InputNumber min={min} max={max} value={value} onChange={(v) => onChange(Number(v ?? min))} style={{ width: 76 }} />
    </>
  );
}

/** 样式 0（不显示）在横排里的占位图形：灰色禁选圈，与「无按钮」语义对应。 */
function HiddenStyleGlyph() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="#b6bcc4" strokeWidth="2" />
      <line x1="5.8" y1="5.8" x2="18.2" y2="18.2" stroke="#b6bcc4" strokeWidth="2" />
    </svg>
  );
}

export default function BuyStyleSettings() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [objPickerOpen, setObjPickerOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [manage, setManage] = useState(false);
  const [saved, setSaved] = useState<BuyStyleConfig | null>(null);
  const [retry, setRetry] = useState(0);
  const [cfg, setCfg] = useState<BuyStyleConfig>(DEFAULT_CFG);
  const [themeColor, setThemeColor] = useState(FALLBACK_THEME_COLOR);

  useEffect(() => {
    (async () => {
      // 主题色与购买样式并行读：主题色读失败不阻断本页（走兜底色）
      const [themeRes, cfgRes] = await Promise.allSettled([
        apiGet<{ themeStyle?: string | Record<string, any> }>('/setting/config/themeStyleSettings'),
        apiGet<Record<string, any>>('/setting/config/buyStyleSettings'),
      ]);
      const theme = themeRes.status === 'fulfilled' ? pickPcThemeColor(themeRes.value) : FALLBACK_THEME_COLOR;
      setThemeColor(theme);
      if (cfgRes.status === 'fulfilled') {
        const data = cfgRes.value;
        if (data && typeof data === 'object') {
          const icon = (data.customIcon || {}) as Record<string, any>;
          const savedColor = String(data.iconColor || '').trim();
          const style = Number.isFinite(Number(data.style)) ? Number(data.style) : 1;
          const initial = {
            style,
            customIcon: {
              picUrl: String(icon.picUrl || ''),
              picThumb: String(icon.picThumb || ''),
            },
            // 未显式设色（空串）→ 默认色初始化为 PC 主题色；
            // 已保存过颜色的老配置原样保留，不被覆盖
            iconColor: savedColor || theme,
            hiddenStyles: cleanHiddenStyles(data.hiddenStyles, style),
            // objStyle 缺失（存量配置）→ 清洗回默认 = 现行对象型渲染口径
            objStyle: sanitizeObjStyle(data.objStyle),
          };
          setCfg(initial);
          setSaved(initial);
        } else {
          const initial = { ...DEFAULT_CFG, iconColor: theme };
          setCfg(initial);
          setSaved(initial);
        }
      } else {
        Toast.error(t('加载购买按钮样式失败'));
      }
      setLoading(false);
    })();
  }, [t, retry]);

  // 生效颜色：表单值为空的瞬间（取色器清空）也按主题色渲染与保存，口径一致
  const effectiveColor = cfg.iconColor.trim() || themeColor;
  const isThemeColor = effectiveColor.toLowerCase() === themeColor.toLowerCase();
  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        style: cfg.style,
        customIcon: cfg.customIcon,
        iconColor: effectiveColor,
        hiddenStyles: cleanHiddenStyles(cfg.hiddenStyles, cfg.style),
        objStyle: sanitizeObjStyle(cfg.objStyle),
      };
      await apiPost('/setting/config/saveBuyStyle', payload);
      setSaved(payload);
      setCfg(current => current === cfg ? payload : current);
      Toast.success(t('保存成功'));
    } catch {
      Toast.error(t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const hideStyle = (v: number) => {
    // 当前全局正选用的样式不可隐藏（UI 上该卡不给 ×，这里再兜一层）
    if (v === cfg.style) return;
    setCfg((p) => ({ ...p, hiddenStyles: cleanHiddenStyles([...p.hiddenStyles, v], p.style) }));
  };
  const restoreStyle = (v: number) => {
    setCfg((p) => ({ ...p, hiddenStyles: p.hiddenStyles.filter((x) => x !== v) }));
  };

  const obj = cfg.objStyle;
  const setObj = (patch: Partial<ObjBuyStyle>) =>
    setCfg((p) => ({ ...p, objStyle: { ...p.objStyle, ...patch } }));
  const objGradientFollowsTheme = !obj.gradientColorA && !obj.gradientColorB;

  // 实时预览走与前台/编辑器相同的解析链（-1 跟随全局 → 本页配置）
  const preview = resolvePcBuyBtn(-1, {
    global: { style: cfg.style, customIcon: cfg.customIcon, iconColor: effectiveColor },
  });
  const iconUrl = cfg.customIcon.picThumb || cfg.customIcon.picUrl;

  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!saved) return <Button onClick={() => { setLoading(true); setRetry(n => n + 1); }}>{t('加载失败，点击重试')}</Button>;

  // 预览壳着色口径与 PC 前台一致：图标走 color（iconColor），实心文案款底色走
  // --pc-primary（= PC 主题色本身，前台不随 iconColor 变）
  const shellVars = { '--pc-primary': themeColor } as CSSProperties;

  return (
    <AdminPage variant="form">
      <div className="buy-studio">
        <div className="buy-layout">
          <section className="buy-editor">
            <nav aria-label={t('购买按钮样式')}>
              <button aria-pressed={!mobile} onClick={() => setMobile(false)}><Monitor size={17}/>{t('全局样式')}</button>
              <button aria-pressed={mobile} onClick={() => setMobile(true)}><Smartphone size={17}/>{t('移动端模块')}</button>
            </nav>
            {!mobile ? <>
              <div className="buy-heading">
                <strong>{t('按钮样式')}</strong>
                <Button icon={<Settings2 size={15}/>} theme={manage ? 'solid' : 'light'} onClick={() => setManage(!manage)}>
                  {manage ? t('完成管理') : t('管理样式')}{cfg.hiddenStyles.length > 0 && ' · ' + cfg.hiddenStyles.length + t(' 已隐藏')}
                </Button>
              </div>
              <p>{manage ? t('点击样式可隐藏或恢复。已选样式不可隐藏，已使用的页面不受影响。') :
                t('适用于选择「跟随全局」的商品、拼团、秒杀和搜索结果等模块。')}</p>
              <div className="buy-grid">
                {STYLE_OPTIONS.map(o => {
                  const selected = cfg.style === o.value;
                  const hidden = cfg.hiddenStyles.includes(o.value);
                  if (hidden && !manage) return null;
                  const action = manage ? selected ? '已选' : hidden ? '恢复' : '隐藏' : '';
                  return (
                    <button key={o.value} type="button" title={t(o.label)}
                      aria-label={(action ? t(action) : '') + t(o.label)} disabled={manage && selected}
                      aria-pressed={manage ? !hidden : selected} data-chosen={selected} data-hidden={hidden}
                      onClick={() => {
                        if (!manage) setCfg(p => ({ ...p, style: o.value }));
                        else if (hidden) restoreStyle(o.value);
                        else hideStyle(o.value);
                      }}>
                      <span style={{ ...shellVars, color: effectiveColor }}>
                        {o.value === 0 ? <HiddenStyleGlyph/> :
                          <PcBuyButtonVisual style={o.value} customIcon={o.value === 10 ? cfg.customIcon : null}/>}
                      </span>
                      <small>{t(o.short)}</small>
                      {selected ? <i><Check size={12}/></i> : manage && (hidden ? <EyeOff size={14}/> : <Eye size={14}/>)}
                    </button>
                  );
                })}
              </div>
              {cfg.style === 0 && <Text type="warning">{t('跟随全局的模块将不显示购买按钮')}</Text>}
          {cfg.style === 10 ? (
            <Space wrap align="center" spacing={12}>
              <Text strong>{t('自定义图标')}</Text>
              {iconUrl ? (
                <span
                  style={{
                    width: 44,
                    height: 44,
                    border: '1px solid #e3e5e8',
                    borderRadius: 6,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: '#fff',
                  }}
                >
                  <img src={iconUrl} alt="" style={{ maxWidth: 36, maxHeight: 36, objectFit: 'contain' }} />
                </span>
              ) : null}
              <Button onClick={() => setPickerOpen(true)}>{t('从素材库选择')}</Button>
              {iconUrl ? (
                <Button
                  type="danger"
                  theme="borderless"
                  onClick={() => setCfg((p) => ({ ...p, customIcon: { picUrl: '', picThumb: '' } }))}
                >
                  {t('删除')}
                </Button>
              ) : null}
              <Text type="tertiary">{t('支持 PNG/JPG/SVG；模块自带图标优先，此处为兜底')}</Text>
            </Space>
          ) : null}

          <div className="buy-colors">
            <strong>{t('图标颜色')}</strong>
            <ColorPicker usePopover defaultFormat="hex"
              value={toColorPickerValue(toPickerHex(effectiveColor))}
              onChange={(v: any) =>
                setCfg((p) => ({ ...p, iconColor: typeof v === 'string' ? v : String(v?.hex || '') }))
              }
            >
              <button type="button" className="buy-swatch" aria-label={t('选择颜色') + ' ' + (effectiveColor)} style={{ backgroundColor: effectiveColor }}/>
            </ColorPicker>
            <Button theme="borderless" size="small" onClick={() => setCfg((p) => ({ ...p, iconColor: themeColor }))}>
              {t('重置')}
            </Button>
            <Text>{effectiveColor}</Text>
            {isThemeColor ? <Text type="tertiary">{t('（PC 主题色）')}</Text> : null}
          </div>
          <p>{t('只影响图标类按钮。文字按钮沿用 PC 主题色。')}</p>
          </> : <div className="buy-mobile">
            <p>{t('适用于开启「跟随全局」的移动端商品分组、分组滑动和商品轮播模块。')}</p>
          <ObjRow label={t('图标样式')}>
            <BuyBtnStylePicker
              value={obj.btnType}
              options={H5_BUY_BTN_TYPE_OPTIONS}
              onChange={(v) => setObj({ btnType: v })}
              visualSet="h5BtnType"
              customIcon={obj.iconImage}
            />
          </ObjRow>

          {obj.btnType === 5 ? (
            <ObjRow label={t('自定义图标图片')}>
              {obj.iconImage.picUrl ? (
                <span
                  style={{
                    width: 44,
                    height: 44,
                    border: '1px solid #e3e5e8',
                    borderRadius: 6,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: '#fff',
                  }}
                >
                  <img src={obj.iconImage.picThumb || obj.iconImage.picUrl} alt="" style={{ maxWidth: 36, maxHeight: 36, objectFit: 'contain' }} />
                </span>
              ) : null}
              <Button onClick={() => setObjPickerOpen(true)}>{t('从素材库选择')}</Button>
              {obj.iconImage.picUrl ? (
                <Button type="danger" theme="borderless" onClick={() => setObj({ iconImage: { picUrl: '', picThumb: '' } })}>
                  {t('删除')}
                </Button>
              ) : null}
            </ObjRow>
          ) : null}

          <ObjRow label={t('图标尺寸')}>
            <ObjRange value={obj.iconSize} min={12} max={40} onChange={(v) => setObj({ iconSize: v })} />
          </ObjRow>

          <ObjRow label={t('文字内容')}>
            <Input
              maxLength={32} value={obj.text}
              placeholder={t('请输入按钮文字内容')}
              style={{ width: 220 }}
              onChange={(v) => setObj({ text: v })}
            />
          </ObjRow>

          <ObjRow label={t('文字颜色')}>
            <ColorPicker usePopover defaultFormat="hex"
              value={toColorPickerValue(toPickerHex(obj.textColor || '#ffffff'))}
              onChange={(v: any) => setObj({ textColor: typeof v === 'string' ? v : String(v?.hex || '') })}
            >
              <button type="button" className="buy-swatch" aria-label={t('选择颜色') + ' ' + (obj.textColor || '#ffffff')} style={{ backgroundColor: obj.textColor || '#ffffff' }}/>
            </ColorPicker>
            <Button theme="borderless" size="small" onClick={() => setObj({ textColor: '#ffffff' })}>
              {t('重置')}
            </Button>
            <Text>{obj.textColor || '#ffffff'}</Text>
          </ObjRow>

          <ObjRow label={t('文字字号')}>
            <ObjRange value={obj.textSize} min={10} max={24} onChange={(v) => setObj({ textSize: v })} />
          </ObjRow>

          <ObjRow label={t('图标颜色')}>
            <ColorPicker usePopover defaultFormat="hex"
              value={toColorPickerValue(toPickerHex(obj.iconColor || '#ffffff'))}
              onChange={(v: any) => setObj({ iconColor: typeof v === 'string' ? v : String(v?.hex || '') })}
            >
              <button type="button" className="buy-swatch" aria-label={t('选择颜色') + ' ' + (obj.iconColor || '#ffffff')} style={{ backgroundColor: obj.iconColor || '#ffffff' }}/>
            </ColorPicker>
            <Button theme="borderless" size="small" onClick={() => setObj({ iconColor: '#ffffff' })}>
              {t('重置')}
            </Button>
            <Text>{obj.iconColor || '#ffffff'}</Text>
          </ObjRow>

          <ObjRow label={t('渐变方向')}>
            <RadioGroup
              value={obj.gradientType}
              onChange={(e: any) => setObj({ gradientType: String(e?.target?.value ?? 'leftRight') })}
            >
              <Radio value="upDown">{t('上下')}</Radio>
              <Radio value="leftRight">{t('左右')}</Radio>
              <Radio value="diagonal">{t('斜向')}</Radio>
              <Radio value="purity">{t('纯色')}</Radio>
            </RadioGroup>
          </ObjRow>

          <ObjRow label={t('渐变颜色')}>
            <Text type="tertiary">A</Text>
            <ColorPicker usePopover defaultFormat="hex"
              value={toColorPickerValue(toPickerHex(obj.gradientColorA || themeColor))}
              onChange={(v: any) => setObj({ gradientColorB: obj.gradientColorB || themeColor, gradientColorA: typeof v === 'string' ? v : String(v?.hex || '') })}
            >
              <button type="button" className="buy-swatch" aria-label={t('选择颜色') + ' ' + (obj.gradientColorA || themeColor)} style={{ backgroundColor: obj.gradientColorA || themeColor }}/>
            </ColorPicker>
            {obj.gradientType !== 'purity' && <>
            <Text type="tertiary">B</Text>
            <ColorPicker usePopover defaultFormat="hex"
              value={toColorPickerValue(toPickerHex(obj.gradientColorB || themeColor))}
              onChange={(v: any) => setObj({ gradientColorA: obj.gradientColorA || themeColor, gradientColorB: typeof v === 'string' ? v : String(v?.hex || '') })}
            >
              <button type="button" className="buy-swatch" aria-label={t('选择颜色') + ' ' + (obj.gradientColorB || themeColor)} style={{ backgroundColor: obj.gradientColorB || themeColor }}/>
            </ColorPicker>
            </>}
            {objGradientFollowsTheme ? (
              <Text type="tertiary">{t('当前：跟随主题色')}</Text>
            ) : (
              <Button
                theme="borderless"
                size="small"
                onClick={() => setObj({ gradientColorA: '', gradientColorB: '' })}
              >
                {t('跟随主题色')}
              </Button>
            )}

          </ObjRow>

          <ObjRow label={t('按钮圆角')}>
            <ObjRange value={obj.radius} min={0} max={20} onChange={(v) => setObj({ radius: v })} />
          </ObjRow>

          <ObjRow label={t('按钮高度')}>
            <ObjRange value={obj.paddingTopBottom} min={0} max={10} onChange={(v) => setObj({ paddingTopBottom: v })} />
          </ObjRow>

          <ObjRow label={t('按钮宽度')}>
            <ObjRange value={obj.paddingLeftRight} min={0} max={10} onChange={(v) => setObj({ paddingLeftRight: v })} />
          </ObjRow>

          </div>}
          </section>
          <aside className="buy-preview">
            <div className="buy-heading"><strong>{t('实时预览')}</strong><span>{mobile ? t('移动端模块') : t('全局样式')}</span></div>
            <div className="buy-stage">
              <div className="buy-product">
                <svg viewBox="0 0 240 166" aria-hidden="true">
                  <defs>
                    <linearGradient id="buy-band"><stop stopColor="#526177"/><stop offset=".45" stopColor="#c2ccda"/><stop offset="1" stopColor="#45536a"/></linearGradient>
                    <linearGradient id="buy-pad" x2="1" y2="1"><stop stopColor="#667891"/><stop offset="1" stopColor="#19283c"/></linearGradient>
                    <radialGradient id="buy-shadow"><stop stopColor="#35476a" stopOpacity=".3"/><stop offset="1" stopColor="#35476a" stopOpacity="0"/></radialGradient>
                  </defs>
                  <ellipse cx="120" cy="146" rx="75" ry="10" fill="url(#buy-shadow)"/>
                  <path d="M65 100C36 1 204 1 175 100" stroke="#324359" strokeWidth="14" fill="none"/>
                  <path d="M63 95C36 -6 204 -6 177 95" stroke="url(#buy-band)" strokeWidth="10" fill="none"/>
                  {[false,true].map(flip => <g key={String(flip)} transform={flip ? 'translate(240 0) scale(-1 1)' : undefined}>
                    <g transform="rotate(-19 75 108)">
                      <rect x="55" y="69" width="29" height="70" rx="14" fill="url(#buy-band)"/>
                      <rect x="70" y="75" width="25" height="67" rx="12" fill="url(#buy-pad)"/>
                      <rect x="52" y="81" width="17" height="47" rx="8" fill="#95a6bb"/>
                      <path d="M56 90v25" stroke="#d7e4f3" strokeWidth="2" strokeLinecap="round"/>
                    </g>
                  </g>)}
                </svg>
                <div className="buy-caption">
                  <strong>{t('无线降噪头戴式耳机')}</strong>
                  <div><b>¥ 299</b>
                    {mobile ? <ObjBuyButtonPreview obj={obj} themeColor={themeColor}/> :
                      preview.show && <span style={{ ...shellVars, display: 'inline-flex', color: effectiveColor }}>
                        <PcBuyButtonVisual style={preview.style} customIcon={preview.customIcon}/>
                      </span>}
                  </div>
                </div>
              </div>
            </div>
            <div className="buy-summary">
              {mobile ? obj.text || t('仅图标') : t(STYLE_OPTIONS.find(o => o.value === cfg.style)?.label || '不显示')}
            </div>
            <div className="buy-save">
              <span aria-live="polite">{dirty ? t('有未保存的修改') : t('已保存')}</span>
              <Button disabled={!dirty || saving} onClick={() => setCfg(saved)}>{t('撤销修改')}</Button>
              <Button theme="solid" loading={saving} disabled={!dirty} onClick={save}>{t('保存设置')}</Button>
            </div>
          </aside>
        </div>
      <GalleryPickerModal
        visible={pickerOpen}
        multiple={false}
        limit={1}
        onCancel={() => setPickerOpen(false)}
        onConfirm={(urls) => {
          const url = urls[0] || '';
          setCfg((p) => ({ ...p, customIcon: { picUrl: url, picThumb: url } }));
          setPickerOpen(false);
        }}
      />

      <GalleryPickerModal
        visible={objPickerOpen}
        multiple={false}
        limit={1}
        onCancel={() => setObjPickerOpen(false)}
        onConfirm={(urls) => {
          const url = urls[0] || '';
          setObj({ iconImage: { picUrl: url, picThumb: url } });
          setObjPickerOpen(false);
        }}
      />
      </div>
    </AdminPage>
  );
}
