import { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Popconfirm,
  Input,
  InputNumber,
  Select,
  Spin,
  Switch,
  Toast,
} from '@douyinfe/semi-ui';
import { IconPlus } from '@douyinfe/semi-icons';
import { Eye, SlidersHorizontal, Coins, ArrowRight, Check, RotateCcw } from 'lucide-react';
import DeleteIcon from '../components/DeleteIcon';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './PriceDisplaySettings.css';

/**
 * 全站价格显示（设置 → 商城设置 → 价格显示）。
 *
 * 大额商品展示价按币种单位阶梯缩写：人民币 万/亿、美元 K/M/B、印度卢比 K/L/Cr 等。
 * 每条规则 = 门槛（金额 ≥ at 时启用）+ 除数（显示值 = 金额 / div）+ 后缀（自由文本，
 * 如 万、百万、K、M）。配置存后端 config code `priceDisplay`，前台通过
 * GET /api/common/config/priceDisplay 读取。购物车/结算/订单等对账金额不受影响，
 * 始终精确显示。
 */

interface PriceUnitRule {
  at: number;
  div: number;
  suffix: string;
}

interface PriceDisplayConfig {
  enabled: boolean;
  decimals: number;
  trimZeros: boolean;
  currencies: Record<string, PriceUnitRule[]>;
}

interface CurrencyMeta {
  code: string;
  name: string;
  symbol: string;
}

/** 主要货币清单（添加币种时选）。 */
const MASTER_CURRENCIES: CurrencyMeta[] = [
  { code: 'CNY', name: '人民币', symbol: '¥' },
  { code: 'USD', name: '美元', symbol: '$' },
  { code: 'EUR', name: '欧元', symbol: '€' },
  { code: 'GBP', name: '英镑', symbol: '£' },
  { code: 'JPY', name: '日元', symbol: '¥' },
  { code: 'KRW', name: '韩元', symbol: '₩' },
  { code: 'HKD', name: '港币', symbol: 'HK$' },
  { code: 'TWD', name: '新台币', symbol: 'NT$' },
  { code: 'AUD', name: '澳大利亚元', symbol: 'A$' },
  { code: 'CAD', name: '加拿大元', symbol: 'C$' },
  { code: 'SGD', name: '新加坡元', symbol: 'S$' },
  { code: 'CHF', name: '瑞士法郎', symbol: 'CHF' },
  { code: 'NZD', name: '新西兰元', symbol: 'NZ$' },
  { code: 'INR', name: '印度卢比', symbol: '₹' },
  { code: 'RUB', name: '俄罗斯卢布', symbol: '₽' },
  { code: 'BRL', name: '巴西雷亚尔', symbol: 'R$' },
  { code: 'MYR', name: '马来西亚林吉特', symbol: 'RM' },
  { code: 'PHP', name: '菲律宾比索', symbol: '₱' },
  { code: 'PLN', name: '波兰兹罗提', symbol: 'zł' },
  { code: 'THB', name: '泰铢', symbol: '฿' },
  { code: 'VND', name: '越南盾', symbol: '₫' },
  { code: 'IDR', name: '印尼盾', symbol: 'Rp' },
  { code: 'TRY', name: '土耳其里拉', symbol: '₺' },
  { code: 'ZAR', name: '南非兰特', symbol: 'R' },
  { code: 'MXN', name: '墨西哥比索', symbol: 'Mex$' },
  { code: 'SAR', name: '沙特里亚尔', symbol: 'SR' },
  { code: 'AED', name: '阿联酋迪拉姆', symbol: 'DH' },
  { code: 'QAR', name: '卡塔尔里亚尔', symbol: 'QR' },
  { code: 'KWD', name: '科威特第纳尔', symbol: 'KD' },
  { code: 'SEK', name: '瑞典克朗', symbol: 'kr' },
  { code: 'NOK', name: '挪威克朗', symbol: 'kr' },
  { code: 'DKK', name: '丹麦克朗', symbol: 'kr' },
  { code: 'CZK', name: '捷克克朗', symbol: 'Kč' },
  { code: 'HUF', name: '匈牙利福林', symbol: 'Ft' },
  { code: 'ILS', name: '以色列谢克尔', symbol: '₪' },
];

