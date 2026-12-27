const commands = [
  ['new', '新建会话', 'discussion'],
  ['plan', '查看任务计划', 'layers', 'overview'],
  ['trace', '查看执行轨迹', 'agent', 'trace'],
  ['tools', '管理插件与技能', 'spark', 'tools'],
  ['env', '查看工作环境', 'terminal', 'env'],
  ['folder', '选择工作目录', 'plus'],
];

export function matchingCommands(text) {
  if (!/^\/[a-zA-Z\u4e00-\u9fff]*$/.test(text)) return [];
  const query = text.slice(1).toLowerCase();
  return commands.filter(([id, label]) => id.startsWith(query) || label.includes(query));
}

export function selectedSession(list, preferred) {
  return list.find(session => session.id === preferred)?.id || list[0]?.id || '';
}
