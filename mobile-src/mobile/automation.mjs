const KEY = 'automation';
const MAX_JOBS = 60;
const DEFAULTS = { mode: 'record', autoPlain: false, autoQuiz: false, autoTranslate: false, rules: {}, jobs: [] };

export function createMobileAutomation({ store, bridge, uid, nowIso, emit, hasModel }) {
  let chain = Promise.resolve();
  let running = false;

  async function load() {
    const raw = (await store.get(KEY, DEFAULTS)) || {};
    return { ...DEFAULTS, ...raw, jobs: Array.isArray(raw.jobs) ? raw.jobs : [] };
  }

  const view = state => ({ ...state, attention: state.jobs.filter(job => job.status === 'waiting' || job.status === 'failed').length });

  function mutate(fn) {
    const next = chain.then(async () => {
      const state = await load();
      fn(state);
      state.jobs = state.jobs.slice(0, MAX_JOBS);
      await store.set(KEY, state);
      const out = view(state);
      emit(out);
      return out;
    });
    chain = next.catch(() => {});
    return next;
  }

  const patchJob = (id, patch) => mutate(state => {
    const job = state.jobs.find(item => item.id === id);
    if (job) Object.assign(job, patch);
  });

  async function process() {
    if (running) return;
    running = true;
    try {
      while (true) {
        const state = await load();
        const job = [...state.jobs].reverse().find(item => item.status === 'queued' && (item.mode === 'act' || state.mode !== 'off'));
        if (!job) break;
        if (job.mode !== 'act' && state.mode !== 'act') {
          await patchJob(job.id, { status: 'waiting', stage: '待确认' });
          continue;
        }
        await patchJob(job.id, { status: 'running', stage: '正在执行', attempts: (job.attempts || 0) + 1 });
        try {
          if (job.kind === 'paper-plain') await bridge().generatePlain(job.subject_id, 1);
          else if (job.kind === 'paper-translate') {
            const res = await bridge().translatePaperFull({
              id: job.subject_id,
              onProgress: ev => {
                if (ev?.status === 'running') void patchJob(job.id, { stage: `正在后台翻译 ${ev.done}/${ev.total} 页` });
              },
            });
            if (res?.stopped) {
              await patchJob(job.id, { status: 'waiting', stage: '已停止，等待确认', error: null });
              continue;
            }
          }
          else await bridge().generateQuiz(job.subject_id);
          await patchJob(job.id, { status: 'ended', stage: '已完成', error: null, result: { ok: true } });
        } catch (err) {
          await patchJob(job.id, { status: 'failed', stage: '失败', error: String(err?.message || '任务没有完成。').slice(0, 300) });
        }
      }
    } finally {
      running = false;
    }
  }

  const kick = () => { void process().catch(() => {}); };

  async function scan(papers) {
    const state = await load();
    if (state.mode === 'off' || (!state.autoPlain && !state.autoQuiz && !state.autoTranslate) || !(await hasModel())) return view(state);
    const [plains, quizzes, qaChunks] = await Promise.all([store.get('plains', {}), store.get('quizzes', {}), store.get('paperQaChunks', {})]);
    const list = (papers || await bridge().listPapers()).filter(p => p?.status === 'ready').slice(0, 30);
    const out = await mutate(current => {
      const add = (paper, kind, title) => {
        if (current.jobs.some(job => job.kind === kind && job.subject_id === paper.id)) return;
        current.jobs.unshift({
          id: uid('auto'), kind, subject_type: 'paper', subject_id: paper.id, title, status: 'queued', stage: '排队中',
          mode: current.mode, attempts: 0, error: null, result: {}, created: nowIso(),
          mandate: { strength: 'inferred', rules: [kind] },
        });
      };
      for (const paper of list) {
        const name = String(paper.title || paper.filename || '论文').slice(0, 50);
        if (current.autoPlain && !plains[`${paper.id}:1`]?.text) add(paper, 'paper-plain', `生成《${name}》的摘要`);
        if (current.autoQuiz && !(quizzes[paper.id] || []).length) add(paper, 'paper-quiz', `为《${name}》生成自测题`);
        if (current.autoTranslate) {
          const total = Math.max(1, Number(paper.page_count) || 0);
          const indexed = Object.keys(qaChunks?.[paper.id] || {}).length;
          if (indexed < total) add(paper, 'paper-translate', `后台翻译《${name}》全文`);
        }
      }
    });
    kick();
    return out;
  }

  async function transition(id, from, patch) {
    const out = await mutate(state => {
      const job = state.jobs.find(item => item.id === id);
      if (!job || !from.includes(job.status)) throw new Error('这项任务的状态已经变化，请刷新后再试。');
      Object.assign(job, patch);
    });
    kick();
    return out.jobs.find(job => job.id === id);
  }

  return {
    scan,
    removeSubject: (subjectType, subjectId) => mutate(state => {
      state.jobs = state.jobs.filter(job => !(job.subject_type === subjectType && job.subject_id === subjectId));
    }),
    methods: {
      getAutomation: async () => {
        const state = await load();
        if (!running && state.jobs.some(job => job.status === 'running')) {
          return mutate(current => {
            for (const job of current.jobs) if (job.status === 'running') Object.assign(job, { status: 'waiting', stage: '已停止，等待确认' });
          });
        }
        return view(state);
      },
      saveAutomation: async input => {
        const out = await mutate(state => {
          if (['off', 'record', 'act'].includes(input?.mode)) state.mode = input.mode;
          if (input?.autoPlain !== undefined) state.autoPlain = input.autoPlain === true;
          if (input?.autoQuiz !== undefined) state.autoQuiz = input.autoQuiz === true;
          if (input?.autoTranslate !== undefined) state.autoTranslate = input.autoTranslate === true;
          if (state.mode !== 'act') {
            for (const job of state.jobs) {
              if (job.status === 'queued' && job.mode === 'act' && job.stage !== '已批准，等待执行') Object.assign(job, { status: 'waiting', mode: 'record', stage: '已切换为只记录，等待确认' });
            }
          }
        });
        return out.mode === 'act' ? scan() : out;
      },
      scanAutomation: () => scan(),
      approveAutomation: id => transition(id, ['waiting'], { status: 'queued', stage: '已批准，等待执行', mode: 'act', error: null }),
      retryAutomation: id => transition(id, ['failed', 'waiting'], { status: 'queued', stage: '等待重试', error: null }),
      dismissAutomation: id => transition(id, ['waiting', 'failed', 'queued'], { status: 'ended', stage: '已忽略', error: null, result: { dismissed: true } }),
    },
  };
}