const WESTERN: PriceUnitRule[] = [
  { at: 10000, div: 1000, suffix: 'K' },
  { at: 1000000, div: 1000000, suffix: 'M' },
  { at: 1000000000, div: 1000000000, suffix: 'B' },
];

/** 新增币种时的默认阶梯（与前台内置默认一致）。 */
const DEFAULT_LADDERS: Record<string, PriceUnitRule[]> = {
  CNY: [
    { at: 10000, div: 10000, suffix: '万' },
    { at: 100000000, div: 100000000, suffix: '亿' },
  ],
  HKD: [
    { at: 10000, div: 10000, suffix: '万' },
    { at: 100000000, div: 100000000, suffix: '億' },
  ],
  TWD: [
    { at: 10000, div: 10000, suffix: '萬' },
    { at: 100000000, div: 100000000, suffix: '億' },
  ],
  JPY: [
    { at: 10000, div: 10000, suffix: '万' },
    { at: 100000000, div: 100000000, suffix: '億' },
  ],
  KRW: [
    { at: 10000, div: 10000, suffix: '만' },
    { at: 100000000, div: 100000000, suffix: '억' },
  ],
  INR: [
    { at: 10000, div: 1000, suffix: 'K' },
    { at: 100000, div: 100000, suffix: 'L' },
    { at: 10000000, div: 10000000, suffix: 'Cr' },
  ],
  RUB: [
    { at: 10000, div: 1000, suffix: ' тыс.' },
    { at: 1000000, div: 1000000, suffix: ' млн' },
    { at: 1000000000, div: 1000000000, suffix: ' млрд' },
  ],
  IDR: [
    { at: 10000, div: 1000, suffix: 'K' },
    { at: 1000000, div: 1000000, suffix: 'Jt' },
    { at: 1000000000, div: 1000000000, suffix: 'M' },
  ],
  VND: [
    { at: 100000, div: 1000, suffix: 'K' },
    { at: 1000000, div: 1000000, suffix: 'Tr' },
    { at: 1000000000, div: 1000000000, suffix: 'Tỷ' },
  ],
};

function metaOf(code: string): CurrencyMeta {
  return MASTER_CURRENCIES.find((c) => c.code === code) || { code, name: code, symbol: '' };
}

/** 与前台一致的预览格式化（amount 为该币种金额，未换算）。 */
function previewFormat(cfg: PriceDisplayConfig, code: string, amount: number): string {
  const symbol = metaOf(code).symbol || '¤';
  if (!cfg.enabled) return `${symbol}${amount.toFixed(2)}`;
  const rules = cfg.currencies[code];
  const ladder = rules === undefined ? WESTERN : rules;
  let rule: PriceUnitRule | null = null;
  for (const r of ladder) {
    if (r.at > 0 && r.div > 0 && amount >= r.at && (!rule || r.at > rule.at)) rule = r;
  }
  if (!rule) return `${symbol}${amount.toFixed(2)}`;
  let text = (amount / rule.div).toFixed(cfg.decimals);
  if (cfg.trimZeros && text.includes('.')) text = text.replace(/\.?0+$/, '');
  return `${symbol}${text}${rule.suffix}`;
}

const SAMPLE_AMOUNTS = [8888, 1000000, 123456789];

