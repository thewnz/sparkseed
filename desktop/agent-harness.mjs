// Adapted from deepseek-ai/deepseek-harness (packages/core/agent-loop, MIT)
// and badlogic/pi-mono (pi-agent-core, MIT).
// Pure Session -> Turn -> Step loop with pluggable lifecycle hooks,
// parallel tool dispatch, AbortSignal cancellation, and approval gates.

import { parseJsonObject } from './agents.mjs';

export const DEFAULT_MAX_STEPS = 12;
export const DEFAULT_MAX_PARALLEL = 4;

/**
 * Normalize a model's raw response into either a final assistant message
 * or a batch of structured tool calls. Works uniformly across all API
 * models and local CLI agents (Codex, Claude Code, Kimi Code, Antigravity).
 */
export function stripThinkingBlocks(raw) {
  return String(raw ?? '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/^[\s\S]*<\/think(?:ing)?>/i, '')
    .trim();
}

export function compactHistory(history = [], maxChars = 7200) {
  if (!Array.isArray(history) || !history.length) return '';
  const lines = history.slice(-14).filter(Boolean).map(item =>
    `${item?.role === 'user' ? '用户' : '助手'}: ${String(item?.content || '').slice(0, 1000)}`
  );
  let total = lines.reduce((sum, l) => sum + l.length, 0);
  let dropped = 0;
  while (total > maxChars && lines.length > 4) {
    const removed = lines.shift();
    total -= removed.length;
    dropped += 1;
  }
  const head = dropped > 0 ? `（较早的 ${dropped} 条消息已自动压缩省略）\n` : '';
  return head + lines.join('\n');
}

export function parseHarnessResponse(raw) {
  const text = stripThinkingBlocks(raw);
  const parsed = parseJsonObject(text);
  if (parsed) {
    if (Array.isArray(parsed.tool_calls) && parsed.tool_calls.length > 0) {
      const toolCalls = parsed.tool_calls
        .filter(item => item && typeof item.name === 'string' && item.name.trim())
        .map((item, idx) => ({
          id: typeof item.id === 'string' && item.id ? item.id : `call_${Date.now()}_${idx}`,
          name: item.name.trim(),
          args: item.args && typeof item.args === 'object' && !Array.isArray(item.args)
            ? item.args
            : (item.arguments && typeof item.arguments === 'object' && !Array.isArray(item.arguments) ? item.arguments : {}),
        }));
      if (toolCalls.length > 0) {
        return {
          thought: typeof parsed.thought === 'string' ? parsed.thought.trim() : '',
          message: typeof parsed.message === 'string' ? parsed.message.trim() : '',
          toolCalls,
        };
      }
      const fallback = (typeof parsed.final === 'string' ? parsed.final : typeof parsed.message === 'string' ? parsed.message : text).trim();
      return { thought: typeof parsed.thought === 'string' ? parsed.thought.trim() : '', final: fallback, toolCalls: [] };
    }
    if (typeof parsed.final === 'string') {
      return {
        thought: typeof parsed.thought === 'string' ? parsed.thought.trim() : '',
        final: parsed.final.trim(),
        toolCalls: [],
      };
    }
    if (typeof parsed.message === 'string' && !parsed.tool_calls) {
      return {
        thought: typeof parsed.thought === 'string' ? parsed.thought.trim() : '',
        final: parsed.message.trim(),
        toolCalls: [],
      };
    }
  }
  return { thought: '', final: text, toolCalls: [] };
}

function buildToolCatalogText(tools) {
  if (!tools.length) return '（当前没有可用工具，请直接用中文回答用户问题。）';
  return tools.map(tool => {
    const schema = tool.parameters ? JSON.stringify(tool.parameters) : '{}';
    const badge = tool.requiresApproval ? ' [写操作：执行前需用户确认]' : ' [只读]';
    return `- ${tool.name}${badge}: ${tool.description}\n  参数 JSON Schema: ${schema}`;
  }).join('\n');
}

function formatToolResultForPrompt(result) {
  if (result && typeof result === 'object' && typeof result.dataUrl === 'string') {
    const { dataUrl: _omitted, ...meta } = result;
    return JSON.stringify({ ...meta, image: `[画面已捕获，未附带 base64；${result.width || '?'}x${result.height || '?'}]` });
  }
  return typeof result === 'string' ? result : JSON.stringify(result ?? '');
}

export function buildHarnessPrompt({ systemRole, skillsText = '', tools = [], history = [], userMessage, scratchSteps = [] }) {
  const sections = [
    systemRole,
    '你必须严格返回单个合法 JSON 对象（不要包裹在多余说明文字中）：',
    '1）需要调用工具时：\n{"thought":"简短思考","tool_calls":[{"name":"工具名","args":{...}}]}',
    '2）已完成或可直接回复时：\n{"thought":"简短思考（可空）","final":"面向用户的清晰中文回复（支持 Markdown）"}',
  ];
  if (skillsText) {
    sections.push('=== 已启用技能（SKILL.md） ===\n' + skillsText);
  }
  sections.push('=== 可用工具清单 ===\n' + buildToolCatalogText(tools));
  if (history.length > 0) {
    sections.push('=== 近期对话上下文 ===\n' + compactHistory(history));
  }
  sections.push('=== 当前用户请求 ===\n' + userMessage);
  if (scratchSteps.length > 0) {
    const trace = scratchSteps.map((step, i) => {
      const results = (step.calls || []).map(call => {
        const res = formatToolResultForPrompt(call.result);
        return `  • ${call.name}(${JSON.stringify(call.args || {})}) => [${call.status}] ${res.slice(0, 2400)}`;
      }).join('\n');
      return `第 ${i + 1} 步:${step.thought ? ' ' + step.thought : ''}\n${results}`;
    }).join('\n\n');
    sections.push('=== 本轮已执行步骤与工具返回值 ===\n' + trace + '\n\n请基于以上真实返回值继续调用下一步工具，或给出最终 final 回复。');
  }
  return sections.join('\n\n');
}

async function mapWithConcurrency(items, limit, worker) {
  const out = new Array(items.length);
  let cursor = 0;
  async function runner() {
    while (cursor < items.length) {
      const idx = cursor++;
      out[idx] = await worker(items[idx], idx);
    }
  }
  const count = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: count }, () => runner()));
  return out;
}

