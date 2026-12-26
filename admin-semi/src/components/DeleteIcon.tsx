import Icon from '@douyinfe/semi-icons';
import './delete-icon.css';

const trash = (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
    <path d="M3.5 6.5h17M9 6.5V4.6A1.6 1.6 0 0 1 10.6 3h2.8A1.6 1.6 0 0 1 15 4.6v1.9" />
    <path d="M5.5 6.5l.86 12.6A2 2 0 0 0 8.36 21h7.28a2 2 0 0 0 2-1.9l.86-12.6M10 10.5v6.4m4-6.4v6.4" />
  </svg>
);

/** 后台删除操作共用图标。无文字按钮在按钮本身提供 aria-label。 */
export default function DeleteIcon() {
  return <Icon svg={trash} className="admin-delete-icon" aria-hidden="true" />;
}