export default function PriceDisplaySettings() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cfg, setCfg] = useState<PriceDisplayConfig>({
    enabled: true,
    decimals: 2,
    trimZeros: true,
    currencies: {},
  });
  const [saved, setSaved] = useState<PriceDisplayConfig>();
  const [selected, setSelected] = useState('CNY');
  const [amount, setAmount] = useState<number | string>(1234567);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiGet<PriceDisplayConfig>('/setting/config/priceDisplaySettings')
      .then((data) => {
        if (cancelled || !data?.currencies) return;
        setCfg(data);
        setSaved(data);
      })
      .catch(() => { if (!cancelled) setSaved(undefined); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [retry]);

  const currencyCodes = useMemo(
    () => Object.keys(cfg.currencies).sort((a, b) => a.localeCompare(b)),
    [cfg.currencies],
  );
  const addableCurrencies = useMemo(
    () => MASTER_CURRENCIES.filter((c) => !(c.code in cfg.currencies)),
    [cfg.currencies],
  );

  const updateRule = (code: string, index: number, patch: Partial<PriceUnitRule>) => {
    setCfg((prev) => ({
      ...prev,
      currencies: {
        ...prev.currencies,
        [code]: prev.currencies[code].map((r, i) => (i === index ? { ...r, ...patch } : r)),
      },
    }));
  };

  const removeRule = (code: string, index: number) => {
    setCfg((prev) => ({
      ...prev,
      currencies: {
        ...prev.currencies,
        [code]: prev.currencies[code].filter((_, i) => i !== index),
      },
    }));
  };

  const addRule = (code: string) => {
    setCfg((prev) => {
      const rules = prev.currencies[code] || [];
      const lastAt = rules.length ? Math.max(...rules.map((r) => r.at)) : 0;
      const at = lastAt > 0 ? lastAt * 100 : 10000;
      return {
        ...prev,
        currencies: {
          ...prev.currencies,
          [code]: [...rules, { at, div: at, suffix: '' }],
        },
      };
    });
  };

  const removeCurrency = (code: string) => {
    setCfg((prev) => {
      const next = { ...prev.currencies };
      delete next[code];
      return { ...prev, currencies: next };
    });
  };

  const addCurrency = (code: string) => {
    const ladder = DEFAULT_LADDERS[code] || WESTERN;
    setCfg((prev) => ({ ...prev, currencies: { ...prev.currencies, [code]: ladder } }));
    setSelected(code);
  };

  const invalid = (r: PriceUnitRule) =>
    !Number.isFinite(r.at) || !Number.isFinite(r.div) || r.at <= 0 || r.div <= 0;

  const save = async () => {
    const problem = currencyCodes.find((key) => cfg.currencies[key].some(invalid));
    if (problem) {
      setSelected(problem);
      Toast.error(t('门槛和除数必须大于 0'));
      return;
    }
    const currencies = Object.fromEntries(currencyCodes.map((key) =>
      [key, [...cfg.currencies[key]].sort((a, b) => a.at - b.at)]));
    const next = { ...cfg, currencies };
    setSaving(true);
    try {
      await apiPost('/setting/config/savePriceDisplay', next);
      setSaved(next);
      setCfg((current) => current === cfg ? next : current);
      Toast.success(t('保存成功'));
    } catch {
      Toast.error(t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="pd-state"><Spin size="large" /></div>;
  if (!saved) return (
    <div className="pd-state">
      {t('加载价格显示失败')}
      <Button onClick={() => setRetry(retry + 1)}>{t('重试')}</Button>
    </div>
  );

  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);
  const code = currencyCodes.includes(selected) ? selected : currencyCodes[0];
  const rules = cfg.currencies[code] || [];
  const meta = metaOf(code);
  const preview = (value: number) => rules.some(invalid) ? '—' : previewFormat(cfg, code, value);

  return (
    <div className="pd-settings">
      <section className="pd-panel pd-global">
        <div className="pd-row">
          <div>
            <h3><SlidersHorizontal size={18} />{t('大额价格缩写')}</h3>
            <p>{t('用于商品列表和详情页，购物车、结算和订单保留准确金额。')}</p>
          </div>
          <Switch aria-label={t('启用大额价格缩写')} checked={cfg.enabled}
            onChange={(enabled) => setCfg({ ...cfg, enabled })} />
        </div>
        <div className="pd-format">
          <span>{t('缩写小数位')}</span>
          <div className="pd-segments" role="group" aria-label={t('缩写小数位')}>
            {[0, 1, 2, 3, 4].map((decimals) => (
              <button key={decimals} aria-pressed={cfg.decimals === decimals}
                onClick={() => setCfg({ ...cfg, decimals })}>{decimals}</button>
            ))}
          </div>
          <span>{t('去掉小数末尾的零')}</span>
          <Switch size="small" aria-label={t('去掉小数末尾的零')} checked={cfg.trimZeros}
            onChange={(trimZeros) => setCfg({ ...cfg, trimZeros })} />
          <small>100.00万 → 100万</small>
        </div>
      </section>

      <div className="pd-layout">
        <section className="pd-panel">
          <div className="pd-row">
            <h3><Coins size={19} />{t('币种规则')}</h3>
            <Select filter value={undefined} disabled={!addableCurrencies.length || currencyCodes.length >= 64}
              placeholder={t('添加币种')} prefix={<IconPlus />} style={{ width: 152 }}
              onChange={(value) => { if (value) addCurrency(String(value)); }}
              optionList={addableCurrencies.map((c) => ({
                value: c.code, label: `${t(c.name)} ${c.code}`,
              }))} />
          </div>
          <p>{t('未配置的币种默认使用 K / M / B。添加币种后可修改预填规则。')}</p>
          {code ? <>
            <div className="pd-tabs">
              {currencyCodes.map((key) => (
                <button key={key} aria-pressed={key === code} onClick={() => setSelected(key)}>
                  {key}
                </button>
              ))}
            </div>
            <div className="pd-row">
              <strong>{meta.symbol} {t(meta.name)}</strong>
              <Popconfirm title={`${t('删除币种')} ${code}？`}
                content={t('删除后将使用默认的 K / M / B 规则。')} onConfirm={() => removeCurrency(code)}>
                <Button theme="borderless" type="tertiary" size="small" icon={<DeleteIcon />}>
                  {t('删除币种')}
                </Button>
              </Popconfirm>
            </div>
            <p>{t('达到门槛后，用金额除以除数，再加上后缀。多个门槛同时满足时取最高值。')}</p>
            {rules.length ? (
              <div className="pd-grid" key={code}>
                <span>{t('金额门槛')} ≥</span><span>{t('除数')} ÷</span><span>{t('后缀')}</span><span />
                {rules.map((rule, index) => (
                  <div className="pd-rule" key={index}>
                    {(['at', 'div'] as const).map((field) => (
                      <InputNumber key={field} hideButtons min={0} style={{ width: '100%' }}
                        aria-label={`${t(field === 'at' ? '金额门槛' : '除数')} ${index + 1}`}
                        validateStatus={rule[field] > 0 ? 'default' : 'error'}
                        value={rule[field] || ''} onChange={(v) => updateRule(code, index, { [field]: Number(v) })} />
                    ))}
                    <Input aria-label={`${t('后缀')} ${index + 1}`} value={rule.suffix} maxLength={8}
                      onChange={(suffix) => updateRule(code, index, { suffix })} placeholder={t('如 万 / K')} />
                    <Button type="tertiary" theme="borderless" aria-label={t('删除规则')}
                      icon={<DeleteIcon />} onClick={() => removeRule(code, index)} />
                  </div>
                ))}
              </div>
            ) : <div className="pd-state">{t('没有规则，该币种将显示完整金额。')}</div>}
            {rules.some(invalid) && <p role="alert">{t('门槛和除数必须大于 0')}</p>}
            <Button block theme="borderless" className="pd-add" disabled={rules.length >= 6}
              icon={<IconPlus />} onClick={() => addRule(code)}>
              {rules.length >= 6 ? t('每个币种最多 6 条规则') : t('添加规则')}
            </Button>
          </> : <div className="pd-state">{t('添加币种以自定义价格缩写')}</div>}
        </section>
        {code && <section className="pd-panel pd-preview">
          <h3><Eye size={19} />{t('实时预览')}<small>{code}</small></h3>
          <div className="pd-result">
            <span>{cfg.enabled ? t('商品展示价') : t('缩写已关闭')}</span>
            <output>{amount === '' ? '—' : preview(Number(amount))}</output>
            <InputNumber aria-label={t('试算金额')} min={0} precision={2} hideButtons
              prefix={meta.symbol} style={{ width: '100%' }} value={amount}
              placeholder={t('输入试算金额')} onChange={setAmount} />
          </div>
          <p>{t('点击示例金额试算')}</p>
          {SAMPLE_AMOUNTS.map((value) => (
            <button key={value} className="pd-sample" onClick={() => setAmount(value)}>
              {value.toLocaleString('en-US')}<ArrowRight size={14} /><b>{preview(value)}</b>
            </button>
          ))}
        </section>}
      </div>
      <footer className="pd-panel pd-actions">
        <span role="status">{dirty ? t('有未保存的更改') : <><Check size={16} />{t('已保存')}</>}</span>
        <Button theme="borderless" type="tertiary" disabled={!dirty || saving}
          icon={<RotateCcw size={15} />} onClick={() => setCfg(saved)}>{t('撤销更改')}</Button>
        <Button theme="solid" disabled={!dirty} loading={saving} onClick={save}>{t('保存设置')}</Button>
      </footer>
    </div>
  );
}
