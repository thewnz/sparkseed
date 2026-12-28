const IPC_ERROR_PREFIX = /^Error invoking remote method '[^']+': Error: /;

export const errorText = error => String(error?.message || error || '').replace(IPC_ERROR_PREFIX, '');

export const zhCompare = new Intl.Collator('zh-CN').compare;
