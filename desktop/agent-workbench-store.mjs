// Isolated SQLite persistence for the unified Agent Workbench (对话 / 工作)
// and dual-transport MCP servers. Completely separate from Socratic `ideas`.

import { randomUUID } from 'node:crypto';

const safeJson = (value, fallback) => {
  try { return JSON.parse(value); } catch { return fallback; }
};

export function createAgentWorkbenchStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_sessions (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL CHECK(mode IN ('chat', 'work')),
      title TEXT NOT NULL,
      cwd TEXT NOT NULL DEFAULT '',
      created TEXT NOT NULL,
      updated TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agent_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      steps_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'done',
      created TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES agent_sessions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_agent_messages_session ON agent_messages(session_id, created);
    CREATE TABLE IF NOT EXISTS mcp_servers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      transport TEXT NOT NULL CHECK(transport IN ('stdio', 'http')),
      command TEXT NOT NULL DEFAULT '',
      args_json TEXT NOT NULL DEFAULT '[]',
      env_json TEXT NOT NULL DEFAULT '{}',
      url TEXT NOT NULL DEFAULT '',
      secret TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created TEXT NOT NULL,
      updated TEXT NOT NULL
    );
  `);

  function decodeMessage(row) {
    return {
      id: row.id,
      sessionId: row.session_id,
      role: row.role,
      content: row.content,
      steps: safeJson(row.steps_json, []),
      status: row.status,
      created: row.created,
    };
  }

  function decodeMcp(row) {
    return {
      id: row.id,
      name: row.name,
      transport: row.transport,
      command: row.command,
      args: safeJson(row.args_json, []),
      env: safeJson(row.env_json, {}),
      url: row.url,
      secret: row.secret,
      hasToken: Boolean(row.secret),
      enabled: Boolean(row.enabled),
      created: row.created,
      updated: row.updated,
    };
  }

  return {
    listSessions(mode) {
      const rows = mode
        ? db.prepare('SELECT * FROM agent_sessions WHERE mode = ? ORDER BY updated DESC, rowid DESC').all(mode)
        : db.prepare('SELECT * FROM agent_sessions ORDER BY updated DESC, rowid DESC').all();
      return rows.map(r => ({
        id: r.id,
        mode: r.mode,
        title: r.title,
        cwd: r.cwd,
        created: r.created,
        updated: r.updated,
      }));
    },
    getSession(id) {
      const row = db.prepare('SELECT * FROM agent_sessions WHERE id = ?').get(id);
      if (!row) return null;
      const messages = db.prepare('SELECT * FROM agent_messages WHERE session_id = ? ORDER BY created ASC, rowid ASC')
        .all(id).map(decodeMessage);
      return { id: row.id, mode: row.mode, title: row.title, cwd: row.cwd, created: row.created, updated: row.updated, messages };
    },
    createSession({ mode = 'chat', title = '', cwd = '' } = {}) {
      const safeMode = mode === 'work' ? 'work' : 'chat';
      const now = new Date().toISOString();
      const id = randomUUID();
      const name = String(title || '').trim().slice(0, 80) || (safeMode === 'work' ? '新工作会话' : '新对话');
      db.prepare('INSERT INTO agent_sessions (id, mode, title, cwd, created, updated) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, safeMode, name, String(cwd || ''), now, now);
      return { id, mode: safeMode, title: name, cwd: String(cwd || ''), created: now, updated: now, messages: [] };
    },
    updateSession(id, patch = {}) {
      const existing = db.prepare('SELECT * FROM agent_sessions WHERE id = ?').get(id);
      if (!existing) throw new Error('会话不存在。');
      const now = new Date().toISOString();
      const title = typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim().slice(0, 80) : existing.title;
      const cwd = typeof patch.cwd === 'string' ? patch.cwd.trim() : existing.cwd;
      db.prepare('UPDATE agent_sessions SET title = ?, cwd = ?, updated = ? WHERE id = ?').run(title, cwd, now, id);
      return { ...existing, title, cwd, updated: now };
    },
    removeSession(id) {
      db.prepare('DELETE FROM agent_sessions WHERE id = ?').run(id);
    },
    appendMessage(sessionId, { role, content, steps = [], status = 'done' }) {
      const now = new Date().toISOString();
      const id = randomUUID();
      const rawSteps = JSON.stringify(steps || []);
      const safeSteps = rawSteps.length > 260_000 ? '[]' : rawSteps;
      db.prepare('INSERT INTO agent_messages (id, session_id, role, content, steps_json, status, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, sessionId, role === 'assistant' ? 'assistant' : 'user', String(content ?? '').slice(0, 100_000), safeSteps, status, now);
      db.prepare('UPDATE agent_sessions SET updated = ? WHERE id = ?').run(now, sessionId);
      return { id, sessionId, role: role === 'assistant' ? 'assistant' : 'user', content: String(content ?? '').slice(0, 100_000), steps: safeSteps === '[]' ? [] : steps, status, created: now };
    },
    branchSession(sourceId, messageId) {
      const source = db.prepare('SELECT * FROM agent_sessions WHERE id = ?').get(sourceId);
      if (!source) throw new Error('原会话不存在。');
      const rows = db.prepare('SELECT * FROM agent_messages WHERE session_id = ? ORDER BY created ASC, rowid ASC').all(sourceId);
      const cutIndex = messageId ? rows.findIndex(r => r.id === messageId) : rows.length - 1;
      if (cutIndex < 0) throw new Error('找不到要分支的消息节点。');
      const slice = rows.slice(0, cutIndex + 1);
      const now = new Date().toISOString();
      const newId = randomUUID();
      const baseTitle = String(source.title || '新对话').replace(/（分支(?:\s*\d+)?）$/, '').trim();
      const newTitle = `${baseTitle}（分支）`.slice(0, 80);
      const insertSession = db.prepare('INSERT INTO agent_sessions (id, mode, title, cwd, created, updated) VALUES (?, ?, ?, ?, ?, ?)');
      const insertMsg = db.prepare('INSERT INTO agent_messages (id, session_id, role, content, steps_json, status, created) VALUES (?, ?, ?, ?, ?, ?, ?)');
      const runTx = fn => {
        const nested = db.isTransaction;
        const sp = nested ? 'sp_' + randomUUID().replaceAll('-', '') : '';
        db.exec(nested ? `SAVEPOINT ${sp}` : 'BEGIN IMMEDIATE');
        try {
          const val = fn();
          db.exec(nested ? `RELEASE SAVEPOINT ${sp}` : 'COMMIT');
          return val;
        } catch (err) {
          try {
            if (nested) {
              db.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
              db.exec(`RELEASE SAVEPOINT ${sp}`);
            } else if (db.isTransaction) {
              db.exec('ROLLBACK');
            }
          } catch {}
          throw err;
        }
      };
      runTx(() => {
        insertSession.run(newId, source.mode, newTitle, source.cwd || '', now, now);
        for (const r of slice) {
          insertMsg.run(randomUUID(), newId, r.role, r.content, r.steps_json, r.status, r.created);
        }
      });
      return this.getSession(newId);
    },
    rewindSession(sessionId, messageId, { inclusive = false } = {}) {
      const source = db.prepare('SELECT * FROM agent_sessions WHERE id = ?').get(sessionId);
      if (!source) throw new Error('会话不存在。');
      const rows = db.prepare('SELECT id, role, content, rowid FROM agent_messages WHERE session_id = ? ORDER BY created ASC, rowid ASC').all(sessionId);
      const targetIndex = rows.findIndex(r => r.id === messageId);
      if (targetIndex < 0) throw new Error('找不到要回退的消息节点。');
      const deleteFrom = inclusive ? targetIndex : targetIndex + 1;
      const toRemove = rows.slice(deleteFrom);
      const removedPrompt = inclusive && rows[targetIndex]?.role === 'user' ? rows[targetIndex].content : '';
      const now = new Date().toISOString();
      const delStmt = db.prepare('DELETE FROM agent_messages WHERE id = ? AND session_id = ?');
      const runTx = fn => {
        const nested = db.isTransaction;
        const sp = nested ? 'sp_' + randomUUID().replaceAll('-', '') : '';
        db.exec(nested ? `SAVEPOINT ${sp}` : 'BEGIN IMMEDIATE');
        try {
          const val = fn();
          db.exec(nested ? `RELEASE SAVEPOINT ${sp}` : 'COMMIT');
          return val;
        } catch (err) {
          try {
            if (nested) {
              db.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
              db.exec(`RELEASE SAVEPOINT ${sp}`);
            } else if (db.isTransaction) {
              db.exec('ROLLBACK');
            }
          } catch {}
          throw err;
        }
      };
      runTx(() => {
        for (const r of toRemove) delStmt.run(r.id, sessionId);
        db.prepare('UPDATE agent_sessions SET updated = ? WHERE id = ?').run(now, sessionId);
      });
      return { session: this.getSession(sessionId), removedCount: toRemove.length, removedPrompt };
    },
    listMcpServers({ includeSecrets = false } = {}) {
      const rows = db.prepare('SELECT * FROM mcp_servers ORDER BY created DESC, rowid DESC').all().map(decodeMcp);
      if (includeSecrets) return rows;
      return rows.map(({ secret: _secret, ...rest }) => rest);
    },
    saveMcpServer(input, sealedSecret) {
      const now = new Date().toISOString();
      const existing = input?.id ? db.prepare('SELECT * FROM mcp_servers WHERE id = ?').get(input.id) : null;
      const id = existing?.id || randomUUID();
      const urlChanged = Boolean(existing && (existing.transport !== input.transport || (input.transport === 'http' && existing.url !== (input.url || ''))));
      const secret = input?.clearToken
        ? ''
        : (sealedSecret !== undefined ? sealedSecret : (urlChanged ? '' : (existing?.secret || '')));
      if (existing) {
        db.prepare(`UPDATE mcp_servers SET name=?, transport=?, command=?, args_json=?, env_json=?, url=?, secret=?, enabled=?, updated=? WHERE id=?`)
          .run(input.name, input.transport, input.command || '', JSON.stringify(input.args || []), JSON.stringify(input.env || {}), input.url || '', secret, input.enabled ? 1 : 0, now, id);
      } else {
        db.prepare(`INSERT INTO mcp_servers (id, name, transport, command, args_json, env_json, url, secret, enabled, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(id, input.name, input.transport, input.command || '', JSON.stringify(input.args || []), JSON.stringify(input.env || {}), input.url || '', secret, input.enabled ? 1 : 0, now, now);
      }
      const saved = decodeMcp(db.prepare('SELECT * FROM mcp_servers WHERE id = ?').get(id));
      const { secret: _s, ...pub } = saved;
      return pub;
    },
    setMcpEnabled(id, enabled) {
      const existing = db.prepare('SELECT * FROM mcp_servers WHERE id = ?').get(id);
      if (!existing) throw new Error('找不到该 MCP 服务。');
      const now = new Date().toISOString();
      db.prepare('UPDATE mcp_servers SET enabled = ?, updated = ? WHERE id = ?').run(enabled ? 1 : 0, now, id);
      const saved = decodeMcp(db.prepare('SELECT * FROM mcp_servers WHERE id = ?').get(id));
      const { secret: _s, ...pub } = saved;
      return pub;
    },
    removeMcpServer(id) {
      db.prepare('DELETE FROM mcp_servers WHERE id = ?').run(id);
    },
  };
}
