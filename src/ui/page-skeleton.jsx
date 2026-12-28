/** Layout-shaped placeholder that stays invisible for short waits. */
export function PageSkeleton({ variant = 'list', label = '正在准备内容', rows = 4 }) {
  return <div className="page-skeleton" data-variant={variant} data-page-placeholder="" role="status" aria-busy="true">
    <span className="visually-hidden">{label}</span>
    {variant === 'page' && <span className="page-skeleton-bar page-skeleton-head" aria-hidden="true" />}
    {variant === 'editor'
      ? <div className="page-skeleton-editor" aria-hidden="true">
          <span className="page-skeleton-bar page-skeleton-title" />
          {Array.from({ length: rows }, (_, i) => <span key={i} className="page-skeleton-bar page-skeleton-line" />)}
        </div>
      : Array.from({ length: rows }, (_, i) => <span key={i} className="page-skeleton-row" aria-hidden="true" />)}
  </div>;
}
