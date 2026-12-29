import { version as previewVersion } from '../package.json';
import { confirmResearchQuestion } from './research-question.mjs';
import { applyUpdateDecision, shouldPromptUpdate, updateKey } from '../desktop/update-policy.mjs';

const translatedPages = new Map();
let previewDefaultProvider = 'codex';
let previewTokenSharkChecks = 0;
const previewTokenShark = {
  id: 'ahau-tokenshark', label: '安农 Token鲨（校园网）', api: true, preset: false, campus: true, ready: false, installed: false,
  base: 'https://llmv1.ahau.edu.cn/v1', model: '', models: [], hasKey: false, options: {},
  placeholderBase: 'https://llmv1.ahau.edu.cn/v1', placeholderModel: '粘贴模型名称', hint: 'Token鲨需要在校园网内使用。', test: null,
};
let previewFlowState = null;
let previewResearchProfile = {
  soul: { text: '用中文讨论，每轮聚焦一个问题。', revision: 0, savedAt: null, history: [] },
  memory: { text: '研究问题：小样本时间序列估计。', revision: 0, savedAt: null, history: [] },
};
let previewSkills = [
  { id: 'sk-1', name: '顶会方法拆解', description: '按假设-模块-损失函数拆解论文核心方法', text: '逐段提炼方法假设、模型输入输出与损失函数。', scope: 'research', enabled: true, origin: '内置示例' },
];
let previewAutomationState = { mode: 'record', autoPlain: true, autoQuiz: false, autoTranslate: false };
const previewLanSync = {
  running: false,
  port: 43210,
  pin: '482916',
  address: '192.168.1.10',
  addresses: [{ name: 'WLAN', address: '192.168.1.10' }],
  scopes: ['ideas', 'notes', 'papers'],
  autoStart: false,
  idleMinutes: 30,
  devices: [],
  history: [],
  lastSyncAt: null,
  lastPeer: '',
  syncing: false,
  pending: [],
  transfer: null,
};
const previewLanListeners = new Set();
async function emitPreviewLan() {
  const status = await window.recorder.getLanSyncStatus();
  for (const cb of previewLanListeners) cb(status);
  return status;
}
const previewCloud = {
  signedIn: false, joined: false, deviceId: 'me', scopes: ['ideas', 'notes', 'papers'], auto: true,
  lastSyncAt: null, syncing: false, stage: '', error: '', devices: [], history: [], month: { bytes: 38 * 1024 * 1024, limit: 2 * 1024 ** 3 },
};
const previewCloudListeners = new Set();
function emitPreviewCloud() {
  const next = structuredClone(previewCloud);
  for (const cb of previewCloudListeners) cb(next);
  return next;
}
function previewCloudSync() {
  const at = new Date().toISOString();
  const result = { pulled: { ideas: 1, notes: 0 }, pushed: { papers: 1, translations: 3 }, syncedAt: at };
  previewCloud.lastSyncAt = at;
  previewCloud.history = [{ at, pulled: result.pulled, pushed: result.pushed }, ...previewCloud.history].slice(0, 6);
  return result;
}
async function previewCloudCall(action, payload) {
  const now = new Date().toISOString();
  const me = { id: 'me', name: '这台电脑', kind: 'desktop', lastSeenAt: now, self: true, online: true };
  const phone = { id: 'phone', name: '我的手机', kind: 'mobile', lastSeenAt: now, self: false, online: true };
  if (action === 'status') return structuredClone(previewCloud);
  if (action === 'enable') { Object.assign(previewCloud, { joined: true, devices: [me, phone] }); previewCloudSync(); }
  if (action === 'sync') {
    Object.assign(previewCloud, { syncing: true, stage: 'pulling' });
    emitPreviewCloud();
    await new Promise(r => setTimeout(r, 600));
    Object.assign(previewCloud, { syncing: false, stage: '' });
    const result = previewCloudSync();
    return { ...emitPreviewCloud(), result };
  }
  if (action === 'disable') Object.assign(previewCloud, { joined: false, devices: [] });
  if (action === 'configure') Object.assign(previewCloud, payload);
  return emitPreviewCloud();
}
const previewAccount = {
  signedIn: false, account: null, usage: null, error: '',
  meta: { policyVersion: '2026-12-28.3', operator: { name: '预览运营者', contact: 'support@example.com' }, methods: { email: true }, emailProvider: 'QQ 邮箱', registration: true, outdated: false },
};
const previewAccountListeners = new Set();
function emitPreviewAccount() {
  const next = structuredClone(previewAccount);
  for (const cb of previewAccountListeners) cb(next);
  return next;
}
function previewSignIn(email) {
  const now = new Date().toISOString();
  const days = Array.from({ length: 30 }, (_, i) => ({ day: new Date(Date.now() - (29 - i) * 86400000).toISOString().slice(0, 10), syncs: i % 4, bytes: (i % 4) * 600000, active: i % 3 !== 0 }));
  Object.assign(previewAccount, {
    signedIn: true,
    account: { id: 'acc', nickname: '研究者', email, createdAt: now, featureStats: false, sessions: [
      { id: 'me', name: '这台电脑', kind: 'desktop', self: true, online: true, lastSeenAt: now },
      { id: 'phone', name: '我的手机', kind: 'mobile', self: false, online: true, lastSeenAt: now },
    ] },
    usage: { days, total: { logins: 4, syncs: 45, bytes: 27e6, activeDays: 20, features: { ideas: 12, notes: 5, papers: 3, translations: 8, agent: 6 } }, month: { bytes: 27e6, limit: 2 * 1024 ** 3 } },
  });
  previewCloud.signedIn = true;
  emitPreviewCloud();
}
if (new URLSearchParams(globalThis.location?.search || '').has('account')) previewSignIn('re***@example.com');
const previewUsageStats = { enabled: true, noticed: !new URLSearchParams(globalThis.location?.search || '').has('usage') };
const previewUsageListeners = new Set();
async function previewAccountCall(action, payload = {}) {
  if (action === 'status') return structuredClone(previewAccount);
  if (action === 'overview') {
    const days = Array.from({ length: 30 }, (_, i) => ({ day: new Date(Date.now() - (29 - i) * 86400000).toISOString().slice(0, 10), pages: [0, 4, 9, 0, 12, 6, 2][i % 7], added: i % 4 }));
    return {
      ideas: 36, notes: 18, papers: 42, annotations: 57, translatedPapers: 27, translatedPages: 318, translatedChars: 412600,
      reading: { unread: 15, reading: 9, done: 18 }, days,
      recent: [
        { id: 'a', title: 'Attention Is All You Need', pages: 15, pageCount: 15, at: '' },
        { id: 'b', title: 'Deep Residual Learning for Image Recognition', pages: 8, pageCount: 12, at: '' },
        { id: 'c', title: 'Mamba: Linear-Time Sequence Modeling with Selective State Spaces', pages: 11, pageCount: 36, at: '' },
      ],
    };
  }
  if (['sendCode', 'sendVerifyCode', 'sendBindCode'].includes(action)) return { ...emitPreviewAccount(), resendAfter: 60 };
  const maskMail = e => { const [name, host] = e.split('@'); return `${name.slice(0, 2)}***@${host}`; };
  if (action === 'loginEmail') { previewSignIn(maskMail(payload.email)); return { ...emitPreviewAccount(), created: true }; }
  if (action === 'bindEmail') previewAccount.account.email = maskMail(payload.email);
  if (action === 'update') Object.assign(previewAccount.account, payload);
  if (action === 'revoke') previewAccount.account.sessions = previewAccount.account.sessions.filter(s => s.self || (payload !== 'others' && s.id !== payload));
  if (action === 'exportData') return { ...emitPreviewAccount(), data: { nickname: previewAccount.account.nickname } };
  if (action === 'logout' || action === 'deleteAccount') {
    Object.assign(previewAccount, { signedIn: false, account: null, usage: null });
    Object.assign(previewCloud, { signedIn: false, joined: false, devices: [], history: [], lastSyncAt: null });
    emitPreviewCloud();
  }
  return emitPreviewAccount();
}
let previewEvidence = [
  {
    id: 'claim-1',
    text: '分层抽样在类别不平衡的小样本时间序列下能显著降低估计方差',
    links: [
      { id: 'link-1', paper_id: 'p-ready', title: 'Koopman Operator Theory for Control', page: 1, relation: 'support', quote: 'We compare stratified and simple random sampling.', note: '实验第 3 节直接验证', available: true },
    ],
  },
];
let papers = [
  { id: 'p-ready', filename: 'koopman.pdf', title: 'Koopman Operator Theory for Control', author: 'Alexandre Mauroy',
    page_count: 1, status: 'ready', error: null, imported: '2026-11-10T09:00:00.000Z',
    doi: '10.1000/koopman', arxiv_id: '2401.00001', year: 2024, venue: 'IEEE TAC',
    abstract: 'A survey of Koopman operator methods for control.', source_url: '', pdf_url: '',
    favorite: 1, rating: 5, read_status: 'reading', categoryIds: ['c-koopman'] },
  { id: 'p-linked', filename: '', title: 'Deep Learning for Time Series Forecasting', author: 'Bryan Lim',
    page_count: 0, status: 'linked', error: null, imported: '2026-11-11T09:00:00.000Z',
    doi: '10.1000/timeseries', arxiv_id: '', year: 2021, venue: 'IJF',
    abstract: 'We review deep learning architectures for time series forecasting and discuss evaluation pitfalls.',
    source_url: 'https://doi.org/10.1000/timeseries', pdf_url: 'https://example.org/timeseries.pdf',
    favorite: 0, rating: 4, read_status: 'unread', categoryIds: ['c-series'] },
  { id: 'p-third', filename: 'control.pdf', title: 'Data-Driven Nonlinear Stabilization', author: 'Milan Korda',
    page_count: 1, status: 'ready', error: null, imported: '2026-11-12T09:00:00.000Z',
    doi: '10.1000/stabilization', arxiv_id: '', year: 2020, venue: 'Automatica',
    abstract: '', source_url: '', pdf_url: '', favorite: 0, rating: null, read_status: 'done', categoryIds: [] },
];
let categories = [
  { id: 'c-koopman', name: 'Koopman 方法', parentId: null, color: '#5451b0', count: 1 },
  { id: 'c-series', name: '时间序列', parentId: null, color: '#23644f', count: 1 },
  { id: 'c-control', name: '控制', parentId: 'c-koopman', color: '#87511e', count: 0 },
];
const listeners = new Set();
const annotationListeners = new Set();
const paperNoteListeners = new Set();
let annotations = [
  { id: 'a-1', paperId: 'p-ready', kind: 'highlight', page: 1, color: '#f2c94c',
    quote: 'small sample estimation', prefix: 'We study', suffix: 'for time series.',
    rects: [{ x: 0.105, y: 0.072, w: 0.25, h: 0.02 }], note: '', tags: [],
    created: new Date().toISOString(), updated: new Date().toISOString() },
];
let paperNote = { html: '', text: '', updated: null };
let readerLayout = { left: 215, right: 310, leftOpen: true, rightOpen: true };
let notes = [
  { id: 'n-1', title: '小样本估计讨论', html: '<p>分层抽样在类别不平衡时更稳。</p>', text: '分层抽样在类别不平衡时更稳。',
    sourceType: 'idea', sourceId: 'idea-1', tags: ['采样', '方法'], pinned: 1,
    created: '2026-11-10T09:00:00.000Z', updated: '2026-11-12T09:00:00.000Z' },
  { id: 'n-2', title: 'Koopman 谱方法', html: '<p>谱收敛与有限维近似。</p>', text: '谱收敛与有限维近似。',
    sourceType: 'manual', sourceId: '', tags: ['Koopman'], pinned: 0,
    created: '2026-11-11T09:00:00.000Z', updated: '2026-11-11T09:00:00.000Z' },
];
const noteListeners = new Set();
const memoryListeners = new Set();
const researchWorkListeners = new Set();
let previewSeq = 1;
const nextPreviewId = prefix => `${prefix}-${++previewSeq}-${Date.now()}`;
let criticalInsight = null;
const sourceSettings = {
  github: { id: 'github', label: 'GitHub', endpoint: 'https://api.githubcopilot.com/mcp/x/repos/readonly', tool: 'search_repositories' },
  scholar: { id: 'scholar', label: '学术搜索', endpoint: '', tool: '' },
  web: { id: 'web', label: '网页搜索', endpoint: '', tool: '' },
};
let triage = { type: '实证研究', context: '小样本时间序列估计', correctness: '假设合理', contributions: '分层抽样比较',
  clarity: '结构清楚', decision: 'continue', seconds: 86, updated: null };
let plain = { paper_id: 'p-ready', page: 1, kind: 'plain', supported: 1,
  text: '这一页说明小样本估计在温和假设下是一致的，并比较了分层抽样与简单随机抽样。',
  citations: [{ page: 1, quote: 'small sample estimation' }, { page: 1, quote: 'The estimator is consistent' }],
  created: new Date().toISOString() };
