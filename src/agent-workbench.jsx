import { matchingCommands, selectedSession } from './ui/agent-commands.mjs';
import { useStickToBottom } from 'use-stick-to-bottom';
import { useReducedMotion } from 'motion/react';
import { OrbitPrint } from './ui/orbit-print.jsx';
import { AnimatedShinyText } from './ui/animated-shiny-text.jsx';
import { FigureZoom } from './ui/figure-zoom.jsx';
import { MotionSwitch } from './ui/motion-switch.jsx';
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { FloatingPopover } from './ui/floating.jsx';
import { notify } from './ui/toast.jsx';
import { safeGet, safeSet } from './safe-storage.mjs';
import { isMobileRuntime } from './platform.mjs';
import {
  ContextTokenMeter,
  ModelPickerPill,
  ReasoningEffortPill,
  contextLimitFor,
  estimateTokens,
  formatCompactTokens,
  resolveDisplayModel,
} from './ui/composer-controls.jsx';
import './agent-workbench.css';

const api = window.recorder;

const CHAT_STARTERS = [
  '查看当前外观设置、默认 Agent 和各模块数量',
  '帮我切换到纸张（paper）主题并开启玻璃质感',
  '列出已安装的 SKILL.md 技能与 MCP 服务状态',
];

const WORK_STARTERS = [
  '列出当前工作目录的文件结构并给出任务计划',
  '检查已启用的 MCP 服务并查看工具清单',
  '截取桌面画面并分析当前打开的窗口',
];

const CHAT_FOLLOWUPS = [
  '用三句话概括刚才的结论，并标出还没确认的地方',
  '把这次回答整理成可以写进研究笔记的要点',
];

const WORK_FOLLOWUPS = [
  '把刚才的结果整理成下一步可执行清单',
  '指出这次操作里还没有验证的风险',
];

const CAPABILITY_CHIPS = [
  '文件与代码',
  '关键词检索',
  '终端命令',
  '网页读取',
  '双传输 MCP',
  'SKILL.md',
  '电脑操控',
  '任务规划',
];

const MCP_TEMPLATES = [
  {
    id: 'filesystem',
    label: 'Filesystem',
    transport: 'stdio',
    name: 'filesystem',
    command: 'npx',
    args: '-y @modelcontextprotocol/server-filesystem .',
    env: '',
    url: '',
  },
  {
    id: 'fetch',
    label: 'Fetch',
    transport: 'stdio',
    name: 'fetch',
    command: 'uvx',
    args: 'mcp-server-fetch',
    env: '',
    url: '',
  },
  {
    id: 'http',
    label: '远程 HTTP',
    transport: 'http',
    name: 'remote-mcp',
    command: '',
    args: '',
    env: '',
    url: 'https://mcp.example.com/mcp',
  },
];

function formatValue(val) {
  if (val === null || val === undefined) return '（无）';
  if (typeof val === 'string') return val;
  try { return JSON.stringify(val, null, 2); } catch { return String(val); }
}

function statusMeta(status) {
  if (status === 'ok') return { label: '完成', tone: 'ok' };
  if (status === 'rejected') return { label: '已拒绝', tone: 'warn' };
  if (status === 'denied') return { label: '已拦截', tone: 'warn' };
  if (status === 'error') return { label: '失败', tone: 'error' };
  return { label: '执行中', tone: 'info' };
}

const sessionTimeFormat = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function formatTime(iso) {
  if (!iso) return '';
  try {
    return sessionTimeFormat.format(new Date(iso));
  } catch {
    return '';
  }
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 7 * 86_400) return `${Math.floor(diffSec / 86_400)} 天前`;
  return formatTime(iso);
}

