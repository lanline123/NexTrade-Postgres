import './pcNotice.css';
import { useEffect, useRef } from 'react';
import { useI18n } from '../../../../i18n';
import { imageFormat } from '../../../decorateEditorH5/shared/format';
import { noticeData, playNotice } from '../../../../../../shared/pc-notice/notice';
import '../../../../../../shared/pc-notice/notice.css';

export default function PcNoticePreview({ data }: { data: Record<string, any> }) {
  const { t } = useI18n();
  const track = useRef<HTMLDivElement>(null);
  const { mode, items, interval, speed, pause, icon, iconSize, builtInIcon, outer, bar, more } = noticeData(data);
  useEffect(() => playNotice(track.current, mode, pause, interval, speed), [mode, items.length, pause, interval, speed]);
  if (!items.length) return <div className="nt-notice__empty">{t('点击添加通知公告')}</div>;
  return (
    <div className="nt-notice" style={outer}>
      <div className="nt-notice__bar" style={bar}>
        {icon ? <img className="nt-notice__icon" style={{ width: iconSize, height: iconSize }} alt="" src={imageFormat(icon)} />
          : builtInIcon && <i className="nt-notice__icon" style={{ width: iconSize, height: iconSize }} aria-hidden="true" />}
        <div className="nt-notice__window">
          <div className="nt-notice__track" data-mode={mode} ref={track}>
            {(mode === 'static' ? [false] : [false, true]).map(copy => (
              <div className="nt-notice__group" key={Number(copy)} aria-hidden={copy || undefined}>
                {items.map(({ text }, index) => (
                  <div className="nt-notice__entry" key={index} title={text}><span>{text}</span></div>
                ))}
              </div>
            ))}
          </div>
        </div>
        {more && <span className="nt-notice__more">{t('更多')} ›</span>}
      </div>
    </div>
  );
}
