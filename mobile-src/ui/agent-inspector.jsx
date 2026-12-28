import { useMemo } from 'react';
import { Icon } from '../icons.jsx';
import { FigureZoom } from './figure-zoom.jsx';
import { MotionSwitch } from './motion-switch.jsx';
import { formatCompactTokens } from './composer-controls.jsx';
import {
  formatActivityDuration,
  friendlyActivityError,
  getActivityMeta,
  getActivityStatus,
  humanizeExtensionTool,
  summarizeActivityArgs,
  summarizeActivityResult,
} from '../agent-activity.mjs';
import './agent-inspector.css';

function Section({ title, meta, action, children }) {
  return (
    <section className="awi-section">
      <header className="awi-section-head">
        <h3>{title}</h3>
        {meta !== undefined && <span className="awi-meta">{meta}</span>}
        {action}
      </header>
      {children}
    </section>
  );
}

function Action({ icon, children, ...rest }) {
  return <button type="button" className="awi-action" {...rest}>{icon && <Icon name={icon} />}{children}</button>;
}

function Empty({ icon, title, hint }) {
  return (
    <div className="awi-empty">
      <span className="awi-empty-icon" aria-hidden="true"><Icon name={icon} /></span>
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
    </div>
  );
}

function Switch({ checked, label, disabled, onChange }) {
  return <input type="checkbox" role="switch" className="awi-switch" aria-label={label} checked={Boolean(checked)}
    disabled={disabled} onChange={onChange} />;
}