function loadMsgFeedback() {
  try {
    const raw = safeGet('sparkseed:awb-feedback');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Safe, dependency-free inline Markdown renderer (no dangerouslySetInnerHTML). */
function renderInline(text, keyPrefix = 'i') {
  const parts = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let last = 0;
  let match;
  let idx = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const token = match[0];
    if (token.startsWith('`')) {
      parts.push(<code key={`${keyPrefix}-${idx++}`} className="awb-md-code">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**')) {
      parts.push(<strong key={`${keyPrefix}-${idx++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*')) {
      parts.push(<em key={`${keyPrefix}-${idx++}`}>{token.slice(1, -1)}</em>);
    }
    last = pattern.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const CodeBlock = memo(function CodeBlock({ lang, code }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!lang || code.length > 24000) return;
    let active = true;
    const timer = setTimeout(() => {
      import('./ui/code-tokens.mjs').then(m => m.tokenize(code, lang))
        .then(lines => { if (active && lines) setResult({ code, lang, lines }); })
        .catch(() => { /* Plain text stays visible if a grammar fails. */ });
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [code, lang]);
  const lines = result?.code === code && result.lang === lang ? result.lines : null;
  const [copied, setCopied] = useState('');
  const timerRef = useRef(null);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  async function handleCopy() {
    clearTimeout(timerRef.current);
    try {
      await navigator.clipboard.writeText(code);
      setCopied('ok');
      timerRef.current = setTimeout(() => setCopied(''), 1400);
    } catch {
      setCopied('fail');
      timerRef.current = setTimeout(() => setCopied(''), 1800);
    }
  }
  return (
    <div className="awb-md-pre-wrap">
      <div className="awb-md-code-head">
        <span className="awb-md-lang">{lang || 'code'}</span>
        <button type="button" className="quiet awb-md-copy" onClick={handleCopy}>
          <Icon name={copied === 'ok' ? 'check' : 'copy'} />
          <span>{copied === 'ok' ? '已复制' : copied === 'fail' ? '复制失败' : '复制'}</span>
        </button>
      </div>
      <pre className="awb-md-pre"><code>{lines ? lines.map((line, i) =>
        <Fragment key={i}>{i > 0 && '\n'}{line.map((token, j) =>
          <span key={j} style={{ color: token.color }}>{token.content}</span>)}</Fragment>) : code}</code></pre>
    </div>
  );
});

const MarkdownText = memo(function MarkdownText({ text = '' }) {
  const source = String(text ?? '');
  if (!source) return null;
  const segments = source.split(/(```[\s\S]*?```)/g);
  return (
    <div className="awb-md">
      {segments.map((seg, segIdx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3);
          const nl = inner.indexOf('\n');
          const lang = nl >= 0 ? inner.slice(0, nl).trim() : '';
          const code = (nl >= 0 ? inner.slice(nl + 1) : inner).replace(/\n$/, '');
          return <CodeBlock key={`code-${segIdx}`} lang={lang} code={code} />;
        }
        const lines = seg.split('\n');
        const blocks = [];
        let listItems = [];
        const flushList = () => {
          if (listItems.length) {
            blocks.push(
              <ul key={`ul-${segIdx}-${blocks.length}`} className="awb-md-list">
                {listItems.map((item, i) => <li key={i}>{renderInline(item, `li-${segIdx}-${i}`)}</li>)}
              </ul>
            );
            listItems = [];
          }
        };
        lines.forEach((line, li) => {
          const trimmed = line.trim();
          const bullet = /^[-*•]\s+(.+)$/.exec(trimmed);
          const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
          if (bullet) {
            listItems.push(bullet[1]);
          } else {
            flushList();
            if (!trimmed) {
              if (blocks.length > 0 && li < lines.length - 1) {
                blocks.push(<div key={`sp-${segIdx}-${li}`} className="awb-md-gap" aria-hidden="true" />);
              }
            } else if (heading) {
              blocks.push(
                <div key={`h-${segIdx}-${li}`} className={`awb-md-h awb-md-h${heading[1].length}`}>
                  {renderInline(heading[2], `h-${segIdx}-${li}`)}
                </div>
              );
            } else {
              blocks.push(
                <p key={`p-${segIdx}-${li}`} className="awb-md-p">
                  {renderInline(line, `p-${segIdx}-${li}`)}
                </p>
              );
            }
          }
        });
        flushList();
        return <Fragment key={`seg-${segIdx}`}>{blocks}</Fragment>;
      })}
    </div>
  );
});

function ApprovalDiffCard({ approval, busy, onDecide }) {
  const { approvalId, name, preview } = approval;
  const hasBefore = preview?.before !== null && preview?.before !== undefined;
  return (
    <div className="awb-approval-card" role="region" aria-label="待确认操作">
      <div className="awb-approval-head">
        <span className="awb-approval-badge">
          <Icon name="shield" />
          需要确认后执行
        </span>
        <code className="awb-tool-code">{name}</code>
      </div>
      <div className="awb-approval-summary">{preview?.summary || `准备调用 ${name}`}</div>
      <div className={hasBefore ? 'awb-diff-grid' : 'awb-diff-single'}>
        {hasBefore && (
          <div className="awb-diff-pane" data-kind="before">
            <span className="awb-diff-label">修改前</span>
            <pre>{formatValue(preview.before)}</pre>
          </div>
        )}
        <div className="awb-diff-pane" data-kind="after">
          <span className="awb-diff-label">{hasBefore ? '修改后 / 目标' : '参数 / 内容'}</span>
          <pre>{formatValue(preview?.after)}</pre>
        </div>
      </div>
      <div className="awb-approval-actions">
        <button type="button" className="primary awb-btn-sm" disabled={busy} onClick={() => onDecide(approvalId, true)}>
          <Icon name="check" />
          确认修改
        </button>
        <button type="button" className="quiet awb-btn-sm" disabled={busy} onClick={() => onDecide(approvalId, false)}>
          <Icon name="close" />
          拒绝
        </button>
      </div>
    </div>
  );
}

function McpServerModal({ initial, onClose, onSaved }) {
  const mobile = isMobileRuntime();
  const dialogRef = useRef(null);
  const [transport, setTransport] = useState(mobile ? 'http' : (initial?.transport === 'http' ? 'http' : 'stdio'));
  const [name, setName] = useState(initial?.name || '');
  const [command, setCommand] = useState(initial?.command || 'npx');
  const [argsText, setArgsText] = useState(Array.isArray(initial?.args) ? initial.args.join(' ') : '');
  const [envText, setEnvText] = useState(initial?.env && Object.keys(initial.env).length ? JSON.stringify(initial.env, null, 2) : '');
  const [url, setUrl] = useState(initial?.url || '');
  const [token, setToken] = useState('');
  const [clearToken, setClearToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return undefined;
    if (!el.open) el.showModal();
    return () => {
      if (el.open) el.close();
    };
  }, []);

  function applyTemplate(tpl) {
    setTransport(tpl.transport);
    setName(tpl.name);
    setCommand(tpl.command || 'npx');
    setArgsText(tpl.args || '');
    setEnvText(tpl.env || '');
    setUrl(tpl.url || '');
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    let env = {};
    if (transport === 'stdio' && envText.trim()) {
      try {
        const parsed = JSON.parse(envText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
        env = parsed;
      } catch {
        setError('环境变量必须是合法的 JSON 对象，例如 {"API_KEY":"..."}');
        return;
      }
    }
    setSaving(true);
    try {
      const saved = await api.saveMcpServer({
        id: initial?.id,
        name: name.trim(),
        transport,
        command: transport === 'stdio' ? command.trim() : '',
        args: transport === 'stdio' ? argsText : [],
        env: transport === 'stdio' ? env : {},
        url: transport === 'http' ? url.trim() : '',
        token: transport === 'http' && token ? token : undefined,
        clearToken: transport === 'http' ? clearToken : false,
        enabled: initial?.enabled !== false,
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <dialog ref={dialogRef} className="awb-dialog" aria-labelledby="awb-mcp-dialog-title"
      onCancel={e => { e.preventDefault(); if (!saving) onClose(); }}>
      <form className="awb-dialog-form" onSubmit={handleSubmit}>
        <header className="awb-dialog-head">
          <div>
            <h3 id="awb-mcp-dialog-title">{initial?.id ? '编辑 MCP 服务' : '添加 MCP 服务'}</h3>
            <p>MCP</p>
          </div>
          <button type="button" className="quiet icon-only-btn" aria-label="关闭" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>

        {!initial?.id && (
          <div className="awb-tpl-strip" role="group" aria-label="常用模板">
            <span className="awb-tpl-label">快速填充：</span>
            {MCP_TEMPLATES.filter(tpl => !mobile || tpl.transport === 'http').map(tpl => (
              <button key={tpl.id} type="button" className="awb-tpl-chip" onClick={() => applyTemplate(tpl)}>
                {tpl.label}
              </button>
            ))}
          </div>
        )}

        <div className="awb-seg-row" role="tablist" aria-label="MCP 传输类型">
          {!mobile && <button type="button" role="tab" aria-selected={transport === 'stdio'}
            className={transport === 'stdio' ? 'active' : ''} onClick={() => setTransport('stdio')}>
            <Icon name="terminal" />
            本地 Stdio
          </button>}
          <button type="button" role="tab" aria-selected={transport === 'http'}
            className={transport === 'http' ? 'active' : ''} onClick={() => setTransport('http')}>
            <Icon name="web" />
            远程 StreamableHTTP
          </button>
        </div>

        <label className="awb-field">
          <span>服务名称</span>
          <input type="text" value={name} onChange={e => setName(e.target.value)}
            placeholder="服务名称" required maxLength={60} />
        </label>

        {transport === 'stdio' ? (
          <>
            <div className="awb-field-grid">
              <label className="awb-field">
                <span>启动命令</span>
                <input type="text" value={command} onChange={e => setCommand(e.target.value)}
                  placeholder="npx / node / python" required />
              </label>
              <label className="awb-field">
                <span>启动参数</span>
                <input type="text" value={argsText} onChange={e => setArgsText(e.target.value)}
                  placeholder="-y @modelcontextprotocol/server-filesystem ." />
              </label>
            </div>
            <label className="awb-field">
              <span>环境变量</span>
              <textarea rows={3} value={envText} onChange={e => setEnvText(e.target.value)}
                placeholder={'{\n  "EXAMPLE_KEY": "value"\n}'} spellCheck={false} />
            </label>
          </>
        ) : (
          <>
            <label className="awb-field">
              <span>服务地址</span>
              <input type="url" value={url} onChange={e => setUrl(e.target.value)}
                placeholder="https://mcp.example.com/mcp" required />
            </label>
            <label className="awb-field">
              <span>Token</span>
              <input type="password" value={token} onChange={e => { setToken(e.target.value); if (e.target.value) setClearToken(false); }}
                placeholder={initial?.hasToken ? '已保存' : 'Token'} autoComplete="off" />
            </label>
            {initial?.hasToken && (
              <label className="awb-checkbox">
                <input type="checkbox" checked={clearToken} onChange={e => setClearToken(e.target.checked)} />
                <span>清除已保存的 Token</span>
              </label>
            )}
          </>
        )}

        {error && <p className="awb-inline-error" role="alert">{error}</p>}

        <footer className="awb-dialog-foot">
          <button type="button" className="quiet" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={saving}>
            {saving ? '保存中…' : '保存 MCP 服务'}
          </button>
        </footer>
      </form>
    </dialog>,
    document.body
  );
}

function StepCalls({ calls = [], selectedId, onSelect }) {
  if (!calls.length) return null;
  return (
    <div className="awb-call-list">
      {calls.map(call => {
        const meta = statusMeta(call.status);
        const active = selectedId === call.id;
        return (
          <button key={call.id} type="button"
            className={`awb-call-chip${active ? ' is-selected' : ''}`}
            data-tone={meta.tone}
            onClick={() => onSelect(call)}>
            <span className="awb-call-dot" aria-hidden="true" />
            <code>{call.name}</code>
            <span className="awb-call-badge">{meta.label}</span>
            {typeof call.durationMs === 'number' && <span className="awb-call-ms">{call.durationMs}ms</span>}
          </button>
        );
      })}
    </div>
  );
}

function MessageSteps({ steps, defaultOpen, selectedId, onSelectCall }) {
  const [open, setOpen] = useState(defaultOpen);
  const totalCalls = steps.reduce((sum, s) => sum + (s.calls?.length || 0), 0);
  if (!steps.length) return null;

  if (!open) {
    return (
      <button type="button" className="awb-steps-collapse" onClick={() => setOpen(true)}>
        <Icon name="chevronRight" />
        <span>已调用 {totalCalls} 项工具（{steps.length} 步）· 展开轨迹</span>
      </button>
    );
  }

  return (
    <div className="awb-steps-block">
      <button type="button" className="awb-steps-toggle-head" onClick={() => setOpen(false)}>
        <Icon name="chevronDown" />
        <span>执行轨迹（{steps.length} 步 / {totalCalls} 项工具）· 收起</span>
      </button>
      {steps.map((step, i) => (
        <div key={i} className="awb-step-row">
          <div className="awb-step-head">
            <span className="awb-step-index">Step {i + 1}</span>
            {step.thought && <span className="awb-step-thought">{step.thought}</span>}
          </div>
          <StepCalls calls={step.calls} selectedId={selectedId} onSelect={onSelectCall} />
        </div>
      ))}
    </div>
  );
}

function extractLatestPlan(session) {
  let latest = [];
  for (const msg of session?.messages || []) {
    for (const step of msg.steps || []) {
      for (const call of step.calls || []) {
        if (call?.result && typeof call.result === 'object' && Array.isArray(call.result.__plan)) {
          latest = call.result.__plan;
        }
      }
    }
  }
  return latest;
}

const AgentMessageItem = memo(function AgentMessageItem({
  msg,
  isCollapsed,
  isLast,
  canRewindAfter,
  wbMode,
  running,
  copiedId,
  fb,
  effectiveCallId,
  activeSessionTitle,
  hasTransfer,
  onSelectCall,
  onToggleCollapse,
  onCopy,
  onTransfer,
  onBranch,
  onRewind,
  onFeedback,
}) {
  const isTemp = String(msg.id).startsWith('tmp-');
  const relTime = formatRelativeTime(msg.created);
  const previewLine = String(msg.content || '').replace(/\s+/g, ' ').trim().slice(0, 72);
  return (
    <article className={`awb-msg awb-msg-${msg.role}${isCollapsed ? ' is-collapsed' : ''}${isLast ? ' is-latest' : ''}`}>
      {isCollapsed ? (
        <button type="button" className="awb-msg-collapsed-preview" onClick={() => onToggleCollapse(msg.id)}>
          <span>{previewLine || '（已收起）'}{(msg.content || '').length > 72 ? '…' : ''}</span>
          <small>{(msg.content || '').length} 字 · 展开</small>
        </button>
      ) : (
        <>
          {msg.role === 'assistant' && <div className="agent-byline"><Icon name="agent" />Sparkseed Agent</div>}
          {msg.role === 'assistant' && Array.isArray(msg.steps) && msg.steps.length > 0 && (
            <MessageSteps
              steps={msg.steps}
              defaultOpen={wbMode === 'work'}
              selectedId={effectiveCallId}
              onSelectCall={onSelectCall}
            />
          )}
          <div className="awb-msg-content">
            {msg.role === 'assistant' ? <MarkdownText text={msg.content} /> : msg.content}
          </div>
        </>
      )}
      <div className="awb-msg-foot">
        <div className="awb-msg-actionbar" role="group" aria-label="消息操作">
          <button type="button" className="quiet awb-action-icon" title="复制内容" aria-label="复制内容"
            onClick={() => onCopy(msg)}>
            <Icon name={copiedId === msg.id ? 'check' : 'copy'} />
          </button>
          {!isTemp && msg.content && hasTransfer && (
            <button type="button" className="quiet awb-action-icon" disabled={running}
              title={wbMode === 'chat' ? '带入工作草稿' : '带入聊天草稿'}
              aria-label={wbMode === 'chat' ? '带入工作草稿' : '带入聊天草稿'}
              onClick={() => onTransfer({
                mode: wbMode === 'chat' ? 'work' : 'chat',
                source: wbMode === 'chat' ? '聊天' : '工作',
                prompt: msg.content, title: activeSessionTitle, seq: Date.now(),
              })}>
              <Icon name={wbMode === 'chat' ? 'agent' : 'discussion'} />
            </button>
          )}
          {!isTemp && (
            <button type="button" className="quiet awb-action-icon" title="从此节点创建分支对话" aria-label="从此节点创建分支对话"
              disabled={running} onClick={() => void onBranch(msg)}>
              <Icon name="branch" />
            </button>
          )}
          {msg.role === 'user' && !isTemp && (
            <button type="button" className="quiet awb-action-icon" title="回退并重新编辑此条消息" aria-label="回退并重新编辑此条消息"
              onClick={() => void onRewind(msg, true)}>
              <Icon name="rewind" />
            </button>
          )}
          {msg.role === 'assistant' && (
            <>
              <button type="button" className={`quiet awb-action-icon${fb === 'up' ? ' is-selected' : ''}`}
                title="有帮助" aria-label="赞同" aria-pressed={fb === 'up'}
                onClick={() => onFeedback(msg.id, 'up')}>
                <Icon name="thumbsUp" />
              </button>
              <button type="button" className={`quiet awb-action-icon${fb === 'down' ? ' is-selected' : ''}`}
                title="需改进" aria-label="不赞同" aria-pressed={fb === 'down'}
                onClick={() => onFeedback(msg.id, 'down')}>
                <Icon name="thumbsDown" />
              </button>
              <FloatingPopover
                placement="bottom-start"
                className="awb-msg-more-popover"
                trigger={
                  <button type="button" className="quiet awb-action-icon" title="更多操作" aria-label="更多操作">
                    <Icon name="more" />
                  </button>
                }
              >
                {({ close }) => (
                  <div className="awb-msg-more-menu">
                    {!isTemp && canRewindAfter && (
                      <button type="button" className="quiet" onClick={() => { close(); void onRewind(msg, false); }}>
                        <Icon name="rewind" />
                        <span>回退到此回复之后</span>
                      </button>
                    )}
                    {!isTemp && (
                      <button type="button" className="quiet" disabled={running} onClick={() => { close(); void onBranch(msg); }}>
                        <Icon name="branch" />
                        <span>创建新分支对话</span>
                      </button>
                    )}
                    <button type="button" className="quiet" onClick={() => { close(); onToggleCollapse(msg.id); }}>
                      <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} />
                      <span>{isCollapsed ? '展开此条消息' : '收起此条消息'}</span>
                    </button>
                  </div>
                )}
              </FloatingPopover>
            </>
          )}
          {relTime && <span className="awb-msg-time" title={formatTime(msg.created)}>{relTime}</span>}
        </div>
      </div>
    </article>
  );
});

export function AgentWorkbench({ wbMode = 'chat', onBusy, onTransfer, sessionCache, draftCache, entries = [], provider = '', onOpenSettings, onRefreshSettings, handoff = null, onConsumeHandoff }) {
  const [rightTab, setRightTab] = useState('overview'); // 'overview' | 'trace' | 'tools' | 'env'
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [activeSession, setActiveSession] = useState(null);
  const [wideLeft, setLeftOpen] = useState(() => safeGet('sparkseed:awb-left-open') !== 'false');
  const [wideRight, setInspectorOpen] = useState(() => safeGet('sparkseed:awb-inspector-open') !== 'false');
  const [sessionListOpen, setSessionListOpen] = useState(true);
  const [sessionQuery, setSessionQuery] = useState('');
  const [collapsedMsgs, setCollapsedMsgs] = useState(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [confirmMcpId, setConfirmMcpId] = useState('');
  const deletingSessionRef = useRef(false);
  const deletingMcpRef = useRef(false);
  const renamingIdRef = useRef('');
  const modeSeqRef = useRef(0);

  // Narrow layouts have temporary panel choices. Preserve the desktop preferences.
  const hubRef = useRef(null);
  const [layout, setLayout] = useState(() => (isMobileRuntime() && typeof window !== 'undefined' && window.innerWidth < 800 ? 'overlay' : 'wide'));
  const [panel, setPanel] = useState(null);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      setLayout(width < 800 ? 'overlay' : width < 1100 ? 'compact' : 'wide');
    });
    observer.observe(hubRef.current);
    return () => observer.disconnect();
  }, []);
  const currentPanel = panel ?? (layout === 'compact' && wideLeft ? 'left' : '');
  const leftOpen = layout === 'wide' ? wideLeft : currentPanel === 'left';
  const inspectorOpen = layout === 'wide' ? wideRight : currentPanel === 'right';

  function toggleLeftOpen(nextVal) {
    if (layout !== 'wide') {
      setPanel((nextVal ?? !leftOpen) ? 'left' : '');
      return;
    }
    setLeftOpen(prev => {
      const next = typeof nextVal === 'boolean' ? nextVal : !prev;
      safeSet('sparkseed:awb-left-open', String(next));
      return next;
    });
  }

  function toggleInspectorOpen(nextVal) {
    if (layout !== 'wide') {
      setPanel((nextVal ?? !inspectorOpen) ? 'right' : '');
      return;
    }
    setInspectorOpen(prev => {
      const next = typeof nextVal === 'boolean' ? nextVal : !prev;
      safeSet('sparkseed:awb-inspector-open', String(next));
      return next;
    });
  }

  const toggleMsgCollapse = useCallback(id => {
    setCollapsedMsgs(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const [draft, setDraft] = useState(() => draftCache?.current.get(wbMode) || '');
  useLayoutEffect(() => {
    if (draft) draftCache?.current.set(wbMode, draft);
    else draftCache?.current.delete(wbMode);
  }, [draft, wbMode, draftCache]);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  useLayoutEffect(() => {
    onBusy?.(running);
    return () => onBusy?.(false);
  }, [running, onBusy]);
  const [activeRunId, setActiveRunId] = useState('');
  const [liveStage, setLiveStage] = useState('');
  const [liveSteps, setLiveSteps] = useState([]);
  const [pendingApprovals, setPendingApprovals] = useState([]);
  const [approvingId, setApprovingId] = useState('');
  const [selectedCall, setSelectedCall] = useState(null);
  const [copiedId, setCopiedId] = useState('');
  const [feedbackMap, setFeedbackMap] = useState(() => loadMsgFeedback());
  const copyTimerRef = useRef(null);
  const runIdRef = useRef('');
  useEffect(() => () => clearTimeout(copyTimerRef.current), []);
  const [renamingId, setRenamingId] = useState('');
  const [renameDraft, setRenameDraft] = useState('');
  const [mcpServers, setMcpServers] = useState([]);
  const [mcpDialog, setMcpDialog] = useState(null);
  const [diagnosingId, setDiagnosingId] = useState('');
  const [diagResults, setDiagResults] = useState({});
  const [expandedToolsId, setExpandedToolsId] = useState('');
  const [skills, setSkills] = useState([]);
  const [handoffNotice, setHandoffNotice] = useState('');
  const [computer, setComputer] = useState({ enabled: false, supported: true });
  const [computerBusy, setComputerBusy] = useState(false);
  const [planTasks, setPlanTasks] = useState([]);
  const reduceMotion = useReducedMotion();
  const { scrollRef, contentRef: messagesRef, scrollToBottom, isAtBottom } = useStickToBottom({
    initial: 'instant', resize: reduceMotion ? 'instant' : 'smooth',
  });
  const showLatest = !isAtBottom;
  const composerRef = useRef(null);
  const activeSessionRef = useRef('');
  activeSessionRef.current = activeSessionId;
  useLayoutEffect(() => {
    if (activeSessionId) sessionCache?.current.set(wbMode, activeSessionId);
  }, [activeSessionId, wbMode, sessionCache]);

  const activeEntry = useMemo(
    () => entries.find(e => e.id === provider) || null,
    [entries, provider]
  );

  const displayModel = resolveDisplayModel(activeEntry, provider);

  const historyTokens = useMemo(() => {
    const msgs = activeSession?.messages || [];
    let total = 0;
    for (const m of msgs) {
      total += estimateTokens(m.content || '') + 6;
      if (Array.isArray(m.steps)) {
        for (const st of m.steps) {
          total += estimateTokens(st?.thought || '');
          for (const c of st?.calls || []) {
            total += estimateTokens(c?.summary || '');
          }
        }
      }
    }
    return total;
  }, [activeSession?.messages]);

  const draftTokens = useMemo(() => estimateTokens(draft), [draft]);

  const tokenStats = useMemo(() => {
    const total = historyTokens + draftTokens;
    const limit = contextLimitFor(provider, activeEntry?.model);
    const pct = Math.min(100, Math.round((total / limit) * 100));
    return { historyTokens, draftTokens, total, limit, pct };
  }, [historyTokens, draftTokens, provider, activeEntry?.model]);

  async function refreshSessions(targetMode = wbMode, pickId) {
    const seq = ++modeSeqRef.current;
    const list = await api.listAgentSessions(targetMode);
    if (seq !== modeSeqRef.current) return;
    setSessions(list || []);
    const desired = pickId !== undefined
      ? pickId
      : selectedSession(list || [], activeSessionRef.current || sessionCache?.current.get(targetMode));
    setActiveSessionId(desired);
    if (desired) {
      const full = await api.getAgentSession(desired);
      if (seq !== modeSeqRef.current) return;
      setActiveSession(full);
      setPlanTasks(extractLatestPlan(full));
    } else {
      setActiveSession(null);
      setPlanTasks([]);
    }
  }

  async function refreshExtras() {
    try {
      const [mcps, sks, comp] = await Promise.all([
        api.listMcpServers(),
        api.listSkills(),
        api.getComputerControl ? api.getComputerControl() : Promise.resolve({ enabled: false, supported: true }),
      ]);
      setMcpServers(Array.isArray(mcps) ? mcps : []);
      setSkills(Array.isArray(sks) ? sks : []);
      if (comp) setComputer(comp);
    } catch {}
  }

  useEffect(() => {
    setError('');
    setSelectedCall(null);
    setPlanTasks([]);
    setCollapsedMsgs(new Set());
    setConfirmDeleteId('');
    setSessionQuery('');
    void refreshSessions(wbMode, undefined).catch(err => setError(err?.message || String(err)));
  }, [wbMode]);

  useEffect(() => {
    function onKeyDown(e) {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.target?.closest?.('dialog[open], [aria-modal="true"]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' && (confirmDeleteId || confirmMcpId)) {
        e.preventDefault();
        setConfirmDeleteId('');
        setConfirmMcpId('');
        return;
      }
      if (e.key === 'Escape' && layout === 'overlay' && (leftOpen || inspectorOpen) && !e.defaultPrevented) {
        e.preventDefault();
        setPanel('');
        return;
      }
      if (e.key === '[') { e.preventDefault(); toggleLeftOpen(); }
      else if (e.key === ']') { e.preventDefault(); toggleInspectorOpen(); }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [layout, leftOpen, inspectorOpen, confirmDeleteId, confirmMcpId]);

  useEffect(() => {
    void refreshExtras();
  }, []);

  const consumed = useRef(null);
  useEffect(() => {
    if (!handoff?.prompt || consumed.current === handoff) return;
    consumed.current = handoff;
    setDraft(previous => previous ? previous + '\n\n' + handoff.prompt : handoff.prompt);
    setHandoffNotice('已从' + (handoff.source || '思辨') + '带入草稿 · ' + (handoff.title || '请核对后发送'));
    requestAnimationFrame(() => composerRef.current?.focus());
    onConsumeHandoff?.();
  }, [handoff?.seq]);

  useEffect(() => {
    if (!api.onAgentEvent) return undefined;
    return api.onAgentEvent(event => {
      if (!event) return;
      if (event.runId && runIdRef.current && event.runId !== runIdRef.current) {
        return;
      }
      if (event.sessionId && event.sessionId !== activeSessionRef.current && (!event.runId || event.runId !== runIdRef.current)) {
        return;
      }
      if (event.type === 'run_start') {
        setActiveRunId(event.runId || '');
        setRunning(true);
        setLiveStage('正在规划下一步…');
        setLiveSteps([]);
        setPendingApprovals([]);
      } else if (event.type === 'stage') {
        setLiveStage(event.stage || '');
      } else if (event.type === 'thought') {
        setLiveStage(event.thought || `正在调用 ${event.count || 1} 个工具…`);
        setLiveSteps(prev => {
          const next = [...prev];
          next[event.stepIndex] = { index: event.stepIndex, thought: event.thought || '', calls: next[event.stepIndex]?.calls || [] };
          return next;
        });
      } else if (event.type === 'tool_start') {
        setLiveSteps(prev => {
          const next = [...prev];
          const existing = next[event.stepIndex] || { index: event.stepIndex, thought: '', calls: [] };
          const calls = existing.calls.some(c => c.id === event.id)
            ? existing.calls
            : [...existing.calls, { id: event.id, name: event.name, args: event.args, status: 'running' }];
          next[event.stepIndex] = { ...existing, calls };
          return next;
        });
      } else if (event.type === 'approval_request') {
        setLiveStage('等待你确认变更…');
        setPendingApprovals(prev => prev.some(a => a.approvalId === event.approvalId) ? prev : [...prev, event]);
      } else if (event.type === 'plan_update' && Array.isArray(event.tasks)) {
        setPlanTasks(event.tasks);
      } else if (event.type === 'tool_end') {
        setPendingApprovals(prev => prev.filter(a => a.id !== event.call?.id));
        if (event.call) setSelectedCall(event.call);
        setLiveSteps(prev => {
          const next = [...prev];
          const existing = next[event.stepIndex] || { index: event.stepIndex, thought: '', calls: [] };
          const idx = existing.calls.findIndex(c => c.id === event.call?.id);
          const calls = idx >= 0
            ? existing.calls.map((c, i) => (i === idx ? event.call : c))
            : [...existing.calls, event.call];
          next[event.stepIndex] = { ...existing, calls };
          return next;
        });
      } else if (event.type === 'run_end' || event.type === 'run_error') {
        setRunning(false);
        setActiveRunId('');
        setLiveStage('');
        setPendingApprovals([]);
        setLiveSteps([]);
      }
    });
  }, []);

  const allCalls = useMemo(() => {
    const list = [];
    for (const msg of activeSession?.messages || []) {
      for (const step of msg.steps || []) {
        for (const call of step.calls || []) list.push(call);
      }
    }
    for (const step of liveSteps) {
      for (const call of step.calls || []) list.push(call);
    }
    return list;
  }, [activeSession?.messages, liveSteps]);

  // Keep inspector lively by auto-selecting the latest tool call when none selected
  const effectiveCall = selectedCall && (selectedCall.isAdHoc || allCalls.some(c => c.id === selectedCall.id))
    ? selectedCall
    : (allCalls.length ? allCalls[allCalls.length - 1] : null);

  const hasThread = Boolean(activeSession?.messages?.length || running);
  function jumpToLatest() {
    void scrollToBottom(reduceMotion ? 'instant' : 'smooth');
  }
  useLayoutEffect(() => {
    if (hasThread) void scrollToBottom('instant');
  }, [activeSessionId, hasThread, scrollToBottom]);

  // Smooth rAF-coalesced auto-growing composer textarea up to 180px (avoids per-keystroke forced reflow)
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return undefined;
    if (!draft) {
      el.style.height = '46px';
      return undefined;
    }
    const raf = requestAnimationFrame(() => {
      el.style.height = 'auto';
      el.style.height = `${Math.min(180, Math.max(46, el.scrollHeight))}px`;
    });
    return () => cancelAnimationFrame(raf);
  }, [draft, wbMode]);

  const selectSeqRef = useRef(0);
  async function selectSession(id) {
    if (running || renamingId === id) return;
    const seq = ++selectSeqRef.current;
    setError('');
    setSelectedCall(null);
    setCollapsedMsgs(new Set());
    setConfirmDeleteId('');
    setActiveSessionId(id);
    try {
      const full = await api.getAgentSession(id);
      if (seq !== selectSeqRef.current) return;
      setActiveSession(full);
      setPlanTasks(extractLatestPlan(full));
    } catch (err) {
      if (seq === selectSeqRef.current) setError(err?.message || String(err));
    }
  }

  async function createNewSession() {
    if (running) return;
    setError('');
    setSelectedCall(null);
    setCollapsedMsgs(new Set());
    setPlanTasks([]);
    try {
      const created = await api.createAgentSession({ mode: wbMode, title: '', cwd: wbMode === 'work' ? (activeSession?.cwd || '') : '' });
      await refreshSessions(wbMode, created.id);
      requestAnimationFrame(() => composerRef.current?.focus());
    } catch (err) {
      setError(err?.message || String(err));
    }
  }

  async function commitRename(id) {
    if (renamingIdRef.current !== id) return;
    renamingIdRef.current = '';
    const nextTitle = renameDraft.trim();
    setRenamingId('');
    if (!nextTitle) return;
    try {
      await api.updateAgentSession(id, { title: nextTitle });
      setSessions(prev => prev.map(s => s.id === id ? { ...s, title: nextTitle } : s));
      setActiveSession(prev => prev?.id === id ? { ...prev, title: nextTitle } : prev);
    } catch (err) {
      setError(err?.message || String(err));
    }
  }

  async function removeSession(id, event) {
    event.stopPropagation();
    if (running && id === activeSessionId) return;
    if (deletingSessionRef.current) return;
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId('');
    deletingSessionRef.current = true;
    try {
      await api.removeAgentSession(id);
      await refreshSessions(wbMode, id === activeSessionId ? '' : activeSessionId);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      deletingSessionRef.current = false;
    }
  }

  const handleCopyMessage = useCallback(async msg => {
    clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(msg.content || '');
      setCopiedId(msg.id);
      notify.copied('已复制消息');
      copyTimerRef.current = setTimeout(() => setCopiedId(curr => curr === msg.id ? '' : curr), 1500);
    } catch {
      setCopiedId('fail:' + msg.id);
      copyTimerRef.current = setTimeout(() => setCopiedId(curr => curr === 'fail:' + msg.id ? '' : curr), 1800);
    }
  }, []);

  const handleFeedback = useCallback((msgId, value) => {
    setFeedbackMap(prev => {
      const next = { ...prev };
      if (next[msgId] === value) delete next[msgId];
      else next[msgId] = value;
      safeSet('sparkseed:awb-feedback', JSON.stringify(next));
      return next;
    });
  }, []);

  const handleSelectTraceCall = useCallback(call => {
    setSelectedCall(call);
    openRightPanel('trace');
  }, [layout]);

  async function handleBranchMessage(msg) {
    if (!activeSession || running || String(msg.id).startsWith('tmp-')) return;
    setError('');
    try {
      const branched = await api.branchAgentSession(activeSession.id, msg.id);
      if (branched?.id) {
        setSelectedCall(null);
        setCollapsedMsgs(new Set());
        await refreshSessions(branched.mode || wbMode, branched.id);
        notify.success(`已从该节点创建分支：${branched.title}`);
        requestAnimationFrame(() => composerRef.current?.focus());
      }
    } catch (err) {
      setError(err?.message || String(err));
      notify.error(err?.message || '创建分支失败');
    }
  }

  async function handleRewindMessage(msg, inclusive = false) {
    if (!activeSession || running || String(msg.id).startsWith('tmp-')) return;
    setError('');
    try {
      const res = await api.rewindAgentSession(activeSession.id, msg.id, { inclusive });
      if (res?.session) {
        setActiveSession(res.session);
        setPlanTasks(extractLatestPlan(res.session));
        setCollapsedMsgs(prev => {
          const valid = new Set((res.session.messages || []).map(m => m.id));
          return new Set([...prev].filter(id => valid.has(id)));
        });
        if (res.removedPrompt) {
          setDraft(res.removedPrompt);
          notify.success('已回退并恢复问题至输入框，可修改后重新发送');
        } else {
          notify.success(`已回退至该节点（移除 ${res.removedCount || 0} 条后续消息）`);
        }
        await refreshSessions(wbMode, res.session.id);
        requestAnimationFrame(() => composerRef.current?.focus());
      }
    } catch (err) {
      setError(err?.message || String(err));
      notify.error(err?.message || '对话回退失败');
    }
  }

  async function handlePickCwd() {
    const targetId = activeSession?.id || '';
    try {
      const picked = await api.pickAgentCwd();
      if (!picked) return;
      if (targetId) {
        await api.updateAgentSession(targetId, { cwd: picked });
        setActiveSession(prev => prev?.id === targetId ? { ...prev, cwd: picked } : prev);
        setSessions(prev => prev.map(s => s.id === targetId ? { ...s, cwd: picked } : s));
      } else {
        const created = await api.createAgentSession({ mode: wbMode, title: '', cwd: picked });
        await refreshSessions(wbMode, created.id);
      }
    } catch (err) {
      setError(err?.message || String(err));
    }
  }

  async function handleSend(textOverride) {
    const text = (textOverride ?? draft).trim();
    if (!text || running) return;
    setError('');
    setHandoffNotice('');
    setDraft('');
    const clientRunId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    runIdRef.current = clientRunId;
    setActiveRunId(clientRunId);
    setRunning(true);
    setLiveStage('正在连接 Agent…');
    try {
      let targetSession = activeSession;
      if (!targetSession) {
        targetSession = await api.createAgentSession({ mode: wbMode, title: text.slice(0, 28), cwd: '' });
        activeSessionRef.current = targetSession.id;
        setActiveSessionId(targetSession.id);
        setActiveSession(targetSession);
      }
      const optimisticUser = {
        id: 'tmp-' + Date.now(), sessionId: targetSession.id, role: 'user',
        content: text, steps: [], status: 'done', created: new Date().toISOString(),
      };
      setActiveSession(prev => prev ? { ...prev, messages: [...(prev.messages || []), optimisticUser] } : { ...targetSession, messages: [optimisticUser] });

      const result = await api.sendAgentMessage({
        sessionId: targetSession.id,
        runId: clientRunId,
        mode: wbMode,
        message: text,
        cwd: targetSession.cwd || '',
        provider,
      });
      if (result?.session) {
        setActiveSession(result.session);
        setActiveSessionId(result.session.id);
      }
      if (result?.error && !result.stopped) setError(result.error);
      await refreshSessions(wbMode, result?.session?.id || targetSession.id);
    } catch (err) {
      setDraft(prev => prev || text);
      setError(err?.message || String(err));
    } finally {
      runIdRef.current = '';
      setRunning(false);
      setActiveRunId('');
      setLiveStage('');
      setPendingApprovals([]);
      setLiveSteps([]);
    }
  }

  async function handleStop() {
    const rid = activeRunId || runIdRef.current;
    if (!rid) return;
    setLiveStage('正在截停…');
    try {
      await api.stopAgentRun(rid);
      notify.info('已发送截停指令');
    } catch (err) {
      setError(err?.message || String(err));
    }
  }

  useEffect(() => {
    if (!running) return undefined;
    const onKey = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (mcpDialog || document.querySelector('dialog[open], .floating-popover, .command-palette-backdrop')) return;
      event.preventDefault();
      void handleStop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, activeRunId, mcpDialog]);

  async function handleDecideApproval(approvalId, approved) {
    setApprovingId(approvalId);
    try {
      await api.approveAgentAction(approvalId, approved);
      setPendingApprovals(prev => prev.filter(a => a.approvalId !== approvalId));
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setApprovingId('');
    }
  }

  async function handleToggleMcp(server) {
    try {
      const next = await api.toggleMcpServer(server.id, !server.enabled);
      setMcpServers(prev => prev.map(item => item.id === server.id ? next : item));
    } catch (err) {
      setError(err?.message || String(err));
    }
  }

  async function handleDeleteMcp(id) {
    if (deletingMcpRef.current) return;
    if (confirmMcpId !== id) {
      setConfirmMcpId(id);
      return;
    }
    setConfirmMcpId('');
    deletingMcpRef.current = true;
    try {
      await api.removeMcpServer(id);
      setMcpServers(prev => prev.filter(item => item.id !== id));
      setDiagResults(prev => {
        if (!Object.hasOwn(prev, id)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (expandedToolsId === id) setExpandedToolsId('');
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      deletingMcpRef.current = false;
    }
  }

  async function handleDiagnoseMcp(server) {
    setDiagnosingId(server.id);
    try {
      const report = await api.diagnoseMcpServer(server.id);
      setDiagResults(prev => ({ ...prev, [server.id]: report }));
      if (report?.ok && report.tools?.length) setExpandedToolsId(server.id);
      await refreshExtras();
    } catch (err) {
      setDiagResults(prev => ({ ...prev, [server.id]: { ok: false, error: err?.message || String(err), latencyMs: 0, toolCount: 0, tools: [] } }));
    } finally {
      setDiagnosingId('');
    }
  }

  async function handleToggleSkill(skill) {
    try {
      await api.saveSkill({ ...skill, enabled: !skill.enabled });
      await refreshExtras();
    } catch (err) {
      setError(err?.message || String(err));
    }
  }

  async function handleToggleComputer() {
    if (!api.setComputerControl) return;
    setComputerBusy(true);
    try {
      const next = await api.setComputerControl(!computer.enabled);
      setComputer(next);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setComputerBusy(false);
    }
  }

  async function handleTestScreenshot() {
    if (!api.captureComputerScreen) return;
    setComputerBusy(true);
    setError('');
    try {
      const snap = await api.captureComputerScreen();
      setSelectedCall({
        id: 'snap-' + Date.now(),
        isAdHoc: true,
        name: 'desktop_screenshot',
        args: {},
        status: 'ok',
        durationMs: 0,
        result: snap,
      });
      if (layout === 'wide') setInspectorOpen(true);
      else setPanel('right');
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setComputerBusy(false);
    }
  }

  const callStats = useMemo(() => ({
    total: allCalls.length,
    ok: allCalls.filter(c => c.status === 'ok').length,
    rejected: allCalls.filter(c => c.status === 'rejected' || c.status === 'denied').length,
    error: allCalls.filter(c => c.status === 'error').length,
  }), [allCalls]);

  const starters = wbMode === 'work' ? WORK_STARTERS : CHAT_STARTERS;
  const followups = wbMode === 'work' ? WORK_FOLLOWUPS : CHAT_FOLLOWUPS;
  const messages = activeSession?.messages || [];
  const filteredSessions = useMemo(() => {
    const q = sessionQuery.trim().toLowerCase();
    return q ? sessions.filter(s => String(s.title || '').toLowerCase().includes(q)) : sessions;
  }, [sessions, sessionQuery]);

  const projectGroups = useMemo(() => {
    const groups = new Map();
    for (const s of filteredSessions) {
      const rawCwd = String(s.cwd || '').trim();
      const key = rawCwd ? rawCwd.replace(/[\\/]+$/, '').toLowerCase() : '__none__';
      const folder = rawCwd ? rawCwd.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || rawCwd : '未归属对话';
      if (!groups.has(key)) groups.set(key, { key, name: folder, cwd: rawCwd, items: [] });
      groups.get(key).items.push(s);
    }
    return [...groups.values()];
  }, [filteredSessions]);

  const activeFolderLabel = useMemo(() => {
    const raw = String(activeSession?.cwd || '').trim();
    return raw ? raw.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || raw : '默认工作区';
  }, [activeSession?.cwd]);

  const donePlanCount = useMemo(
    () => planTasks.filter(t => t.status === 'done').length,
    [planTasks],
  );
  const enabledMcpCount = useMemo(
    () => mcpServers.filter(s => s.enabled).length,
    [mcpServers],
  );
  const enabledSkillCount = useMemo(
    () => skills.filter(s => s.enabled).length,
    [skills],
  );

  const allMsgsCollapsed = messages.length > 0 && messages.every(m => collapsedMsgs.has(m.id));
  function toggleCollapseAll() {
    if (allMsgsCollapsed) setCollapsedMsgs(new Set());
    else setCollapsedMsgs(new Set(messages.map(m => m.id)));
  }

  const [commandIndex, setCommandIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const commands = running || dismissed ? [] : matchingCommands(draft);
  const highlighted = commandIndex % (commands.length || 1);
  function chooseCommand([id, , , panel]) {
    setDraft('');
    setCommandIndex(0);
    if (panel) openRightPanel(panel);
    else if (id === 'new') void createNewSession();
    else if (id === 'folder') { if (!isMobileRuntime()) void handlePickCwd(); else notify.info('手机端与平板端无需绑定本地磁盘目录'); }
  }

  function openRightPanel(tab) {
    setRightTab(tab);
    toggleInspectorOpen(true);
  }

  return (
    <section ref={hubRef} data-layout={layout} className="agent-wb awb-hub" data-wb-mode={wbMode} aria-label="Agent">
      <div className="awb-body awb-hub-body" data-left={leftOpen ? 'open' : 'closed'} data-inspector={inspectorOpen ? 'open' : 'closed'}>
        {/* 1. LEFT NAVIGATION & PROJECT-GROUPED CONVERSATION RAIL */}
        {layout === 'overlay' && currentPanel && (
          <button type="button" className="awb-panel-scrim" aria-label="关闭侧栏" onClick={() => setPanel('')} />
        )}
        {leftOpen && (
          <aside className="awb-left-rail awb-hub-left" aria-label="项目与对话导航">
            <div className="awb-hub-nav-top">
              <button type="button" className="awb-hub-nav-btn is-primary" disabled={running} onClick={() => {
                if (layout === 'overlay') setPanel('');
                void createNewSession();
              }}>
                <Icon name="plus" />
                <span>新建对话</span>
              </button>
              <button type="button" className="awb-hub-nav-btn" onClick={() => onOpenSettings?.('automation')}>
                <Icon name="queue" />
                <span>自动化</span>
              </button>
              <button type="button" className="awb-hub-nav-btn" onClick={() => openRightPanel('tools')}>
                <Icon name="layers" />
                <span>插件与技能</span>
                <small>{enabledMcpCount + enabledSkillCount}</small>
              </button>
              <button type="button" className="awb-hub-nav-btn" onClick={() => openRightPanel('env')}>
                <Icon name="sliders" />
                <span>工作区环境</span>
              </button>
            </div>

            <div className="awb-hub-projects">
              <div className="awb-rail-head">
                <span>项目与对话（{sessions.length}）</span>
                <button type="button" className="quiet awb-icon-xs" title="新建对话" disabled={running} onClick={createNewSession}>
                  <Icon name="plus" />
                </button>
              </div>
              {sessions.length >= 4 && (
                <div className="awb-session-search">
                  <Icon name="search" />
                  <input value={sessionQuery} placeholder="筛选对话…" onChange={e => setSessionQuery(e.target.value)} />
                  {sessionQuery && <button type="button" className="quiet awb-icon-xs" aria-label="清空"
                    onClick={() => setSessionQuery('')}><Icon name="close" /></button>}
                </div>
              )}
              <div className="awb-project-tree">
                {!projectGroups.length ? (
                  <p className="awb-rail-empty">{sessions.length ? '没有匹配的对话' : '暂无对话'}</p>
                ) : projectGroups.map(group => (
                  <div key={group.key} className="awb-project-group">
                    <div className="awb-project-group-head" title={group.cwd || '未绑定本地目录'}>
                      <Icon name="layers" />
                      <span>{group.name}</span>
                    </div>
                    <div className="awb-session-list">
                      {group.items.map(s => (
                        <div key={s.id} role="button" tabIndex={0}
                          className={`awb-session-item${s.id === activeSessionId ? ' is-active' : ''}`}
                          onClick={() => {
                            if (running && s.id !== activeSessionId) {
                              notify.info('请先停止当前运行，再切换会话');
                              return;
                            }
                            selectSession(s.id);
                            if (layout === 'overlay') setPanel('');
                          }}
                          onDoubleClick={() => { renamingIdRef.current = s.id; setRenamingId(s.id); setRenameDraft(s.title); }}
                          onKeyDown={e => {
                            if (e.target !== e.currentTarget || renamingId === s.id) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void selectSession(s.id);
                            }
                          }}>
                          {renamingId === s.id ? (
                            <input
                              type="text"
                              className="awb-rename-input"
                              value={renameDraft}
                              autoFocus
                              onClick={e => e.stopPropagation()}
                              onChange={e => setRenameDraft(e.target.value)}
                              onBlur={() => void commitRename(s.id)}
                              onKeyDown={e => {
                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                if (e.key === 'Enter') { e.preventDefault(); void commitRename(s.id); }
                                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); renamingIdRef.current = ''; setRenamingId(''); }
                              }}
                            />
                          ) : (
                            <span className="awb-session-title-row">
                              <span className="awb-session-title" title="双击可重命名">{s.title}</span>
                            </span>
                          )}
                          <span className="awb-session-meta">{formatTime(s.updated)}</span>
                          <button type="button" className={`quiet awb-session-del${confirmDeleteId === s.id ? ' is-confirm' : ''}`}
                            title={confirmDeleteId === s.id ? '再次点击确认删除' : '删除会话'}
                            aria-label={confirmDeleteId === s.id ? '确认删除会话' : '删除会话'}
                            aria-pressed={confirmDeleteId === s.id}
                            onClick={e => void removeSession(s.id, e)}>
                            {confirmDeleteId === s.id ? <span>确认</span> : <Icon name="trash" />}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="awb-hub-left-foot">
              <button type="button" className="awb-hub-nav-btn" onClick={() => onOpenSettings?.('agents')}>
                <Icon name="preferences" />
                <span>设置与模型接入</span>
              </button>
            </div>
          </aside>
        )}

        {/* 2. CENTER CONVERSATION & EXECUTION STREAM */}
        <div className="awb-stream-pane awb-hub-center" inert={layout === 'overlay' && Boolean(currentPanel)}>
          <header className="awb-center-bar">
            <div className="awb-center-bar-left">
              <button type="button" className="quiet awb-icon-xs"
                aria-pressed={leftOpen}
                onClick={() => toggleLeftOpen()}
                title={leftOpen ? '收起左侧栏 ([)' : '展开左侧栏 ([)'}>
                <Icon name="sidebar" />
              </button>
              {!isMobileRuntime() && <button type="button" className="quiet awb-breadcrumb-cwd" disabled={running} onClick={handlePickCwd}
                title={activeSession?.cwd || '点击绑定工作目录'}>
                {activeFolderLabel}
              </button>}
              {!isMobileRuntime() && <span className="awb-breadcrumb-sep">/</span>}
              <strong className="awb-breadcrumb-title">{activeSession?.title || '新对话'}</strong>
            </div>

            <div className="awb-center-bar-right">

              {messages.length > 0 && (
                <button type="button" className="quiet awb-btn-sm" onClick={toggleCollapseAll}
                  title={allMsgsCollapsed ? '展开全部对话' : '收起全部对话'}>
                  <Icon name={allMsgsCollapsed ? 'chevronRight' : 'chevronDown'} />
                  <span>{allMsgsCollapsed ? '展开' : '收起'}</span>
                </button>
              )}
              <button type="button" className="quiet awb-btn-sm awb-bar-toggle"
                aria-pressed={inspectorOpen}
                onClick={() => toggleInspectorOpen()}
                title={inspectorOpen ? '收起右侧工作面板 (])' : '展开右侧工作面板 (])'}>
                <Icon name="split" />
                <span>概览</span>
              </button>
            </div>
          </header>

          <div className="awb-stream-scroll" ref={scrollRef}>
            {handoffNotice && (
              <div className="awb-handoff-bar" role="status">
                <Icon name="socratic" />
                <span>{handoffNotice}</span>
                <button type="button" className="quiet awb-icon-xs" aria-label="关闭提示" onClick={() => setHandoffNotice('')}>
                  <Icon name="close" />
                </button>
              </div>
            )}

            {!messages.length && !running ? (
              <div className="awb-empty">
                <div className="agent-print"><OrbitPrint /></div>
                <h2>{wbMode === 'work' ? '工作模式' : '随时提问，开启协同研究'}</h2>
                {wbMode === 'work' && (
                  <div className="awb-cap-grid" aria-label="已内置能力">
                    {CAPABILITY_CHIPS.map(label => (
                      <span key={label} className="awb-cap-chip">{label}</span>
                    ))}
                  </div>
                )}
                <div className="awb-starters">
                  {starters.map((text, idx) => (
                    <button key={text} type="button" className="awb-starter-btn" onClick={() => handleSend(text)}>
                      <span className="awb-starter-badge" aria-hidden="true">
                        <Icon name={wbMode === 'work' ? ['layers', 'terminal', 'eye'][idx % 3] : ['appearance', 'sliders', 'skill'][idx % 3]} />
                      </span>
                      <span className="awb-starter-text">
                        <strong>{(wbMode === 'work' ? ['工作区规划', '工具检查', '画面分析'] : ['环境概览', '外观调整', '技能与服务'])[idx]}</strong>
                        <span>{text}</span>
                      </span>
                      <Icon name="forward" className="awb-starter-arrow" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="awb-messages" ref={messagesRef}>
                {messages.map((msg, msgIndex) => (
                  <AgentMessageItem
                    key={msg.id}
                    msg={msg}
                    isCollapsed={collapsedMsgs.has(msg.id)}
                    isLast={msgIndex === messages.length - 1}
                    canRewindAfter={msgIndex < messages.length - 1}
                    wbMode={wbMode}
                    running={running}
                    copiedId={copiedId === msg.id ? copiedId : ''}
                    fb={feedbackMap[msg.id] || ''}
                    effectiveCallId={effectiveCall?.id}
                    activeSessionTitle={activeSession?.title}
                    hasTransfer={Boolean(onTransfer)}
                    onSelectCall={handleSelectTraceCall}
                    onToggleCollapse={toggleMsgCollapse}
                    onCopy={handleCopyMessage}
                    onTransfer={onTransfer}
                    onBranch={handleBranchMessage}
                    onRewind={handleRewindMessage}
                    onFeedback={handleFeedback}
                  />
                ))}

                {planTasks.length > 0 && (
                  <div className="awb-inline-checklist" role="region" aria-label="任务进度清单">
                    {planTasks.map((t, i) => (
                      <div key={`${t.title}-${i}`} className="awb-checklist-row" data-status={t.status}>
                        <Icon name={t.status === 'done' ? 'check' : 'history'} />
                        <span>{t.title}</span>
                      </div>
                    ))}
                  </div>
                )}

                {running && (
                  <article className="awb-msg awb-msg-assistant is-live" aria-live="polite">
                    <div className="awb-live-status" role="status">
                      <span className="awb-pulse" aria-hidden="true" />
                      <AnimatedShinyText>{liveStage || '正在思考…'}</AnimatedShinyText>
                    </div>
                    {liveSteps.map((step, i) => step && (
                      <div key={i} className="awb-step-row">
                        <div className="awb-step-head">
                          <span className="awb-step-index">Step {i + 1}</span>
                          {step.thought && <span className="awb-step-thought">{step.thought}</span>}
                        </div>
                        <StepCalls calls={step.calls} selectedId={effectiveCall?.id}
                          onSelect={call => { setSelectedCall(call); openRightPanel('trace'); }} />
                      </div>
                    ))}
                  </article>
                )}

                {pendingApprovals.map(approval => (
                  <ApprovalDiffCard key={approval.approvalId} approval={approval}
                    busy={approvingId === approval.approvalId} onDecide={handleDecideApproval} />
                ))}
              </div>
            )}
          </div>

          <div className="awb-composer-wrap">
            {showLatest && hasThread && <button className="awb-jump-latest" type="button" onClick={jumpToLatest}>
              <span aria-hidden="true">↓</span> {pendingApprovals.length ? '查看待确认操作' : '回到最新消息'}
            </button>}
            {messages.length > 0 && !running && !draft.trim() && <div className="awb-followups" aria-label="继续追问">
              {followups.map(text => <button key={text} type="button" className="quiet" onClick={() => void handleSend(text)}>{text}</button>)}
            </div>}
            {error && <p className="awb-inline-error" role="alert">{error}</p>}
            {commands.length > 0 && <div className="agent-commands" id="agent-commands" role="listbox" aria-label="快捷操作">
              {commands.map(([id, label, icon], index) => <button type="button" role="option"
                id={'agent-command-' + index} tabIndex={-1} key={id} aria-selected={highlighted === index}
                onPointerDown={e => e.preventDefault()} onClick={() => chooseCommand(commands[index])}>
                <Icon name={icon} /><span>{label}</span><kbd>/{id}</kbd>
              </button>)}
            </div>}
            <form className="awb-composer" onSubmit={e => { e.preventDefault(); if (commands.length) chooseCommand(commands[highlighted]); else void handleSend(); }}>
              <textarea
                ref={composerRef}
                rows={2}
                value={draft}
                aria-label={wbMode === 'work' ? '工作任务' : '聊天消息'}
                aria-controls={commands.length ? 'agent-commands' : undefined}
                aria-activedescendant={commands.length ? 'agent-command-' + highlighted : undefined}
                onChange={e => { setDismissed(false); setCommandIndex(0); setDraft(e.target.value); }}
                onKeyDown={e => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (commands.length && !e.shiftKey && ['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.key)) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === 'Escape') setDismissed(true);
                    else if (e.key === 'Enter') chooseCommand(commands[highlighted]);
                    else {
                      const index = (highlighted + (e.key === 'ArrowDown' ? 1 : -1) + commands.length) % commands.length;
                      setCommandIndex(index);
                      document.getElementById('agent-command-' + index)?.scrollIntoView({ block: 'nearest' });
                    }
                    return;
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={wbMode === 'work' ? '描述目标和预期成果，输入 / 查看操作…' : '输入问题，或输入 / 查看操作…'}
                disabled={running}
              />
              <div className="awb-composer-foot">
                <div className="awb-composer-meta">
                  {!isMobileRuntime() && <button type="button" className="quiet awb-icon-xs" title="绑定/切换工作目录" disabled={running} onClick={handlePickCwd}>
                    <Icon name="plus" />
                  </button>}

                  <ModelPickerPill
                    entries={entries}
                    provider={provider}
                    disabled={running}
                    onOpenSettings={onOpenSettings}
                    onRefreshSettings={onRefreshSettings}
                  />

                  <ContextTokenMeter
                    historyTokens={tokenStats.historyTokens}
                    draftTokens={tokenStats.draftTokens}
                    limit={tokenStats.limit}
                  />
                </div>

                <div className="awb-composer-right">
                  <ReasoningEffortPill disabled={running} />
                  <span className="awb-mode-pill-mini" title={wbMode === 'work' ? '工作模式 · 可调用工具' : '聊天模式'}>
                    <Icon name={wbMode === 'work' ? 'terminal' : 'shield'} />
                    <span>{wbMode === 'work' ? '工作' : '聊天'}</span>
                  </span>
                  <button
                    type={running ? 'button' : 'submit'}
                    className={`awb-send-round ${running ? 'awb-stop-unified' : 'primary'}`}
                    aria-label={running ? '截停当前回复' : '发送消息'}
                    title={running ? '截停当前回复 (Esc)' : '发送消息 (Enter)'}
                    disabled={!running && !draft.trim()}
                    onClick={running ? event => { event.preventDefault(); void handleStop(); } : undefined}
                  >
                    <Icon name={running ? 'stop' : 'send'} />
                    {running && <span>停止</span>}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>

        {/* 3. RIGHT LIVE OVERVIEW & WORKBENCH PANEL */}
        {inspectorOpen && (
          <aside className="awb-inspector awb-hub-right" aria-label="右侧工作概览面板">
            <div className="awb-hub-right-head">
              <div className="awb-hub-right-title">
                <strong>{activeSession?.title || '工作概览'}</strong>
                <span className={`awb-live-pill${running ? ' is-running' : ''}`}>
                  <span className="awb-dot is-ready" aria-hidden="true" />
                  {running ? 'Live' : '就绪'}
                </span>
              </div>
              <button type="button" className="quiet awb-icon-xs" title="收起面板 (])" onClick={() => toggleInspectorOpen(false)}>
                <Icon name="close" />
              </button>
            </div>

            <MotionSwitch className="awb-hub-right-tabs" role="tablist" aria-label="右侧面板标签">
              {[
                ['overview', '概览', planTasks.length],
                ['trace', '轨迹', callStats.total],
                ['tools', '插件', enabledMcpCount + enabledSkillCount],
                ['env', '环境', 0],
              ].map(([id, label, count]) => (
                <button key={id} type="button" role="tab" aria-selected={rightTab === id}
                  className={rightTab === id ? 'is-active' : ''}
                  onClick={() => setRightTab(id)}>
                  <span>{label}</span>
                  {count > 0 && <small>{count}</small>}
                </button>
              ))}
            </MotionSwitch>

            <div className="awb-hub-right-body">
              {rightTab === 'overview' && (
                <div className="awb-overview-stack">
                  <div className="awb-goal-card">
                    <span className="awb-card-kicker">当前目标</span>
                    <strong>{activeSession?.title || '未命名对话'}</strong>
                    <p className="muted">
                      模型：{displayModel} · 上下文 {formatCompactTokens(tokenStats.total)} / {formatCompactTokens(tokenStats.limit)}
                    </p>
                  </div>

                  {planTasks.length > 0 && (
                    <div className="awb-plan-box">
                      <div className="awb-rail-head">
                        <span>{donePlanCount} / {planTasks.length} 项任务已完成</span>
                        <span>{Math.round((donePlanCount / planTasks.length) * 100)}%</span>
                      </div>
                      <ul className="awb-plan-list">
                        {planTasks.map((t, i) => (
                          <li key={`${t.title}-${i}`} data-status={t.status}>
                            <span className="awb-plan-dot" aria-hidden="true" />
                            <span>{t.title}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="awb-stat-grid">
                    <div><strong>{messages.length}</strong><span>消息</span></div>
                    <div data-tone="ok"><strong>{callStats.ok}</strong><span>成功调用</span></div>
                    <div><strong>{enabledMcpCount}</strong><span>MCP</span></div>
                    <div><strong>{enabledSkillCount}</strong><span>技能</span></div>
                  </div>
                </div>
              )}

              {rightTab === 'trace' && (
                <div className="awb-overview-stack">
                  <div className="awb-stat-grid">
                    <div><strong>{callStats.total}</strong><span>总调用</span></div>
                    <div data-tone="ok"><strong>{callStats.ok}</strong><span>成功</span></div>
                    <div data-tone="warn"><strong>{callStats.rejected}</strong><span>拒绝</span></div>
                    <div data-tone="error"><strong>{callStats.error}</strong><span>失败</span></div>
                  </div>
                  {effectiveCall ? (
                    <div className="awb-inspector-detail">
                      <div className="awb-inspector-title">
                        <code>{effectiveCall.name}</code>
                        <span className="awb-call-badge" data-tone={statusMeta(effectiveCall.status).tone}>
                          {statusMeta(effectiveCall.status).label}
                        </span>
                      </div>
                      {typeof effectiveCall.durationMs === 'number' && (
                        <div className="awb-inspector-meta">耗时 {effectiveCall.durationMs} ms</div>
                      )}
                      {typeof effectiveCall.result?.dataUrl === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(effectiveCall.result.dataUrl) && (
                        <div className="awb-detail-block">
                          <span>屏幕画面（{effectiveCall.result.width}×{effectiveCall.result.height}）</span>
                          <FigureZoom><img className="awb-screenshot-img" src={effectiveCall.result.dataUrl} alt="桌面截图预览" /></FigureZoom>
                        </div>
                      )}
                      <div className="awb-detail-block">
                        <span>调用参数</span>
                        <pre>{formatValue(effectiveCall.args)}</pre>
                      </div>
                      <div className="awb-detail-block">
                        <span>输出结果</span>
                        <pre>{effectiveCall.result?.dataUrl
                          ? `${effectiveCall.result.name || '主屏幕'} · ${effectiveCall.result.width}×${effectiveCall.result.height}`
                          : formatValue(effectiveCall.result)}</pre>
                      </div>
                    </div>
                  ) : (
                    <div className="awb-inspector-empty">
                      <span className="awb-inspector-empty-icon"><Icon name="sliders" /></span>
                      <p>暂无工具调用记录</p>
                    </div>
                  )}
                </div>
              )}

              {rightTab === 'tools' && (
                <div className="awb-overview-stack">
                  <div className="awb-rail-section">
                    <div className="awb-rail-head">
                      <span>MCP 服务（{mcpServers.length}）</span>
                      <button type="button" className="quiet awb-link-xs" onClick={() => setMcpDialog({})}>+ 添加</button>
                    </div>
                    <div className="awb-mcp-list">
                      {!mcpServers.length ? (
                        <p className="awb-rail-empty">暂无 MCP 服务</p>
                      ) : mcpServers.map(server => {
                        const diag = diagResults[server.id];
                        const ok = diag ? diag.ok : server.status?.connected;
                        const toolsOpen = expandedToolsId === server.id && diag?.tools?.length > 0;
                        return (
                          <div key={server.id} className={`awb-mcp-card${!server.enabled ? ' is-disabled' : ''}`}>
                            <div className="awb-mcp-top">
                              <span className={`awb-dot${ok ? ' is-ready' : (diag && !diag.ok ? ' is-err' : '')}`} />
                              <strong className="awb-mcp-name">{server.name}</strong>
                              <span className="awb-mcp-badge" data-transport={server.transport}>
                                {server.transport === 'http' ? 'HTTP' : 'Stdio'}
                              </span>
                            </div>
                            <div className="awb-mcp-target" title={server.transport === 'http' ? server.url : `${server.command} ${(server.args || []).join(' ')}`}>
                              {server.transport === 'http' ? server.url : `${server.command} ${(server.args || []).join(' ')}`}
                            </div>
                            {diag && (
                              <button type="button"
                                className={`awb-mcp-diag${diag.ok ? ' is-ok' : ' is-err'}`}
                                onClick={() => {
                                  if (diag.ok && diag.tools?.length) {
                                    setExpandedToolsId(curr => curr === server.id ? '' : server.id);
                                  }
                                }}>
                                <span>
                                  {diag.ok
                                    ? `健康 · ${diag.latencyMs}ms · ${diag.toolCount} 工具`
                                    : `连接失败：${diag.error}`}
                                </span>
                                {diag.ok && diag.tools?.length > 0 && (
                                  <Icon name={toolsOpen ? 'chevronDown' : 'chevronRight'} />
                                )}
                              </button>
                            )}
                            {toolsOpen && (
                              <div className="awb-mcp-tools-list">
                                {diag.tools.slice(0, 8).map(t => (
                                  <div key={t.name} className="awb-mcp-tool-item">
                                    <code>{t.name}</code>
                                    {t.description && <span>{t.description}</span>}
                                  </div>
                                ))}
                              </div>
                            )}
                            <div className="awb-mcp-actions">
                              <button type="button" className="quiet awb-link-xs" onClick={() => handleToggleMcp(server)}>
                                {server.enabled ? '停用' : '启用'}
                              </button>
                              <button type="button" className="quiet awb-link-xs" disabled={Boolean(diagnosingId)}
                                onClick={() => handleDiagnoseMcp(server)}>
                                {diagnosingId === server.id ? '诊断中…' : '诊断'}
                              </button>
                              <button type="button" className="quiet awb-link-xs" onClick={() => setMcpDialog({ server })}>编辑</button>
                              <button type="button" className="quiet awb-link-xs awb-danger"
                                onClick={() => void handleDeleteMcp(server.id)}>
                                {confirmMcpId === server.id ? '确认删除' : '删除'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="awb-rail-section">
                    <div className="awb-rail-head">
                      <span>SKILL.md（{enabledSkillCount}/{skills.length}）</span>
                      <button type="button" className="quiet awb-link-xs" onClick={() => onOpenSettings?.('skills')}>管理</button>
                    </div>
                    <div className="awb-skill-list">
                      {skills.slice(0, 12).map(skill => (
                        <label key={skill.id} className="awb-skill-row">
                          <input type="checkbox" checked={Boolean(skill.enabled)} onChange={() => void handleToggleSkill(skill)} />
                          <span>{skill.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {rightTab === 'env' && (
                <div className="awb-overview-stack">
                  {isMobileRuntime() ? (
                    <div className="awb-rail-section">
                      <div className="awb-rail-head">
                        <span>移动端运行模式</span>
                      </div>
                      <div className="awb-computer-card">
                        <p>手机端与平板端仅通过 API Key 直连模型服务，不支持本机 CLI、本地磁盘目录挂载与桌面截屏操控。</p>
                      </div>
                    </div>
                  ) : <>
                    <div className="awb-rail-section">
                      <div className="awb-rail-head">
                        <span>工作目录</span>
                        <button type="button" className="quiet awb-link-xs" disabled={running} onClick={handlePickCwd}>选择目录</button>
                      </div>
                      <div className="awb-cwd-box" title={activeSession?.cwd || '未选择目录'}>
                        {activeSession?.cwd || '未绑定目录'}
                      </div>
                    </div>

                    <div className="awb-rail-section">
                      <div className="awb-rail-head">
                        <span>电脑操控</span>
                        <button type="button" className={`awb-toggle-pill${computer.enabled ? ' is-on' : ''}`}
                          disabled={computerBusy || computer.supported === false}
                          onClick={handleToggleComputer}>
                          <span className="awb-toggle-dot" aria-hidden="true" />
                          {computer.enabled ? '已开启' : '已关闭'}
                        </button>
                      </div>
                      <div className="awb-computer-card">
                        <p>{computer.enabled ? '执行敏感操作前会弹出确认卡片' : '当前已关闭桌面操控权限'}</p>
                        {computer.enabled && (
                          <button type="button" className="quiet awb-link-xs" disabled={computerBusy}
                            onClick={handleTestScreenshot}>
                            <Icon name="eye" /><span>测试截屏</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </>}

                  <div className="awb-rail-section">
                    <div className="awb-rail-head">
                      <span>模型与接入</span>
                      <button type="button" className="quiet awb-link-xs" onClick={() => onOpenSettings?.('agents')}>前往设置</button>
                    </div>
                    <div className="awb-cwd-box">
                      {activeEntry?.label || '未选择引擎'}{activeEntry?.model ? ` · ${activeEntry.model}` : '（默认模型）'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {mcpDialog && (
        <McpServerModal
          initial={mcpDialog.server}
          onClose={() => setMcpDialog(null)}
          onSaved={async saved => {
            await refreshExtras();
            if (saved?.id) setDiagResults(prev => ({ ...prev, [saved.id]: undefined }));
          }}
        />
      )}
    </section>
  );
}
