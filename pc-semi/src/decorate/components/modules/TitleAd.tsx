'use client';

import { useTranslation } from 'react-i18next';
import { Container, DecModuleTitle, px } from './shared';
import type { ModuleProps } from './shared';

export function TitleAd({ module }: ModuleProps) {
    const { t } = useTranslation();
  const title = module.title || {};
  const frame = module.frame || {};
  const align = Number(title.titleAlign) || 1;
  const effTitle = title.showTitle == null ? { ...title, showTitle: 1 } : title;
  const containerStyle: Record<string, any> = {
    backgroundColor: frame.backgroundColor || '',
    borderRadius: `${px(frame.boxRadius)}px`,
    overflow: px(frame.boxRadius) ? 'hidden' : undefined,
  };
  return (
    <Container module={frame} className={`module-ad-con module-title_ad ad-title_align__${align}`} style={containerStyle}>
      {!title.titleText || String(title.titleText).trim() === '' ? (
        <div className="module-ad-empty empty-title_ad">
          <div className="image-empty-bg" />
          <div className="desc">{t('点击添加标题')}</div>
        </div>
      ) : (
        <DecModuleTitle title={effTitle} />
      )}
    </Container>
  );
}

/** PcNotice.vue：module.frame（含 itemBackgroundColor/itemRadius/itemHeight/textColor）+ 兼容平铺字段、
 * icoPic.picUrl、text；frame 默认值 10/5/5/0/#ffffff。 */