function SummarySections({ sections }) {
  if (!sections?.length) return null;
  return (
    <div className="awi-summary">
      {sections.map((sec, i) => (
        <div key={i} className="awi-summary-block">
          {sec.title && <span className="awi-summary-title">{sec.title}</span>}
          {sec.type === 'kv' && (
            <dl className="awi-kv awi-kv-tight">
              {sec.rows.map(row => (
                <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>
              ))}
            </dl>
          )}
          {sec.type === 'list' && (
            <ul className="awi-bullets">
              {sec.items.map((item, j) => <li key={j}>{item}</li>)}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

function CallRow({ call, active, onSelect }) {
  const meta = getActivityMeta(call.name);
  const status = getActivityStatus(call.status);
  return (
    <button type="button" className="awi-call" data-tone={status.tone} aria-current={active || undefined} onClick={() => onSelect(call)}>
      <span className="awi-call-icon" aria-hidden="true"><Icon name={meta.icon} /></span>
      <span className="awi-call-copy">
        <strong>{meta.label}</strong>
        <span>{formatActivityDuration(call.durationMs) || status.label}</span>
      </span>
    </button>
  );
}

function folderLabel(path) {
  if (!path) return '未绑定目录';
  const parts = String(path).split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || path;
}

export function AgentInspector({
  tab, onTab, onClose, session, running, approvals, messageCount, model, entry, tokens,
  planTasks, donePlanCount, calls, stats, call, onSelectCall,
  mcpServers, diagResults, diagnosingId, expandedToolsId, onExpandTools, confirmMcpId,
  onAddMcp, onEditMcp, onToggleMcp, onDiagnoseMcp, onDeleteMcp, enabledMcpCount,
  skills, enabledSkillCount, onToggleSkill,
  computer, computerBusy, onToggleComputer, onScreenshot, onPickCwd, onOpenSettings, mobile = false,
}) {
  const recent = useMemo(() => calls.slice(-30).reverse(), [calls]);
  const planPct = planTasks.length ? Math.round((donePlanCount / planTasks.length) * 100) : 0;
  const tokenPct = tokens.limit ? Math.min(100, (tokens.total / tokens.limit) * 100) : 0;
  const state = approvals > 0 ? ['warn', `${approvals} 项待确认`] : running ? ['info', '进行中'] : ['ok', '就绪'];
  const tabs = [
    ['overview', '概览', planTasks.length],
    ['trace', '过程', stats.total],
    ['tools', '工具', enabledMcpCount + enabledSkillCount],
    ['env', '环境', 0],
  ];
  const detail = call ? summarizeActivityResult(call.name, call.result, call.status) : null;
  const argRows = call ? summarizeActivityArgs(call.name, call.args) : [];

  function moveTab(event) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (tabs.findIndex(t => t[0] === tab) + step + tabs.length) % tabs.length;
    onTab(tabs[next][0]);
    event.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus();
  }

  const openCall = item => { onSelectCall(item); onTab('trace'); };
  const engineLine = [entry?.label || '未选择助手', entry?.model || model || '默认模型'].filter(Boolean).join(' · ');

  return (
    <aside className="awb-inspector awb-hub-right awi" aria-label="右侧工作概览面板">
      <header className="awi-head">
        <strong>工作面板</strong>
        <span className="awi-state" data-tone={state[0]}><i aria-hidden="true" />{state[1]}</span>
        <button type="button" className="awi-icon-btn" aria-label="收起面板" title="收起面板 (])" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      <div className="awi-tabs-wrap" onKeyDown={moveTab}>
        <MotionSwitch className="awi-tabs" role="tablist" aria-label="右侧面板标签">
          {tabs.map(([id, label, count]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1}
              onClick={() => onTab(id)}>
              <span>{label}</span>
              {count > 0 && <small>{count}</small>}
            </button>
          ))}
        </MotionSwitch>
      </div>

      <div className="awi-body" key={tab} role="tabpanel">
        {tab === 'overview' && <>
          <section className="awi-goal">
            <span className="awi-kicker">当前课题</span>
            <strong>{session?.title || '未命名对话'}</strong>
            <button type="button" className="awi-model" onClick={() => onOpenSettings?.('agents')} title="管理模型接入">
              <Icon name="agent" />
              <span className="awi-model-name">{engineLine}</span>
              <Icon name="chevronRight" />
            </button>
            <div className="awi-meter" data-high={tokenPct > 80 || undefined}>
              <div className="awi-meter-label">
                <span>对话容量</span>
                <span>{formatCompactTokens(tokens.total)} / {formatCompactTokens(tokens.limit)}</span>
              </div>
              <div className="awi-bar" role="progressbar" aria-label="对话容量占用" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(tokenPct)}>
                <b style={{ width: `${Math.max(tokenPct, tokens.total ? 1.5 : 0)}%` }} />
              </div>
            </div>
          </section>

          <div className="awi-stats">
            <div className="awi-stat"><Icon name="discussion" /><strong>{messageCount}</strong><span>消息</span></div>
            <button type="button" className="awi-stat" data-tone={stats.error ? 'error' : 'ok'} onClick={() => onTab('trace')}>
              <Icon name="bolt" /><strong>{stats.ok}<small>/{stats.total}</small></strong><span>已完成操作</span>
            </button>
            <button type="button" className="awi-stat" onClick={() => onTab('tools')}>
              <Icon name="connection" /><strong>{enabledMcpCount}</strong><span>扩展服务</span>
            </button>
            <button type="button" className="awi-stat" onClick={() => onTab('tools')}>
              <Icon name="skill" /><strong>{enabledSkillCount}</strong><span>已启用技能</span>
            </button>
          </div>

          {planTasks.length > 0 && (
            <Section title="执行计划" meta={`${donePlanCount}/${planTasks.length}`}>
              <div className="awi-bar"><b style={{ width: `${planPct}%` }} /></div>
              <ol className="awi-plan">
                {planTasks.map((t, i) => (
                  <li key={`${t.title}-${i}`} data-status={t.status}>
                    <span className="awi-plan-mark" aria-hidden="true">{t.status === 'done' && <Icon name="check" />}</span>
                    <span>{t.title}</span>
                  </li>
                ))}
              </ol>
            </Section>
          )}

          <Section title="最近操作" action={calls.length > 0 && <Action onClick={() => onTab('trace')}>全部</Action>}>
            {recent.length ? (
              <div className="awi-list">
                {recent.slice(0, 4).map((item, i) => <CallRow key={item.id || i} call={item} onSelect={openCall} />)}
              </div>
            ) : <p className="awi-hint">助手开始检索、读写文件或调用扩展后，过程会显示在这里。</p>}
          </Section>

          <Section title="工作环境" action={<Action onClick={() => onTab('env')}>查看</Action>}>
            <dl className="awi-kv">
              {!mobile && <div><dt>工作目录</dt><dd>{folderLabel(session?.cwd)}</dd></div>}
              {!mobile && <div><dt>电脑操控</dt><dd>{computer.enabled ? '已开启' : '已关闭'}</dd></div>}
              <div><dt>助手引擎</dt><dd>{entry?.label || '未选择'}</dd></div>
            </dl>
          </Section>
        </>}

        {tab === 'trace' && (calls.length || call ? <>
          <div className="awi-trace-summary">
            <div className="awi-split-bar" aria-hidden="true">
              {[['ok', stats.ok], ['warn', stats.rejected], ['error', stats.error]].map(([tone, n]) => n > 0 && (
                <b key={tone} data-tone={tone} style={{ flexGrow: n }} />
              ))}
            </div>
            <div className="awi-legend">
              <span data-tone="ok">成功 {stats.ok}</span>
              <span data-tone="warn">取消 {stats.rejected}</span>
              <span data-tone="error">未完成 {stats.error}</span>
            </div>
          </div>

          {recent.length > 0 && (
            <Section title="操作记录" meta={calls.length > recent.length ? `最近 ${recent.length}` : calls.length}>
              <div className="awi-list awi-call-list">
                {recent.map((item, i) => <CallRow key={item.id || i} call={item} active={item.id === call?.id} onSelect={onSelectCall} />)}
              </div>
            </Section>
          )}

          {call && (
            <section className="awi-detail" key={call.id}>
              <header className="awi-detail-head">
                <span className="awi-detail-icon" aria-hidden="true"><Icon name={getActivityMeta(call.name).icon} /></span>
                <div>
                  <strong>{getActivityMeta(call.name).label}</strong>
                  <span className="awi-badge" data-tone={getActivityStatus(call.status).tone}>{getActivityStatus(call.status).label}</span>
                </div>
              </header>
              {typeof call.durationMs === 'number' && <p className="awi-hint"><Icon name="history" />耗时 {formatActivityDuration(call.durationMs)}</p>}
              {call.status === 'error' && typeof call.result === 'string' && (
                <p className="awi-note awi-note-warn">{friendlyActivityError(call.result)}</p>
              )}
              {argRows.length > 0 && (
                <Section title="本次输入">
                  <dl className="awi-kv awi-kv-tight">
                    {argRows.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
                  </dl>
                </Section>
              )}
              {detail?.screenshot?.dataUrl && /^data:image\//i.test(detail.screenshot.dataUrl) && (
                <div className="awi-shot">
                  <span>{detail.headline}</span>
                  <FigureZoom><img className="awb-screenshot-img" src={detail.screenshot.dataUrl} alt="屏幕截图预览" /></FigureZoom>
                </div>
              )}
              {detail && !detail.screenshot && (
                <Section title="结果摘要">
                  <p className="awi-lead">{detail.headline}</p>
                  <SummarySections sections={detail.sections} />
                </Section>
              )}
            </section>
          )}
        </> : <Empty icon="history" title="暂无操作记录" hint="助手执行检索、读写或扩展调用后，这里会以可读摘要展示每一步。" />)}

        {tab === 'tools' && <>
          <Section title="扩展服务" meta={`${enabledMcpCount}/${mcpServers.length}`} action={<Action icon="plus" onClick={onAddMcp}>添加</Action>}>
            {!mcpServers.length ? (
              <Empty icon="connection" title="还没有扩展服务" hint="接入文献检索、数据库或自定义工具，让助手能帮你做更多重复性工作。" />
            ) : (
              <div className="awi-stack">
                {mcpServers.map(server => {
                  const diag = diagResults[server.id];
                  const ok = diag ? diag.ok : server.status?.connected;
                  const toolsOpen = expandedToolsId === server.id && diag?.tools?.length > 0;
                  return (
                    <article key={server.id} className="awi-mcp" data-off={!server.enabled || undefined}>
                      <div className="awi-mcp-top">
                        <span className="awi-mcp-icon" data-tone={ok ? 'ok' : diag && !diag.ok ? 'error' : 'idle'} aria-hidden="true">
                          <Icon name="connection" />
                        </span>
                        <div className="awi-mcp-copy">
                          <strong>{server.name}</strong>
                          <span>{ok ? `可用 · ${diag?.toolCount ?? server.status?.toolCount ?? 0} 项能力` : diag ? '连接异常' : '尚未检测'}</span>
                        </div>
                        <Switch checked={server.enabled} label={`启用 ${server.name}`} onChange={() => onToggleMcp(server)} />
                      </div>
                      {diag && (
                        <button type="button" className="awi-diag" data-tone={diag.ok ? 'ok' : 'error'}
                          aria-expanded={diag.ok && diag.tools?.length ? toolsOpen : undefined}
                          onClick={() => { if (diag.ok && diag.tools?.length) onExpandTools(curr => (curr === server.id ? '' : server.id)); }}>
                          <span>{diag.ok ? `响应 ${formatActivityDuration(diag.latencyMs) || '正常'}` : friendlyActivityError(diag.error)}</span>
                          {diag.ok && diag.tools?.length > 0 && <Icon name={toolsOpen ? 'chevronDown' : 'chevronRight'} />}
                        </button>
                      )}
                      {toolsOpen && (
                        <ul className="awi-tools">
                          {diag.tools.slice(0, 8).map(t => (
                            <li key={t.name}>
                              <strong>{humanizeExtensionTool(t.name, t.description)}</strong>
                              {t.description && <span>{t.description}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                      <footer className="awi-mcp-foot">
                        <Action icon="radar" disabled={Boolean(diagnosingId)} onClick={() => onDiagnoseMcp(server)}>
                          {diagnosingId === server.id ? '检测中…' : '检测连接'}
                        </Action>
                        <Action onClick={() => onEditMcp(server)}>编辑</Action>
                        <Action data-danger={confirmMcpId === server.id ? 'armed' : 'true'} onClick={() => void onDeleteMcp(server.id)}>
                          {confirmMcpId === server.id ? '确认删除' : '删除'}
                        </Action>
                      </footer>
                    </article>
                  );
                })}
              </div>
            )}
          </Section>

          <Section title="科研技能" meta={`${enabledSkillCount}/${skills.length}`} action={<Action onClick={() => onOpenSettings?.('skills')}>管理</Action>}>
            {skills.length ? (
              <div className="awi-list">
                {skills.slice(0, 12).map(skill => (
                  <label key={skill.id} className="awi-skill">
                    <Icon name="skill" />
                    <span>{skill.name}</span>
                    <Switch checked={skill.enabled} label={`启用 ${skill.name}`} onChange={() => void onToggleSkill(skill)} />
                  </label>
                ))}
              </div>
            ) : <p className="awi-hint">导入 SKILL.md 后，可在这里快速开关写作、制图等专项能力。</p>}
          </Section>
        </>}

        {tab === 'env' && <>
          <Section title="模型与接入" action={<Action onClick={() => onOpenSettings?.('agents')}>设置</Action>}>
            <div className="awi-env-card">
              <span className="awi-env-icon" aria-hidden="true"><Icon name="agent" /></span>
              <div>
                <strong>{entry?.label || '未选择引擎'}</strong>
                <span>{entry?.model || model || '默认模型'}</span>
              </div>
            </div>
          </Section>

          {mobile ? (
            <Section title="运行方式">
              <p className="awi-hint">手机与平板通过 API Key 连接模型服务，不支持本地目录挂载和桌面操控。</p>
            </Section>
          ) : <>
            <Section title="工作目录" action={<Action disabled={running} onClick={onPickCwd}>{session?.cwd ? '更换' : '选择'}</Action>}>
              <div className="awi-env-card">
                <span className="awi-env-icon" aria-hidden="true"><Icon name="repository" /></span>
                <div>
                  <strong>{folderLabel(session?.cwd)}</strong>
                  <span title={session?.cwd || ''}>{session?.cwd || '选择后，助手可读取该文件夹中的实验记录与文稿'}</span>
                </div>
              </div>
            </Section>

            <Section title="电脑操控">
              <div className="awi-env-card awi-env-stack">
                <div className="awi-env-row">
                  <span className="awi-env-icon" aria-hidden="true"><Icon name="system" /></span>
                  <div>
                    <strong>{computer.enabled ? '已开启' : '已关闭'}</strong>
                    <span>{computer.supported === false ? '当前系统不支持桌面操控'
                      : computer.enabled ? '涉及桌面点击或输入前会先征求你的确认' : '开启后，助手可查看屏幕并协助操作软件'}</span>
                  </div>
                  <Switch checked={computer.enabled} label="电脑操控" disabled={computerBusy || computer.supported === false}
                    onChange={onToggleComputer} />
                </div>
                {computer.enabled && (
                  <button type="button" className="awi-wide-btn" disabled={computerBusy} onClick={onScreenshot}>
                    <Icon name="eye" />测试截屏
                  </button>
                )}
              </div>
            </Section>
          </>}
        </>}
      </div>
    </aside>
  );
}