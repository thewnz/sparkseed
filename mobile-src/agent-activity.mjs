/** Research-friendly labels and summaries for Agent tool calls (desktop + mobile). */

const CATALOG = {
  list_dir: { label: '浏览文件夹', icon: 'repository', group: 'workspace' },
  read_file: { label: '读取文件', icon: 'document', group: 'workspace' },
  write_file: { label: '写入文件', icon: 'document', group: 'workspace' },
  edit_file: { label: '修改文件', icon: 'document', group: 'workspace' },
  run_command: { label: '运行本地指令', icon: 'terminal', group: 'workspace' },
  glob_files: { label: '查找文件', icon: 'search', group: 'workspace' },
  grep_text: { label: '搜索文件内容', icon: 'search', group: 'workspace' },
  plan_tasks: { label: '更新任务计划', icon: 'tasks', group: 'workspace' },
  web_fetch: { label: '读取网页', icon: 'web', group: 'web' },
  desktop_screen_info: { label: '查看屏幕信息', icon: 'system', group: 'desktop' },
  desktop_list_windows: { label: '查看打开的窗口', icon: 'system', group: 'desktop' },
  desktop_screenshot: { label: '截取屏幕画面', icon: 'eye', group: 'desktop' },
  desktop_focus_window: { label: '切换到指定窗口', icon: 'system', group: 'desktop' },
  desktop_click: { label: '点击屏幕位置', icon: 'system', group: 'desktop' },
  desktop_scroll: { label: '滚动页面', icon: 'system', group: 'desktop' },
  desktop_type: { label: '输入文字', icon: 'keyboard', group: 'desktop' },
  desktop_hotkey: { label: '发送快捷键', icon: 'keyboard', group: 'desktop' },
  desktop_open_url: { label: '打开网页链接', icon: 'web', group: 'desktop' },
  app_get_overview: { label: '查看工作区概况', icon: 'agent', group: 'app' },
  app_get_appearance: { label: '读取外观设置', icon: 'appearance', group: 'app' },
  app_get_settings: { label: '读取偏好设置', icon: 'preferences', group: 'app' },
  app_list_skills: { label: '列出已安装技能', icon: 'skill', group: 'app' },
  app_list_mcp_servers: { label: '列出扩展服务', icon: 'connection', group: 'app' },
  app_update_appearance: { label: '修改外观设置', icon: 'appearance', group: 'app' },
  app_set_default_agent: { label: '切换默认助手', icon: 'agent', group: 'app' },
  app_update_automation: { label: '修改自动化规则', icon: 'bolt', group: 'app' },
  app_toggle_skill: { label: '启用或停用技能', icon: 'skill', group: 'app' },
  app_toggle_mcp_server: { label: '启用或停用扩展', icon: 'connection', group: 'app' },
  app_set_flag: { label: '修改功能开关', icon: 'sliders', group: 'app' },
  app_navigate: { label: '切换主界面', icon: 'chevronRight', group: 'app' },
  mcp_list_servers: { label: '查看扩展服务', icon: 'connection', group: 'extension' },
  mcp_list_tools: { label: '查看扩展能力', icon: 'layers', group: 'extension' },
  mcp_call_tool: { label: '调用扩展能力', icon: 'connection', group: 'extension' },
};

const ARG_LABELS = {
  path: '路径', query: '关键词', content: '内容', command: '指令', url: '链接', title: '窗口标题',
  text: '文本', target: '查找内容', replacement: '替换为', server: '扩展服务', tool: '能力名称',
  arguments: '参数', provider: '助手引擎', enabled: '启用', id: '项目', mode: '模式', combo: '快捷键',
  x: '横坐标', y: '纵坐标', button: '鼠标按键', delta: '滚动量', tasks: '任务列表', caseSensitive: '区分大小写',
  key: '设置项', value: '新值', autoPlain: '自动整理', autoQuiz: '自动测验', autoTranslate: '后台全文翻译',
};

const STATUS = {
  ok: { label: '已完成', tone: 'ok' },
  rejected: { label: '已取消', tone: 'warn' },
  denied: { label: '已拦截', tone: 'warn' },
  error: { label: '未完成', tone: 'error' },
  running: { label: '进行中', tone: 'info' },
};

export function getActivityMeta(name) {
  const key = String(name || '').trim();
  if (CATALOG[key]) return { name: key, ...CATALOG[key] };
  if (key.startsWith('mcp_')) return { name: key, label: '扩展服务操作', icon: 'connection', group: 'extension' };
  return { name: key, label: humanizeLooseName(key), icon: 'bolt', group: 'other' };
}

