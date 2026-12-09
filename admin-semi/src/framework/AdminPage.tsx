/**
 * AdminPage 页面基座（PR-ui-01，审计 §3）
 *
 * 依据：docs/ADMIN_UI_COMPONENT_CSS_AUDIT_2026-12-10.md §3 / §4。
 * 职责：只负责页面布局——标题区、筛选区、内容区、分页区、页脚操作栏的
 * 对齐与间距，页面宽度 variant，以及 loading / empty / error /
 * permission-denied 四种页面态。基座不 import 任何业务页面、业务 API
 * 或业务 store（只依赖 Semi UI 与 ./i18n 文案）。
 *
 * 布局所有权（站内既有定案，必须遵守）：
 * - 页面外部留白唯一管理者是 AdminLayout 的 .page-content（15/20/20，
 *   2026-12-10 布局标准化提交 a8f98578）；本基座不写任何外层
 *   padding / margin / width，只管自身内部的纵向间距与 max-width。
 * - 宽度 variant 只决定本基座根节点的 max-width（standard 960 /
 *   wide 1280，见 styles/tokens.css 的 --layout-page-max-width-*），
 *   fluid / full 不封顶（与现行 .page-inner max-width: none 一致）。
 * - 表格只在自身横向滚动容器内溢出，不得反向撑宽页面（ListPage 已按
 *   此口径算 scrollX；迁移页沿用即可）。
 * - full（workspace/编辑器）目前仍受 .page-content 的 15/20/20 留白
 *   约束：真全边到边的工作区需 AdminLayout 另给 contentPadding
 *   opt-out，那是后续线的工作，本基座不越权改 AdminLayout。
 *
 * 与 AdminLayout 标题行的关系：
 * - AdminLayout 目前为除 materialCenter 外的每页渲染 .page-heading
 *   标题行；迁移页接入 AdminPage 时 title 应先留空（沿用布局标题行），
 *   待后续线把标题行收归 AdminPage（或按页 opt-out）后再传 title。
 *   两处同时传标题会重复显示，本基座不做去重。
 *
 * 样式：全部规则 scoped 在 .admin-page 根 class 下（见 AdminPage.css），
 * 无全局裸选择器、无 !important；数值全部引用 styles/tokens.css。
 */
import type { ReactNode } from 'react';
import { Button, Empty, Spin } from '@douyinfe/semi-ui';
import { useI18n } from '../i18n';
import './AdminPage.css';

export type AdminPageVariant = 'list' | 'detail' | 'form' | 'workspace';
export type AdminPageWidth = 'standard' | 'wide' | 'fluid' | 'full';
export type AdminPageState = 'ready' | 'loading' | 'empty' | 'error' | 'denied';

export interface AdminPageProps {
  /** 页面类型：决定标题/页脚等区的默认形态（目前四型共用同一布局，语义先行）。 */
  variant?: AdminPageVariant;
  /**
   * 内容最大宽度：standard（960，表单/详情）/ wide（1280，列表宽表）/
   * fluid（不封顶，现行默认）/ full（不封顶，工作区）。
   * 默认 fluid：与现行 .page-inner max-width: none 一致，迁移页无视觉变化。
   */
  width?: AdminPageWidth;
  /** 标题（见文件头：AdminLayout 标题行收归前，迁移页先留空）。 */
  title?: ReactNode;
  /** 标题下说明文字。 */
  description?: ReactNode;
  /** 标题行右侧主操作区。 */
  actions?: ReactNode;
  /** detail 型返回导航（置于标题行上方）；list/form 一般不传。 */
  back?: ReactNode;
  /** 筛选区（FilterBar 或自定义筛选行）。 */
  filters?: ReactNode;
  /** 内容区；与 children 二选一，content 优先。 */
  content?: ReactNode;
  /** 内容区（children 写法）。 */
  children?: ReactNode;
  /** 分页区（PaginationBar 或自定义分页行）。 */
  pagination?: ReactNode;
  /** form 型底部固定操作栏（保存/取消等）；其它型一般不传。 */
  footer?: ReactNode;
  /**
   * 页面态：ready（渲染内容）/ loading / empty / error / denied。
   * 非 ready 时只渲染对应状态区，filters/pagination/footer 仍保留
   * （筛选与分页属于页面壳，不属于内容）。
   */
  state?: AdminPageState;
  /** empty 态标题（默认「暂无数据」）。 */
  emptyTitle?: ReactNode;
  /** empty 态说明。 */
  emptyDescription?: ReactNode;
  /** error 态标题（默认「加载失败」）。 */
  errorTitle?: ReactNode;
  /** error 态说明（默认透出 errorMessage）。 */
  errorDescription?: ReactNode;
  /** error 态的错误信息文本；未传 errorDescription 时展示此文本。 */
  errorMessage?: string;
  /** denied（无权限）态标题（默认「暂无权限」）。 */
  deniedTitle?: ReactNode;
  /** denied 态说明。 */
  deniedDescription?: ReactNode;
  /** error 态「重试」按钮回调；不传则不渲染重试按钮。 */
  onRetry?: () => void;
  /** 根节点附加 class（必须以 admin-page-- 前缀命名，不得裸挂全局类）。 */
  className?: string;
}

export default function AdminPage({
  variant = 'list',
  width = 'fluid',
  title,
  description,
  actions,
  back,
  filters,
  content,
  children,
  pagination,
  footer,
  state = 'ready',
  emptyTitle,
  emptyDescription,
  errorTitle,
  errorDescription,
  errorMessage,
  deniedTitle,
  deniedDescription,
  onRetry,
  className,
}: AdminPageProps) {
  const { t } = useI18n();
  const hasHeader = Boolean(back || title || description || actions);
  const body = content ?? children;

  return (
    <div
      className={[
        'admin-page',
        `admin-page--${variant}`,
        `admin-page--width-${width}`,
        className || '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {hasHeader && (
        <div className="admin-page__header">
          {back && <div className="admin-page__back">{back}</div>}
          {(title || description) && (
            <div className="admin-page__titles">
              {title && <h2 className="admin-page__title">{title}</h2>}
              {description && <p className="admin-page__description">{description}</p>}
            </div>
          )}
          {actions && <div className="admin-page__actions">{actions}</div>}
        </div>
      )}

      {filters && <div className="admin-page__filters">{filters}</div>}

      <div className="admin-page__content">
        {state === 'loading' ? (
          <div className="admin-page__state">
            <Spin />
          </div>
        ) : state === 'empty' ? (
          <div className="admin-page__state">
            <Empty
              title={emptyTitle ?? t('暂无数据')}
              description={emptyDescription}
            />
          </div>
        ) : state === 'error' ? (
          <div className="admin-page__state">
            <Empty
              title={errorTitle ?? t('加载失败')}
              description={errorDescription ?? (errorMessage || undefined)}
            />
            {onRetry && (
              <Button size="small" onClick={onRetry}>
                {t('重试')}
              </Button>
            )}
          </div>
        ) : state === 'denied' ? (
          <div className="admin-page__state">
            <Empty
              title={deniedTitle ?? t('暂无权限')}
              description={deniedDescription ?? t('您没有权限访问此页面，请联系平台管理员。')}
            />
          </div>
        ) : (
          body
        )}
      </div>

      {pagination && <div className="admin-page__pagination">{pagination}</div>}

      {footer && <div className="admin-page__footer">{footer}</div>}
    </div>
  );
}
