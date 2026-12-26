import { useI18n } from '../i18n';

interface LoadingSkeletonProps {
  layout?: 'table' | 'orders' | 'metrics' | 'tasks';
  rows?: number;
}

export default function LoadingSkeleton({ layout = 'table', rows = 5 }: LoadingSkeletonProps) {
  const { t } = useI18n();
  return (
    <div className="admin-skeleton" data-layout={layout} role="status" aria-label={t('加载中…')}>
      {Array.from({ length: rows }, (_, i) => (
        <div className="admin-skeleton-row" key={i} aria-hidden="true">
          <i /><i /><i />{layout !== 'metrics' && layout !== 'tasks' && <i />}
        </div>
      ))}
    </div>
  );
}
