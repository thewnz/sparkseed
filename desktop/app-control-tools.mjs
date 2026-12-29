// Sparkseed App-Control Tools for Direct Agent Chat Mode.
// Grants full read visibility (with secrets strictly scrubbed) and
// user-confirmed write access to every Sparkseed setting & module.

const ALLOWED_APPEARANCE_KEYS = new Set(['mode', 'light', 'dark', 'accent', 'glass', 'typeface', 'fontSize', 'bold']);
const APPEARANCE_ENUMS = {
  mode: new Set(['system', 'light', 'paper', 'graphite', 'black']),
  light: new Set(['light', 'paper']),
  dark: new Set(['graphite', 'black']),
  accent: new Set(['iris', 'blue', 'jade', 'amber']),
  typeface: new Set(['studio', 'system', 'serif']),
};
const ALLOWED_BOOL_SETTINGS = new Set(['automaticResearch', 'researchNotifications']);
const ALLOWED_NAV_TARGETS = new Set(['new', 'inbox', 'library', 'papers', 'notes', 'tasks', 'studio', 'agent', 'settings', 'guide']);

const SECRET_KEY_RE = /^(?:key|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|token|secret|password|authorization|cookie|credential|bearer|x-api-key)$|(?:ApiKey|Key|Token|Secret|Password)$/i;
const NON_SECRET_KEY_RE = /^(?:hasKey|hasToken|keyboard|keybindings?|hotkeys?|publicKey|primaryKey|sortKey|groupKey|shortcutKey|cacheKey|workKey|sourceKey)$/i;

export function scrubSecrets(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(scrubSecrets);
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!NON_SECRET_KEY_RE.test(key) && SECRET_KEY_RE.test(key)) {
      out.hasKey = Boolean(out.hasKey || value);
      continue;
    }
    if (key === 'env' && value && typeof value === 'object' && !Array.isArray(value)) {
      out.envKeys = Object.keys(value);
      continue;
    }
    out[key] = scrubSecrets(value);
  }
  return out;
}

