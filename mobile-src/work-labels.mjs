export const workRuleLabels = {
  'paper-plain': '新论文摘要',
  'paper-quiz': '新论文自测',
  'paper-translate': '后台全文翻译',
  'initial-research': '新记录文献初查',
  'synthesis': '讨论整理',
  'deep-research': '文献深查',
};

export const workRuleLabel = id => workRuleLabels[id] || id;

export function mandateLabel(mandate) {
  if (!mandate) return '本地记录';
  if (mandate.strength === 'explicit') return '手动';
  const first = Array.isArray(mandate.rules) ? mandate.rules[0] : '';
  return first ? '规则 · ' + workRuleLabel(first) : '自动规则';
}

export function policyNoticeText(notice) {
  if (!notice) return '';
  const rules = Array.isArray(notice.rules) ? notice.rules.filter(rule => rule.enabled === false).map(rule => workRuleLabel(rule.id)) : [];
  if (rules.length) return '规则已更新 · ' + rules.join('、');
  if (notice.proactive) return '自动执行已关闭';
  return '策略已更新';
}