export function getActivityStatus(status) {
  return STATUS[status] || STATUS.running;
}

export function formatActivityDuration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '';
  if (ms < 1000) return '不到 1 秒';
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)} 秒`;
  return `${Math.round(ms / 1000)} 秒`;
}

export function humanizeLooseName(raw) {
  const text = String(raw || '').trim();
  if (!text) return '操作';
  if (/[\u4e00-\u9fff]/.test(text)) return text.slice(0, 48);
  return text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48) || '操作';
}

export function humanizeExtensionTool(name, description) {
  const desc = String(description || '').trim();
  if (desc && /[\u4e00-\u9fff]/.test(desc)) return desc.split(/[。.!?\n]/)[0].slice(0, 56);
  return humanizeLooseName(name);
}

export function friendlyActivityError(raw) {
  const text = String(raw || '').trim();
  if (!text) return '这次操作未能完成，请稍后重试。';
  if (/PIN|配对码/.test(text)) return text;
  if (/timeout|超时|ETIMEDOUT|AbortError/i.test(text)) return '连接超时，请确认设备在同一网络且电脑端同步服务已开启。';
  if (/401|403|denied|拒绝|拦截/i.test(text)) return '操作被拒绝或未获授权。';
  if (/ENOENT|not found|找不到|未找到/i.test(text)) return '找不到指定的文件、窗口或服务。';
  if (/EADDR|ECONN|connect|连接/i.test(text)) return '暂时无法连接所需服务，请检查网络或扩展是否已启用。';
  if (text.length > 160) return `${text.slice(0, 158)}…`;
  return text;
}

function isEmpty(value) {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return !value.trim();
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return !Object.keys(value).length;
  return false;
}

function basename(path) {
  const parts = String(path || '').split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : String(path || '').trim();
}

function hostLabel(url) {
  try { return new URL(String(url)).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function clip(text, max = 220) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function flattenArgs(args) {
  return args && typeof args === 'object' && !Array.isArray(args) ? args : {};
}

export function summarizeActivityArgs(name, args) {
  const a = flattenArgs(args);
  const rows = [];
  const push = (label, value) => {
    if (isEmpty(value)) return;
    rows.push({ label, value: clip(value, 260) });
  };
  if (name === 'mcp_call_tool') {
    push('扩展服务', a.server);
    push('能力', humanizeLooseName(a.tool));
    if (a.arguments && typeof a.arguments === 'object') {
      for (const [k, v] of Object.entries(a.arguments).slice(0, 6)) {
        push(ARG_LABELS[k] || humanizeLooseName(k), typeof v === 'string' ? v : clip(JSON.stringify(v), 120));
      }
    }
    return rows;
  }
  for (const [key, value] of Object.entries(a)) {
    const label = ARG_LABELS[key] || humanizeLooseName(key);
    if (key === 'path') push(label, basename(value));
    else if (key === 'url') push(label, hostLabel(value) ? `${hostLabel(value)} 上的页面` : clip(value, 120));
    else if (key === 'command') push(label, clip(value, 160));
    else if (key === 'content' || key === 'text' || key === 'target' || key === 'replacement') push(label, clip(value, 200));
    else if (typeof value === 'boolean') push(label, value ? '是' : '否');
    else if (typeof value === 'number') push(label, String(value));
    else if (typeof value === 'string') push(label, clip(value, 200));
    else if (Array.isArray(value)) push(label, `${value.length} 项`);
    else if (value && typeof value === 'object') push(label, `${Object.keys(value).length} 个字段`);
  }
  return rows;
}

function listFromArray(items, max = 8) {
  const out = [];
  for (const item of items.slice(0, max)) {
    if (typeof item === 'string') out.push(clip(item, 160));
    else if (item && typeof item === 'object') {
      const label = item.title || item.name || item.label || item.file || item.id;
      if (label) out.push(clip(label, 160));
      else if (item.text) out.push(clip(item.text, 160));
    }
  }
  return out;
}

function screenshotHeadline(result) {
  if (!result || typeof result !== 'object') return '';
  const w = result.width; const h = result.height;
  if (typeof w === 'number' && typeof h === 'number') return `已截取屏幕画面（${w} × ${h}）`;
  return '已截取屏幕画面';
}

export function summarizeActivityResult(name, result, status = 'ok') {
  if (status === 'error') {
    const message = typeof result === 'string' ? result : result?.error || result?.message;
    return { headline: friendlyActivityError(message), sections: [] };
  }
  if (status === 'rejected' || status === 'denied') {
    return { headline: '你已取消这次操作', sections: [] };
  }
  if (name === 'desktop_screenshot' && result && typeof result === 'object' && result.dataUrl) {
    return { headline: screenshotHeadline(result), sections: [], screenshot: result };
  }
  if (typeof result === 'string') {
    return { headline: clip(result, 240) || '已完成', sections: [] };
  }
  if (Array.isArray(result)) {
    if (name === 'mcp_list_servers') {
      const names = result.map(r => r?.name).filter(Boolean);
      return {
        headline: names.length ? `已连接 ${names.length} 个扩展服务` : '当前没有启用的扩展服务',
        sections: names.length ? [{ type: 'list', title: '服务名称', items: names }] : [],
      };
    }
    if (name === 'mcp_list_tools') {
      const items = result.map(t => humanizeExtensionTool(t?.name, t?.description));
      return {
        headline: items.length ? `共 ${items.length} 项扩展能力` : '该扩展暂无可用能力',
        sections: items.length ? [{ type: 'list', title: '能力', items }] : [],
      };
    }
    if (name === 'glob_files') {
      return {
        headline: result.length ? `找到 ${result.length} 个相关文件` : '未找到匹配文件',
        sections: result.length ? [{ type: 'list', title: '文件', items: listFromArray(result, 10) }] : [],
      };
    }
    if (name === 'grep_text') {
      const lines = result.map(hit => hit?.file ? `${basename(hit.file)} 第 ${hit.line} 行：${clip(hit.text, 120)}` : clip(hit?.text, 140)).filter(Boolean);
      return {
        headline: lines.length ? `找到 ${lines.length} 处匹配` : '未找到匹配内容',
        sections: lines.length ? [{ type: 'list', title: '摘要', items: lines.slice(0, 8) }] : [],
      };
    }
    if (name === 'list_dir') {
      const dirs = result.filter(e => e?.type === 'dir').length;
      const files = result.filter(e => e?.type !== 'dir').length;
      return {
        headline: `文件夹内有 ${dirs} 个目录、${files} 个文件`,
        sections: [{ type: 'list', title: '条目', items: listFromArray(result.map(e => e?.name), 10) }],
      };
    }
    const items = listFromArray(result);
    return {
      headline: items.length ? `共 ${result.length} 项结果` : '已完成',
      sections: items.length ? [{ type: 'list', items }] : [],
    };
  }
  if (result && typeof result === 'object') {
    if (Array.isArray(result.__plan)) {
      const titles = result.__plan.map(t => t?.title).filter(Boolean);
      return {
        headline: titles.length ? `更新了 ${titles.length} 项任务计划` : '已更新任务计划',
        sections: titles.length ? [{ type: 'list', title: '任务', items: titles.slice(0, 8) }] : [],
      };
    }
    if (result.ok === true && Object.keys(result).length <= 4) {
      return { headline: '设置已更新', sections: [] };
    }
    const rows = Object.entries(result).slice(0, 8)
      .map(([k, v]) => ({ label: ARG_LABELS[k] || humanizeLooseName(k), value: typeof v === 'string' ? clip(v, 160) : clip(JSON.stringify(v), 120) }))
      .filter(r => !isEmpty(r.value));
    return { headline: rows.length ? '已取得结果' : '已完成', sections: rows.length ? [{ type: 'kv', rows }] : [] };
  }
  return { headline: '已完成', sections: [] };
}

export function summarizeApprovalPreview(name, preview) {
  const meta = getActivityMeta(name);
  const summary = {
    title: preview?.summary || meta.label,
    before: [],
    after: [],
    truncated: false,
  };
  const pushRow = (bucket, label, raw, limit) => {
    const full = typeof raw === 'string' ? raw : JSON.stringify(raw);
    const value = clip(full, limit);
    const isTruncated = value !== full;
    if (isTruncated) summary.truncated = true;
    bucket.push({ label, value, full, truncated: isTruncated });
  };
  const ingest = (bucket, value) => {
    if (value === null || value === undefined) return;
    if (typeof value === 'string') {
      if (value.trim()) pushRow(bucket, '内容', value, 260);
      return;
    }
    if (typeof value === 'object' && !Array.isArray(value)) {
      const entries = Object.entries(value).filter(([, v]) => !isEmpty(v));
      if (entries.length > 8) summary.truncated = true;
      for (const [k, v] of entries) {
        pushRow(bucket, ARG_LABELS[k] || humanizeLooseName(k), v, 200);
      }
      return;
    }
    pushRow(bucket, '内容', value, 260);
  };
  ingest(summary.before, preview?.before);
  ingest(summary.after, preview?.after);
  return summary;
}