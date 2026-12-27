import NumberFlow from '@number-flow/react';

export function MetricNumber({ value, suffix = '', prefix = '', className = '' }) {
  const numeric = Number(value);
  const combinedClass = ['ss-metric-num', className].filter(Boolean).join(' ');

  if (!Number.isFinite(numeric) || typeof customElements === 'undefined') {
    return (
      <span className={combinedClass}>
        {prefix}
        {Number.isFinite(numeric) ? numeric : (value ?? 0)}
        {suffix}
      </span>
    );
  }

  return (
    <NumberFlow
      value={numeric}
      suffix={suffix || undefined}
      prefix={prefix || undefined}
      className={combinedClass}
    />
  );
}