let glossary = [
  { id: 'g-1', paper_id: 'p-ready', term: '一致估计量', definition: '样本量增大时，估计值趋近真实参数。',
    page: 1, quote: 'The estimator is consistent under mild assumptions.', created: '' },
];
let quizCards = [
  { id: 'q-1', paper_id: 'p-ready', question: '这篇论文研究的核心问题是什么？',
    answer: '小样本时间序列估计，并比较分层抽样与简单随机抽样。', source_page: 1,
    source_quote: 'We study small sample estimation for time series.', due: new Date().toISOString(),
    interval: 0, ease: 2.5, reviews: 0 },
];
let memorySuggestions = [
  { id: 's-1', text: '长期关注小样本区间估计', kind: 'direction', evidence: '我希望先看反例，再讨论支持证据。',
    idea_id: 'idea-1', confidence: 0.9, status: 'pending', created: '', updated: '' },
  { id: 's-2', text: '偏好先读原文再看摘要', kind: 'habit', evidence: '摘要证据不足时先定位正文。',
    idea_id: 'idea-1', confidence: 0.75, status: 'accepted', created: '', updated: '' },
];
let automationJobs = [
  { id: 'j-1', kind: 'paper-plain', subject_type: 'paper', subject_id: 'p-ready', title: '生成《Koopman Operator Theory for Control》的摘要', status: 'waiting', stage: '待确认', mode: 'record', attempts: 1, requires_attention: 1, result: {}, error: null, created: new Date().toISOString() },
  { id: 'j-2', kind: 'paper-quiz', subject_type: 'paper', subject_id: 'p-linked', title: '为《Deep Learning for Time Series Forecasting》生成自测题', status: 'ended', stage: '已完成', mode: 'act', attempts: 1, requires_attention: 0, result: { ok: true }, error: null, created: new Date().toISOString() },
];
let memoryEntries = [
  { id: 'm-1', text: '长期关注小样本区间估计', reason: '讨论', idea_id: 'idea-1', status: 'active',
    created: new Date().toISOString(), kind: 'direction', strength: 1.8, hits: 4, last_seen: new Date().toISOString(),
    pinned: 1, merged_from: [] },
  { id: 'm-2', text: '偏好先读原文再看摘要', reason: '讨论', idea_id: 'idea-1', status: 'active',
    created: new Date().toISOString(), kind: 'habit', strength: 1.2, hits: 2, last_seen: new Date().toISOString(),
    pinned: 0, merged_from: [] },
  { id: 'm-3', text: '小样本估计需要报告置信区间', reason: '讨论', idea_id: 'idea-1', status: 'active',
    created: new Date().toISOString(), kind: 'method', strength: 1, hits: 1, last_seen: new Date().toISOString(),
    pinned: 0, merged_from: [] },
];
const notify = () => { for (const callback of listeners) callback(); };
const notifyAnnotations = () => { for (const callback of annotationListeners) callback('p-ready'); };
const notifyNotes = () => { for (const callback of noteListeners) callback(); };
const notifyMemory = () => { for (const callback of memoryListeners) callback(); };
const notifyResearchWork = () => { for (const callback of researchWorkListeners) callback(); };
const wait = value => new Promise(resolve => setTimeout(() => resolve(value), 600));
const searchResults = [
  { id: 'doi:10.1000/koopman', title: 'Koopman Operator Theory for Control', authors: ['Alexandre Mauroy', 'Igor Mezić'],
    year: 2024, venue: 'IEEE Transactions on Automatic Control', venueTier: 'top-journal', venueTierLabel: '顶刊',
    doi: '10.1000/koopman', arxiv: '2401.00001',
    abstract: 'We review Koopman operator methods and their use in data-driven control, with an emphasis on finite-dimensional approximations and spectral convergence.',
    url: 'https://doi.org/10.1000/koopman', pdfUrl: 'https://arxiv.org/pdf/2401.00001', source: 'arXiv',
    sources: ['OpenAlex', 'Crossref', 'arXiv'], citationCount: 42, openAccess: true,
    relevanceScore: 95, authorityScore: 76, matchedTerms: ['Koopman', 'operator', 'control', 'spectral'], citationRate: 14.0,
    impactFactor: 8.2, rankLabel: 'SCI Q1' },
  { id: 'doi:10.1000/deep-koopman-survey', title: 'Modern Koopman Theory for Dynamical Systems: A Comprehensive Survey', authors: ['Steven L. Brunton', 'Marko Budišić', 'Eurika Kaiser'],
    year: 2022, venue: 'SIAM Review', venueTier: 'top-journal', venueTierLabel: '顶刊',
    doi: '10.1000/deep-koopman-survey', arxiv: '2102.12086',
    abstract: 'A landmark survey covering Koopman operator theory, dynamic mode decomposition, neural embeddings, and control applications across science and engineering.',
    url: 'https://doi.org/10.1000/deep-koopman-survey', pdfUrl: 'https://arxiv.org/pdf/2102.12086', source: 'OpenAlex',
    sources: ['OpenAlex', 'Semantic Scholar', 'Crossref', 'DBLP'], citationCount: 1420, openAccess: true,
    relevanceScore: 96, authorityScore: 94, matchedTerms: ['Koopman', 'survey', 'control', 'neural'], citationRate: 284.0,
    impactFactor: 10.6, rankLabel: 'SCI Q1' },
  { id: 'doi:10.1000/edmd-nature', title: 'Data-Driven Discovery of Nonlinear Dynamical Systems via Extended DMD', authors: ['Steven L. Brunton', 'J. Nathan Kutz'],
    year: 2022, venue: 'Nature Communications', venueTier: 'top-journal', venueTierLabel: '顶刊',
    doi: '10.1000/edmd-nature', arxiv: '2203.01924',
    abstract: 'A comprehensive tutorial and open-source benchmark for Koopman embeddings and sparse identification of dynamical systems with reproducible Python code.',
    url: 'https://doi.org/10.1000/edmd-nature', pdfUrl: 'https://arxiv.org/pdf/2203.01924', source: 'OpenAlex',
    sources: ['OpenAlex', 'arXiv', 'Semantic Scholar', 'OpenAIRE'], citationCount: 386, openAccess: true,
    relevanceScore: 88, authorityScore: 91, matchedTerms: ['Koopman', 'dynamical systems', 'open-source'], citationRate: 77.2,
    impactFactor: 14.7, rankLabel: '中科院 1区' },
  { id: 'doi:10.1000/mpc-2025', title: 'Lightweight Koopman Model Predictive Control for Edge Robotics', authors: ['Lin Zhou', 'Wei Chen'],
    year: 2025, venue: 'Automatica', venueTier: 'top-journal', venueTierLabel: '顶刊',
    doi: '10.1000/mpc-2025', arxiv: '2502.04412',
    abstract: 'We design a lightweight real-time Koopman MPC controller deployable on embedded microcontrollers with verifiable stability guarantees.',
    url: 'https://doi.org/10.1000/mpc-2025', pdfUrl: 'https://arxiv.org/pdf/2502.04412', source: 'DBLP',
    sources: ['Crossref', 'DBLP', 'arXiv'], citationCount: 19, openAccess: true,
    relevanceScore: 91, authorityScore: 68, matchedTerms: ['Koopman', 'MPC', 'lightweight', 'control'], citationRate: 9.5,
    impactFactor: 6.4, rankLabel: 'SCI Q1' },
  { id: 'doi:10.1000/agri-disease-2025', title: 'Deep Spectral Koopman Networks for Crop Leaf Disease Progression Modeling', authors: ['Hao Wang', 'Yue Liu', 'Mei Zhang'],
    year: 2025, venue: 'Computers and Electronics in Agriculture', venueTier: 'top-journal', venueTierLabel: '顶刊',
    doi: '10.1000/agri-disease-2025', arxiv: '',
    abstract: '',
    url: 'https://doi.org/10.1000/agri-disease-2025', pdfUrl: '', source: 'PubMed',
    sources: ['PubMed', 'Europe PMC', 'OpenAlex'], citationCount: 28, openAccess: false,
    relevanceScore: 89, authorityScore: 79, matchedTerms: ['spectral', 'Koopman', 'crop'], citationRate: 14.0,
    impactFactor: 8.9, rankLabel: '中科院 1区' },
  { id: 'doi:10.1000/neurips-2024', title: 'Scalable Operator Learning with Equivariant Koopman Flows', authors: ['Y. Sato', 'K. Patel'],
    year: 2024, venue: 'NeurIPS', venueTier: 'top-conf', venueTierLabel: '顶会',
    doi: '10.1000/neurips-2024', arxiv: '2406.09912',
    abstract: 'Introduces an equivariant operator architecture that achieves state-of-the-art accuracy on PDE forecasting benchmarks.',
    url: 'https://doi.org/10.1000/neurips-2024', pdfUrl: 'https://arxiv.org/pdf/2406.09912', source: 'DBLP',
    sources: ['DBLP', 'arXiv', 'OpenAlex'], citationCount: 64, openAccess: true,
    relevanceScore: 86, authorityScore: 74, matchedTerms: ['operator', 'Koopman'], citationRate: 21.33,
    impactFactor: null, rankLabel: 'CCF A' },
  { id: 'doi:10.1000/timeseries', title: 'Deep Learning for Time Series Forecasting: A Survey', authors: ['Bryan Lim', 'Stefan Zohren'],
    year: 2021, venue: 'International Journal of Forecasting', venueTier: 'authoritative', venueTierLabel: '权威',
    doi: '10.1000/timeseries', arxiv: '',
    abstract: '',
    url: 'https://doi.org/10.1000/timeseries', pdfUrl: '', source: 'OpenAlex', sources: ['OpenAlex', 'Crossref'],
    citationCount: 218, openAccess: false,
    relevanceScore: 71, authorityScore: 73, matchedTerms: ['time series', 'forecasting', 'survey'], citationRate: 36.33,
    impactFactor: 7.9, rankLabel: 'SCI Q1' },
  { id: 'doi:10.1000/doaj-bio-2024', title: 'Open-Access Benchmark for Agricultural Sensor Time-Series Reconstruction', authors: ['Sofia Martinez', 'Lucas Silva'],
    year: 2024, venue: 'Sensors', venueTier: '', venueTierLabel: '',
    doi: '10.1000/doaj-bio-2024', arxiv: '',
    abstract: 'Provides a fully open-access multi-season greenhouse telemetry dataset and comparative baseline evaluations for operator-based forecasting.',
    url: 'https://doi.org/10.1000/doaj-bio-2024', pdfUrl: 'https://example.org/sensors-2024.pdf', source: 'DOAJ',
    sources: ['DOAJ', 'OpenAIRE'], citationCount: 16, openAccess: true,
    relevanceScore: 76, authorityScore: 34, matchedTerms: ['open-access', 'time-series', 'operator'], citationRate: 5.33,
    impactFactor: 3.9, rankLabel: 'SCI Q2' },
  { id: 'doi:10.1000/openaire-thesis', title: 'Spectral Stability Guarantees for Finite-Dimensional Koopman Approximations', authors: ['Clara Hoffmann'],
    year: 2023, venue: 'OpenAIRE Repository', venueTier: '', venueTierLabel: '',
    doi: '10.1000/openaire-thesis', arxiv: '',
    abstract: 'Doctoral monograph establishing error bounds and finite-section convergence criteria for data-driven operator approximations.',
    url: 'https://doi.org/10.1000/openaire-thesis', pdfUrl: 'https://example.org/thesis-2023.pdf', source: 'OpenAIRE',
    sources: ['OpenAIRE'], citationCount: 12, openAccess: true,
    relevanceScore: 84, authorityScore: 26, matchedTerms: ['spectral', 'Koopman', 'convergence'], citationRate: 3.0,
    impactFactor: null, rankLabel: '' },
  { id: 'doi:10.1000/pubmed-plant-2023', title: 'Longitudinal Phenotyping Dynamics in Controlled-Environment Crops', authors: ['R. Patel', 'K. Tanaka'],
    year: 2023, venue: 'Plant Phenomics', venueTier: 'top-journal', venueTierLabel: '顶刊',
    doi: '10.1000/pubmed-plant-2023', arxiv: '',
    abstract: 'Long-horizon physiological modeling linking environmental perturbations to canopy growth trajectories.',
    url: 'https://doi.org/10.1000/pubmed-plant-2023', pdfUrl: '', source: 'Europe PMC',
    sources: ['PubMed', 'Europe PMC'], citationCount: 54, openAccess: true,
    relevanceScore: 68, authorityScore: 77, matchedTerms: ['dynamics', 'modeling'], citationRate: 13.5,
    impactFactor: 7.6, rankLabel: '中科院 1区' },
];

const searchResultsPage2 = [
  { id: 'doi:10.1000/p2-dblp-2025', title: 'Transformer-Koopman Hybrid Architectures for Long-Horizon Control', authors: ['Ming Li', 'David Kim'],
    year: 2025, venue: 'NeurIPS', doi: '10.1000/p2-dblp-2025', arxiv: '2505.11820',
    abstract: 'Unifies self-attention token mixing with global linear operator rollouts for stable long-horizon planning.',
    url: 'https://doi.org/10.1000/p2-dblp-2025', pdfUrl: 'https://arxiv.org/pdf/2505.11820', source: 'DBLP',
    sources: ['DBLP', 'arXiv', 'OpenAlex'], citationCount: 31, openAccess: true,
    relevanceScore: 93, matchedTerms: ['Koopman', 'control', 'long-horizon'], citationRate: 15.5,
    impactFactor: 11.2, rankLabel: 'CCF A' },
  { id: 'doi:10.1000/p2-doaj-2024', title: 'Reproducible Open Datasets for Smart Agriculture Modeling', authors: ['Anna Novak', 'Wei Wu'],
    year: 2024, venue: 'Agronomy', doi: '10.1000/p2-doaj-2024', arxiv: '',
    abstract: 'Curates cross-regional open benchmarks for evaluating lightweight prediction models in smart farming.',
    url: 'https://doi.org/10.1000/p2-doaj-2024', pdfUrl: 'https://example.org/agronomy-2024.pdf', source: 'DOAJ',
    sources: ['DOAJ', 'Crossref'], citationCount: 22, openAccess: true,
    relevanceScore: 72, matchedTerms: ['open', 'lightweight', 'modeling'], citationRate: 7.33,
    impactFactor: 3.7, rankLabel: 'SCI Q2' },
];

