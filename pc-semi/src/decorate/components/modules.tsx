'use client';

/**
 * PC 装修渲染器入口（阶段三 · HP-03 后）。
 *
 * 原 288 KB 单文件已拆分：模块组件按类型拆到 ./modules/<组件>.tsx，
 * 共享工具与小组件在 ./modules/shared.tsx，类型 → 组件的唯一注册表
 * 在 ./registry.tsx（next/dynamic 异步加载 + Map 缓存）。本文件只保留
 * 渲染器本体与逐模块错误边界，既有导入路径（@/decorate/components/modules）
 * 与导出名保持不变。
 *
 * 渲染口径（与阶段二 server-prefetch 的 isCritical 同源、同一套判定）：
 * 调用方传入 criticalCount = 本批模块中按可见顺序居前的关键模块数
 * （首页：通栏批全部关键、容器内批首个可见模块关键；不传 = 全部关键，
 * 保持装修预览等既有调用方的原行为）。关键模块直接渲染（SSR 完整
 * 输出、chunk 随 SSR 预加载）；非关键模块走注册表异步组件 + 渲染器 Suspense 按类型占位，
 * 其 JS 不进首页初始 chunk。
 */
import { Component, Suspense, type ReactNode } from 'react';
import type { DecorateModule, PageModule } from '../types';
import { CONTRACT_ADAPTERS, type ContractRenderPlan } from './contract';
import { normalizeLegacyTitle } from './modules/shared';
import { Fallback, modulePlaceholderHeight, resolveContractComponent, resolvePcModule, type ModuleComponent } from './registry';

export { PC_MODULE_REGISTRY, CONTRACT_COMPONENTS } from './registry';
export { countdownParts } from './modules/shared';
export type { PageModule };

/** 逐模块错误边界：单个模块渲染/加载抛错只降级该模块，不冒泡整页（原版 O-6 的渲染层隔离）。 */
class ModuleErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    console.error('[decorate] module render failed, degraded to empty block:', error);
  }

  render(): ReactNode {
    return this.state.failed ? <div className="dec-module-error" aria-hidden /> : this.props.children;
  }
}

export function DecorateRenderer({
  modules,
  criticalCount,
}: {
  modules: DecorateModule[];
  criticalCount?: number;
}) {
  /**
   * 首页容器内是 flex 两列（.home-warp）：原版只有分类商品普通型是写死
   * 608px 的半宽（CatProductNormal 两列并排），其余模块根节点 width:100%
   * 本就整行。此前整行名单只列 6 个，公告/商品分组等 width:100% 模块在
   * flex 中按内容固有宽度收缩塌陷（编辑器画布同源问题）；改为默认整行、
   * 仅半宽模块例外，与编辑器画布口径同步。
   */
  const HALF_WIDTH_TYPES = new Set(['pc-cat-product-normal']);
  let visibleIndex = -1;
  return (
    <div className="decorate-renderer">
      {modules
        .filter((item) => item.isShow !== false)
        .map((item, index) => {
          visibleIndex += 1;
          const critical = criticalCount === undefined ? true : visibleIndex < criticalCount;
          let placeholderComponentName: string | undefined;
          let Component: ModuleComponent | undefined = resolvePcModule(item.type);
          let moduleProps: { module: Record<string, any> } = {
            module: normalizeLegacyTitle(item.type, { ...item.module, label: item.label, frame: item.module?.frame }),
          };
          if (!Component) {
            const adapter = CONTRACT_ADAPTERS[item.type];
            if (adapter) {
              const plan: ContractRenderPlan = adapter(item);
              const contractComponent = resolveContractComponent(plan.component);
              if (contractComponent) placeholderComponentName = plan.component;
              if (contractComponent) {
                Component = contractComponent;
                moduleProps = { module: plan.module };
              }
            }
          }
          if (!Component) Component = Fallback;
          const isFullWidth = !HALF_WIDTH_TYPES.has(item.type);
          return (
            <div
              className={`decorate-renderer__module home-warp__item${isFullWidth ? ' home-warp__item--full' : ''}`}
              key={item.moduleIndex ?? `${item.type}-${index}`}
            >
              <ModuleErrorBoundary>
                {critical ? (
                  <Component module={moduleProps.module} initialData={item.__initialData} />
                ) : (
                  <Suspense
                    fallback={
                      <div
                        className="dec-module-loading"
                        aria-hidden
                        style={{
                          minHeight:
                            placeholderComponentName === 'Spacer' || item.type === 'pc-spacer'
                              ? Number(moduleProps.module?.blankHeight) || modulePlaceholderHeight('pc-spacer')
                              : modulePlaceholderHeight(placeholderComponentName ?? item.type),
                        }}
                      />
                    }
                  >
                    <Component module={moduleProps.module} initialData={item.__initialData} />
                  </Suspense>
                )}
              </ModuleErrorBoundary>
            </div>
          );
        })}
    </div>
  );
}
