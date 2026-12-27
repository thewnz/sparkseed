import { Toaster, toast } from 'sonner';

export function SparkToaster({ palette = 'light' }) {
  const theme = palette === 'graphite' || palette === 'black' ? 'dark' : 'light';
  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      richColors
      closeButton
      duration={3200}
    />
  );
}

export const notify = {
  success(msg, opts) {
    return toast.success(msg, opts);
  },
  error(msg, opts) {
    return toast.error(msg, opts);
  },
  info(msg, opts) {
    return toast.info(msg, opts);
  },
  promise(promise, msgs) {
    return toast.promise(promise, msgs);
  },
  copied(label = '已复制到剪贴板') {
    return toast.success(label, { duration: 2000 });
  },
};
