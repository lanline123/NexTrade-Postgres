/**
 * 颜色字段外壳（共享）：单色走 H5 .ad-color 形态（色块 + 色值文字 + 重置图标靠右），
 * 双色对走 .dec-color-group--dual（重置文字链 + 两颗色块）。
 * 芯（取色弹层）为共享 components/AlphaColorInput.tsx；单色外壳此前 PC 是
 * 「重置文字链 + 色块靠右、无色值」、H5 是 .ad-color，两套并存，2026-12-18
 * 收敛为本文件一份，H5 InspectorFields.ColorField 与 PC 字段渲染器共用。
 * .ad-color 样式在 components/decorate/inspector.css（两端面板根 .ad-inspector）。
 */
import AlphaColorInput from './AlphaColorInput';
import { IconRefresh2 } from '@douyinfe/semi-icons';
import { useI18n } from '../i18n';

export default function ColorField({
  value,
  onChange,
  resetValue = '',
  allowEmpty = true,
  label = '',
}: {
  /** 当前颜色值（空串 = 跟随主题/未设置） */
  value: string;
  onChange: (value: string) => void;
  /** 点重置图标时回到的值，默认空串 */
  resetValue?: string;
  /** 是否显示重置图标（原版 showDecColorReset 口径） */
  allowEmpty?: boolean;
  /** 字段名（重置按钮无障碍标签用） */
  label?: string;
}) {
  const { t } = useI18n();
  return (
    <div className="ad-color">
      <AlphaColorInput value={value} onChange={onChange} />
      <span>{value || t('默认')}</span>
      {allowEmpty && (
        <button
          type="button"
          className="ad-reset"
          disabled={value === resetValue}
          aria-label={t('重置') + (label ? t(label) : '')}
          title={t('重置')}
          onClick={() => onChange(resetValue)}
        >
          <IconRefresh2 size="small" />
        </button>
      )}
    </div>
  );
}

/**
 * 双色对外壳（共享）：一个「重置」链同时把两色复位 + 两颗 AlphaColorInput 以「-」分隔。
 * 收敛自 PC 字段渲染器 colorPair 与 H5 styleEdits 背景渐变颜色两处同构实现。
 * onReset 可选：调用方需要把两次复位合并为一次数据补丁时传入（如 H5 styleEdits
 * 的渐变色对是单个 onChange 补丁）；不传则默认分别以 resetValue/resetValueSecond 回调。
 */
export function ColorPairField({
  value,
  secondValue,
  onChange,
  onSecondChange,
  resetValue = '',
  resetValueSecond = '',
  onReset,
}: {
  value: string;
  secondValue: string;
  onChange: (value: string) => void;
  onSecondChange: (value: string) => void;
  resetValue?: string;
  resetValueSecond?: string;
  onReset?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="dec-color-group dec-color-group--dual">
      <div className="dec-color-button">
        <a
          className="dec-color-reset"
          onClick={() => {
            if (onReset) {
              onReset();
              return;
            }
            onChange(resetValue);
            onSecondChange(resetValueSecond);
          }}
        >
          {t('重置')}
        </a>
        <span className="dec-color-trigger">
          <AlphaColorInput value={value} onChange={onChange} />
        </span>
        <span className="dec-color-sep">-</span>
        <span className="dec-color-trigger">
          <AlphaColorInput value={secondValue} onChange={onSecondChange} />
        </span>
      </div>
    </div>
  );
}