/**
 * Execute one full Turn of the agent loop.
 * Returns { final, steps, stopped, stepCount }.
 */
export async function runAgentTurn({
  systemRole,
  skillsText = '',
  tools = [],
  history = [],
  userMessage,
  invokeModel,
  hooks = {},
  signal,
  maxSteps = DEFAULT_MAX_STEPS,
  maxParallelToolCalls = DEFAULT_MAX_PARALLEL,
}) {
  const toolMap = new Map(tools.map(t => [t.name, t]));
  const steps = [];
  const emit = event => {
    try { hooks.onEvent?.(event); } catch {}
  };

  for (let stepIndex = 0; stepIndex < maxSteps; stepIndex++) {
    if (signal?.aborted) {
      return { final: '已停止执行。', steps, stopped: true, stepCount: stepIndex };
    }
    emit({ type: 'step_start', stepIndex });
    const prompt = buildHarnessPrompt({
      systemRole,
      skillsText,
      tools,
      history,
      userMessage,
      scratchSteps: steps,
    });
    const raw = await invokeModel(prompt, signal);
    if (signal?.aborted) {
      return { final: '已停止执行。', steps, stopped: true, stepCount: stepIndex + 1 };
    }
    const parsed = parseHarnessResponse(raw);

    if (!parsed.toolCalls.length) {
      emit({ type: 'final', stepIndex, text: parsed.final || '' });
      return {
        final: parsed.final || '（模型未返回内容）',
        steps,
        stopped: false,
        stepCount: stepIndex + 1,
      };
    }

    const stepRecord = {
      index: stepIndex,
      thought: parsed.thought || '',
      calls: [],
    };
    steps.push(stepRecord);
    emit({ type: 'thought', stepIndex, thought: stepRecord.thought, count: parsed.toolCalls.length });

    // Model-supplied ids may repeat; approvals and the UI key on these, so assign our own.
    const calls = parsed.toolCalls.map((call, i) => ({ ...call, id: `call_${stepIndex}_${i}` }));
    const callResults = await mapWithConcurrency(calls, maxParallelToolCalls, async call => {
      const startedAt = Date.now();
      if (signal?.aborted) {
        const record = { id: call.id, name: call.name, args: call.args, status: 'rejected', result: '用户已中断执行。', durationMs: 0 };
        emit({ type: 'tool_end', stepIndex, call: record });
        return record;
      }
      const tool = toolMap.get(call.name);
      if (!tool) {
        const record = { id: call.id, name: call.name, args: call.args, status: 'error', result: `未知工具：${call.name}`, durationMs: 0 };
        emit({ type: 'tool_end', stepIndex, call: record });
        return record;
      }

      emit({ type: 'tool_start', stepIndex, id: call.id, name: call.name, args: call.args });

      // Lifecycle hook: beforeToolCall (permission & confirmation gate)
      let decision = { allow: tool.requiresApproval ? 'confirm' : true };
      if (typeof hooks.beforeToolCall === 'function') {
        decision = await hooks.beforeToolCall(tool, call, signal);
      }

      if (decision?.allow === false) {
        const record = {
          id: call.id,
          name: call.name,
          args: call.args,
          status: 'denied',
          result: decision.reason || '操作被策略拒绝。',
          durationMs: Date.now() - startedAt,
        };
        emit({ type: 'tool_end', stepIndex, call: record });
        return record;
      }

      if (decision?.allow === 'confirm') {
        let preview;
        try {
          preview = decision.preview || (typeof tool.preview === 'function' ? await tool.preview(call.args) : {
            summary: `${tool.name}`,
            before: null,
            after: call.args,
          });
        } catch (error) {
          const record = {
            id: call.id,
            name: call.name,
            args: call.args,
            status: 'error',
            result: error?.message || String(error),
            durationMs: Date.now() - startedAt,
          };
          await hooks.afterToolCall?.(tool, call, record);
          emit({ type: 'tool_end', stepIndex, call: record });
          return record;
        }
        emit({ type: 'approval_required', stepIndex, id: call.id, name: call.name, args: call.args, preview });
        const approved = typeof hooks.requestApproval === 'function'
          ? await hooks.requestApproval({ id: call.id, name: call.name, args: call.args, preview }, signal)
          : false;
        if (!approved) {
          const record = {
            id: call.id,
            name: call.name,
            args: call.args,
            status: 'rejected',
            preview,
            result: signal?.aborted ? '用户已中断执行。' : '用户已拒绝本次修改。',
            durationMs: Date.now() - startedAt,
          };
          emit({ type: 'tool_end', stepIndex, call: record });
          return record;
        }
      }

      try {
        const value = await tool.execute(call.args, { signal });
        if (value && typeof value === 'object' && Array.isArray(value.__plan)) {
          emit({ type: 'plan_update', tasks: value.__plan });
        }
        const record = {
          id: call.id,
          name: call.name,
          args: call.args,
          status: 'ok',
          preview: decision?.preview,
          result: value,
          durationMs: Date.now() - startedAt,
        };
        await hooks.afterToolCall?.(tool, call, record);
        emit({ type: 'tool_end', stepIndex, call: record });
        return record;
      } catch (error) {
        const record = {
          id: call.id,
          name: call.name,
          args: call.args,
          status: 'error',
          result: error?.message || String(error),
          durationMs: Date.now() - startedAt,
        };
        await hooks.afterToolCall?.(tool, call, record);
        emit({ type: 'tool_end', stepIndex, call: record });
        return record;
      }
    });

    stepRecord.calls = callResults;
  }

  return {
    final: `已达到单轮最大执行步数（${maxSteps} 步），以上为已完成的所有工具结果。如需继续请直接告诉我。`,
    steps,
    stopped: false,
    stepCount: maxSteps,
  };
}