window.recorder = {
  listPapers: async () => papers,
  onPapersChanged: callback => { listeners.add(callback); return () => listeners.delete(callback); },
  listPaperCategories: async () => categories,
  savePaperCategory: async input => {
    if (input.id) categories = categories.map(row => row.id === input.id ? { ...row, name: input.name, color: input.color } : row);
    else categories = [...categories, { id: 'c-' + Date.now(), name: input.name, parentId: input.parentId || null,
      color: input.color || '#8b5cf6', count: 0 }];
    notify();
    return categories;
  },
  removePaperCategory: async id => {
    const removed = new Set([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const row of categories) {
        if (row.parentId && removed.has(row.parentId) && !removed.has(row.id)) {
          removed.add(row.id);
          grew = true;
        }
      }
    }
    categories = categories.filter(row => !removed.has(row.id));
    papers = papers.map(row => ({ ...row, categoryIds: (row.categoryIds || []).filter(item => !removed.has(item)) }));
    notify();
    return categories;
  },
  removePaper: async id => {
    papers = papers.filter(row => row.id !== id);
    annotations = annotations.filter(item => item.paperId !== id);
    glossary = glossary.filter(item => item.paper_id !== id);
    quizCards = quizCards.filter(card => card.paper_id !== id);
    automationJobs = automationJobs.filter(job => !(job.subject_type === 'paper' && job.subject_id === id));
    notify();
    notifyAnnotations();
    return true;
  },
  assignPaperCategory: async (paperId, categoryId, assigned) => {
    papers = papers.map(row => {
      if (row.id !== paperId) return row;
      const ids = new Set(row.categoryIds || []);
      if (assigned) ids.add(categoryId); else ids.delete(categoryId);
      return { ...row, categoryIds: [...ids] };
    });
    notify();
  },
  setPaperFavorite: async (id, value) => {
    papers = papers.map(row => row.id === id ? { ...row, favorite: value ? 1 : 0 } : row); notify();
  },
  setPaperRating: async (id, value) => {
    papers = papers.map(row => row.id === id ? { ...row, rating: value } : row); notify();
  },
  setPaperReadStatus: async (id, value) => {
    papers = papers.map(row => row.id === id ? { ...row, read_status: value } : row); notify();
  },
  getPaperRatingConfig: async () => ({ hasEasyScholar: false }),
  savePaperRatingConfig: async () => {},
  getJournalRating: async () => ({ venue: 'IEEE TAC',
    entries: [{ key: 'sci', value: 'Q1' }, { key: 'sciif', value: '8.2' }],
    label: 'sci Q1 · sciif 8.2', fetchedAt: new Date().toISOString() }),
  classifyPaper: async () => wait({ categories: ['Koopman 方法', '时间序列', '新方向：谱方法'] }),
  importPapers: async () => ({ added: 0, duplicates: 0, errors: [] }),
  getFilePath: file => file?.path || '',
  getPaperSearchConfig: async () => ({
    sources: ['openalex', 'crossref', 'semantic', 'pubmed', 'europepmc', 'dblp', 'doaj', 'openaire', 'arxiv'],
    hasSemanticKey: false,
    hasOpenAlexKey: false,
    hasPubMedKey: false,
    hasTavilyKey: false,
    hasBraveKey: false,
  }),
  synthesizeSearch: async input => {
    await wait();
    const list = Array.isArray(input?.papers) ? input.papers : searchResults;
    const indexedIds = list.map(p => p.id);
    return {
      overview: `当前召回包含 SIAM Review、Nature Communications、IEEE TAC、Automatica 与 NeurIPS 等顶刊/顶会代表作 [1][2][3]。建议先精读高引综述建立理论框架，再结合近两年轻量化控制与交叉应用落地。`,
      keyThemes: [
        { label: '理论与综述脉络', detail: '覆盖算子谱收敛、有限维逼近与神经嵌入基准 [1][2]。', citations: [1, 2].filter(i => i <= indexedIds.length) },
        { label: '开源与可复现', detail: '多篇顶刊开放获取并附完整实验代码，适合直接复现 [3]。', citations: [3].filter(i => i <= indexedIds.length) },
        { label: '轻量与前沿应用', detail: '2024–2025 顶会与工程期刊重点聚焦嵌入式实时部署 [4][6]。', citations: [4, 6].filter(i => i <= indexedIds.length) },
      ],
      seminalWorks: [
        { index: 2, note: 'SIAM Review 高引综述 · 1420 次被引' },
        { index: 3, note: 'Nature Comm. · 开源基准教程' },
      ].filter(w => w.index <= indexedIds.length),
      openQuestions: ['版权受限的闭源论文仅列名称与官网地址，请点击「去官网」通过校园网/图书馆正版获取。'],
      aiUsed: true,
      indexedIds,
    };
  },
  getAcademicBrowserState: async () => ({ open: false, url: '', title: '', canGoBack: false, canGoForward: false }),
  openAcademicBrowser: async input => {
    await wait();
    return {
      open: true,
      url: input?.url || 'https://scholar.google.com/',
      title: '预览模式 · 学术浏览器（正版与校园网通道）',
      canGoBack: true,
      canGoForward: false,
    };
  },
  navigateAcademicBrowser: async input => {
    await wait();
    return {
      open: true,
      url: input?.url || 'https://arxiv.org/abs/2409.12345',
      title: '预览模式 · 学术浏览器页面',
      canGoBack: true,
      canGoForward: false,
    };
  },
  captureAcademicBrowser: async () => {
    await wait();
    return {
      id: 'doi:10.1000/browser-captured-2025',
      title: 'Captured from Academic Browser: Spectral Koopman Control Review',
      authors: ['Preview Author'],
      year: 2025,
      venue: 'Nature Machine Intelligence',
      venueTier: 'top-journal',
      venueTierLabel: '顶刊',
      doi: '10.1000/browser-captured-2025',
      arxiv: '',
      abstract: '',
      url: 'https://www.nature.com/articles/s42256-025-example',
      pdfUrl: '',
      openAccess: false,
      source: '学术浏览器采集',
      sources: ['学术浏览器采集'],
      citationCount: null,
      relevanceScore: 85,
      authorityScore: 76,
    };
  },
  closeAcademicBrowser: async () => {},
  onAcademicBrowserChanged: () => () => {},
  savePaperSearchConfig: async () => {},
  analyzePaperDomain: async input => {
    await wait();
    const q = String(input?.query || '').trim() || 'Koopman operator control';
    return {
      domain: q.length > 18 ? q.slice(0, 18) + '…' : q,
      summary: '聚焦核心理论建模、有限维逼近与数据驱动控制，优先匹配含实证或开源复现的高质量文献。',
      coreTerms: ['Koopman operator', 'data-driven control', 'spectral convergence', 'EDMD'],
      subTopics: ['模型预测控制 MPC', '轻量实时部署', '综述与基准', '非线性系统辨识'],
      expandedQueries: ['Koopman operator data-driven control', 'extended dynamic mode decomposition survey'],
      excludeTerms: ['stock market', 'quantum biology'],
      venueHints: ['IEEE TAC', 'Automatica', 'Nature Communications'],
      aiUsed: true,
    };
  },
  enrichPaperMetrics: async input => {
    await wait();
    const known = {
      'IEEE Transactions on Automatic Control': { impactFactor: 8.2, hIndex: 288, rankLabel: 'SCI Q1', source: 'easyScholar' },
      'International Journal of Forecasting': { impactFactor: 7.9, hIndex: 132, rankLabel: 'SCI Q1', source: 'easyScholar' },
      'Nature Communications': { impactFactor: 14.7, hIndex: 492, rankLabel: '中科院 1区', source: 'easyScholar' },
      'Automatica': { impactFactor: 6.4, hIndex: 245, rankLabel: 'SCI Q1', source: 'OpenAlex' },
    };
    const out = {};
    for (const v of input?.venues || []) {
      if (known[v]) out[v] = known[v];
    }
    return out;
  },
  aiRankPapers: async input => {
    await wait();
    const criterion = String(input?.criterion || '').toLowerCase();
    const list = Array.isArray(input?.papers) ? input.papers : searchResults;
    const isSurvey = /综述|survey|review|入门/.test(criterion);
    const isRecent = /近年|最新|2024|2025|边缘|轻量/.test(criterion);
    const isImpact = /顶刊|影响因子|if|高分/.test(criterion);
    const scored = list.map(p => {
      let score = Number(p.relevanceScore) || 60;
      let reason = '核心主题匹配度高';
      if (isSurvey && /survey|review|tutorial/i.test(`${p.title} ${p.abstract}`)) {
        score += 24; reason = '包含领域综述与系统基准';
      } else if (isRecent && (p.year || 0) >= 2024) {
        score += 25; reason = `${p.year} 年新近发表且贴合主题`;
      } else if (isImpact && (p.impactFactor || 0) >= 10) {
        score += 26; reason = `高影响因子（IF ${p.impactFactor}）且开放获取`;
      } else if (/开源|代码|复现/.test(criterion) && p.openAccess) {
        score += 22; reason = '开放获取并附可复现实验';
      }
      return { id: p.id, score: Math.min(99, Math.round(score)), reason };
    }).sort((a, b) => b.score - a.score);
    return {
      summary: `已依据「${input?.criterion || '综合优先级'}」完成预览重排。`,
      rankings: scored,
      aiUsed: true,
    };
  },
  searchPapers: async input => {
    await wait();
    const page = Number(input?.page) || 1;
    if (page === 2) {
      return {
        requestId: 'preview-p2',
        results: searchResultsPage2,
        rawCount: 18,
        page: 2,
        depth: input?.depth || 'standard',
        expandedQueriesUsed: [],
        sources: [],
      };
    }
    if (page > 2) {
      return { requestId: 'preview-empty', results: [], rawCount: 0, page, depth: input?.depth || 'standard', sources: [] };
    }
    const isDeep = input?.depth === 'deep';
    return {
      requestId: 'preview',
      results: isDeep ? [...searchResults, ...searchResultsPage2] : searchResults,
      rawCount: isDeep ? 221 : 119,
      flagshipCount: isDeep ? 35 : 25,
      page: 1,
      depth: input?.depth || 'standard',
      expandedQueriesUsed: input?.domainPlan?.expandedQueries?.slice(0, isDeep ? 3 : 2) || [],
      sources: [
        { id: 'openalex', label: 'OpenAlex', status: 'ok', count: isDeep ? 48 : 30 },
        { id: 'crossref', label: 'Crossref', status: 'ok', count: isDeep ? 40 : 22 },
        { id: 'semantic', label: 'Semantic Scholar', status: 'error', count: 0, message: '预览模式：模拟限流' },
        { id: 'pubmed', label: 'PubMed', status: 'ok', count: 14 },
        { id: 'europepmc', label: 'Europe PMC', status: 'ok', count: 12 },
        { id: 'dblp', label: 'DBLP', status: 'ok', count: 11 },
        { id: 'doaj', label: 'DOAJ', status: 'ok', count: 9 },
        { id: 'openaire', label: 'OpenAIRE', status: 'ok', count: 18 },
        { id: 'arxiv', label: 'arXiv', status: 'ok', count: 8 },
        { id: 'web', label: '网页', status: 'ok', count: 5 },
      ],
    };
  },
  cancelPaperSearch: async () => {},
  importSearchResult: async input => {
    const result = input?.result || {};
    const id = nextPreviewId('imported');
    papers = [{ id, filename: '', title: result.title || '未命名', author: (result.authors || []).join(', '),
      page_count: 0, status: 'linked', error: null, imported: new Date().toISOString(),
      doi: result.doi || '', arxiv_id: result.arxiv || '', year: result.year || null, venue: result.venue || '',
      abstract: result.abstract || '', source_url: result.url || '', pdf_url: result.pdfUrl || '',
      favorite: 0, rating: null, read_status: 'unread', categoryIds: [] }, ...papers];
    notify();
    return { paperId: id, downloaded: false, reason: '预览模式：已收入论文信息。' };
  },
  getPaperCitations: async () => {
    await wait();
    const now = new Date().toISOString();
    return {
      references: [
        { key: 'doi:10.1000/ref-a', title: 'Spectral Convergence of Koopman Approximations', author: 'Igor Mezić',
          year: 2019, venue: 'Nonlinear Dynamics', doi: '10.1000/ref-a', url: 'https://doi.org/10.1000/ref-a',
          pdfUrl: '', abstract: '', citationCount: 87, source: 'OpenAlex', inLibraryId: 'p-ready', sharedBy: 0 },
        { key: 'doi:10.1000/ref-b', title: 'Data-Driven Control via Koopman Operators', author: 'Milan Korda',
          year: 2020, venue: 'Automatica', doi: '10.1000/ref-b', url: 'https://doi.org/10.1000/ref-b',
          pdfUrl: 'https://example.org/ref-b.pdf', abstract: '', citationCount: 132, source: 'OpenAlex',
          inLibraryId: 'p-third', sharedBy: 1 },
        { key: 'doi:10.1000/ref-c', title: 'A Finite-Dimensional Approximation Perspective', author: 'Clarence Rowley',
          year: 2017, venue: 'Journal of Nonlinear Science', doi: '10.1000/ref-c', url: '', pdfUrl: '',
          abstract: '', citationCount: 240, source: 'OpenAlex', inLibraryId: '', sharedBy: 2 },
      ],
      citations: [
        { key: 'doi:10.1000/cite-a', title: 'Koopman-Based Model Predictive Control', author: 'Milan Korda',
          year: 2025, venue: 'IEEE TAC', doi: '10.1000/cite-a', url: 'https://doi.org/10.1000/cite-a',
          pdfUrl: '', abstract: '', citationCount: 6, source: 'OpenAlex', inLibraryId: '', sharedBy: 0 },
      ],
      meta: { referenceAt: now, citationAt: now, referenceSource: 'OpenAlex', citationSource: 'OpenAlex',
        referenceError: '', citationError: '' },
    };
  },
  comparePapers: async (ids, options = {}) => {
    await wait();
    const selected = ids.map(id => papers.find(paper => paper.id === id)).filter(Boolean);
    const metadata = [
      ['年份', paper => paper.year ? String(paper.year) : '—'],
      ['出处', paper => paper.venue || '—'],
      ['作者', paper => paper.author || '—'],
      ['你的评分', paper => paper.rating ? '★'.repeat(paper.rating) : '未评分'],
      ['阅读状态', paper => ({ unread: '未读', reading: '在读', done: '已读' })[paper.read_status] || '未读'],
      ['被引次数', paper => paper.id === 'p-ready' ? '42' : paper.id === 'p-linked' ? '218' : '—'],
    ].map(([label, map]) => ({ label, values: selected.map(map) }));
    const base = { paperIds: ids, metadata,
      papers: selected.map(paper => ({ id: paper.id, title: paper.title, year: paper.year })) };
    if (options.generate !== true) {
      return { ...base, rows: [], generated: false, model: '', updated: null,
        notice: '元数据对比' };
    }
    return { ...base, generated: true, model: 'preview', updated: new Date().toISOString(), notice: '',
      rows: [
        { label: '研究问题', values: selected.map((paper, index) => index === 0 ? 'Koopman 算子在非线性控制中的线性化误差' : index === 1 ? '深度模型在时间序列预测中的评估偏差' : '数据驱动非线性系统的闭环镇定保障') },
        { label: '方法', values: selected.map((paper, index) => index === 0 ? 'EDMD 与分层抽样结合' : index === 1 ? '架构综述与基准复现' : '凸优化 lifted MPC 镇定') },
        { label: '数据与场景', values: selected.map((paper, index) => index === 0 ? '仿真非线性动力系统' : index === 1 ? '公开多变量预测基准' : '受扰非线性控制基准') },
        { label: '主要结论', values: selected.map((paper, index) => index === 0 ? '分层抽样显著降低算子方差' : index === 1 ? '评估协议差异会放大结论' : '有限维逼近满足局部指数稳定') },
        { label: '局限与争议', values: selected.map((paper, index) => index === 0 ? '缺乏高维真实物理平台验证' : index === 1 ? '未覆盖最新基础模型' : '对强时变干扰的鲁棒界仍较保守') },
      ] };
  },
  listAnnotations: async () => annotations,
  saveAnnotation: async input => {
    const now = new Date().toISOString();
    const row = { id: input.id || 'a-' + Date.now(), created: now, updated: now, ...input };
    annotations = input.id ? annotations.map(item => item.id === input.id ? row : item) : [...annotations, row];
    notifyAnnotations();
    return row;
  },
  removeAnnotation: async id => {
    annotations = annotations.filter(item => item.id !== id);
    notifyAnnotations();
    return true;
  },
  onAnnotationsChanged: callback => { annotationListeners.add(callback); return () => annotationListeners.delete(callback); },
  listNotes: async () => notes,
  getNote: async id => notes.find(note => note.id === id) || null,
  saveNote: async input => {
    const now = new Date().toISOString();
    const row = input.id
      ? { ...notes.find(note => note.id === input.id), ...input, updated: now }
      : { id: nextPreviewId('n'), created: now, updated: now, tags: [], pinned: 0, ...input };
    notes = input.id ? notes.map(note => note.id === input.id ? row : note) : [row, ...notes];
    notifyNotes();
    return row;
  },
  removeNote: async id => { notes = notes.filter(note => note.id !== id); notifyNotes(); return true; },
  renderLatexPdf: async () => null,
  assistLatex: async input => {
    await new Promise(resolve => setTimeout(resolve, 280));
    const source = String(input?.source || '');
    const selection = String(input?.selection || '').trim();
    if (input?.task === 'rewrite' && selection) {
      return {
        model: '预览指导',
        summary: '已把选中文字收成更适合放进论文的句子。采用前请再核对原意。',
        suggestions: [{ title: '改写选区', detail: '保留原意，收成一句更完整的表述。', replacement: selection.trim() }],
      };
    }
    if (input?.task === 'formula') {
      return {
        model: '预览指导',
        summary: '可以把口头描述收成独立公式，并补上编号环境。',
        suggestions: [{ title: '插入公式环境', detail: '在光标处放入 equation。', insert: '\\begin{equation}\n  y = f(x)\n\\end{equation}' }],
      };
    }
    const missingCite = /\\section\{引言\}/.test(source) && !/\\cite\{/.test(source);
    return {
      model: '预览指导',
      summary: missingCite
        ? '引言还没有引用。先从文献库插入一篇，再把摘要收成问题、方法和结论。'
        : '结构已经能往下写。停顿后我会继续看括号、引用和章节是否接得上。',
      suggestions: missingCite
        ? [{ title: '先引用一篇本地文献', detail: '打开引用文献，选中论文后插入到引言。' }]
        : [{ title: '保持章节短标题', detail: '每个 \\section 只承担一个问题，预览和 PDF 会更好读。' }],
    };
  },
  pinNote: async (id, pinned) => {
    notes = notes.map(note => note.id === id ? { ...note, pinned: pinned ? 1 : 0 } : note);
    notifyNotes();
  },
  getIdeaNote: async ideaId => notes.find(note => note.sourceType === 'idea' && note.sourceId === ideaId) || {
    id: 'n-idea', title: '讨论记录本', html: '', text: '', sourceType: 'idea', sourceId: ideaId,
    tags: [], pinned: 0, created: new Date().toISOString(), updated: null },
  saveIdeaNote: async (ideaId, value) => {
    const existing = notes.find(note => note.sourceType === 'idea' && note.sourceId === ideaId);
    const now = new Date().toISOString();
    const row = existing
      ? { ...existing, ...value, updated: now }
      : { id: 'n-' + Date.now(), title: '讨论记录本', ...value, sourceType: 'idea', sourceId: ideaId,
        tags: [], pinned: 0, created: now, updated: now };
    notes = existing ? notes.map(note => note.id === existing.id ? row : note) : [row, ...notes];
    notifyNotes();
    return row;
  },
  onNotesChanged: callback => { noteListeners.add(callback); return () => noteListeners.delete(callback); },
  getResearchProfile: async () => previewResearchProfile,
  saveResearchSection: async change => {
    const now = new Date().toISOString();
    const key = change?.section;
    if ((key === 'soul' || key === 'memory') && typeof change?.text === 'string') {
      const prev = previewResearchProfile[key];
      previewResearchProfile = {
        ...previewResearchProfile,
        [key]: {
          text: change.text,
          revision: (prev?.revision || 0) + 1,
          savedAt: now,
          history: [{ revision: (prev?.revision || 0) + 1, text: prev?.text || '', savedAt: prev?.savedAt || now }, ...(prev?.history || [])].slice(0, 8),
        },
      };
    }
    return previewResearchProfile;
  },
  listMemoryEntries: async () => memoryEntries,
  pinMemory: async (id, pinned) => { memoryEntries = memoryEntries.map(row => row.id === id ? { ...row, pinned: pinned ? 1 : 0 } : row); return memoryEntries; },
  previewMemoryConsolidation: async () => ({ groups: [{ ids: ['m-1', 'm-2'], text: '长期关注小样本区间估计，并先读原文再看摘要', kind: 'direction' }], before: 3, after: 2 }),
  applyMemoryConsolidation: async () => { memoryEntries = memoryEntries.filter(row => !['m-1', 'm-2'].includes(row.id)); memoryEntries = [{ id: 'm-merged', text: '长期关注小样本区间估计，并先读原文再看摘要', reason: 'Agent 整理：合并重复记忆', idea_id: 'idea-1', status: 'active', created: new Date().toISOString(), kind: 'direction', strength: 2, hits: 6, last_seen: new Date().toISOString(), pinned: 0, merged_from: ['m-1', 'm-2'] }, ...memoryEntries]; return memoryEntries; },
  listLearnedResearch: async () => [],
  changeMemoryEntry: async (id, action, value) => {
    const now = new Date().toISOString();
    if (action === 'add' && String(value || '').trim()) {
      memoryEntries = [{
        id: nextPreviewId('m'), text: String(value).trim(), reason: '用户在研究记忆中手动添加',
        idea_id: '', status: 'active', created: now, kind: 'fact', strength: 1, hits: 1, last_seen: now, pinned: 0, merged_from: [],
      }, ...memoryEntries];
    } else if (action === 'edit' && id && String(value || '').trim()) {
      memoryEntries = memoryEntries.map(row => row.id === id ? { ...row, text: String(value).trim(), last_seen: now } : row);
    } else if ((action === 'withdrawn' || action === 'active') && id) {
      memoryEntries = memoryEntries.map(row => row.id === id ? { ...row, status: action } : row);
    }
    notifyMemory();
    return memoryEntries;
  },
  approveObservation: async () => {},
  listMemorySummaries: async () => memorySuggestions,
  summarizeMemory: async ideaId => {
    const id = 's-' + Date.now();
    const item = { id, text: '预览：从当前讨论提炼的新研究偏好', kind: 'direction', evidence: '来自当前预览对话。',
      idea_id: ideaId || 'idea-1', confidence: 0.72, status: 'pending', created: new Date().toISOString(), updated: new Date().toISOString() };
    memorySuggestions = [item, ...memorySuggestions];
    notifyMemory();
    return [item];
  },
  getMemoryAuto: async () => true,
  setMemoryAuto: async () => true,
  decideMemorySuggestion: async (id, action) => {
    memorySuggestions = memorySuggestions.map(item => item.id === id
      ? { ...item, status: action === 'accept' ? 'accepted' : 'ignored' } : item);
    notifyMemory();
    return memorySuggestions.find(item => item.id === id);
  },
  onMemoryChanged: callback => { memoryListeners.add(callback); return () => memoryListeners.delete(callback); },
  getAutomation: async () => ({
    ...previewAutomationState,
    attention: automationJobs.filter(job => job.status === 'waiting').length,
    jobs: automationJobs,
  }),
  saveAutomation: async input => {
    previewAutomationState = {
      mode: input?.mode || previewAutomationState.mode,
      autoPlain: input?.autoPlain !== undefined ? Boolean(input.autoPlain) : previewAutomationState.autoPlain,
      autoQuiz: input?.autoQuiz !== undefined ? Boolean(input.autoQuiz) : previewAutomationState.autoQuiz,
      autoTranslate: input?.autoTranslate !== undefined ? Boolean(input.autoTranslate) : previewAutomationState.autoTranslate,
    };
    return {
      ...previewAutomationState,
      attention: automationJobs.filter(job => job.status === 'waiting').length,
      jobs: automationJobs,
    };
  },
  scanAutomation: async () => ({
    ...previewAutomationState,
    attention: automationJobs.filter(job => job.status === 'waiting').length,
    jobs: automationJobs,
  }),
  approveAutomation: async id => {
    automationJobs = automationJobs.map(job => job.id === id ? { ...job, status: 'running', stage: '正在执行' } : job);
    return automationJobs.find(job => job.id === id);
  },
  retryAutomation: async id => automationJobs.find(job => job.id === id),
  dismissAutomation: async id => { automationJobs = automationJobs.map(job => job.id === id ? { ...job, status: 'ended', stage: '已忽略' } : job); return automationJobs.find(job => job.id === id); },
  onAutomationChanged: () => () => {},
  onResearchWorkChanged: callback => { researchWorkListeners.add(callback); return () => researchWorkListeners.delete(callback); },
  getPaperNote: async () => paperNote,
  savePaperNote: async (paperId, value) => {
    paperNote = { html: value.html, text: value.text, updated: new Date().toISOString() };
    for (const cb of paperNoteListeners) cb(paperId);
    return paperNote;
  },
  onPaperNotesChanged: callback => { paperNoteListeners.add(callback); return () => paperNoteListeners.delete(callback); },
  getReaderLayout: async () => readerLayout,
  saveReaderLayout: async value => { readerLayout = { ...readerLayout, ...value }; return readerLayout; },
  getTriage: async () => triage,
  saveTriage: async (paperId, value) => { triage = { ...triage, ...value }; return triage; },
  getPlain: async () => plain,
  getInsight: async (paperId, page, kind) => kind === 'critical' ? criticalInsight : null,
  saveInsight: async input => { if (input.kind === 'critical') criticalInsight = input; return input; },
  generatePlain: async () => plain,
  listGlossary: async () => glossary,
  defineGlossary: async input => {
    const row = { id: nextPreviewId('g'), paper_id: input.paperId, term: input.term,
      definition: '预览模式生成的术语释义。', page: input.page || 1,
      quote: 'The estimator is consistent under mild assumptions.', created: new Date().toISOString() };
    glossary = [row, ...glossary];
    return row;
  },
  removeGlossary: async id => { glossary = glossary.filter(item => item.id !== id); return true; },
  listQuiz: async () => quizCards,
  generateQuiz: async () => quizCards,
  reviewQuiz: async (id, rating) => {
    quizCards = quizCards.map(card => card.id === id ? { ...card, due: new Date(Date.now() + 86400000).toISOString(),
      interval: 1, reviews: card.reviews + 1 } : card);
    return quizCards.find(card => card.id === id);
  },
  removeQuiz: async id => {
    quizCards = quizCards.filter(card => card.id !== id);
    return true;
  },
  openSourceLink: async url => { console.info('[预览] 打开链接', url); },
  listSources: async () => Object.values(sourceSettings).map(source => ({ queryField: '', ...source })),
  saveSource: async (id, { endpoint, tool, queryField, token, clearToken }) => {
    const source = sourceSettings[id];
    const hasToken = Boolean(token || (source.endpoint === endpoint && !clearToken && source.hasToken));
    Object.assign(source, { endpoint, tool, queryField, configured: true, hasToken });
  },
  runSource: async (id, query, mode) => {
    const source = sourceSettings[id];
    if (!query) return { tool: source.tool, queryField: source.queryField || 'query' };
    const entries = id === 'github'
      ? [{ title: 'matplotlib/matplotlib', url: 'https://github.com/matplotlib/matplotlib', description: '预览示例 · 科研绘图工具' }]
      : searchResults.filter(item => id === 'web' ? item.source === '网页' : item.source !== '网页')
        .map(item => ({ title: item.title, url: item.url, description: item.abstract }));
    return { entries, text: '', source: mode === 'mcp' ? source.label + ' · MCP' : source.label };
  },
  openSourceSearch: async (id, query) => { console.info('[预览] 在浏览器搜索', id, query); },
  openScholar: async query => { console.info('[预览] Google Scholar', query); },
  readPaperPdf: async () => {
    const response = await fetch('/preview-sample.pdf');
    return new Uint8Array(await response.arrayBuffer());
  },
  readPdfAsset: async () => new Uint8Array(0),
  getPaperPage: async (id, page) => ({ page, text: 'We study small sample estimation for time series. The estimator is consistent under mild assumptions.\n\nWe compare stratified and simple random sampling. Koopman operators provide a linear representation.' }),
  listPaperTranslations: async () => ({
    translations: {
      1: '本文系统研究了时间序列场景下的小样本估计问题。在温和正则假设下，所提出的估计量具有一致性与有限样本稳定性。\n\n我们进一步对比了分层抽样与简单随机抽样在不同样本规模下的方差特性，并利用 Koopman 算子构造了非线性动力系统的线性表示框架。',
    },
    blocks: {},
  }),
  translatePaperBlock: async input => {
    await wait();
    const src = String(input?.source || '');
    if (/stratified|koopman/i.test(src)) {
      return '我们系统对比了分层抽样与简单随机抽样在类别不平衡与小样本条件下的方差差异；借助 Koopman 算子，可将非线性动力演化映射为线性算子表示以辅助谱分析。';
    }
    return '本文聚焦小样本时间序列估计问题，在温和条件下证明了估计量的一致性，并给出了具有明确覆盖率的置信区间刻画。';
  },
  translatePaper: async input => {
    const key = `${input?.id || 'p'}:${input?.page || 1}`;
    if (input?.lookup) return translatedPages.get(key) || null;
    if (input?.selection) {
      const sample = [
        ['We study small sample estimation for time series.', '我们研究时间序列的小样本估计问题。'],
        ['The estimator is consistent under mild assumptions.', '在温和的假设下，该估计量具有一致性。'],
        ['We compare stratified and simple random sampling.', '我们比较了分层抽样与简单随机抽样。'],
        ['Koopman operators provide a linear representation.', 'Koopman 算子提供了一种线性表示。'],
      ];
      const quote = input.selection.trim().replace(/\s+/g, ' ');
      const match = sample.find(([source]) => source.includes(quote));
      return match ? '示例整句译文：' + match[1] : '预览中暂无此片段的示例译文';
    }
    const text = '我们研究时间序列的小样本估计问题。在温和的正则性假设下，所提出的估计量具有一致性与渐近无偏性。\n\n进一步地，我们对比了分层抽样与简单随机抽样在类别不平衡场景下的估计方差；实验表明 Koopman 算子能够为非线性动力学提供稳定的线性表示。';
    translatedPages.set(key, text);
    return text;
  },
  stopPaperTranslation: async () => {},
  onAppearance: callback => { appearanceListeners.add(callback); return () => appearanceListeners.delete(callback); },
  getAppearance: async () => previewAppearance,
};

const appearanceListeners = new Set();
let previewAppearance = {
  mode: 'light', light: 'light', dark: 'graphite',
  palette: 'light', accent: 'iris', typeface: 'studio', fontSize: 14, bold: false,
};
const ideaListeners = new Set();
const notifyIdeas = nextId => { for (const cb of ideaListeners) cb(nextId); };
let previewStudioProjects = [
  {
    id: 'proj-koopman',
    title: 'Koopman 小样本实验图与汇报',
    archived: 0,
    versions: [],
    draft: { type: 'figure', pictureType: 'data', ideaId: 'idea-1', figure: { kind: 'line', title: '小样本采样策略方差对比', data: '样本量,分层抽样,随机抽样\n20,0.18,0.34\n50,0.11,0.23\n100,0.07,0.16' } },
  },
];

/* 全量预览（preview-app.html）所需的只读桩与示例数据 */
const previewIdeas = [
  {
    id: 'idea-1', body: '试试把这篇的采样策略用在小样本分类',
    excerpt: 'We study small sample estimation for time series.\nThe estimator is consistent under mild assumptions.\nWe compare stratified and simple random sampling.',
    paper: 'Koopman Operator Theory for Control', page: '3',
    created: '2026-11-10T09:00:00.000Z', updated: '2026-11-12T09:00:00.000Z', status: 'idle', provider: 'codex',
    discussion: [
      { question: '你想先借用这篇工作的哪一部分？',
        options: ['挑哪些样本', '每类分多少样本', '两者都想试', '还没想清楚'],
        answer: null, activity: null },
    ],
  },
  {
    id: 'idea-2', body: 'Koopman 算子的谱收敛性质在时间序列预测里是否可验证？',
    excerpt: '', paper: '', page: '',
    created: '2026-11-11T09:00:00.000Z', updated: '2026-11-12T10:00:00.000Z', status: 'ready', provider: 'codex',
    discussion: [
      { question: '你希望把验证重点放在哪一项？',
        options: ['谱收敛速度', '有限维近似的误差界', '与实际预测精度的对应'],
        answer: { options: ['有限维近似的误差界'], note: '先看有限维近似的误差界，再讨论收敛速度。', skipped: false },
        activity: { context: '第 1 轮 · 4 条记忆', skills: [], checks: ['格式校验通过'], elapsed: '3.2s' } },
    ],
  },
  {
    id: 'idea-3', body: '分层抽样和简单随机抽样在类别不平衡时的方差差异', excerpt: '', paper: '', page: '',
    created: '2026-11-12T09:00:00.000Z', updated: '2026-11-12T09:00:00.000Z', status: 'idle', provider: '',
    discussion: [],
  },
];
let customApiEntries = [];
const previewStubs = {
  list: async () => previewIdeas.map(item => ({ ...item })),
  checkRelease: async () => ({ current: previewVersion, latest: previewVersion, available: false, status: 'current' }),
  clearReleaseSource: async () => {},
  getSettings: async () => ({
    appVersion: previewVersion,
    defaultUpdateSource: 'https://47.111.94.122/sparkseed/updates.json',
    provider: previewDefaultProvider, automaticResearch: true, researchNotifications: true, dataFolder: 'C:\\Users\\Researcher\\Sparkseed\\Vault',
    sidebarWidth: 242, libraryView: 'cards', shortcut: 'Ctrl+Shift+Space', voiceShortcut: 'Ctrl+Shift+Alt+Space',
    shortcutChoice: 'Ctrl+Shift+Space', shortcuts: { 'Ctrl+Shift+Space': 'Ctrl+Shift+Space' },
    entries: [
      { id: 'codex', label: 'Codex', ready: true, installed: true, base: '', model: 'gpt-5', hasKey: false, test: { ok: true, message: '预览：已连接' } },
      { id: 'claude', label: 'Claude Code', ready: true, installed: true, base: '', model: 'sonnet', hasKey: false, test: null },
      { id: 'kimi', label: 'Kimi Code', ready: false, installed: false, base: '', model: '', hasKey: false, test: null },
      { id: 'agy', label: 'Antigravity CLI', ready: false, installed: false, base: '', model: '', hasKey: false, test: null },
      { ...previewTokenShark },
      { id: 'openai', label: 'OpenAI', api: true, preset: true, installed: false, base: 'https://api.openai.com/v1', model: 'gpt-4o', hasKey: false, test: null },
      { id: 'anthropic', label: 'Anthropic Claude', api: true, preset: true, installed: false, base: 'https://api.anthropic.com', model: 'claude-sonnet-4-5', hasKey: false, test: null },
      { id: 'gemini', label: 'Google Gemini', api: true, preset: true, installed: false, base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash', hasKey: false, test: null },
      { id: 'xai', label: 'xAI Grok', api: true, preset: true, installed: false, base: 'https://api.x.ai/v1', model: 'grok-3-mini', hasKey: false, test: null },
      { id: 'mistral', label: 'Mistral AI', api: true, preset: true, installed: false, base: 'https://api.mistral.ai/v1', model: 'mistral-large-latest', hasKey: false, test: null },
      { id: 'groq', label: 'Groq', api: true, preset: true, installed: false, base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', hasKey: false, test: null },
      { id: 'together', label: 'Together AI', api: true, preset: true, installed: false, base: 'https://api.together.xyz/v1', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', hasKey: false, test: null },
      { id: 'perplexity', label: 'Perplexity', api: true, preset: true, installed: false, base: 'https://api.perplexity.ai', model: 'sonar-pro', hasKey: false, test: null },
      { id: 'openrouter', label: 'OpenRouter', api: true, preset: true, installed: false, base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o', hasKey: false, test: null },
      { id: 'deepseek', label: 'DeepSeek', api: true, preset: true, installed: false, base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', hasKey: false, test: null },
      { id: 'kimi-api', label: 'Kimi / Moonshot', api: true, preset: true, installed: false, base: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', hasKey: false, test: null },
      { id: 'qwen', label: '通义千问 Qwen', api: true, preset: true, installed: false, base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', hasKey: false, test: null },
      { id: 'zhipu', label: '智谱 GLM', api: true, preset: true, installed: false, base: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-plus', hasKey: false, test: null },
      { id: 'doubao', label: '豆包 / 火山方舟', api: true, preset: true, installed: false, base: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-pro-32k', hasKey: false, test: null },
      { id: 'minimax', label: 'MiniMax', api: true, preset: true, installed: false, base: 'https://api.minimax.chat/v1', model: 'MiniMax-Text-01', hasKey: false, test: null },
      { id: 'siliconflow', label: 'SiliconFlow', api: true, preset: true, installed: false, base: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3', hasKey: false, test: null },
      { id: 'stepfun', label: '阶跃星辰 StepFun', api: true, preset: true, installed: false, base: 'https://api.stepfun.com/v1', model: 'step-2-16k', hasKey: false, test: null },
      { id: 'yi', label: '零一万物 Yi', api: true, preset: true, installed: false, base: 'https://api.lingyiwanwu.com/v1', model: 'yi-lightning', hasKey: false, test: null },
      { id: 'qianfan', label: '百度千帆', api: true, preset: true, installed: false, base: 'https://qianfan.baidubce.com/v2', model: 'ernie-4.5-turbo-32k', hasKey: false, test: null },
      { id: 'spark', label: '讯飞星火', api: true, preset: true, installed: false, base: 'https://spark-api-open.xf-yun.com/v1', model: '4.0Ultra', hasKey: false, test: null },
      { id: 'custom-anthropic', label: '自定义 Anthropic 兼容', api: true, preset: false, installed: false, base: 'https://api.anthropic.com', model: 'claude-sonnet-4-5', hasKey: false, test: null },
      { id: 'custom', label: '自定义兼容 API', api: true, preset: false, installed: false, base: '', model: '', hasKey: false, test: null },
      ...customApiEntries,
    ],
  }),
  addCustomApi: async input => {
    const id = 'custom-' + Date.now();
    const entry = {
      id,
      label: String(input?.label || '自定义服务').trim().slice(0, 60),
      api: true,
      preset: false,
      custom: true,
      protocol: input?.protocol === 'anthropic' ? 'anthropic' : 'openai',
      installed: true,
      ready: Boolean(input?.base && input?.model),
      base: String(input?.base || '').trim(),
      model: String(input?.model || '').trim(),
      hasKey: Boolean(input?.key),
      test: null,
    };
    customApiEntries = [...customApiEntries, entry];
    return entry;
  },
  removeCustomApi: async id => {
    customApiEntries = customApiEntries.filter(item => item.id !== id);
    return true;
  },
  getNotebook: async () => ({ html: '', text: '', updated: null }),
  getIdeaNote: async () => ({ html: '', text: '', updated: null }),
  saveNotebook: async () => {},
  saveIdeaNote: async () => {},
  getBrandIcon: async () => '',
  takeCaptureRequest: async () => null,
  onChanged: callback => { ideaListeners.add(callback); return () => ideaListeners.delete(callback); },
  onCaptureRequest: () => () => {},
  onOpenResearchWork: () => () => {},
  onAgentDiagnostic: () => () => {},
  onWindowVisibility: () => () => {},
  getWindowVisibility: async () => true,
  onStudioChanged: () => () => {},
  listResearchWork: async () => [],
  listIdeaRelations: async () => [],
  researchDashboard: async () => [],
  listEvidence: async () => previewEvidence,
  changeEvidence: async (_ideaId, input) => {
    if (input?.action === 'create' && input.text) {
      previewEvidence = [{ id: nextPreviewId('claim'), text: input.text, links: [] }, ...previewEvidence];
    } else if (input?.action === 'rename' && input.claimId && input.text) {
      previewEvidence = previewEvidence.map(item => item.id === input.claimId ? { ...item, text: input.text } : item);
    } else if (input?.action === 'delete' && input.claimId) {
      previewEvidence = previewEvidence.filter(item => item.id !== input.claimId);
    } else if (input?.action === 'bind' && input.claimId) {
      const targetPaper = papers.find(p => p.id === input.paperId);
      const link = {
        id: nextPreviewId('link'), paper_id: input.paperId || '', title: targetPaper?.title || '本地文献',
        page: input.page || 1, relation: input.relation || 'pending', quote: input.quote || '',
        note: input.note || '', available: Boolean(targetPaper), rects: input.rects || [],
      };
      previewEvidence = previewEvidence.map(item => item.id === input.claimId ? { ...item, links: [...(item.links || []), link] } : item);
    } else if (input?.action === 'edit' && input.claimId && input.linkId) {
      previewEvidence = previewEvidence.map(item => item.id === input.claimId
        ? { ...item, links: (item.links || []).map(l => l.id === input.linkId ? { ...l, relation: input.relation || l.relation, note: input.note ?? l.note } : l) }
        : item);
    } else if (input?.action === 'unlink' && input.claimId && input.linkId) {
      previewEvidence = previewEvidence.map(item => item.id === input.claimId
        ? { ...item, links: (item.links || []).filter(l => l.id !== input.linkId) }
        : item);
    }
    return previewEvidence;
  },
  listStudioProjects: async () => ({ projects: previewStudioProjects, generating: '' }),
  getStudioSettings: async () => ({ provider: 'codex', figureAgent: 'Codex CLI', imageMode: 'diagram', skills: [], figures: [] }),
  getStudioProject: async id => previewStudioProjects.find(item => item.id === id) || previewStudioProjects[0] || null,
  getStudioArtifact: async () => null,
  saveStudioDraft: async (id, draft) => {
    previewStudioProjects = previewStudioProjects.map(item => item.id === id ? { ...item, draft: { ...item.draft, ...draft } } : item);
    return true;
  },
  createStudioProject: async input => {
    const id = 'proj-' + Date.now();
    previewStudioProjects = [{ id, title: input?.title || '新建项目', archived: 0, versions: [], draft: { type: 'figure', pictureType: 'data', ideaId: input?.ideaId || '', figure: {} } }, ...previewStudioProjects];
    return id;
  },
  renameStudioProject: async (id, title) => {
    previewStudioProjects = previewStudioProjects.map(item => item.id === id ? { ...item, title } : item);
    return null;
  },
  removeStudioProject: async id => {
    previewStudioProjects = previewStudioProjects.filter(item => item.id !== id);
    return { projects: previewStudioProjects, generating: '' };
  },
  archiveStudioProject: async (id, archived) => {
    previewStudioProjects = previewStudioProjects.map(item => item.id === id ? { ...item, archived: archived ? 1 : 0 } : item);
    return null;
  },
  generateStudio: async () => null,
  cancelStudio: async () => {},
  exportStudio: async () => null,
  reviewStudioFigure: async () => null,
  splitStudioFlow: async () => ['采集材料', '检查质量', '汇总结果'],
  flowAssembly: async (projectId, input) => {
    const op = input?.operation || 'read';
    if (op === 'read') return { flow: previewFlowState };
    const project = previewStudioProjects.find(item => item.id === projectId) || previewStudioProjects[0];
    const draft = project?.draft || {};
    const rawText = ((input?.description ?? draft.flowPrompt) || '').trim();
    const stepText = ((input?.steps ?? draft.flowFigure?.data) || '').trim();
    const parsedLabels = (stepText || rawText)
      .split(/\s*(?:->|→|\n)+\s*/)
      .map(s => s.replace(/^.*?(?:Stage\s*\d+|第\s*\d+\s*阶段)[:：\s-]*/i, '').trim())
      .filter(Boolean)
      .slice(0, 5);
    const stageLabels = parsedLabels.length >= 2 ? parsedLabels : ['数据采集与清洗', '特征提取与建模', '评估与可视化'];
    const svgW = Math.max(640, stageLabels.length * 205 + 30);
    const sampleSvg = 'data:image/svg+xml;utf8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="220" viewBox="0 0 ${svgW} 220"><rect width="${svgW}" height="220" fill="#ffffff"/>` +
      stageLabels.map((lbl, idx) => {
        const x = 30 + idx * 200;
        const short = lbl.length > 22 ? lbl.slice(0, 21) + '…' : lbl;
        const arrow = idx < stageLabels.length - 1 ? `<path d="M${x + 170} 106h30" stroke="#2563eb" stroke-width="1.8"/>` : '';
        return `<rect x="${x}" y="68" width="170" height="76" rx="8" fill="#eef4ff" stroke="#2563eb"/><text x="${x + 85}" y="110" text-anchor="middle" font-size="12" fill="#171717">${idx + 1}. ${short.replace(/[<>&]/g, '')}</text>${arrow}`;
      }).join('') +
      '</svg>'
    );
    if (op === 'framework') {
      previewFlowState = {
        id: 'flow-' + Date.now(),
        confirmed: false,
        origin: {
          description: rawText.slice(0, 3000),
          steps: stepText.slice(0, 3000),
        },
        frameworkImage: sampleSvg,
        blocks: stageLabels.map((label, index) => ({ index, label, status: 'pending', candidate: null, material: null })),
        materials: stageLabels.map(() => null),
        edges: stageLabels.slice(0, -1).map((_, i) => ({ from: i, to: i + 1, label: '阶段推进' })),
        layout: null,
      };
      return { flow: previewFlowState };
    }
    if (op === 'confirm' && previewFlowState) {
      previewFlowState = { ...previewFlowState, confirmed: true };
      return { flow: previewFlowState };
    }
    if (op === 'material' && previewFlowState) {
      const idx = input?.index ?? input?.block ?? 0;
      const cand = { id: 'cand-' + idx, index: idx, kind: input?.kind || 'agent', data: sampleSvg, attempt: 1, revision: input?.revision || '' };
      previewFlowState = { ...previewFlowState, candidate: cand };
      return { flow: previewFlowState };
    }
    if (op === 'approve' && previewFlowState) {
      const idx = input?.index ?? input?.block ?? previewFlowState.candidate?.index ?? 0;
      const cand = previewFlowState.candidate || { id: 'mat-' + idx, kind: 'agent', data: sampleSvg };
      const mat = { id: cand.id, kind: cand.kind || 'agent', data: cand.data };
      const blocks = previewFlowState.blocks.map((b, i) => i === idx ? { ...b, status: 'approved' } : b);
      const materials = (previewFlowState.materials || []).map((m, i) => i === idx ? mat : m);
      previewFlowState = { ...previewFlowState, blocks, materials, candidate: null };
      return { flow: previewFlowState };
    }
    if (op === 'layout' && previewFlowState) {
      previewFlowState = { ...previewFlowState, layout: { id: 'layout-' + Date.now(), image: sampleSvg, saved: false } };
      return { flow: previewFlowState };
    }
    if (op === 'save' && previewFlowState?.layout) {
      previewFlowState = { ...previewFlowState, layout: { ...previewFlowState.layout, saved: true } };
      return { flow: previewFlowState };
    }
    return { flow: previewFlowState };
  },
  onFlowProgress: () => () => {},
  configureStudio: async () => {},
  listImageModels: async () => [],
  listSkills: async () => previewSkills,
  saveSkill: async change => {
    const id = change?.id || 'sk-' + Date.now();
    const row = { ...change, id, scope: change?.scope || 'research', enabled: Boolean(change?.enabled) };
    const exists = previewSkills.some(item => item.id === id);
    previewSkills = exists ? previewSkills.map(item => item.id === id ? row : item) : [row, ...previewSkills];
    return previewSkills;
  },
  deleteSkill: async id => { previewSkills = previewSkills.filter(item => item.id !== id); return previewSkills; },
  removeSkill: async id => { previewSkills = previewSkills.filter(item => item.id !== id); return previewSkills; },
  importSkill: async () => ({ name: '导入示例技能', description: '从 SKILL.md 导入', text: '按学术规范核验文献引文。', enabled: true, origin: 'SKILL.md' }),
  findSkills: async () => [],
  startResearchWork: async (id, kind, question, parentId) => {
    const focus = String(question || '').trim();
    if (kind === 'deep' && !focus) throw new Error('请选择或写下要查证的问题。');
    const parent = parentId ? previewWorkRows.find(row => row.id === parentId) : null;
    if (parentId && (!parent || parent.idea_id !== id || parent.kind !== 'initial' || !['waiting', 'ready'].includes(parent.status) || !parent.progress?.result)) {
      throw new Error('原文献初查已不可用，请从当前结果重新确认。');
    }
    if (parent) {
      parent.progress = confirmResearchQuestion(parent.progress, focus);
      parent.attention = null;
      if (parent.status === 'waiting') {
        parent.status = 'ready';
        parent.canRetry = false;
        parent.workStage = { stage: 'person', action: 'review' };
      }
    }
    const job = {
      id: 'work-' + Date.now(), idea_id: id, kind: kind || 'deep', status: 'running', provider: 'codex', error: null,
      created: new Date().toISOString(), requested_at: new Date().toISOString(), manual: true,
      question: focus || (kind === 'synthesis' ? '整理讨论和相关灵感' : '深度核查关键证据'), stage: 'search', paper_count: 1,
      attention: null, workStage: { stage: 'working' }, canRetry: false,
      progress: { stage: kind === 'synthesis' ? 'organize' : 'search', paperCount: 1, attention: null, result: null },
    };
    previewWorkRows.unshift(job);
    notifyResearchWork();
    return job.id;
  },
  listApiModels: async id => (id === 'ahau-tokenshark' ? { models: ['GLM-5.3-Flash', 'DeepSeek-V4.1-Flash', 'Kimi-K3'], recommended: 'GLM-5.3-Flash' } : []),
  checkTokenSharkNetwork: async () => {
    await new Promise(resolve => setTimeout(resolve, 300));
    previewTokenSharkChecks += 1;
    return { state: previewTokenSharkChecks === 1 ? 'offline' : 'online' };
  },
  verifyTokenShark: async () => {
    await new Promise(resolve => setTimeout(resolve, 300));
    return { ok: true, latencyMs: 300 };
  },
  onTokenSharkOffline: () => () => {},
  listCliModels: async () => [],
  ask: async (id, response) => {
    const idx = previewIdeas.findIndex(item => item.id === id);
    if (idx < 0) return;
    const row = previewIdeas[idx];
    const discussion = row.discussion.map(turn => ({ ...turn }));
    const paused = response?.pause === true;
    const recordOnly = paused || response?.recordOnly === true;
    const pendingTurn = [...discussion].reverse().find(turn => turn?.question && !turn.answer);
    if (response && pendingTurn) {
      const selected = (response.options || []).map(i => pendingTurn.options[i]).filter(Boolean);
      const note = (response.note || '').trim();
      const skipped = response.skip === true || (paused && !selected.length && !note);
      pendingTurn.answer = { options: selected, note, skipped, ...(paused ? { paused: true } : {}), ...(response.paper ? { paper: response.paper } : {}) };
    } else if (response) {
      discussion.push({ message: (response.note || '').trim(), ...(response.paper ? { paper: response.paper } : {}) });
    }
    const stillPending = discussion.some(turn => turn?.question && !turn.answer);
    if (!recordOnly && !stillPending) {
      const round = discussion.filter(turn => turn?.question).length + 1;
      const prompts = [
        {
          question: '这个假设最容易在哪个物理或数学前提下失效？你打算先锁死哪一个边界条件？',
          options: ['有限维截断误差界', '在线优化实时性约束', '扰动下的 Lyapunov 稳定性'],
        },
        {
          question: '这一步的边界条件或反例，你最倾向先从哪类数据/场景入手核验？',
          options: ['小样本边界测试', '消融对照实验', '先查文献依据'],
        },
        {
          question: '如果对比基准（如非线性 MPC 或纯黑箱 RL），你希望突出哪一项核心指标？',
          options: ['闭环追踪误差', '单步求解耗时', '状态约束违反率'],
        },
      ];
      discussion.push(prompts[(round - 1) % prompts.length]);
    }
    previewIdeas[idx] = {
      ...row,
      discussion,
      status: 'idle',
      provider: recordOnly ? '' : 'codex',
      updated: new Date().toISOString(),
    };
    notifyIdeas(id);
  },
  cancel: async id => {
    const idx = previewIdeas.findIndex(item => item.id === id);
    if (idx < 0) return;
    previewIdeas[idx] = { ...previewIdeas[idx], status: 'idle', provider: '' };
    notifyIdeas(id);
  },
  create: async (input, discuss) => {
    const id = 'idea-' + Date.now();
    const now = new Date().toISOString();
    const initialDiscussion = discuss ? [{
      question: '为了把这条设想落成可验证方案，你最想先检验哪一个关键瓶颈？',
      options: ['理论边界与稳定性', '算法求解效率对比', '先补充基准文献对照'],
    }] : [];
    previewIdeas.unshift({
      id, body: input.body || '', excerpt: input.excerpt || '', paper: input.paper || '', page: input.page || '',
      created: now, updated: now, status: 'idle', provider: discuss ? 'codex' : '', discussion: initialDiscussion,
    });
    notifyIdeas(discuss ? id : undefined);
    return id;
  },
  pinIdea: async (id, pinned) => {
    const target = previewIdeas.find(item => item.id === id);
    if (target) target.pinned_at = pinned ? new Date().toISOString() : null;
    notifyIdeas();
  },
  removeIdea: async id => {
    const idx = previewIdeas.findIndex(item => item.id === id);
    if (idx >= 0) previewIdeas.splice(idx, 1);
    notes = notes.filter(note => !(note.sourceType === 'idea' && note.sourceId === id));
    for (let i = previewWorkRows.length - 1; i >= 0; i--) {
      if (previewWorkRows[i].idea_id === id) previewWorkRows.splice(i, 1);
    }
    notifyIdeas();
    notifyNotes();
    notifyResearchWork();
  },
  organizeIdea: async () => {},
  rateIdea: async (id, field, value) => {
    const target = previewIdeas.find(item => item.id === id);
    if (target) {
      const col = field === 'researchValue' ? 'research_value' : field;
      target[col] = value;
    }
    notifyIdeas();
  },
  setLibraryView: async () => {},
  setSidebarWidth: async () => {},
  saveAppearance: async next => {
    const mode = next.mode || previewAppearance.mode;
    const palette = mode === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? (next.dark || 'graphite') : (next.light || 'light')) : mode;
    previewAppearance = { ...previewAppearance, ...next, mode, palette };
    for (const cb of appearanceListeners) cb(previewAppearance);
    return previewAppearance;
  },
  setShortcut: async () => {},
  setStarSurface: async () => {},
  openPaper: async () => {},
  readClipboard: async () => '',
  configureApi: async (id, input) => {
    if (id !== 'ahau-tokenshark') return;
    Object.assign(previewTokenShark, {
      base: input.base, model: input.model, models: input.models || [], options: input.options || previewTokenShark.options,
      enabled: input.enabled !== false, hasKey: input.clearKey ? false : Boolean(input.key) || previewTokenShark.hasKey, ready: true,
    });
  },
  configureCliModel: async () => {},
  testConnection: async () => ({ ok: true, message: '预览：连接正常' }),
  stopConnectionTest: async () => {},
  setDefaultAgent: async id => { if (id === 'ahau-tokenshark') previewDefaultProvider = id; },
  setAutomaticResearch: async () => {},
  setResearchNotifications: async () => {},
  testNotification: async () => {},
  openDataFolder: async () => {},
  getLanSyncStatus: async () => {
    const url = previewLanSync.running ? `http://${previewLanSync.address}:${previewLanSync.port}` : '';
    return {
      ...previewLanSync,
      deviceName: 'Sparkseed 预览电脑',
      appVersion: previewVersion,
      url,
      pairWebUrl: url ? `${url}/pair?pin=${previewLanSync.pin}` : '',
      pairCode: url ? `sparkseed://${previewLanSync.address}:${previewLanSync.port}/${previewLanSync.pin}` : '',
      qrSvg: previewLanSync.running ? '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#fff"/><text x="12" y="64" font-size="12">Preview QR</text></svg>' : '',
    };
  },
  startLanSync: async () => {
    previewLanSync.running = true;
    if (!previewLanSync.devices.length) {
      setTimeout(() => {
        if (!previewLanSync.running || previewLanSync.devices.length) return;
        previewLanSync.pending = [{ id: 'req-1', name: '我的手机', code: '305718', expiresAt: Date.now() + 90000 }];
        void emitPreviewLan();
      }, 1200);
    }
    return emitPreviewLan();
  },
  stopLanSync: async () => { previewLanSync.running = false; previewLanSync.pending = []; previewLanSync.transfer = null; return emitPreviewLan(); },
  onLanSyncChanged: cb => { previewLanListeners.add(cb); return () => previewLanListeners.delete(cb); },
  respondLanSyncRequest: async (id, approve) => {
    const request = previewLanSync.pending.find(item => item.id === id);
    previewLanSync.pending = [];
    if (request && approve) {
      const now = new Date().toISOString();
      previewLanSync.devices = [{ id: 'dev-1', name: request.name, pairedAt: now, lastSeenAt: now }, ...previewLanSync.devices];
      previewLanSync.transfer = { peer: request.name, stage: 'sending' };
      setTimeout(() => {
        previewLanSync.transfer = null;
        previewLanSync.history = [{ at: new Date().toISOString(), peer: request.name, merged: { ideas: 2, notes: 1 } }, ...previewLanSync.history];
        void emitPreviewLan();
      }, 1500);
    }
    return emitPreviewLan();
  },
  rotateLanSyncPin: async () => {
    previewLanSync.pin = String(Math.floor(100000 + Math.random() * 900000));
    return window.recorder.getLanSyncStatus();
  },
  configureLanSync: async (patch = {}) => {
    if (patch.scopes) previewLanSync.scopes = patch.scopes;
    if (typeof patch.autoStart === 'boolean') previewLanSync.autoStart = patch.autoStart;
    if ([0, 10, 30, 60].includes(patch.idleMinutes)) previewLanSync.idleMinutes = patch.idleMinutes;
    if (typeof patch.address === 'string') previewLanSync.address = patch.address;
    if (typeof patch.revokeDevice === 'string') {
      previewLanSync.devices = previewLanSync.devices.filter(d => d.id !== patch.revokeDevice);
    }
    return window.recorder.getLanSyncStatus();
  },
  cloudSyncCall: previewCloudCall,
  accountCall: previewAccountCall,
  usageStatsCall: async (action, payload) => {
    if (action === 'setEnabled') Object.assign(previewUsageStats, { enabled: payload === true, noticed: true });
    if (action === 'acknowledge') previewUsageStats.noticed = true;
    const next = { ...previewUsageStats };
    if (action !== 'status') for (const cb of previewUsageListeners) cb(next);
    return next;
  },
  onUsageStatsChanged: cb => { previewUsageListeners.add(cb); return () => previewUsageListeners.delete(cb); },
  onAccountChanged: cb => { previewAccountListeners.add(cb); return () => previewAccountListeners.delete(cb); },
  onCloudSyncChanged: cb => { previewCloudListeners.add(cb); return () => previewCloudListeners.delete(cb); },
  getLanSyncConfig: async () => ({ paired: false, url: '', scopes: previewLanSync.scopes, history: [], lastSyncAt: null, lastDevice: '' }),
  retryPaper: async () => {},
  searchPaper: async () => [],
  saveArxivPaper: async () => null,
  removeResearchWork: async id => {
    const idx = previewWorkRows.findIndex(row => row.id === id);
    if (idx >= 0) {
      previewWorkRows.splice(idx, 1);
      notifyResearchWork();
    }
  },
  setResearchWorkState: async (id, action, selectedProvider) => {
    const job = previewWorkRows.find(row => row.id === id);
    if (!job) throw new Error('找不到这项研究任务。');
    if (action === 'pause' && ['running', 'queued'].includes(job.status)) {
      job.status = 'paused';
      job.workStage = { stage: 'person', action: 'blocked' };
      job.canRetry = true;
    } else if (action === 'resume' && ['paused', 'failed'].includes(job.status)) {
      job.status = 'running';
      job.error = null;
      job.canRetry = false;
      if (selectedProvider) job.provider = selectedProvider;
      job.workStage = { stage: 'working' };
    }
    notifyResearchWork();
    return job;
  },
  decideIdeaRelation: async () => {},
  draftCombination: async () => null,
  combineResearchIdeas: async () => null,
  decideResearchMemory: async () => {},
  exportMemo: async () => false,
  downloadSkill: async () => false,
  draftSkill: async () => ({ name: '从讨论提炼的技能', description: '预览示例', text: '聚焦核心方法假设与实验对比。', enabled: true, scope: 'research', origin: '讨论提炼' }),
  dictate: async () => '',
  stopDictation: async () => {},
};
for (const [key, value] of Object.entries(previewStubs)) {
  if (!(key in window.recorder)) window.recorder[key] = value;
}

let previewLibraryView = new URLSearchParams(location.search).get('view') === 'stars' ? 'stars' : 'cards';
const previewBaseSettings = window.recorder.getSettings;
window.recorder.getSettings = async () => ({ ...(await previewBaseSettings()), libraryView: previewLibraryView });
window.recorder.setLibraryView = async view => { previewLibraryView = view === 'stars' ? 'stars' : 'cards'; };
window.recorder.organizeIdea = async () => {};

/* P0 工作项阶段预览数据（仅预览页） */
const previewStageOf = job => {
  if (job.status === 'waiting') return { stage: 'person', action: 'answer' };
  if (job.status === 'failed') return { stage: 'person', action: 'failed' };
  if (job.status === 'paused') return { stage: 'person', action: 'blocked' };
  if (job.status === 'queued') return { stage: 'working', action: 'queued' };
  if (job.status === 'running') return { stage: 'working' };
  if (job.status === 'ready') return { stage: 'person', action: 'review' };
  return { stage: 'ended' };
};
const previewWorkRows = [
  {
    id: 'work-1', idea_id: 'idea-1', kind: 'initial', status: 'waiting', provider: 'codex', error: null,
    created: '2026-11-14T08:00:00.000Z', requested_at: null, manual: false, question: null, stage: 'plan', paper_count: null,
    attention: { kind: 'question', question: '先看采样策略，还是评价指标？', options: ['先看采样策略', '先看评价指标'] },
    workStage: { stage: 'person', action: 'answer' }, canRetry: false,
    progress: { stage: 'plan', paperCount: null, attention: { kind: 'question', question: '先看采样策略，还是评价指标？', options: ['先看采样策略', '先看评价指标'] },
      result: { questions: ['先看采样策略，还是评价指标？', '是否需要限定在时间序列任务？'], cards: [], papers: [], assessment: '需要先选定查证问题。' } },
  },
  {
    id: 'work-2', idea_id: 'idea-1', kind: 'deep', status: 'running', provider: 'codex', error: null,
    created: '2026-11-14T08:05:00.000Z', requested_at: '2026-11-14T08:05:00.000Z', manual: true, question: '分层抽样会不会引入选择偏差？', stage: 'search', paper_count: 2,
    attention: null, workStage: { stage: 'working' }, canRetry: false,
    progress: { stage: 'search', paperCount: 2, attention: null, result: null },
  },
  {
    id: 'work-3', idea_id: 'idea-1', kind: 'synthesis', status: 'ready', provider: 'codex', error: null,
    created: '2026-11-13T08:00:00.000Z', requested_at: null, manual: false, question: null, stage: 'organize', paper_count: null,
    attention: null, workStage: { stage: 'person', action: 'review' }, canRetry: false,
    progress: { stage: 'organize', paperCount: null, attention: null, result: { summary: { title: '分层抽样与小样本估计', abstract: '比较分层抽样与简单随机抽样在类别不平衡下的方差差异。', hypothesis: '分层抽样降低方差', confirmed: ['类别不平衡时更稳'], open: ['是否引入选择偏差'], next: '补充小样本实验' }, connections: [], memory: null } },
  },
];
window.recorder.listResearchWork = async id => previewWorkRows.filter(row => row.idea_id === id);
window.recorder.researchDashboard = async () => previewWorkRows;
const previewWithStage = job => ({ ...job, workStage: previewStageOf(job), canRetry: ['waiting', 'failed'].includes(job.status) });
const previewBaseAutomation = window.recorder.getAutomation;
window.recorder.getAutomation = async () => {
  const data = await previewBaseAutomation();
  return { ...data, jobs: data.jobs.map(previewWithStage) };
};
const previewBaseSaveAutomation = window.recorder.saveAutomation;
window.recorder.saveAutomation = async input => {
  const data = await previewBaseSaveAutomation(input);
  return { ...data, jobs: data.jobs.map(previewWithStage) };
};

/* P1 Mandate 与策略提示预览 */
const previewMandates = {
  'work-1': { strength: 'inferred', rules: ['initial-research'], policyVersion: 'preview-policy', source: 'idea' },
  'work-2': { strength: 'explicit', rules: [], policyVersion: 'preview-policy', source: 'idea' },
  'work-3': { strength: 'inferred', rules: ['synthesis'], policyVersion: 'preview-policy', source: 'idea' },
};
const previewDecorateWork = row => ({ ...row, mandate: previewMandates[row.id] || null,
  policyNotice: row.id === 'work-1' ? { proactive: true, rules: [{ id: 'initial-research', enabled: false }] } : null });
const previewDashboardWork = row => ({
  ...previewDecorateWork(row),
  summary: row.progress?.result?.assessment || row.progress?.result?.summary?.abstract || row.progress?.result?.hypothesis || '',
  findings: row.progress?.result?.cards || row.progress?.result?.summary?.confirmed || [],
  stage: row.progress?.stage || row.stage,
  paper_count: row.progress?.paperCount ?? row.paper_count,
});
window.recorder.listResearchWork = async id => previewWorkRows.filter(row => row.idea_id === id).map(previewDecorateWork);
window.recorder.researchDashboard = async () => previewWorkRows.map(previewDashboardWork);
const previewMandateForJob = job => ({ 'j-1': { strength: 'inferred', rules: ['paper-plain'], source: 'paper' },
  'j-2': { strength: 'inferred', rules: ['paper-quiz'], source: 'paper' } })[job.id] || null;
const previewDecorateAutomation = job => ({ ...previewWithStage(job), mandate: previewMandateForJob(job),
  policyNotice: job.id === 'j-1' ? { rules: [{ id: 'paper-plain', enabled: false }] } : null });
const previewAutomationBase = window.recorder.getAutomation;
window.recorder.getAutomation = async () => {
  const data = await previewAutomationBase();
  return { ...data, jobs: data.jobs.map(previewDecorateAutomation) };
};

/* P2 队列健康预览 */
if (!('workHealth' in window.recorder)) {
  window.recorder.workHealth = async () => ({ effects: [], receipts: [] });
}

/* 对话与工作 Agent Workbench + 双传输 MCP 预览 Mock */
(() => {
  const agentListeners = new Set();
  const navListeners = new Set();
  const emitAgent = event => { for (const cb of agentListeners) cb(event); };

  const previewAgentSessions = [
    {
      id: 'as-chat-1',
      mode: 'chat',
      title: '外观与默认引擎检查',
      cwd: '',
      created: '2026-12-22T09:00:00.000Z',
      updated: '2026-12-22T09:05:00.000Z',
      messages: [
        { id: 'am-1', sessionId: 'as-chat-1', role: 'user', content: '帮我看看当前外观设置和默认 Agent。', steps: [], status: 'done', created: '2026-12-22T09:00:00.000Z' },
        {
          id: 'am-2', sessionId: 'as-chat-1', role: 'assistant', status: 'done', created: '2026-12-22T09:01:00.000Z',
          content: '已读取当前配置：外观为 **清透（light）+ 鸢尾紫强调色**，玻璃质感已开启，默认 Agent 为 **Codex CLI**。如需修改配色、默认引擎或开关，直接告诉我，我会先生成确认卡片由你批准后生效。',
          steps: [{
            index: 0,
            thought: '读取外观与全局非涉密设置',
            calls: [
              { id: 'pc-1', name: 'app_get_appearance', args: {}, status: 'ok', durationMs: 6, result: { mode: 'light', accent: 'iris', glass: true } },
              { id: 'pc-2', name: 'app_get_settings', args: {}, status: 'ok', durationMs: 8, result: { provider: 'codex', automaticResearch: true } },
            ],
          }],
        },
      ],
    },
    {
      id: 'as-work-1',
      mode: 'work',
      title: '检查实验脚本与文献 MCP',
      cwd: 'C:\\Users\\demo\\research-project',
      created: '2026-12-22T09:10:00.000Z',
      updated: '2026-12-22T09:15:00.000Z',
      messages: [
        { id: 'aw-1', sessionId: 'as-work-1', role: 'user', content: '列出工作区文件并检查已启用的 MCP 服务。', steps: [], status: 'done', created: '2026-12-22T09:10:00.000Z' },
        {
          id: 'aw-2', sessionId: 'as-work-1', role: 'assistant', status: 'done', created: '2026-12-22T09:11:00.000Z',
          content: '已列出工作目录中的主要文件，并检测到 2 个已启用的 MCP 服务（1 个本地 Stdio 文件服务、1 个远程 StreamableHTTP 检索服务）。如需修改代码或调用外部工具，会在执行前弹出 Diff 确认卡。',
          steps: [{
            index: 0,
            thought: '并行查看目录结构与 MCP 列表',
            calls: [
              { id: 'pw-1', name: 'list_dir', args: { path: '.' }, status: 'ok', durationMs: 12, result: [{ name: 'src', type: 'dir' }, { name: 'notes.md', type: 'file' }, { name: 'train.py', type: 'file' }] },
              { id: 'pw-2', name: 'mcp_list_servers', args: {}, status: 'ok', durationMs: 5, result: [{ name: 'filesystem', transport: 'stdio' }, { name: 'semantic-scholar', transport: 'http' }] },
            ],
          }],
        },
      ],
    },
  ];

  const previewMcpServers = [
    {
      id: 'mcp-1',
      name: 'filesystem',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
      env: {},
      url: '',
      hasToken: false,
      enabled: true,
      created: '2026-12-22T08:00:00.000Z',
      updated: '2026-12-22T08:00:00.000Z',
      status: { connected: true, toolCount: 7, updatedAt: '2026-12-22T09:00:00.000Z' },
    },
    {
      id: 'mcp-2',
      name: 'semantic-scholar',
      transport: 'http',
      command: '',
      args: [],
      env: {},
      url: 'https://mcp.example.org/scholar',
      hasToken: true,
      enabled: true,
      created: '2026-12-22T08:05:00.000Z',
      updated: '2026-12-22T08:05:00.000Z',
      status: { connected: false, toolCount: 0, updatedAt: '' },
    },
  ];

  let previewComputerEnabled = false;
  const approvals = new Map();
  const pendingRuns = new Map();
  const pickSummary = s => ({ id: s.id, mode: s.mode, title: s.title, cwd: s.cwd, created: s.created, updated: s.updated });
  const buildMockScreenshot = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e8ecf8"/><stop offset="100%" stop-color="#f6f1e6"/></linearGradient></defs><rect width="960" height="540" fill="url(#bg)"/><rect x="64" y="54" width="540" height="360" rx="14" fill="#ffffff" stroke="#d4d9ea" stroke-width="2"/><rect x="64" y="54" width="540" height="38" rx="14" fill="#f3f5fc"/><text x="90" y="79" font-family="sans-serif" font-size="15" fill="#3f4659">Sparkseed · 桌面预览画面（Mock）</text><rect x="92" y="122" width="484" height="24" rx="6" fill="#eef2ff"/><rect x="92" y="162" width="380" height="16" rx="5" fill="#e6eaf5"/><rect x="92" y="192" width="420" height="16" rx="5" fill="#e6eaf5"/><rect x="640" y="110" width="256" height="300" rx="14" fill="#1e2433"/><text x="664" y="148" font-family="monospace" font-size="14" fill="#9bd6a4">&gt; desktop_screenshot()</text><text x="664" y="180" font-family="monospace" font-size="13" fill="#c7d0e6">1920 x 1080 · win32</text><text x="664" y="210" font-family="monospace" font-size="13" fill="#c7d0e6">approval: required</text><rect x="0" y="492" width="960" height="48" fill="#dfe5f5" opacity="0.9"/></svg>`;
    return {
      name: '主屏幕（预览 Mock）',
      width: 1920,
      height: 1080,
      dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    };
  };
  const parseAppearanceIntent = message => {
    const patch = {};
    if (/纸张|paper/i.test(message)) patch.mode = 'paper';
    else if (/石墨|graphite/i.test(message)) patch.mode = 'graphite';
    else if (/纯黑|black/i.test(message)) patch.mode = 'black';
    else if (/清透|light/i.test(message)) patch.mode = 'light';
    if (/翡翠|jade/i.test(message)) patch.accent = 'jade';
    else if (/琥珀|amber/i.test(message)) patch.accent = 'amber';
    else if (/蓝|blue/i.test(message)) patch.accent = 'blue';
    else if (/紫|iris/i.test(message)) patch.accent = 'iris';
    if (/关闭玻璃/.test(message)) patch.glass = false;
    else if (/开启玻璃|玻璃质感/.test(message)) patch.glass = true;
    return patch;
  };

  Object.assign(window.recorder, {
    getComputerControl: async () => ({ enabled: previewComputerEnabled, platform: 'win32', supported: true }),
    setComputerControl: async enabled => {
      previewComputerEnabled = enabled === true;
      return { enabled: previewComputerEnabled, platform: 'win32', supported: true };
    },
    captureComputerScreen: async () => {
      if (!previewComputerEnabled) throw new Error('请先开启「电脑操控」开关。');
      return buildMockScreenshot();
    },
    listAgentSessions: async mode => previewAgentSessions.filter(s => !mode || s.mode === mode).map(pickSummary),
    getAgentSession: async id => structuredClone(previewAgentSessions.find(s => s.id === id) || null),
    createAgentSession: async ({ mode = 'chat', title = '', cwd = '' } = {}) => {
      const now = new Date().toISOString();
      const s = { id: nextPreviewId('as'), mode: mode === 'work' ? 'work' : 'chat', title: title || (mode === 'work' ? '新工作会话' : '新对话'), cwd, created: now, updated: now, messages: [] };
      previewAgentSessions.unshift(s);
      return structuredClone(s);
    },
    updateAgentSession: async (id, patch = {}) => {
      const s = previewAgentSessions.find(item => item.id === id);
      if (s) Object.assign(s, patch, { updated: new Date().toISOString() });
      return s ? pickSummary(s) : null;
    },
    removeAgentSession: async id => {
      const idx = previewAgentSessions.findIndex(item => item.id === id);
      if (idx >= 0) previewAgentSessions.splice(idx, 1);
    },
    pickAgentCwd: async () => 'C:\\Users\\demo\\research-project',
    onAgentEvent: cb => { agentListeners.add(cb); return () => agentListeners.delete(cb); },
    onAppNavigate: cb => { navListeners.add(cb); return () => navListeners.delete(cb); },
    approveAgentAction: async (approvalId, approved) => {
      const fn = approvals.get(approvalId);
      if (!fn) return false;
      approvals.delete(approvalId);
      fn(Boolean(approved));
      return true;
    },
    stopAgentRun: async runId => {
      const cancel = pendingRuns.get(runId);
      if (cancel) cancel();
      const key = runId + ':demo';
      const decide = approvals.get(key);
      if (decide) {
        approvals.delete(key);
        decide(null);
      }
      return Boolean(cancel || decide);
    },
    sendAgentMessage: async ({ sessionId, runId = nextPreviewId('run'), mode = 'chat', message, cwd = '' }) => {
      let s = previewAgentSessions.find(item => item.id === sessionId);
      if (!s) {
        s = await window.recorder.createAgentSession({ mode, title: message.slice(0, 28), cwd });
        s = previewAgentSessions.find(item => item.id === s.id);
      }
      const userMsg = { id: nextPreviewId('u'), sessionId: s.id, role: 'user', content: message, steps: [], status: 'done', created: new Date().toISOString() };
      s.messages.push(userMsg);
      emitAgent({ type: 'run_start', runId, sessionId: s.id, mode: s.mode, userMessage: userMsg });
      const finishStopped = () => {
        emitAgent({ type: 'run_end', runId, sessionId: s.id, stopped: true });
        return { runId, session: structuredClone(s), stopped: true };
      };
      for (const stage of ['预览 · 正在读取上下文', '预览 · 正在整理回复']) {
        emitAgent({ type: 'stage', runId, sessionId: s.id, stage });
        const cancelled = await new Promise(resolve => {
          const timer = setTimeout(() => resolve(false), 1100);
          pendingRuns.set(runId, () => { clearTimeout(timer); resolve(true); });
        });
        pendingRuns.delete(runId);
        if (cancelled) return finishStopped();
      }
      let approved = null;
      const isWork = s.mode === 'work';
      const wantScreenshot = isWork && /截屏|截图|桌面|窗口/.test(message);
      const patch = !isWork ? parseAppearanceIntent(message) : {};
      const shouldConfirm = Object.keys(patch).length > 0 || (!wantScreenshot && /外观|主题|切换|修改|写入|运行|执行/.test(message));
      if (isWork) {
        emitAgent({
          type: 'plan_update', runId, sessionId: s.id,
          tasks: [
            { title: wantScreenshot ? '捕获当前主屏幕画面' : '分析工作区与工具状态', status: 'done' },
            { title: shouldConfirm ? '生成 Diff 确认卡并等待批准' : '整理结果并输出摘要', status: shouldConfirm ? 'in_progress' : 'done' },
          ],
        });
      }
      if (wantScreenshot) {
        const snap = buildMockScreenshot();
        emitAgent({ type: 'tool_end', runId, sessionId: s.id, stepIndex: 0, call: { id: 'shot-' + Date.now(), name: 'desktop_screenshot', args: {}, status: 'ok', durationMs: 84, result: snap } });
      }
      if (shouldConfirm) {
        const approvalId = runId + ':demo';
        const effectivePatch = Object.keys(patch).length ? patch : { accent: 'jade', glass: true };
        const beforePatch = Object.fromEntries(Object.keys(effectivePatch).map(k => [k, previewAppearance[k]]));
        emitAgent({
          type: 'approval_request', runId, sessionId: s.id, approvalId, id: 'demo',
          name: isWork ? 'write_file' : 'app_update_appearance',
          args: isWork ? { path: 'summary.md', content: '# 预览摘要\n已完成整理。' } : effectivePatch,
          preview: isWork
            ? { summary: '写入文件：summary.md', before: '（新文件）', after: '# 预览摘要\n已完成整理。' }
            : { summary: '修改外观与排版设置', before: beforePatch, after: effectivePatch },
        });
        approved = await new Promise(resolve => approvals.set(approvalId, resolve));
        if (approved === null) return finishStopped();
        if (approved && !isWork) {
          await window.recorder.saveAppearance(effectivePatch);
        }
      }
      const assistantMsg = {
        id: nextPreviewId('a'), sessionId: s.id, role: 'assistant', status: 'done', created: new Date().toISOString(),
        content: wantScreenshot
          ? (previewComputerEnabled
            ? '已完成桌面截屏（预览 Mock），画面已显示在右侧 **检查器** 中。桌面端将调用真实 `desktopCapturer` 截取你的主屏幕。'
            : '当前「电脑操控」开关处于关闭状态，请先在左侧工作栏开启后重试。')
          : approved === false
            ? '已按你的选择取消本次变更，未修改任何设置或文件。'
            : approved === true
              ? (isWork ? '预览模式：已确认执行（桌面端将实际写入工作区文件）。' : '已应用你的外观变更！你可以在上方和左侧看到实时效果。')
              : `预览模式收到：「${message}」。在桌面端将通过你连接的 Agent 执行真实工具调用与确认流程。`,
        steps: wantScreenshot
          ? [{ index: 0, thought: '捕获主屏幕画面供分析', calls: [{ id: 'shot-res', name: 'desktop_screenshot', args: {}, status: previewComputerEnabled ? 'ok' : 'error', durationMs: 84, result: previewComputerEnabled ? buildMockScreenshot() : '电脑操控开关未开启' }] }]
          : shouldConfirm ? [{
            index: 0,
            thought: '等待用户确认变更卡片',
            calls: [{ id: 'demo', name: isWork ? 'write_file' : 'app_update_appearance', args: Object.keys(patch).length ? patch : {}, status: approved ? 'ok' : 'rejected', durationMs: 360, result: approved ? '已确认执行' : '用户已拒绝本次修改。' }],
          }] : [],
      };
      s.messages.push(assistantMsg);
      s.updated = assistantMsg.created;
      emitAgent({ type: 'run_end', runId, sessionId: s.id, assistantMessage: assistantMsg, stopped: false, stepCount: 1 });
      return { runId, session: structuredClone(s), stopped: false };
    },
    listMcpServers: async () => structuredClone(previewMcpServers),
    saveMcpServer: async input => {
      const idx = previewMcpServers.findIndex(s => s.id === input.id);
      const next = {
        id: input.id || 'mcp-' + Date.now(),
        name: input.name || 'custom-mcp',
        transport: input.transport === 'http' ? 'http' : 'stdio',
        command: input.command || '',
        args: Array.isArray(input.args) ? input.args : String(input.args || '').split(/\s+/).filter(Boolean),
        env: input.env || {},
        url: input.url || '',
        hasToken: Boolean(input.token || (idx >= 0 && previewMcpServers[idx].hasToken && !input.clearToken)),
        enabled: input.enabled !== false,
        created: idx >= 0 ? previewMcpServers[idx].created : new Date().toISOString(),
        updated: new Date().toISOString(),
        status: { connected: false, toolCount: 0, updatedAt: '' },
      };
      if (idx >= 0) previewMcpServers[idx] = next;
      else previewMcpServers.unshift(next);
      return structuredClone(next);
    },
    toggleMcpServer: async (id, enabled) => {
      const s = previewMcpServers.find(item => item.id === id);
      if (s) s.enabled = Boolean(enabled);
      return structuredClone(s);
    },
    removeMcpServer: async id => {
      const idx = previewMcpServers.findIndex(item => item.id === id);
      if (idx >= 0) previewMcpServers.splice(idx, 1);
      return true;
    },
    diagnoseMcpServer: async id => {
      const s = previewMcpServers.find(item => item.id === id);
      return {
        id, name: s?.name || '', transport: s?.transport || 'stdio', ok: true, latencyMs: s?.transport === 'http' ? 128 : 46,
        toolCount: s?.transport === 'http' ? 4 : 7,
        tools: [{ name: 'search', description: '检索相关内容' }, { name: 'fetch', description: '读取详情' }],
        error: '',
      };
    },
    listMcpServerTools: async id => {
      const s = previewMcpServers.find(item => item.id === id);
      return { id, server: s?.name || '', transport: s?.transport || 'stdio', tools: [{ name: 'search', description: '检索相关内容' }] };
    },
  });
})();

(() => {
  const level = new URLSearchParams(globalThis.location?.search || '').get('update');
  if (!['normal', 'pushed', 'required'].includes(level)) return;
  const release = {
    current: previewVersion, latest: '0.10.1', status: 'available', available: true,
    downloadUrl: 'https://47.111.94.122/sparkseed/download',
    notes: '改进了跨端同步，并修复了若干阅读问题。',
    installer: { name: 'Sparkseed-0.10.1.exe', url: 'https://47.111.94.122/sparkseed/releases/0.10.1/Sparkseed-0.10.1.exe', size: 160 * 1024 * 1024 },
    ...(level === 'normal' ? {} : { push: { level, id: 'preview', message: '这个版本修复了文献翻译偶尔中断的问题。' } }),
  };
  let prefs = {};
  let state = { state: 'available', version: release.latest, release };
  const progress = new Set();
  const available = new Set();
  const snapshot = () => ({ ...state, prompt: shouldPromptUpdate(release, prefs), skipped: prefs.skipped === updateKey(release) });
  const emit = () => { const next = snapshot(); for (const cb of progress) cb(next); return next; };
  const listen = set => cb => { set.add(cb); return () => set.delete(cb); };
  Object.assign(window.recorder, {
    checkRelease: async () => { emit(); return release; },
    getUpdateStatus: async () => snapshot(),
    onUpdateProgress: listen(progress),
    onUpdateAvailable: listen(available),
    setAutoCheckUpdates: async enabled => enabled,
    decideUpdate: async action => { prefs = applyUpdateDecision(prefs, release, action); return emit(); },
    downloadReleaseUpdate: async () => {
      state = { ...state, state: 'downloading', percent: 45, receivedBytes: 72 * 1024 * 1024, totalBytes: 160 * 1024 * 1024 };
      emit();
      await new Promise(resolve => setTimeout(resolve, 1200));
      state = { ...state, state: 'downloaded', percent: 100, verified: true };
      return emit();
    },
    cancelReleaseDownload: async () => true,
    installReleaseUpdate: async () => ({ launched: true }),
  });
})();
