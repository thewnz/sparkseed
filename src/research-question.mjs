export const questionPrompt = '需要先选定查证问题。';

const focusText = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 300) : '';

export function confirmResearchQuestion(progress, question) {
  const focus = focusText(question);
  const next = { ...(progress || {}), attention: null };
  const result = { ...(next.result || {}) };
  const cards = Array.isArray(result.cards) ? result.cards : [];
  const assessment = typeof result.assessment === 'string' ? result.assessment : '';
  if (focus && !cards.length && (!assessment || assessment === questionPrompt || assessment.startsWith('已选定查证问题：'))) {
    result.assessment = '已选定查证问题：「' + focus + '」。深查任务会继续检索和核对证据。';
  }
  next.result = result;
  return next;
}
