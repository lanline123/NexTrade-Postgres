'use client';

import { CONTRACT_ADAPTERS, FLAT_FRAME, linkHref, type ContractRenderPlan } from '../contract';
import { useTranslation } from 'react-i18next';
import { Container } from './shared';
import type { ModuleProps } from './shared';

export function Fallback({ module }: ModuleProps) {
    const { t } = useTranslation();
  return (
    <Container module={FLAT_FRAME}>
      <div className="dec-fallback">
        <span>{module.label || t('装修模块')}</span>
        <span className="dec-fallback__hint">{t('该模块已注册，React 版渲染待补齐')}</span>
      </div>
    </Container>
  );
}
