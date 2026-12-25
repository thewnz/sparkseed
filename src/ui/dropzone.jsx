import { useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { Icon } from '../icons.jsx';

function extractFilePath(file) {
  try {
    return window.recorder?.getFilePath?.(file) || file?.path || '';
  } catch {
    return file?.path || '';
  }
}

export function useSparkDropzone({
  accept,
  onFiles,
  onReject,
  noClick = false,
  disabled = false,
} = {}) {
  const handleDrop = useCallback(
    (acceptedFiles, fileRejections) => {
      if (acceptedFiles?.length) {
        const paths = acceptedFiles.map(extractFilePath).filter(Boolean);
        onFiles?.(acceptedFiles, paths);
      }
      if (fileRejections?.length) {
        onReject?.(fileRejections);
      }
    },
    [onFiles, onReject],
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    accept,
    onDrop: handleDrop,
    noClick,
    noKeyboard: noClick,
    disabled,
  });

  return { getRootProps, getInputProps, isDragActive, open };
}

export function SparkDropzone({
  accept,
  onFiles,
  onReject,
  label = '拖入文件或点击选择',
  hint = '',
  className = '',
  children,
}) {
  const { getRootProps, getInputProps, isDragActive } = useSparkDropzone({
    accept,
    onFiles,
    onReject,
    noClick: false,
  });

  const rootClassName = ['ss-dropzone', isDragActive && 'is-active', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      {...getRootProps({ className: rootClassName })}
      data-active={isDragActive || undefined}
    >
      <input {...getInputProps()} />
      {children || (
        <div className="ss-dropzone-inner">
          <Icon name="import" />
          {label && <strong>{label}</strong>}
          {hint && <span className="muted">{hint}</span>}
        </div>
      )}
    </div>
  );
}
