import { useEffect, useState } from 'react';
import { Icon } from '../icons.jsx';
import { errorText } from '../ui-utils.mjs';
import { useCachedState } from '../page-cache.mjs';
import { SettingsGroup, SettingsToggle } from './settings-kit.jsx';
import { notify } from './toast.jsx';

const SUMMARY = '只统计启动、记录、导入和翻译文献等功能的使用次数，以及系统类型和软件版本。不包含任何内容，也不与账户关联。';

function useUsageStats() {
  const api = window.recorder;
  const [st, setSt] = useCachedState('usage-stats', null);
  useEffect(() => {
    let live = true;
    if (!api?.usageStatsCall) return undefined;
    const apply = next => { if (live && next) setSt(next); };
    void api.usageStatsCall('status').then(apply).catch(() => {});
    const off = api.onUsageStatsChanged?.(apply);
    return () => { live = false; off?.(); };
  }, []);
  const call = async (action, payload) => {
    const next = await api.usageStatsCall(action, payload);
    if (next) setSt(next);
    return next;
  };
  return [st, call];
}

export function UsageStatsSettings() {
  const [st, call] = useUsageStats();
  const [busy, setBusy] = useState(false);
  if (!st) return null;
  async function toggle(checked) {
    setBusy(true);
    try {
      await call('setEnabled', checked);
      notify.success(checked ? '已开启匿名使用统计' : '已关闭匿名使用统计');
    } catch (err) { notify.error(errorText(err)); }
    finally { setBusy(false); }
  }
  return (
    <SettingsGroup title="使用统计" description="帮助我们了解哪些功能常用，并据此改进 Sparkseed。">
      <SettingsToggle title="匿名使用统计" description={SUMMARY} checked={st.enabled} disabled={busy} onChange={checked => void toggle(checked)} />
    </SettingsGroup>
  );
}

export function UsageStatsNotice({ ready = true }) {
  const [st, call] = useUsageStats();
  const [visible, setVisible] = useState(false);
  const pending = Boolean(st && st.enabled && !st.noticed);

  useEffect(() => {
    if (!ready || !pending) { setVisible(false); return undefined; }
    // Wait until other prompts have cleared so the notices never overlap.
    const timer = setInterval(() => {
      const blocked = document.querySelector('dialog[open], .star-prompt-dialog, [aria-modal="true"], .update-push-banner:not(.usage-stats-notice)');
      setVisible(!blocked);
    }, 1500);
    return () => clearInterval(timer);
  }, [ready, pending]);

  useEffect(() => {
    if (visible) void window.recorder.usageStatsCall('shown').catch(() => {});
  }, [visible]);

  if (!pending || !visible) return null;
  const finish = (action, payload) => {
    setVisible(false);
    call(action, payload).catch(err => notify.error(errorText(err)));
  };
  return (
    <aside className="update-push-banner usage-stats-notice" data-level="normal" role="status" aria-live="polite">
      <div className="update-push-head">
        <span className="update-push-title"><Icon name="chart" /><strong>匿名使用统计</strong></span>
      </div>
      <p className="update-push-notes" style={{ WebkitLineClamp: 'unset' }}>{SUMMARY}</p>
      <p className="update-push-hint">之后可以在「偏好设置 → 通用与数据」中更改。</p>
      <div className="inline-actions update-push-actions">
        <button type="button" className="quiet" onClick={() => finish('setEnabled', false)}>关闭统计</button>
        <button type="button" className="primary" onClick={() => finish('acknowledge')}>知道了</button>
      </div>
    </aside>
  );
}