export function createAppControlTools(ctx) {
  return [
    {
      name: 'app_get_overview',
      description: '读取 Sparkseed 全局状态与各模块数量（灵感/文献/笔记/任务/技能/MCP）。',
      requiresApproval: false,
      parameters: { type: 'object', properties: {} },
      async execute() {
        return scrubSecrets(await ctx.getOverview());
      },
    },
    {
      name: 'app_get_appearance',
      description: '读取当前外观与排版设置（主题模式、配色、强调色、玻璃材质、字体、字号、字重、开场语）。',
      requiresApproval: false,
      parameters: { type: 'object', properties: {} },
      async execute() {
        return await ctx.getAppearance();
      },
    },
    {
      name: 'app_get_settings',
      description: '读取 Sparkseed 所有非涉密设置（默认 Agent、已接入服务摘要、自动化规则、快捷键等，绝不返回明文密钥）。',
      requiresApproval: false,
      parameters: { type: 'object', properties: {} },
      async execute() {
        return scrubSecrets(await ctx.getSettings());
      },
    },
    {
      name: 'app_list_skills',
      description: '列出所有已安装的科研与制图 SKILL.md 技能及启用状态。',
      requiresApproval: false,
      parameters: { type: 'object', properties: {} },
      async execute() {
        const list = await ctx.listSkills();
        return list.map(s => ({ id: s.id, name: s.name, scope: s.scope || 'research', enabled: Boolean(s.enabled), description: s.description || '' }));
      },
    },
    {
      name: 'app_list_mcp_servers',
      description: '列出所有已配置的本地 Stdio 与远程 StreamableHTTP MCP 服务及状态。',
      requiresApproval: false,
      parameters: { type: 'object', properties: {} },
      async execute() {
        return scrubSecrets(await ctx.listMcpServers());
      },
    },
    {
      name: 'app_update_appearance',
      description: '修改 Sparkseed 外观与排版设置（mode/light/dark/accent/glass/typeface/fontSize/bold）。需用户确认后生效。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['system', 'light', 'paper', 'graphite', 'black'] },
          light: { type: 'string', enum: ['light', 'paper'] },
          dark: { type: 'string', enum: ['graphite', 'black'] },
          accent: { type: 'string', enum: ['iris', 'blue', 'jade', 'amber'] },
          glass: { type: 'boolean' },
          typeface: { type: 'string', enum: ['studio', 'system', 'serif'] },
          fontSize: { type: 'number' },
          bold: { type: 'boolean' },
        },
      },
      async preview(args) {
        const current = await ctx.getAppearance();
        const patch = {};
        for (const [k, v] of Object.entries(args || {})) {
          if (!ALLOWED_APPEARANCE_KEYS.has(k)) continue;
          if (k === 'fontSize') {
            const num = Math.round(Number(v));
            if (Number.isFinite(num) && num >= 13 && num <= 18) patch.fontSize = num;
            continue;
          }
          if (k === 'glass' || k === 'bold') {
            if (typeof v === 'boolean') patch[k] = v;
            continue;
          }
          if (APPEARANCE_ENUMS[k] && !APPEARANCE_ENUMS[k].has(v)) continue;
          patch[k] = v;
        }
        return {
          summary: '修改外观与排版设置',
          before: Object.fromEntries(Object.keys(patch).map(k => [k, current?.[k]])),
          after: patch,
        };
      },
      async execute(args) {
        const patch = {};
        for (const [k, v] of Object.entries(args || {})) {
          if (!ALLOWED_APPEARANCE_KEYS.has(k)) continue;
          if (k === 'fontSize') {
            const num = Math.round(Number(v));
            if (Number.isFinite(num) && num >= 13 && num <= 18) patch.fontSize = num;
            continue;
          }
          if (k === 'glass' || k === 'bold') {
            if (typeof v === 'boolean') patch[k] = v;
            continue;
          }
          if (APPEARANCE_ENUMS[k] && !APPEARANCE_ENUMS[k].has(v)) continue;
          patch[k] = v;
        }
        if (!Object.keys(patch).length) throw new Error('未提供有效的外观字段。');
        const next = await ctx.updateAppearance(patch);
        return { ok: true, appearance: next };
      },
    },
    {
      name: 'app_set_default_agent',
      description: '切换 Sparkseed 默认使用的 Agent 引擎（需用户确认后生效）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: { provider: { type: 'string', description: '如 codex / claude / kimi / agy / openai / deepseek 或空字符串（纯本地）' } },
        required: ['provider'],
      },
      async preview(args) {
        const settings = await ctx.getSettings();
        return {
          summary: '切换默认 Agent 引擎',
          before: { provider: settings?.provider || '纯本地模式' },
          after: { provider: args?.provider || '纯本地模式' },
        };
      },
      async execute(args) {
        await ctx.setDefaultAgent(String(args?.provider ?? ''));
        return { ok: true, provider: args?.provider || '' };
      },
    },
    {
      name: 'app_update_automation',
      description: '修改后台自动化规则（mode: off/record/act, autoPlain, autoQuiz, autoTranslate）。需用户确认后生效。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['off', 'record', 'act'] },
          autoPlain: { type: 'boolean' },
          autoQuiz: { type: 'boolean' },
          autoTranslate: { type: 'boolean' },
        },
      },
      async preview(args) {
        const current = await ctx.getAutomation();
        const patch = {};
        if (['off', 'record', 'act'].includes(args?.mode)) patch.mode = args.mode;
        if (typeof args?.autoPlain === 'boolean') patch.autoPlain = args.autoPlain;
        if (typeof args?.autoQuiz === 'boolean') patch.autoQuiz = args.autoQuiz;
        if (typeof args?.autoTranslate === 'boolean') patch.autoTranslate = args.autoTranslate;
        return {
          summary: '修改后台自动化规则',
          before: { mode: current?.mode, autoPlain: current?.autoPlain, autoQuiz: current?.autoQuiz, autoTranslate: current?.autoTranslate },
          after: patch,
        };
      },
      async execute(args) {
        const patch = {};
        if (['off', 'record', 'act'].includes(args?.mode)) patch.mode = args.mode;
        if (typeof args?.autoPlain === 'boolean') patch.autoPlain = args.autoPlain;
        if (typeof args?.autoQuiz === 'boolean') patch.autoQuiz = args.autoQuiz;
        if (typeof args?.autoTranslate === 'boolean') patch.autoTranslate = args.autoTranslate;
        if (!Object.keys(patch).length) throw new Error('未提供有效的自动化规则字段。');
        const next = await ctx.updateAutomation(patch);
        return { ok: true, mode: next?.mode, autoPlain: next?.autoPlain, autoQuiz: next?.autoQuiz, autoTranslate: next?.autoTranslate };
      },
    },
    {
      name: 'app_toggle_skill',
      description: '启用或停用指定 SKILL.md 技能（需用户确认后生效）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          enabled: { type: 'boolean' },
        },
        required: ['id', 'enabled'],
      },
      async preview(args) {
        const list = await ctx.listSkills();
        const target = list.find(s => s.id === args?.id) || list.find(s => s.name === args?.id);
        if (!target) throw new Error('找不到技能：' + args?.id);
        return {
          summary: `${args?.enabled ? '启用' : '停用'}技能：${target.name}`,
          before: { enabled: Boolean(target.enabled) },
          after: { enabled: Boolean(args?.enabled) },
        };
      },
      async execute(args) {
        const list = await ctx.listSkills();
        const target = list.find(s => s.id === args?.id) || list.find(s => s.name === args?.id);
        if (!target) throw new Error('找不到技能：' + args?.id);
        await ctx.toggleSkill(target.id, Boolean(args?.enabled));
        return { ok: true, id: target.id, enabled: Boolean(args?.enabled) };
      },
    },
    {
      name: 'app_toggle_mcp_server',
      description: '启用或停用指定 MCP 服务（需用户确认后生效）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          enabled: { type: 'boolean' },
        },
        required: ['id', 'enabled'],
      },
      async preview(args) {
        const list = await ctx.listMcpServers();
        const target = list.find(s => s.id === args?.id) || list.find(s => s.name === args?.id);
        if (!target) throw new Error('找不到 MCP 服务：' + args?.id);
        return {
          summary: `${args?.enabled ? '启用' : '停用'} MCP 服务：${target.name}`,
          before: { enabled: Boolean(target.enabled) },
          after: { enabled: Boolean(args?.enabled) },
        };
      },
      async execute(args) {
        const list = await ctx.listMcpServers();
        const target = list.find(s => s.id === args?.id) || list.find(s => s.name === args?.id);
        if (!target) throw new Error('找不到 MCP 服务：' + args?.id);
        await ctx.toggleMcpServer(target.id, Boolean(args?.enabled));
        return { ok: true, id: target.id, enabled: Boolean(args?.enabled) };
      },
    },
    {
      name: 'app_set_flag',
      description: '修改布尔型全局开关（automaticResearch / researchNotifications）。需用户确认后生效。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          key: { type: 'string', enum: ['automaticResearch', 'researchNotifications'] },
          value: { type: 'boolean' },
        },
        required: ['key', 'value'],
      },
      async preview(args) {
        const settings = await ctx.getSettings();
        const key = String(args?.key ?? '');
        if (!ALLOWED_BOOL_SETTINGS.has(key)) throw new Error('不支持的开关字段：' + key);
        return {
          summary: `修改全局开关：${key}`,
          before: { [key]: settings?.[key] },
          after: { [key]: Boolean(args?.value) },
        };
      },
      async execute(args) {
        const key = String(args?.key ?? '');
        if (!ALLOWED_BOOL_SETTINGS.has(key)) throw new Error('不支持的开关字段：' + key);
        await ctx.setFlag(key, Boolean(args?.value));
        return { ok: true, [key]: Boolean(args?.value) };
      },
    },
    {
      name: 'app_navigate',
      description: '将 Sparkseed 主界面跳转到指定模块（如 library/papers/notes/tasks/studio/settings/guide）。需用户确认。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string', enum: [...ALLOWED_NAV_TARGETS] },
        },
        required: ['target'],
      },
      async preview(args) {
        return { summary: `切换界面到：${args?.target}`, before: null, after: { target: args?.target } };
      },
      async execute(args) {
        const target = String(args?.target ?? '');
        if (!ALLOWED_NAV_TARGETS.has(target)) throw new Error('未知界面：' + target);
        await ctx.navigate(target);
        return { ok: true, target };
      },
    },
  ];
}
