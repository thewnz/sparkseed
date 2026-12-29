export const AUTOMATION_MODES = [
  { id: 'off', label: '关闭', icon: 'pause', hint: '不自动处理论文' },
  { id: 'record', label: '先问我', icon: 'checkSquare', hint: '列出要做的事，由你确认后再开始' },
  { id: 'act', label: '自动完成', icon: 'bolt', hint: '导入论文后直接在后台完成' },
];

export const AUTOMATION_RULES = [
  { key: 'autoPlain', kind: 'paper-plain', label: '论文摘要', icon: 'document', hint: '用通俗的话概括新论文的要点' },
  { key: 'autoQuiz', kind: 'paper-quiz', label: '复习自测', icon: 'guide', hint: '根据论文内容出几道复习题' },
  { key: 'autoTranslate', kind: 'paper-translate', label: '后台全文翻译', icon: 'papers', hint: '导入新论文后自动在后台翻译全文并入库问答' },
];

const STATUS = { queued: '排队中', running: '进行中', waiting: '等你确认', failed: '没有完成', ended: '已结束' };

export function jobStatusLabel(job) {
  if (job?.status === 'ended') {
    if (job.result?.ok) return '已完成';
    if (job.result?.dismissed || job.stage === '已忽略') return '已忽略';
  }
  return STATUS[job?.status] || '处理中';
}

export function jobKind(job) {
  return AUTOMATION_RULES.find(rule => rule.kind === job?.kind) || { label: '自动任务', icon: 'tasks' };
}

export function jobGroup(job) {
  if (job?.status === 'waiting' || job?.status === 'failed') return 'attention';
  if (job?.status === 'queued' || job?.status === 'running') return 'active';
  return 'done';
}

export function groupJobs(jobs = []) {
  const groups = { attention: [], active: [], done: [] };
  for (const job of Array.isArray(jobs) ? jobs : []) groups[jobGroup(job)].push(job);
  return groups;
}

export function jobDetail(job) {
  const parts = [jobKind(job).label];
  if (job?.mandate?.strength === 'explicit') parts.push('手动发起');
  if (Number(job?.attempts) > 1) parts.push(`第 ${job.attempts} 次尝试`);
  const stage = String(job?.stage || '');
  if (stage && /[\u4e00-\u9fff]/.test(stage) && !['待确认', '失败', '已完成', '已忽略', '正在执行'].includes(stage)) parts.push(stage);
  return parts.join(' · ');
}

export function jobNotice(notice, data) {
  if (!notice) return '';
  const off = (Array.isArray(notice.rules) ? notice.rules : [])
    .filter(rule => rule.enabled === false)
    .map(rule => AUTOMATION_RULES.find(item => item.kind === rule.id))
    .filter(rule => rule && !(data && data[rule.key]))
    .map(rule => rule.label);
  if (off.length) return `你已关闭「${off.join('、')}」，这项任务不会自动开始。`;
  if (notice.proactive && data?.mode !== 'act') return '自动完成已关闭，这项任务需要你确认。';
  return data ? '' : '设置有变化，请确认是否继续。';
}
export function jobError(error) {
  const text = String(error || '').trim();
  if (!text) return '';
  if (/Agent/.test(text)) return '还没有接入 AI 模型，请先在「Agent 接入」里完成设置。';
  if (/[\u4e00-\u9fff]/.test(text) && text.length <= 120) return text;
  return '这次没有完成，可能是网络或 AI 模型暂时不可用。可以重试一次。';
}

export function automationSummary(data) {
  const rules = AUTOMATION_RULES.filter(rule => data?.[rule.key]).map(rule => rule.label);
  if (data?.mode === 'off') return '自动化已关闭，导入论文时不会自动处理。';
  if (!rules.length) return '还没有选择要自动准备的内容。';
  const what = rules.join('和');
  return data.mode === 'act' ? `导入新论文后，会自动准备${what}。` : `导入新论文后，会先列出${what}任务，等你确认。`;
}
