import { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, Notification, powerMonitor, safeStorage, screen, shell, Tray } from 'electron';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTokenSharkNetwork, tokenSharkWatch, verifyTokenShark, diagnoseAgent, diagnosticMessage, draftSkillFromDiscussion, findCli, generateQuestion, listApiModels, listCliModels, listImageModels, normalizeCliModel, providers, requestAgent, requestResearchJson, translatePaperBlocks, translatePaperText } from './agents.mjs';
import { runAgentTurn } from './agent-harness.mjs';
import { createWorkspaceTools } from './workspace-tools.mjs';
import { createAppControlTools } from './app-control-tools.mjs';
import { createMcpHub, validateMcpServerInput } from './mcp-hub.mjs';
import { createComputerTools } from './computer-tools.mjs';
import { createWebTools } from './web-tools.mjs';
import { apiPresets, apiPresetDefaults, apiPresetMeta, isApiProvider, isCampusOrLanHost, isCustomApiId } from './api-presets.mjs';
import { TOKENSHARK_BASE, TOKENSHARK_ID, isTokenShark, normalizeTokenSharkKey, normalizeTokenSharkOptions, validateTokenSharkOptions } from './tokenshark.mjs';
import { buildPaperQaPrompt, extractCitedPages, formatPaperQaContext, isLikelyReferencePageText, retrievePaperQaSnippets, stitchPageBlockTranslations } from './paper-qa.mjs';
import { buildContextTail, extractAutoTerminology, prepareSourceForTranslation, shouldSkipAcademicTranslation, translationCacheKey } from './scientific-translator.mjs';
import { createLanSyncServer } from './lan-sync.mjs';
import { createCloudRelay } from './cloud-relay.mjs';
import { createAccountClient } from './account-client.mjs';
import { createUsageStats } from './usage-stats.mjs';
import { annotationKey } from './sync-core.mjs';
import { openStore } from './store.mjs';
import { normalizeAppearance, palettes, resolveAppearance } from './appearance.mjs';
import { appendMemoryProfile, learnedResearch, readResearchProfile, relevantMemory, rememberExplicitRequest, saveResearchSection } from './research.mjs';
import { consolidateInstructions, normalizeConsolidation, normalizeSuggestions, shouldDecay, summaryInstructions } from './memory-summary.mjs';
import { researchLimits } from './research-limits.mjs';
import { mcpEndpoint, researchSources, scholarUrl, searchPublicSource, sourceBrowserUrl, useResearchSource, validateSearchTool } from './sources.mjs';
import { downloadGitHubSkill, enabledSkills, findGitHubSkills, listSkills, removeSkill, saveSkill, seedDefaultFigureSkill, seedDefaultResearchSkills, skillFromMarkdown, skillGuidanceFor } from './skills.mjs';
import { fitMainWindow, isWindowBounds, normalizeSidebarWidth } from './window-layout.mjs';
import { packagedPaths } from './runtime-paths.mjs';
import { compileTex, printHtmlToPdf } from './latex-pdf.mjs';
import { applyUpdateDecision, createUpdateScheduler, isRequiredUpdate, normalizeUpdatePrefs, shouldPromptUpdate, updateKey, updatePromptTitle } from './update-policy.mjs';
import { checkRelease as checkReleaseSource, DEFAULT_UPDATE_SOURCE, downloadReleaseInstaller, updateUrl, verifyInstallerHash, verifyLocalInstallerPath } from './release-check.mjs';
import { createUpdateChannel, customUpdateSource } from './update-channel.mjs';
import { createPaperQueue, importPaper, importPaperBytes, paperPath } from './papers.mjs';
import { collectLiterature, fetchArxivPdf, localLiterature } from './literature.mjs';
import { downloadPdf, fetchOpenAlexVenueMetrics, mergeResults, resultMeta, searchAll, searchOpenAlexFlagship, SOURCE_IDS, validateDownloadUrl } from './paper-search.mjs';
import { buildAiRankPrompt, buildDomainParsePrompt, computeCitationRate, computeRelevanceScore, extractImpactFactorFromRank, isCjkQuery, normalizeAiRankings, normalizeDomainPlan, parseDomainQueryHeuristic, rankPapersByCriterionHeuristic } from './paper-domain-search.mjs';
import { buildSynthesisPrompt, classifyVenueTier, computeAuthorityScore, EXTRACT_BIBLIO_META_SCRIPT, normalizeSynthesis, synthesizePapersHeuristic } from './venue-tiers.mjs';
import { fetchCitationGraph, workKey } from './citation-graph.mjs';
import { comparisonCacheKey, comparisonInstructions, comparisonPayload, metadataRows, normalizeComparison } from './paper-compare.mjs';
import { fetchJournalRank } from './journal-rank.mjs';
import { classifyInstructions, cleanCategoryNames } from './paper-classify.mjs';
import { normalizeReaderLayout } from './reader-layout.mjs';
import { automationDecision } from './automation-policy.mjs';
import { glossaryInstructions, normalizeGlossary, normalizePlain, normalizeQuiz, plainInstructions, quizInstructions } from './desk-insights.mjs';
import { confirmResearchQuestion, enqueueResearch, executeResearch, followUpNeedsInitial, recordDiscussionReply } from './research-work.mjs';
import { attentionOf, automationWorkStage } from './work-stage.mjs';
import { normalizeWorkPolicy, workMandate, workPolicyEffect, workPolicyVersion } from './work-policy.mjs';
import { Later, WorkEffects } from './work-effects.mjs';
import { paperTriggerAction, recordPaperParsed } from './work-sources.mjs';
import { researchDelivery } from './work-delivery.mjs';
import { exportMemo } from './memo.mjs';
import { makeMiniMaxImage, makePresentation, normalizeStudioSlides } from './studio.mjs';
import { normalizeFigureDraft, inspectFigureInput, planFigure } from './scientific-figure.mjs';
import { figureBriefComplete, figureBriefRecord, normalizeFigureBrief } from './figure-brief.mjs';
import { builtInFigureSkills, conceptImagePrompt, figureGenerationInstructions, figureReviewInstructions, normalizeFigureReview,
  detailedFlowInstructions, flowPromptLimit, flowStepInstructions, normalizeFlowSteps, overviewDetailInstructions, overviewDetailLayout } from './figure-workflow.mjs';
import { modelFigureArtifact } from './model-figure.mjs';
import { detectCapability, normalizeCapabilityOverrides, reasoningAdvice } from './figure-capabilities.mjs';
import { resolveFigureRoute } from './figure-routing.mjs';
import { figureSkillTexts } from './figure-skills.mjs';
import { lintVenueFigure, localFallbackArtifact } from './figure-quality.mjs';
import { normalizeVisionReview, reviewFixHint, visionReviewInstructions } from './figure-review.mjs';
import { makeGptFigure } from './gpt-figure.mjs';
import { compositeFlowCritiqueInstructions, compositeFlowInstructions, compositeFlowRevisionInstructions,
  inspectCompositeStructure, normalizeCompositeFlow, normalizeFlowCritique, renderCompositeFlow } from './composite-flow.mjs';
import { flowLayoutEngine } from './flow-layout.mjs';
import { createFlowAssemblySession } from './flow-assembly-session.mjs';
import { applyFlowReferenceDefaults, getFlowReferenceProfile, recommendFlowReference } from './flow-reference-gallery.mjs';
import { applyFlowEvidence, flowEvidenceInstructions, requireFlowStageEvidence, verifyFlowEvidence } from './flow-evidence.mjs';
import { designInstructions, flowCompositionInstructions, flowVisualDraftPrompt, normalizeFlowComposition, normalizeFlowDesign } from './flow-style.mjs';
import { exportFlowArchive, flowDesignFromStages, flowGeometryScore, preservesFlowContent, preservesSvgLabels,
  selectFlowReferences } from './flow-design.mjs';
import { flowPlanToD2 } from './flow-d2.mjs';
import { pictureWorkflowOf } from './picture-workflow.mjs';
import { disposeFigureWindow, inspectRenderedFigure, renderFigureExport } from './figure-export.mjs';
import { dictate } from './dictation.mjs';

const shortcuts = {
  'Control+Shift+Space': 'Ctrl + Shift + Space',
  'Control+Alt+Space': 'Ctrl + Alt + Space',
  'Control+Alt+I': 'Ctrl + Alt + I',
};
const defaultShortcut = 'Control+Shift+Space';
const root = fileURLToPath(new URL('..', import.meta.url));
// mth: packaged asset layout
const runtime = packagedPaths({ packaged: app.isPackaged, resourcesPath: process.resourcesPath, root });
if (runtime.worker) {
  process.env.SPARKSEED_PDF_WORKER = runtime.worker;
  process.env.SPARKSEED_PDFJS = runtime.pdfjs;
}
const brandPath = runtime.brand;
const appTitle = 'Sparkseed · 火种';
const appId = 'com.sparkseed.recorder';
if (process.platform === 'win32') app.setAppUserModelId(appId);
let store;
let main;
let brandIcon;
let paperDirectory;
let paperQueue;
let academicBrowser = null;
let captureRequested = false;
let tray;
let registered = '';
const voiceShortcut = 'CommandOrControl+Shift+Alt+Space';
let voiceShortcutRegistered = false;
let quitting = false;
let active;
const activeResearch = new Map();
let automationRunning = null;
let automationController = null;
let dictation;
let workEffects;
const connectionTests = new Map();
const connectionResults = new Map();
const skillRequests = new Set();
const combinationRequests = new Map();
const translations = new Map();
const searchControllers = new Map();
const classifyRequests = new Set();
const memoryTimers = new Map();
const memoryRunning = new Set();
const shutdownController = new AbortController();
let studioRequest;
let starSurface = false;
const pdfAssets = { cMapUrl: 'cmaps', standardFontDataUrl: 'standard_fonts', wasmUrl: 'wasm' };

function logRuntimeError(scope, error) {
  try {
    const file = join(app.getPath('userData'), 'runtime.log');
    mkdirSync(dirname(file), { recursive: true });
    try {
      if (statSync(file).size > 2 * 1024 * 1024) renameSync(file, file + '.old');
    } catch {}
    const detail = error?.stack || (error instanceof Error ? error.message : String(error));
    appendFileSync(file, `[${new Date().toISOString()}] [${scope}] ${detail}\n`);
  } catch {}
}

function appSignal(timeoutMs, extraSignal) {
  const parts = [shutdownController.signal];
  if (Number.isFinite(timeoutMs) && timeoutMs > 0) parts.push(AbortSignal.timeout(timeoutMs));
  if (extraSignal) parts.push(extraSignal);
  return parts.length === 1 ? parts[0] : AbortSignal.any(parts);
}

let mcpHub = null;
const activeAgentRuns = new Map();
const activeAgentRunProviders = new Map();
const activeAgentSessionRuns = new Map();
const pendingApprovals = new Map();
let updateDownloadController = null;
let updateScheduler = null;
let updateChannel = null;
let updateState = {
  state: 'idle',
  version: '',
  receivedBytes: 0,
  totalBytes: 0,
  percent: 0,
  filePath: '',
  fileName: '',
  verified: false,
  error: '',
  release: null,
};

function updateSnapshot() {
  const prefs = normalizeUpdatePrefs(store?.setting('updatePrefs'));
  return {
    ...updateState,
    prompt: shouldPromptUpdate(updateState.release, prefs),
    skipped: Boolean(updateState.release?.available && prefs.skipped === updateKey(updateState.release)),
  };
}

function broadcastUpdateState() {
  sendToMain('updates:progress', updateSnapshot());
}

function rememberRelease(result) {
  if (result.available) {
    if (updateState.state !== 'downloading' && updateState.version !== result.latest) {
      updateState = {
        state: 'available',
        version: result.latest,
        receivedBytes: 0,
        totalBytes: result.installer?.size || 0,
        percent: 0,
        filePath: '',
        fileName: result.installer?.name || '',
        verified: false,
        error: '',
        release: result,
      };
    } else if (updateState.version === result.latest) {
      updateState = { ...updateState, release: result };
    }
  } else if (updateState.state !== 'downloading') {
    updateState = {
      state: 'idle', version: '', receivedBytes: 0, totalBytes: 0, percent: 0,
      filePath: '', fileName: '', verified: false, error: '', release: result,
    };
  }
  broadcastUpdateState();
}

function notifyUpdate(release) {
  const prefs = normalizeUpdatePrefs(store.setting('updatePrefs'));
  const key = updateKey(release);
  if (prefs.notified === key || !Notification.isSupported()) return;
  if (main && !main.isDestroyed() && main.isFocused() && !release.push) return;
  store.set('updatePrefs', { ...prefs, notified: key });
  try {
    const notification = new Notification({
      title: updatePromptTitle(release),
      body: (release.push?.message || release.notes || '打开 Sparkseed 即可安装新版本。').slice(0, 180),
      ...(brandIcon && !brandIcon.isEmpty() ? { icon: brandIcon } : {}),
      urgency: isRequiredUpdate(release) ? 'critical' : 'normal',
    });
    notification.on('click', () => {
      if (quitting) return;
      showMain();
      sendToMain('updates:available', release);
    });
    notification.show();
  } catch (error) {
    logRuntimeError('updates:notify', error);
  }
}

function checkRelease(url, current) {
  const seen = Number(store?.setting('updateSequence')) || 0;
  return checkReleaseSource(url, current, fetch, {
    minSequence: seen,
    onSequence: sequence => { if (store && sequence > seen) store.set('updateSequence', sequence); },
  });
}

function syncUpdateChannel() {
  if (!updateChannel) return;
  const enabled = !quitting && store && store.setting('autoCheckUpdates') !== false && !customUpdateSource(store.setting('updateSource'));
  if (enabled) updateChannel.start();
  else updateChannel.stop();
}

async function pollForUpdate() {
  if (quitting || !store || updateDownloadController || store.setting('autoCheckUpdates') === false) return;
  const url = customUpdateSource(store.setting('updateSource')) || DEFAULT_UPDATE_SOURCE;
  const result = await checkRelease(url, app.getVersion());
  if (quitting || !store || updateDownloadController || store.setting('autoCheckUpdates') === false) return;
  rememberRelease(result);
  if (!shouldPromptUpdate(result, store.setting('updatePrefs'))) return;
  sendToMain('updates:available', result);
  notifyUpdate(result);
}

function sendToMain(channel, ...args) {
  if (!quitting && main && !main.isDestroyed() && !main.webContents.isDestroyed()) {
    try { main.webContents.send(channel, ...args); } catch {}
  }
}

function isCampusProvider(provider) {
  return Boolean(provider && apiPresetMeta(provider)?.campus === true);
}

function publish(select) {
  sendToMain('ideas:changed', select);
}

function unseal(secret, { optional = true } = {}) {
  if (!secret || typeof secret !== 'string') return '';
  if (!safeStorage.isEncryptionAvailable()) {
    if (optional) return '';
    throw new Error('当前系统密钥加密服务不可用，请重新保存 API Key。');
  }
  try {
    return safeStorage.decryptString(Buffer.from(secret, 'base64'));
  } catch (error) {
    logRuntimeError('safeStorage:decrypt', error);
    if (optional) return '';
    throw new Error('已保存的密钥无法在当前环境解密，请在偏好设置中重新填写并保存 API Key。');
  }
}

function seal(key, previous = '') {
  if (!key) return previous || '';
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统密钥加密服务暂不可用，无法安全保存密钥。');
  }
  try {
    return safeStorage.encryptString(key).toString('base64');
  } catch (error) {
    logRuntimeError('safeStorage:encrypt', error);
    throw new Error('保存 API Key 失败，请检查系统凭据服务权限。');
  }
}

function customApiList() {
  const rows = store?.setting('customApiProviders');
  return Array.isArray(rows) ? rows.filter(item => item && isCustomApiId(item.id) && typeof item.label === 'string') : [];
}

function customApiEntry(id) {
  return customApiList().find(item => item.id === id) || null;
}

function knownProvider(id) {
  return Object.hasOwn(providers, id) || Boolean(customApiEntry(id));
}

function configFor(provider) {
  if (!isApiProvider(provider)) return { model: store.setting('cli:model:' + provider) || '' };
  const config = store.setting(provider);
  if (!config) return undefined;
  const customMeta = customApiEntry(provider);
  return {
    base: config.base,
    model: config.model,
    protocol: config.protocol || customMeta?.protocol || apiPresetMeta(provider)?.protocol || 'openai',
    label: customMeta?.label || providers[provider] || provider,
    key: config.secret ? unseal(config.secret, { optional: false }) : '',
    ...(isTokenShark(provider) ? { options: normalizeTokenSharkOptions(config.options) } : {}),
  };
}

function agentAvailable(provider) {
  if (!knownProvider(provider)) return false;
  if (!isApiProvider(provider)) return Boolean(findCli(provider));
  const cfg = store.setting(provider);
  return Boolean(cfg && cfg.enabled !== false);
}

function citationView(seed, value) {
  const library = new Map();
  for (const paper of store.papers.list()) {
    if (paper.id === seed.id) continue;
    const key = workKey({ doi: paper.doi, arxiv: paper.arxiv_id, title: paper.title });
    if (key) library.set(key, paper);
  }
  const co = new Map(store.papers.citation.coCited().map(row => [row.key, row]));
  const decorate = (row, shared) => ({
    ...row,
    inLibraryId: library.get(row.key)?.id || '',
    sharedBy: shared ? Math.max(0, (co.get(row.key)?.sharedBy || 0) - 1) : 0,
  });
  return {
    ...value,
    references: value.references.map(row => decorate(row, true)),
    citations: value.citations.map(row => decorate(row, false)),
    pending: false,
  };
}

function searchConnector(name) {
  const config = store.setting('mcp:' + name);
  if (!config) return undefined;
  return (query, signal) => useResearchSource({ ...config, token: config.secret
    ? unseal(config.secret, { optional: false }) : '' }, query, signal);
}

function studioArtifact(id) {
  return typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id) ? store.setting('studio:artifact:' + id) : null;
}

function studioReference(id) {
  const result = studioArtifact(id);
  if (!result) return null;
  const slides = Array.isArray(result.slides) ? result.slides : [];
  const summary = result.type === 'slides'
    ? slides.map(slide => (slide?.title || '') + '：' + (Array.isArray(slide?.points) ? slide.points.join('、') : '')).join('\n')
    : result.description;
  return { id: result.id, title: clean(result.title, 120) || '未命名作品', type: result.type, summary: clean(summary, 4500) };
}

function publishResearch(id) {
  sendToMain('work:changed', id);
}

function publishNotes() {
  sendToMain('notes:changed');
}

function publishMemory() {
  sendToMain('memory:changed');
}

function publishAutomation() {
  sendToMain('automation:changed');
}

/** One notification handler for the whole app: durable, deduplicated by receipt, retried with backoff. */
function installWorkEffects() {
  workEffects = new WorkEffects(store.work);
  workEffects.handle('notify', async payload => {
    if (quitting) throw new Later('应用正在退出');
    if (store.setting('researchNotifications') === false) return;
    const id = String(payload?.id || '');
    if (!id || store.work.receipts.has(id)) return;
    if (payload.jobId && !store.work.get(payload.jobId)) {
      store.work.receipts.add(id, 'notify', 'dropped', '任务已删除');
      return;
    }
    if (main && !main.isDestroyed() && main.isFocused()) return;
    if (!Notification.isSupported()) {
      store.work.receipts.add(id, 'notify', 'unsupported', '系统通知不可用');
      return;
    }
    const notification = new Notification({ title: payload.title, body: payload.body });
    notification.on('click', () => {
      if (quitting || !store) return;
      try {
        if (!store.work.get(payload.jobId)) return;
        showMain();
        sendToMain('work:open', { ideaId: payload.ideaId, jobId: payload.jobId });
      } catch (error) {
        logRuntimeError('notification:click', error);
      }
    });
    notification.show();
    store.work.receipts.add(id, 'notify', 'sent');
  }, { limit: () => 1, retry: [5000, 300_000] });
  workEffects.handle('paper-trigger', async () => {
    if (quitting) throw new Later('应用正在退出');
    const action = paperTriggerAction({ mode: automationMode(), provider: store.setting('provider') });
    if (action === 'drop') return;
    if (action === 'hold') throw new Later('尚未接入 Agent');
    schedulePaperAutomation();
  }, { limit: () => 1, retry: [10_000, 300_000] });
  workEffects.handle('launch', async payload => {
    if (quitting) throw new Later('应用正在退出');
    const job = store.work.get(payload.jobId);
    if (!job || job.status !== 'queued') return;
    processResearch();
    if (store.work.get(payload.jobId)?.status === 'queued') throw new Later('等待空闲工作槽');
  }, { limit: () => 1, retry: [1500, 60_000] });
  workEffects.handle('deliver', async payload => {
    if (quitting) throw new Later('应用正在退出');
    const job = store.work.get(payload.jobId);
    if (!job || !['ready', 'waiting'].includes(job.status)) return;
    const delivery = researchDelivery(job, job.progress, { notifications: store.setting('researchNotifications') !== false });
    if (delivery.observations) {
      store.work.learn(job, delivery.observations);
      publish();
    }
    if (delivery.summarize) scheduleMemorySummary(job.idea_id);
    if (delivery.notice && !store.work.receipts.has(delivery.notice.key)) {
      store.work.effects.enqueue('notify', delivery.notice.key, delivery.notice);
    }
    publishResearch(job.idea_id);
  }, { limit: () => 2, retry: [2000, 60_000] });
  workEffects.start();
}

function automationMode() {
  const mode = store.setting('automationMode');
  return ['off', 'record', 'act'].includes(mode) ? mode : 'record';
}

/** The current rules and accept mode; every mandate records this policy version. */
function currentWorkPolicy() {
  return normalizeWorkPolicy({
    mode: automationMode(),
    rules: {
      'paper-plain': store.setting('autoPlain') !== false,
      'paper-quiz': store.setting('autoQuiz') === true,
      'initial-research': store.setting('automaticResearch') !== false,
      synthesis: true,
      'deep-research': true,
    },
  });
}

/** A policy change is delivered to affected open work; it never cancels a running task. */
function applyWorkPolicyChange(before, after) {
  if (workPolicyVersion(before) === workPolicyVersion(after)) return;
  for (const row of store.work.dashboard()) {
    if (!['queued', 'running', 'waiting'].includes(row.status)) continue;
    const effect = workPolicyEffect(row.mandate, before, after);
    if (effect) store.work.setPolicyNotice(row.id, effect);
  }
  for (const job of store.automation.list()) {
    if (!['queued', 'running', 'waiting'].includes(job.status)) continue;
    const effect = workPolicyEffect(job.mandate, before, after);
    if (effect) store.automation.setPolicyNotice(job.id, effect);
  }
  publishResearch('');
  publishAutomation();
}

function schedulePaperAutomation({ manual = false } = {}) {
  if (quitting || !store) return;
  const provider = store.setting('provider');
  if (automationMode() === 'off' || !provider) return;
  if (!manual && isCampusProvider(provider)) return;
  const mode = automationMode();
  const policy = currentWorkPolicy();
  const autoPlain = store.setting('autoPlain') !== false;
  const autoQuiz = store.setting('autoQuiz') === true;
  const candidates = store.papers.list().filter(row => row.status === 'ready').filter(row =>
    (autoPlain && !store.papers.insights.get(row.id, 1, 'plain')) ||
    (autoQuiz && store.papers.review.list(row.id).length === 0));
  for (const paper of candidates.slice(0, 30)) {
    if (autoPlain && !store.papers.insights.get(paper.id, 1, 'plain')) {
      const event = store.work.recordEvent({ source: 'automation', subjectType: 'paper', subjectId: paper.id,
        kind: 'automation:paper-plain', actor: 'system', payload: { mode, provider: store.setting('provider') } });
      store.automation.enqueue({ kind: 'paper-plain', subjectType: 'paper', subjectId: paper.id,
        title: '生成《' + paper.title.slice(0, 50) + '》的摘要', mode, originEventId: event.id,
        mandate: workMandate({ policy, strength: 'inferred', rules: ['paper-plain'], source: 'paper', subject: paper.id }) });
    }
    if (autoQuiz && store.papers.review.list(paper.id).length === 0) {
      const event = store.work.recordEvent({ source: 'automation', subjectType: 'paper', subjectId: paper.id,
        kind: 'automation:paper-quiz', actor: 'system', payload: { mode, provider: store.setting('provider') } });
      store.automation.enqueue({ kind: 'paper-quiz', subjectType: 'paper', subjectId: paper.id,
        title: '为《' + paper.title.slice(0, 50) + '》生成自测题', mode, originEventId: event.id,
        mandate: workMandate({ policy, strength: 'inferred', rules: ['paper-quiz'], source: 'paper', subject: paper.id }) });
    }
  }
  publishAutomation();
  void processAutomation().catch(err => logRuntimeError('processAutomation', err));
}

function withSkillGuide(instructions, category, maxChars = 1600) {
  const guide = skillGuidanceFor(store, category, maxChars);
  return guide ? `${instructions}\n\n[已启用的内置科研方法约束]\n${guide}` : instructions;
}

async function generatePlainForPaper(paper, page = 1, signal) {
  const text = store.papers.page(paper.id, page)?.text;
  if (!text) throw new Error('这一页没有可提取的文字。');
  const provider = store.setting('provider');
  const output = await requestResearchJson(provider, configFor(provider), withSkillGuide(plainInstructions(), 'reading'), {
    title: paper.title, page, text: text.slice(0, 12000),
  }, signal);
  const value = normalizePlain(output, { [page]: text });
  return store.papers.insights.save({ paperId: paper.id, page, kind: 'plain',
    text: value.summary, citations: value.citations, supported: value.supported });
}

async function generateQuizForPaper(paper, signal) {
  const provider = store.setting('provider');
  const totalPages = Math.max(1, paper.page_count || 4);
  const candidates = totalPages <= 6
    ? Array.from({ length: totalPages }, (_, i) => i + 1)
    : [...new Set([1, 2, Math.max(3, Math.round(totalPages * 0.35)), Math.max(4, Math.round(totalPages * 0.65)), Math.max(5, totalPages - 1), totalPages])];
  const texts = {};
  let chars = 0;
  for (const page of candidates) {
    const row = store.papers.page(paper.id, page);
    if (!row?.text) continue;
    const snippet = row.text.slice(0, Math.max(1500, Math.min(5000, 24000 - chars)));
    if (!snippet) break;
    texts[page] = snippet;
    chars += snippet.length;
    if (chars >= 24000) break;
  }
  if (!Object.keys(texts).length) throw new Error('还没有可用的正文，无法生成自测题。');
  const output = await requestResearchJson(provider, configFor(provider), withSkillGuide(quizInstructions(), 'reading'), {
    title: paper.title, pages: texts,
  }, signal);
  const cards = normalizeQuiz(output, texts);
  const existing = new Set(store.papers.review.list(paper.id).map(card => card.question));
  for (const card of cards) if (!existing.has(card.question)) store.papers.review.save({ paperId: paper.id, ...card });
  return cards.length;
}

async function processAutomation() {
  if (automationRunning || quitting || !store) return;
  let job;
  let mode;
  try {
    mode = automationMode();
    job = store.automation.next(mode);
  } catch (error) {
    logRuntimeError('automation:next', error);
    return;
  }
  if (!job) return;
  const decision = automationDecision(mode, job.mode);
  if (decision === 'skip') return;
  automationRunning = job.id;
  try {
    store.automation.update(job.id, { status: 'running', stage: '正在执行', attempts: job.attempts + 1 });
    publishAutomation();
    if (decision === 'wait') {
      store.automation.update(job.id, { status: 'waiting', stage: '待确认', requires_attention: true,
        checkpoint: { proposal: job.kind === 'paper-plain' ? '生成第 1 页摘要' : '生成自测' } });
      return;
    }
    if (!store.setting('provider')) throw new Error('请先在偏好设置中接入 Agent。');
    const paper = store.papers.get(job.subject_id);
    if (!paper) throw new Error('论文已不可用。');
    automationController = new AbortController();
    const signal = appSignal(50000, automationController.signal);
    if (job.kind === 'paper-plain') await generatePlainForPaper(paper, 1, signal);
    else if (job.kind === 'paper-quiz') await generateQuizForPaper(paper, signal);
    else throw new Error('未知的自动化任务。');
    if (quitting) return;
    store.automation.update(job.id, { status: 'ended', stage: '已完成', requires_attention: false, result: { ok: true } });
  } catch (error) {
    if (!quitting) {
      try {
        if (automationController?.signal.aborted) {
          store.automation.update(job.id, { status: 'waiting', stage: '已停止，等待确认', requires_attention: true });
        } else {
          store.automation.update(job.id, { status: 'failed', stage: '失败',
            requires_attention: true, error: clean(error?.message, 300) || '自动化任务失败。' });
        }
      } catch (dbErr) {
        logRuntimeError('automation:update-error', dbErr);
      }
    }
  } finally {
    automationController = null;
    automationRunning = null;
    publishAutomation();
    if (!quitting) queueMicrotask(() => void processAutomation().catch(err => logRuntimeError('processAutomation', err)));
  }
}

function scheduleMemorySummary(ideaId) {
  if (quitting || !store || !ideaId) return;
  const provider = store.setting('provider');
  if (!provider || isCampusProvider(provider) || store.setting('autoMemory') === false) return;
  clearTimeout(memoryTimers.get(ideaId));
  memoryTimers.set(ideaId, setTimeout(() => {
    memoryTimers.delete(ideaId);
    if (!quitting) void summarizeMemory(ideaId).catch(err => logRuntimeError('summarizeMemory', err));
  }, 90000));
}

async function summarizeMemory(ideaId) {
  if (quitting || !store) return { added: 0, accepted: 0 };
  const idea = store.get(ideaId);
  if (!idea || memoryRunning.has(ideaId)) return { added: 0, accepted: 0 };
  const provider = store.setting('provider');
  if (!provider) throw new Error('请先在偏好设置中接入 Agent。');
  memoryRunning.add(ideaId);
  try {
    const profile = readResearchProfile(store);
    const memories = store.work.memories().filter(row => row.status === 'active').map(row => row.text);
    const pending = store.work.suggestions().filter(row => row.status === 'pending').map(row => row.text);
    const existing = [...memories, ...profile.memory.text.split(/\n\s*\n/), ...pending];
    const output = await requestResearchJson(provider, configFor(provider), withSkillGuide(summaryInstructions(), 'experiment'), {
      idea: { body: idea.body, paper: idea.paper, excerpt: idea.excerpt },
      discussion: idea.discussion.slice(-10),
      analysis: idea.analysis ? { title: idea.analysis.title, abstract: idea.analysis.abstract } : null,
      currentMemory: profile.memory.text.slice(0, 3000),
      existingMemories: memories.slice(0, 20),
    }, appSignal(30000));
    if (quitting) return { added: 0, accepted: 0 };
    const suggestions = normalizeSuggestions(output?.suggestions, existing);
    let added = 0;
    for (const item of suggestions) {
      if (quitting) break;
      if (store.work.hasSuggestion(item.text) || store.work.findSimilarMemory(item.text)) continue;
      const id = 'summary-' + createHash('sha256').update(ideaId + '\n' + item.text).digest('hex').slice(0, 40);
      if (store.work.addSuggestion({ id, ...item, idea_id: ideaId })) added++;
    }
    if (quitting) return { added, accepted: 0 };
    store.set('memorySummary:' + ideaId, new Date().toISOString());
    publishMemory();
    publishResearch(ideaId);
    return { added, accepted: 0 };
  } finally { memoryRunning.delete(ideaId); }
}

function scheduleResearch(idea, kinds, originEvent = null) {
  const provider = store.setting('provider');
  if (!provider || !agentAvailable(provider)) return;
  for (const kind of kinds) {
    if (kind === 'initial') {
      if (store.setting('automaticResearch') === false) continue;
      if (!followUpNeedsInitial(store.work.list(idea.id))) continue;
    }
    enqueueResearch(store, idea, provider, kind, '', false, currentWorkPolicy(), originEvent);
  }
  publishResearch(idea.id);
  if (kinds.includes('synthesis')) publish();
  void processResearch();
}

const researchTasks = () => [...activeResearch.values()];
const researchUsesProvider = provider => researchTasks().some(task => task.provider === provider);

async function runResearch(job, slot) {
  if (quitting || !store || activeResearch.has(job.id)) return;
  const controller = new AbortController();
  activeResearch.set(job.id, { id: job.id, ideaId: job.idea_id, provider: job.provider, slot, controller });
  let checkpoint = job.progress;
  const save = (status, progress, error) => {
    if (quitting || !store) return;
    checkpoint = progress;
    store.work.update(job.id, status, progress, error);
    publishResearch(job.idea_id);
  };
  try {
    save('running', checkpoint);
    const result = await executeResearch(job, {
      signal: appSignal(0, controller.signal),
      ask: (instructions, data, signal) => requestResearchJson(job.provider, configFor(job.provider), instructions, {
        ...data, profile: relevantMemory(store, job.input.snapshot, job.input.question),
      }, signal),
      collect: (queries, citedTitle, signal, onStage, prior) => collectLiterature(queries, {
        signal, localPapers: query => localLiterature(store.papers, query, citedTitle),
        scholar: searchConnector('scholar'), web: searchConnector('web'), onStage, prior,
      }),
      checkpoint: progress => save('running', progress),
    });
    if (quitting) return;
    controller.signal.throwIfAborted();
    const delivery = researchDelivery(job, result, { notifications: store.setting('researchNotifications') !== false });
    save(delivery.status, result);
    store.work.effects.enqueue('deliver', job.id, { jobId: job.id, ideaId: job.idea_id });
    workEffects?.kick();
  } catch (error) {
    if (quitting || !store) return;
    try {
      if (!store.work.get(job.id)) return;
      save(controller.signal.aborted ? 'paused' : 'failed', checkpoint, controller.signal.aborted ? null :
        error?.name === 'TimeoutError' ? '任务超时，可以继续。' : clean(error?.message, 500) || '研究任务失败。');
      if (job.kind === 'synthesis' && !quitting) publish();
    } catch (dbErr) {
      logRuntimeError('research:catch-save', dbErr);
    }
  } finally {
    activeResearch.delete(job.id);
    if (!quitting) queueMicrotask(() => processResearch());
  }
}

/** Fills the reserved human slot first, then the automatic slot. A running task is never preempted. */
function processResearch() {
  if (quitting || !store) return;
  try {
    const taken = new Set(activeResearch.keys());
    for (const slot of ['manual', 'auto']) {
      if (researchTasks().some(task => task.slot === slot)) continue;
      const job = store.work.nextForSlot(slot, [...taken]);
      if (!job) continue;
      taken.add(job.id);
      void runResearch(job, slot).catch(err => logRuntimeError('runResearch', err));
    }
  } catch (error) {
    logRuntimeError('processResearch', error);
  }
}

async function processQueue() {
  if (active || quitting || !store) return;
  let idea;
  try {
    const next = store.queued()[0];
    if (!next) return;
    idea = store.get(next.id);
    if (!idea) return;
  } catch (error) {
    logRuntimeError('processQueue:load', error);
    return;
  }
  const controller = new AbortController();
  active = { id: idea.id, provider: idea.provider, controller };
  const start = performance.now();
  try {
    store.update(idea.id, 'running', idea.provider);
    publish();
    const { soul, memory, adaptive } = relevantMemory(store, idea);
    const skills = enabledSkills(store)
      .map(({ name, description, text }) => ({ name, description, text }));
    const question = await generateQuestion(idea.provider, configFor(idea.provider),
      { ...idea, previousSummary: store.work.latestSummary(idea.id) }, appSignal(0, controller.signal),
      { soul, memory, adaptive }, skills);
    if (quitting) return;
    controller.signal.throwIfAborted();
    const activity = { turns: Math.min(4, idea.discussion.length), soul: Boolean(soul), memory: Boolean(memory),
      skills: skills.map(skill => skill.name), elapsed: Math.round(performance.now() - start) };
    store.update(idea.id, 'ready', idea.provider, null, [...idea.discussion, { ...question, provider: idea.provider, activity }]);
  } catch (error) {
    if (quitting || !store) return;
    try {
      if (!store.get(idea.id)) return;
      const cancelled = controller.signal.aborted;
      store.update(idea.id, cancelled ? 'idle' : 'failed', idea.provider,
        cancelled ? null : error?.name === 'TimeoutError' ? '请求超时，可以重试。' :
          error instanceof TypeError || error instanceof SyntaxError ? '连接或响应异常，可以在设置中测试。' : (error?.message || '处理失败。'));
    } catch (dbErr) {
      logRuntimeError('processQueue:catch-save', dbErr);
    }
  } finally {
    active = undefined;
    if (!quitting) {
      publish();
      void processQueue().catch(err => logRuntimeError('processQueue', err));
    }
  }
}

function appearance() {
  return resolveAppearance(store.setting('appearance'), nativeTheme.shouldUseDarkColors);
}

function titlebar(palette) {
  return { color: palette.sidebar || palette.canvas, symbolColor: palette.symbols, height: 38 };
}

function applyAppearance() {
  if (quitting || !store || !main || main.isDestroyed()) return;
  const choice = appearance();
  const palette = palettes[choice.palette];
  main.setBackgroundColor(palette.canvas);
  if (process.platform === 'win32') {
    try { main.setTitleBarOverlay(titlebar(starSurface ? { canvas: '#080b17', symbols: '#eceaff' } : palette)); } catch {}
  }
  sendToMain('appearance:changed', choice);
}

function createWindow(geometry, icon) {
  const palette = palettes[appearance().palette];
  const window = new BrowserWindow({
    ...geometry,
    show: false, autoHideMenuBar: true,
    backgroundColor: palette.canvas,
    icon,
    ...(process.platform === 'win32' ? {
      titleBarStyle: 'hidden',
      titleBarOverlay: titlebar(palette),
    } : {}),
    title: appTitle,
    webPreferences: { preload: runtime.preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  let reloadAttempts = 0;
  window.webContents.on('render-process-gone', (_event, details) => {
    logRuntimeError('render-process-gone', `${details?.reason || 'unknown'} (exitCode=${details?.exitCode ?? 'n/a'})`);
    if (quitting || window.isDestroyed()) return;
    if (reloadAttempts < 2 && details?.reason !== 'clean-exit') {
      reloadAttempts += 1;
      setTimeout(() => {
        if (!quitting && !window.isDestroyed()) {
          window.loadFile(runtime.renderer, { hash: 'inbox' }).catch(err => logRuntimeError('reload-after-crash', err));
        }
      }, 450);
    }
  });
  window.webContents.on('did-fail-load', (_event, code, desc) => {
    if (code === -3) return; // ERR_ABORTED
    logRuntimeError('did-fail-load', `${code}: ${desc}`);
  });
  window.webContents.on('unresponsive', () => {
    logRuntimeError('window-unresponsive', 'Main window renderer became unresponsive');
  });
  for (const event of ['show', 'hide', 'minimize', 'restore']) {
    window.on(event, () => {
      if (!quitting && !window.isDestroyed() && !window.webContents.isDestroyed()) {
        try { window.webContents.send('window:visibility', isWindowVisible(window)); } catch {}
      }
    });
  }
  window.on('close', event => {
    if (quitting || !tray) return;
    event.preventDefault();
    window.hide();
  });
  window.on('closed', () => {
    if (main === window) main = null;
  });
  window.loadFile(runtime.renderer, { hash: 'inbox' }).catch(error => {
    if (!quitting) logRuntimeError('loadFile', error);
  });
  return window;
}

function isWindowVisible(window) {
  return Boolean(window && !window.isDestroyed() && window.isVisible() && !window.isMinimized());
}

function rememberMainWindow(window) {
  let timer;
  function save() {
    clearTimeout(timer);
    if (!quitting && store && !window.isDestroyed() && !window.isMinimized()) {
      try {
        const raw = window.getNormalBounds();
        const bounds = { x: Math.round(raw.x), y: Math.round(raw.y), width: Math.round(raw.width), height: Math.round(raw.height) };
        store.set('mainWindow', { bounds, maximized: window.isMaximized() });
      } catch (error) {
        logRuntimeError('rememberMainWindow', error);
      }
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(save, 180);
  }
  for (const event of ['move', 'resize', 'maximize', 'unmaximize']) window.on(event, schedule);
  window.on('close', save);
  window.once('closed', () => clearTimeout(timer));
}

function showMain() {
  if (quitting || !main || main.isDestroyed()) return;
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

function showCapture(voice = false) {
  if (quitting || !main || main.isDestroyed()) return;
  captureRequested = voice === true ? 'voice' : 'text';
  showMain();
  sendToMain('capture:open');
}

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function latexAssistInstructions(task) {
  const focus = task === 'rewrite' ? '改写选中文字，保留原意，给出可直接替换的 LaTeX。'
    : task === 'formula' ? '把选中或附近的表述收成正确的 LaTeX 公式。'
    : task === 'explain' ? '用中文解释当前文稿里最妨碍编译或阅读的问题。'
    : '根据当前文稿给出下一步写作指导，优先处理结构、引用和公式。';
  return `你是科研 LaTeX 写作助手。${focus}不要编造文献、数据或未给出的结论。replacement 和 insert 只能使用资料里已有的内容，或标准 LaTeX 命令。返回 JSON：{"summary":"一句中文建议","suggestions":[{"title":"短标题","detail":"说明","replacement":"可选，替换选区的文本","insert":"可选，插入光标处的文本"}]}。suggestions 最多 3 条。`;
}

function normalizeLatexAssist(result, model) {
  const suggestions = Array.isArray(result?.suggestions) ? result.suggestions.slice(0, 3).map(item => ({
    title: clean(item?.title, 40) || '建议',
    detail: clean(item?.detail, 280),
    replacement: typeof item?.replacement === 'string' ? item.replacement.slice(0, 4000) : '',
    insert: typeof item?.insert === 'string' ? item.insert.slice(0, 4000) : '',
  })).filter(item => item.detail || item.replacement || item.insert) : [];
  return { model: clean(model, 80), summary: clean(result?.summary, 280) || '已看过当前文稿。', suggestions };
}

let usageStats = null;
const USAGE_CHANNELS = {
  'ideas:create': (args, res) => (res ? ['ideas'] : null),
  'notes:save': (args, res) => (res && !args[0]?.id ? ['notes'] : null),
  'papers:import': (args, res) => (res?.added > 0 ? ['papers', res.added] : null),
  'papers:save-arxiv': (args, res) => (res ? ['papers'] : null),
  'papers:search-sources': (args, res) => (res?.results && (Number(args[0]?.page) || 1) <= 1 ? ['searches'] : null),
  'papers:ask-qa': (args, res) => (res?.answer ? ['questions'] : null),
  'agent:send': (args, res) => (res?.session && !res.error ? ['agent'] : null),
  'studio:project-create': (args, res) => (res ? ['studio'] : null),
  'latex:assist': (args, res) => (res ? ['latex'] : null),
};

function handle(channel, windows, callback) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!windows().some(window => window?.webContents === event.sender && event.senderFrame === window.webContents.mainFrame)) {
      throw new Error('请求来源不可用。');
    }
    const usage = USAGE_CHANNELS[channel];
    if (!usage || !usageStats) return callback(...args);
    return Promise.resolve(callback(...args)).then(result => {
      try {
        const hit = usage(args, result);
        if (hit) usageStats?.track(hit[0], hit[1] ?? 1);
      } catch { /* counting must not affect the action */ }
      return result;
    });
  });
}

function installHandlers() {
  const workspace = () => [main];
  handle('window:visibility-get', workspace, () => isWindowVisible(main));
  handle('brand:get', workspace, () => brandIcon.isEmpty() ? '' : brandIcon.resize({ width: 96 }).toDataURL());
  function createIdea(input) {
    const idea = {
      body: clean(input?.body, 8000), excerpt: clean(input?.excerpt, 16000),
      paper: clean(input?.paper, 1000), page: clean(input?.page, 80),
      artifact: studioReference(input?.artifact),
    };
    if (!Object.values(idea).some(Boolean)) throw new Error('请先写下一点线索。');
    const saved = store.create(idea, store.setting('provider'));
    rememberExplicitRequest(store, saved.id, idea.body);
    return saved;
  }
  handle('ideas:list', workspace, () => store.list());
  handle('evidence:list', workspace, ideaId => typeof ideaId === 'string' ? store.evidence.list(ideaId) : []);
  handle('evidence:change', workspace, (ideaId, input) => store.evidence.change(ideaId, input));
  handle('studio:get', workspace, id => studioArtifact(id || store.setting('studio:last')));
  const publishStudio = () => {
    sendToMain('studio:changed');
  };
  handle('studio:projects', workspace, () => ({ projects: store.studio.list(), generating: studioRequest?.projectId ?? null }));
  handle('studio:project', workspace, id => {
    const project = store.studio.get(clean(id, 80));
    const { flowAssembly: _assembly, ...draft } = project.draft;
    return { ...project, draft };
  });
  handle('studio:project-create', workspace, input => store.studio.create(input?.title, input?.ideaId, input?.figure));
  handle('studio:project-rename', workspace, (id, title) => store.studio.rename(clean(id, 80), title));
  handle('studio:project-draft', workspace, (id, draft) => store.studio.draft(clean(id, 80), draft));
  handle('studio:project-archive', workspace, (id, archived) => {
    const projectId = clean(id, 80);
    if (studioRequest?.projectId === projectId) throw new Error('请先停止当前生成任务。');
    store.studio.archive(projectId, archived === true);
  });
  handle('studio:project-remove', workspace, id => {
    const projectId = clean(id, 80);
    if (studioRequest?.projectId === projectId) throw new Error('请先停止当前生成任务。');
    store.studio.remove(projectId);
    return { projects: store.studio.list(), generating: studioRequest?.projectId ?? null };
  });
  handle('studio:settings', workspace, () => {
    const config = store.setting('studio:options') || {};
    const selected = config.provider || store.setting('provider');
    const legacy = config.provider === 'custom' && Boolean(config.base && config.model);
    const figureAgent = legacy ? config.model :
      agentAvailable(selected) ? config.model || providers[selected] : '';
    const visionAgent = config.vision && agentAvailable(config.vision) ? config.vision : '';
    return { provider: legacy ? 'legacy-custom' : config.provider || '', imageMode: config.imageMode || 'diagram',
      base: config.base || '', model: config.model || '', imageModel: config.imageModel || '',
      hasKey: Boolean(config.secret), hasImageKey: Boolean(studioImageSecret(config, 'minimax')),
      hasGptImage: Boolean(studioImageSecret(config, 'openai')),
      vision: visionAgent, visionModel: config.visionModel || '', visionAgent: visionAgent ? providers[visionAgent] : '',
      leader: config.leader || '', leaderModel: config.leaderModel || '',
      figureAgent, canReviewFigure: Boolean(figureAgent),
      capabilities: normalizeCapabilityOverrides(store.setting('studio:capabilities')),
      reasoningAdvice: reasoningAdvice(detectCapability(selected || '',
        config.model || (selected ? store.setting(selected)?.model || providers[selected] || '' : ''),
        normalizeCapabilityOverrides(store.setting('studio:capabilities')))) };
  });
  handle('studio:image-models', workspace, async mode => {
    const config = store.setting('studio:options') || {};
    const minimax = mode === 'minimax';
    const key = unseal(studioImageSecret(config, minimax ? 'minimax' : 'openai'));
    return listImageModels(minimax ? 'minimax' : 'openai', { key, base: minimax ? minimaxImageBase() : 'https://api.openai.com/v1' });
  });
  handle('studio:configure', workspace, input => {
    const previous = store.setting('studio:options') || {};
    const legacy = input?.provider === 'legacy-custom' && previous.provider === 'custom' && Boolean(previous.base && previous.model);
    const provider = legacy ? 'custom' : agentAvailable(input?.provider) ? input.provider : '';
    const imageMode = input?.imageMode === 'minimax' ? 'minimax' : 'diagram';
    let base = '';
    let model = '';
    if (legacy) {
      base = previous.base;
      model = previous.model;
    } else if (provider) {
      model = isApiProvider(provider) ? clean(input?.model, 240) : normalizeCliModel(input?.model);
    }
    const vision = input?.vision && agentAvailable(input.vision) ? input.vision : '';
    const visionModel = vision ? (isApiProvider(vision) ? clean(input?.visionModel, 240) : normalizeCliModel(input?.visionModel)) : '';
    const leader = clean(input?.leader, 80);
    if (leader && !agentAvailable(leader)) throw new Error('领导 Agent 不可用，请检查连接或改用生成 Agent。');
    const leaderModel = leader ? (isApiProvider(leader) ? clean(input?.leaderModel, 240) : normalizeCliModel(input?.leaderModel)) : '';
    store.set('studio:options', { provider, imageMode, base, model, vision, visionModel, leader, leaderModel,
      imageModel: clean(input?.imageModel, 120),
      secret: legacy ? previous.secret : '',
      imageSecret: previous.imageSecret, gptImageSecret: previous.gptImageSecret });
    if (input?.capabilities) store.set('studio:capabilities', normalizeCapabilityOverrides(input.capabilities));
  });
  function studioImageSecret(options, provider) {
    const shared = store.setting(provider);
    const origins = provider === 'openai' ? ['https://api.openai.com']
      : ['https://api.minimax.io', 'https://api.minimax.chat'];
    if (shared?.secret && origins.includes(URL.parse(shared.base)?.origin)) return shared.secret;
    return provider === 'openai' ? options.gptImageSecret : options.imageSecret;
  }
  function minimaxImageBase() {
    const shared = store.setting('minimax');
    const origins = ['https://api.minimax.io', 'https://api.minimax.chat'];
    try {
      const url = URL.parse(shared?.base);
      if (url && origins.includes(url.origin)) return url.origin + '/v1';
    } catch {}
    return 'https://api.minimax.io/v1';
  }
  // MiniMax 图像模型偶尔返回近乎全白的图；检测墨迹比例，过低时用强化构图提示重试一次。
  function imageInkRatio(data) {
    const comma = String(data || '').indexOf(',');
    const image = comma > 0 ? nativeImage.createFromBuffer(Buffer.from(data.slice(comma + 1), 'base64')) : null;
    if (!image || image.isEmpty()) return 1;
    const small = image.getSize().width > 160 ? image.resize({ width: 160 }) : image;
    const { width, height } = small.getSize();
    if (!width || !height) return 1;
    const bitmap = small.toBitmap();
    let ink = 0;
    for (let i = 0; i < bitmap.length; i += 4) {
      if (0.114 * bitmap[i] + 0.587 * bitmap[i + 1] + 0.299 * bitmap[i + 2] < 200) ink++;
    }
    return ink / (width * height);
  }
  async function makeReadableMiniMaxImage(prompt, key, signal, config) {
    const artifact = await makeMiniMaxImage(prompt, key, signal, undefined, config.imageModel || undefined, minimaxImageBase());
    if (imageInkRatio(artifact.data) >= 0.003) return artifact;
    const reinforced = '整幅画面满版构图，图形占画面八成以上；背景为纯净的白色或极浅灰色；所有节点使用深蓝、灰蓝、橙色等明显色块填充，并加深色粗描边；中文标签大号加粗；整体对比强烈；不要线稿、浅色、半透明、水印或大面积空白。\n' + prompt;
    const retry = await makeMiniMaxImage(reinforced, key, signal, undefined, config.imageModel || undefined, minimaxImageBase());
    if (imageInkRatio(retry.data) < 0.003) {
      // 保证出图：位图连续空白时改用可编辑的本地兜底排版，而不是整次失败。
      const fallback = localFallbackArtifact({ title: '研究方法流程', text: prompt });
      fallback.figure.fallbackReason = '图片服务连续返回近乎空白的图片，已改用本地兜底排版。';
      return fallback;
    }
    return retry;
  }
  function svgTextOf(data) {
    if (typeof data !== 'string' || !data.startsWith('data:image/svg+xml;base64,')) return '';
    return Buffer.from(data.slice(data.indexOf(',') + 1), 'base64').toString('utf8');
  }
  function resolveVisionReviewer(config) {
    const overrides = normalizeCapabilityOverrides(store.setting('studio:capabilities'));
    const explicit = config.vision && agentAvailable(config.vision) ? config.vision : '';
    if (explicit) {
      const explicitModel = config.visionModel || providers[explicit];
      if (detectCapability(explicit, explicitModel, overrides).vision) {
        return { provider: explicit, model: config.visionModel || '' };
      }
      return null;
    }
    const fallback = config.provider || store.setting('provider');
    if (fallback && (fallback === 'custom' || agentAvailable(fallback))) {
      const savedModel = fallback === 'custom'
        ? ''
        : isApiProvider(fallback)
          ? store.setting(fallback)?.model
          : store.setting('cli:model:' + fallback);
      const fallbackModel = config.model || savedModel || providers[fallback] || '';
      if (detectCapability(fallback, fallbackModel, overrides).vision) {
        return { provider: fallback, model: config.model || '' };
      }
    }
    return null;
  }
  async function visionReviewOf(artifact, config, signal, pictureType) {
    const reviewer = resolveVisionReviewer(config);
    if (!reviewer) return null;
    let png;
    try { png = await renderFigureExport(artifact.data, 'png'); } catch { return null; }
    const pngAttachment = { mime: 'image/png', bytes: png };
    try {
      const [provider, connection] = studioFigureConnection(reviewer.provider === config.provider ? config : { provider: reviewer.provider, model: reviewer.model });
      const result = await requestResearchJson(provider, connection, visionReviewInstructions,
        { title: artifact.title, kind: pictureType, summary: String(artifact.description || '').slice(0, 400) },
        signal, 1500, [pngAttachment]);
      const normalized = normalizeVisionReview(result);
      if (!normalized) return null;
      return {
        ...normalized,
        reviewer: provider,
        model: connection.model || providers[provider] || '',
        _pngImage: pngAttachment,
      };
    } catch { return null; }
  }
  // 视觉闭环自动精修：当接入视觉模型时，渲染成图 → Vision Critic 审稿 → 附带渲染图与修订指令回传自动精修（最多 2 轮）。
  async function runVisionRefineLoop(artifact, config, signal, pictureType, refineFn, maxRounds = 2) {
    if (!artifact?.figure || artifact.figure.engine === 'local-fallback') return artifact;
    const history = [];
    let current = artifact;
    for (let round = 1; round <= maxRounds; round += 1) {
      signal.throwIfAborted();
      const review = await visionReviewOf(current, config, signal, pictureType);
      if (!review) break;
      const { _pngImage, ...cleanReview } = review;
      history.push({ round, ...cleanReview });
      current.figure.visionReview = {
        ...cleanReview,
        rounds: round,
        refined: round > 1,
        history,
      };
      const needsRefine = (!cleanReview.valid && cleanReview.issues.length > 0) ||
        (typeof cleanReview.score === 'number' && cleanReview.score < 8 && cleanReview.issues.length > 0);
      if (!needsRefine || !refineFn || round >= maxRounds || config.visionRefine === false) break;
      const hint = reviewFixHint(cleanReview);
      if (!hint) break;
      try {
        const refined = await refineFn({
          artifact: current,
          review: cleanReview,
          hint,
          renderedPng: _pngImage,
          round: round + 1,
        });
        if (!refined) break;
        try { refined.figure.renderChecks = await inspectRenderedFigure(refined.data); }
        catch { refined.figure.renderChecks = { unavailable: true }; }
        refined.figure.quality = lintVenueFigure(svgTextOf(refined.data), refined.figure.renderChecks);
        current = refined;
      } catch {
        signal.throwIfAborted();
        break;
      }
    }
    if (history.length) {
      const last = history.at(-1);
      current.figure.visionReview = {
        ...last,
        rounds: history.length,
        refined: history.length > 1,
        history,
      };
    }
    return current;
  }
  // 文本模型偶尔返回不合规的 SVG；只在校验失败时追加格式约束重试一次。
  const svgFormatHint = '\n\n上一次返回的 SVG 未通过格式校验。请只返回一个完整的 <svg> 根元素，width 与 height 为 100–2000 的数值并带 viewBox；仅使用 rect、circle、ellipse、line、path、polygon、polyline、text、tspan、g、defs、marker、linearGradient、radialGradient、stop、title、desc；不要使用 style、class、foreignObject、script、image、use、symbol、xlink、DOCTYPE 或 XML 声明。';
  async function agentFigureArtifact(provider, connection, instructions, payload, specification, metadata, signal, maxTokens, images = []) {
    const ask = async text => modelFigureArtifact(
      await requestResearchJson(provider, connection, text, payload, signal, maxTokens, images), specification, metadata);
    try {
      return await ask(instructions);
    } catch (error) {
      if (!/SVG 格式不受支持/.test(String(error?.message))) throw error;
      signal.throwIfAborted();
      return ask(instructions + svgFormatHint);
    }
  }
  function studioFigureConnection(config) {
    const selected = config.provider || store.setting('provider');
    if (config.provider === 'custom' && config.base && config.model) return ['openai', { base: config.base, model: config.model, key: unseal(config.secret) }];
    if (!agentAvailable(selected)) throw new Error('请先在生成设置选择绘图 Agent。');
    const connection = configFor(selected);
    if (config.provider && config.model) connection.model = config.model;
    return [selected, connection];
  }
  // 文献检索缓存与并行预热：同一检索词 15 分钟内复用（上限 20 项防内存增长），块生成时不再重复等待网络。
  const literatureCache = new Map();
  const literatureInflight = new Map();
  const LITERATURE_CACHE_LIMIT = 20;
  const literatureKeyOf = queries => queries.map(query => String(query).trim().toLowerCase()).join('|');
  const setLiteratureCache = (key, value) => {
    const now = Date.now();
    for (const [k, entry] of literatureCache) {
      if (now - entry.at >= 15 * 60_000) literatureCache.delete(k);
    }
    if (literatureCache.has(key)) literatureCache.delete(key);
    literatureCache.set(key, { at: now, value });
    while (literatureCache.size > LITERATURE_CACHE_LIMIT) {
      const oldest = literatureCache.keys().next().value;
      literatureCache.delete(oldest);
    }
  };
  shutdownController.signal.addEventListener('abort', () => literatureCache.clear(), { once: true });
  const literatureOptions = snapshotRef => ({
    illustrations: true,
    localPapers: query => (quitting || !store ? [] : localLiterature(store.papers, query)),
    scholar: searchConnector('scholar'),
    onStage: (_stage, result) => { snapshotRef.result = result; },
    localPdf: async (id, signal) => {
      const path = paperPath(paperDirectory, id);
      return (await stat(path)).size <= 12 * 1024 * 1024 ? readFile(path, { signal }) : null;
    },
  });
  function fetchLiterature(queries, signal) {
    const key = literatureKeyOf(queries);
    const cached = literatureCache.get(key);
    if (cached) {
      if (Date.now() - cached.at < 15 * 60_000) return Promise.resolve(cached.value);
      literatureCache.delete(key);
    }
    let job = literatureInflight.get(key);
    if (!job) {
      const snapshotRef = { result: null };
      job = collectLiterature(queries, { ...literatureOptions(snapshotRef), signal: appSignal(65_000) })
        .catch(error => {
          if (snapshotRef.result?.papers?.length) return snapshotRef.result;
          throw new Error('论文检索未完成。请更换关键词或稍后重试。', { cause: error });
        })
        .then(snapshot => {
          if (!quitting && snapshot?.papers?.length) setLiteratureCache(key, snapshot);
          return snapshot;
        })
        .finally(() => literatureInflight.delete(key));
      literatureInflight.set(key, job);
    }
    if (!signal) return job;
    signal.throwIfAborted?.();
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
      signal.addEventListener('abort', onAbort, { once: true });
      job.then(value => { signal.removeEventListener('abort', onAbort); resolve(value); },
        error => { signal.removeEventListener('abort', onAbort); reject(error); });
    });
  }
  async function prefetchLiterature(queries) {
    const unique = [...new Set((queries || []).map(query => String(query).trim()).filter(Boolean))].slice(0, 12);
    for (let i = 0; i < unique.length && !quitting; i += 2) {
      await Promise.all(unique.slice(i, i + 2).map(query => fetchLiterature([query]).catch(() => null)));
    }
  }
  const flowCanVision = () => Boolean(resolveVisionReviewer(store.setting('studio:options') || {}));
  const flowAssembly = createFlowAssemblySession({
    studio: store.studio,
    changed: publishStudio,
    getArtifact: studioArtifact,
    progress(event) {
      sendToMain('studio:flow-progress', event);
    },
    async runModel(projectId, operation) {
      if (studioRequest) throw new Error('已有图文任务正在生成。');
      const options = store.setting('studio:options') || {};
      const [provider, connection] = studioFigureConnection(options);
      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(360_000)]);
      studioRequest = { controller, projectId };
      publishStudio();
      try {
        const skills = [...builtInFigureSkills, ...enabledSkills(store, 'studio').map(({ name, text }) => ({ name, text }))];
        return await operation({ signal, skills, ask: (instructions, data, images = [], role = 'draw') => {
          const route = role === 'lead' && options.leader
            ? studioFigureConnection({ provider: options.leader, model: options.leaderModel })
            : images.length && options.vision
              ? studioFigureConnection({ provider: options.vision, model: options.visionModel })
              : null;
          const [askProvider, askConnection] = route || [provider, connection];
          // 按步骤收紧输出预算：带图请求 10000；主控/复核类 3000；块绘制 6000。
          const budget = images.length ? 10000 : role === 'lead' ? 3000 : 6000;
          return requestResearchJson(askProvider, askConnection, instructions, data, signal, budget, images);
        } });
      } catch (error) {
        if (controller.signal.aborted) return null;
        if (signal.aborted || error?.name === 'TimeoutError') throw new Error('流程图操作超时：所选模型绘制过慢，建议改用非推理型绘图模型后重试。');
        throw error;
      } finally {
        studioRequest = undefined;
        publishStudio();
      }
    },
    async search(queries, signal) {
      return fetchLiterature(queries, signal);
    },
    prefetch: prefetchLiterature,
    canVision: flowCanVision,
    cropFigure(reference, crop) {
      let image = nativeImage.createFromBuffer(reference.bytes);
      if (image.isEmpty()) throw new Error('论文插图无法解码，请换一张图。');
      const { width, height } = image.getSize();
      const x = Math.floor(width * crop.x / 100);
      const y = Math.floor(height * crop.y / 100);
      image = image.crop({ x, y, width: Math.max(1, Math.floor(width * (crop.x + crop.width) / 100) - x),
        height: Math.max(1, Math.floor(height * (crop.y + crop.height) / 100) - y) });
      const size = image.getSize();
      if (Math.max(size.width, size.height) > 1400) image = image.resize(size.width >= size.height ? { width: 1400 } : { height: 1400 });
      return 'data:image/png;base64,' + image.toPNG().toString('base64');
    },
    async rasterize(data) {
      let image = nativeImage.createFromBuffer(await renderFigureExport(data, 'png'));
      const { width, height } = image.getSize();
      if (Math.max(width, height) > 1600) image = image.resize(width >= height ? { width: 1600 } : { height: 1600 });
      return { mime: 'image/png', bytes: image.toPNG() };
    },
    inspect: inspectRenderedFigure,
    analyzeImage(bytes) {
      try {
        const image = nativeImage.createFromBuffer(bytes);
        if (image.isEmpty()) return null;
        const { width, height } = image.getSize();
        if (!width || !height) return null;
        return { w: width, h: height, bitmap: image.toBitmap() };
      } catch { return null; }
    },
  });
  let flowSaveBusy = false;
  handle('studio:flow-assembly', workspace, async (id, input) => {
    if (input?.operation !== 'read' && (studioRequest || flowSaveBusy)) throw new Error('已有图文任务正在生成。');
    if (input?.operation === 'save') {
      flowSaveBusy = true;
      try { return await flowAssembly.action(clean(id, 80), input); }
      finally { flowSaveBusy = false; }
    }
    return flowAssembly.action(clean(id, 80), input);
  });
  handle('studio:flow-steps', workspace, async input => {
    const description = typeof input === 'string' ? input.trim() : '';
    if (!description || description.length > flowPromptLimit) throw new Error('请填写 1–3000 个字符的流程描述。');
    const [provider, connection] = studioFigureConnection(store.setting('studio:options') || {});
    return normalizeFlowSteps(await requestResearchJson(provider, connection, flowStepInstructions,
      { description }, AbortSignal.timeout(45_000), 4096));
  });
  handle('studio:figure-review', workspace, async input => {
    const config = store.setting('studio:options') || {};
    const [provider, connection] = studioFigureConnection(config);
    const answers = normalizeFigureBrief(input?.figureBrief);
    if (!figureBriefComplete(answers)) throw new Error('请先确认绘图需求。');
    const specification = normalizeFigureDraft(input.figure);
    const checks = inspectFigureInput(specification);
    const { kind, title, xLabel, yLabel, caption, theme, width } = specification;
    return normalizeFigureReview(await requestResearchJson(provider, connection, figureReviewInstructions, {
      brief: figureBriefRecord(answers), figure: { kind, title, xLabel, yLabel, caption, theme, width },
      checks, skills: builtInFigureSkills,
    }, AbortSignal.timeout(45_000)));
  });
  handle('studio:generate', workspace, async input => {
    const config = store.setting('studio:options') || {};
    const prompt = clean(input?.prompt, 3000);
    const idea = input?.ideaId ? store.get(clean(input.ideaId, 80)) : null;
    const projectId = clean(input?.projectId, 80);
    if (projectId && store.studio.get(projectId).archived) throw new Error('请先恢复已归档的项目。');
    if (studioRequest) throw new Error('已有图文任务正在生成。');
    const workflow = pictureWorkflowOf(input?.pictureWorkflow);
    const capabilityOverrides = normalizeCapabilityOverrides(store.setting('studio:capabilities'));
    const imageReady = provider => Boolean(studioImageSecret(config, provider)) &&
      detectCapability(provider, provider === 'minimax'
        ? store.setting('minimax')?.model || ''
        : config.imageModel || '', capabilityOverrides).imageApi;
    const rasterChoice = config.imageMode === 'minimax'
      ? (imageReady('minimax') ? 'minimax' : '')
      : (imageReady('openai') ? 'openai' : imageReady('minimax') ? 'minimax' : '');
    const vectorConcept = input?.type === 'concept-vector' || (input?.type === 'concept' && !rasterChoice);
    const dataFigure = input?.type === 'figure' || vectorConcept;
    const localFigure = input?.type === 'figure' && input.engine === 'local';
    const answers = normalizeFigureBrief(input?.figureBrief);
    let specification;
    let checks;
    if (dataFigure) {
      if (!projectId) throw new Error('请先选择图文项目。');
      if (!workflow && !figureBriefComplete(answers)) throw new Error('请先完成科研绘图的需求确认。');
      specification = vectorConcept ? normalizeFigureDraft({ ...input.figure, kind: 'diagram', data: '' }) : normalizeFigureDraft(input.figure);
      if (vectorConcept && !clean(input?.concept, 3000)) throw new Error('请填写概念示意内容。');
    }
    const concept = clean(input?.concept, 3000) || (vectorConcept ? prompt : '');
    const gptConcept = input?.type === 'concept' && Boolean(rasterChoice);
    const revision = gptConcept || dataFigure ? clean(input?.revision, 1500) : '';
    let reference;
    if (revision) {
      const id = clean(input?.referenceId, 80);
      reference = projectId && store.studio.get(projectId).versions.some(version => version.id === id) ? studioArtifact(id) : null;
      if (gptConcept && (!reference?.concept || !/^data:image\/(png|jpeg);base64,/.test(reference.data) || reference.data.length > 20_971_520)) {
        throw new Error('请选择此项目中可用于修改的示意草案。');
      }
      if (dataFigure && (!reference?.figure || !reference.data.startsWith('data:image/svg+xml;base64,'))) {
        throw new Error('请选择此项目中可用于修改的科研图。');
      }
      if (reference?.figure?.specification) specification = normalizeFigureDraft(reference.figure.specification);
    }
    if (gptConcept && (!projectId || !(reference?.concept.prompt || concept) || !workflow && !figureBriefComplete(answers))) {
      throw new Error('请填写概念示意内容，并确认图文项目。');
    }
    const hybridFigure = input?.type === 'figure' && workflow === 'hybrid' && !localFigure && input.engine !== 'agent' &&
      specification?.kind !== 'diagram';
    const layout = reference ? (reference.concept || reference.figure)?.conceptLayout : input?.conceptLayout;
    const useVisualDraft = specification?.kind === 'diagram' && !vectorConcept && !localFigure &&
      input.engine === 'image-draft';
    const detailedFlow = specification?.kind === 'diagram' && !vectorConcept && !localFigure &&
      (reference ? reference.figure.engine === 'detailed' : input.engine === 'detailed' || useVisualDraft);
    const flowNeeds = {
      requirements: clean(reference ? reference.figure?.flowRequirements : input?.flowRequirements, flowPromptLimit),
      constraints: clean(reference ? reference.figure?.flowConstraints : input?.flowConstraints, flowPromptLimit),
    };
    const hasFlowNeeds = Boolean(flowNeeds.requirements || flowNeeds.constraints);
    const compositeFlow = specification?.kind === 'diagram' && !vectorConcept && !localFigure;
    if (detailedFlow && !specification.data.trim() &&
        !clean(reference ? reference.figure.flowPrompt : input.flowPrompt, flowPromptLimit)) {
      throw new Error('请填写流程步骤或流程描述。');
    }
    if (dataFigure && !vectorConcept && !detailedFlow) checks = inspectFigureInput(specification);
    const conceptLayout = (vectorConcept || gptConcept || specification?.kind === 'diagram' && !localFigure && !hybridFigure) &&
      layout === overviewDetailLayout ? overviewDetailLayout : undefined;
    if (!gptConcept && !dataFigure && !prompt && !idea) throw new Error('请填写生成要求或选一段讨论。');
    const type = input?.type === 'image' ? 'image' : 'slides';
    const pictureType = clean(input?.pictureType, 40);
    const gptIllustration = type === 'image' && workflow === 'hybrid' && config.imageMode !== 'minimax' && Boolean(rasterChoice);
    const controller = new AbortController();
    studioRequest = { controller, projectId };
    publishStudio();
    const timeout = detailedFlow || compositeFlow && hasFlowNeeds ? 360_000 :
      gptConcept || gptIllustration || compositeFlow ? 240_000 : 125_000;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeout)]);
    try {
      const skills = enabledSkills(store, 'studio').map(({ name, text }) => ({ name, text }));
      const plottingSkills = [...builtInFigureSkills, ...figureSkillTexts(pictureType), ...skills];
      const context = idea ? { title: idea.analysis?.title || idea.body.slice(0, 200), summary: idea.analysis,
        discussion: idea.discussion.slice(-12) } : null;
      let artifact;
      if (localFigure || hybridFigure) {
        if (revision) throw new Error('请修改原材料后重新绘制。');
        const { svg, summary, warnings } = planFigure(specification);
        const brief = figureBriefRecord(answers);
        let model = '';
        let suggestions;
        if (hybridFigure) {
          const [provider, connection] = studioFigureConnection(config);
          model = connection.model || providers[provider];
          const { kind, title, xLabel, yLabel, caption, theme, width } = specification;
          suggestions = normalizeFigureReview(await requestResearchJson(provider, connection, figureReviewInstructions, {
            brief, figure: { kind, title, xLabel, yLabel, caption, theme, width }, checks, skills: builtInFigureSkills,
          }, signal));
        }
        artifact = { id: randomUUID(), type: 'image', title: specification.title.trim() || '科研图',
          description: summary, data: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
          figure: { specification, brief, engine: hybridFigure ? 'hybrid' : 'local', summary, warnings,
            ...(suggestions ? { suggestions, model } : {}) } };
      } else if (compositeFlow) {
        const [provider, connection] = studioFigureConnection(config);
        const brief = figureBriefRecord(answers);
        const flowPrompt = clean(reference ? reference.figure.flowPrompt : input.flowPrompt, flowPromptLimit);
        let literature;
        let figures = [];
        let retrieved;
        let queries = [];
        const useLiterature = found => {
          const papers = found.papers.filter(paper => !/\b(?:withdrawn|retracted)\b/i.test(paper.title || ''));
          figures = selectFlowReferences(papers, [specification.title, specification.data, flowPrompt, ...queries].join(' '),
            2, { requireTopicMatch: true });
          return { queries, searches: found.searches, papers: papers.slice(0, 10).map(paper => ({
            id: paper.id, title: paper.title, doi: paper.doi, pmcid: paper.pmcid, url: paper.url || '', abstract: paper.abstract || '',
            pages: paper.pages || [], sections: paper.sections || [],
          })) };
        };
        try {
          const searchSignal = AbortSignal.any([signal, AbortSignal.timeout(65000)]);
          const searchPlan = await requestResearchJson(provider, connection,
            '根据流程图材料生成 1–2 条简短的英文学术检索词，每条 3–6 个关键词。优先检索描述同类方法或流程的论文。只返回 JSON 对象 {"queries":["检索词"]}。',
            { material: specification.data, description: flowPrompt },
            AbortSignal.any([searchSignal, AbortSignal.timeout(20000)])).catch(() => null);
          signal.throwIfAborted();
          queries = Array.isArray(searchPlan?.queries) ? searchPlan.queries
            .filter(query => typeof query === 'string' && query.trim()).map(query => query.trim().slice(0, 200)).slice(0, 2) : [];
          if (!queries.length) {
            const fallback = (specification.title.trim() || flowPrompt.split('\n').find(line => line.trim()) ||
              specification.data.split('\n')[0] || '').trim().slice(0, 120);
            if (fallback) queries = [fallback];
          }
          if (queries.length) {
            const found = await collectLiterature(queries, {
              signal: searchSignal, localPapers: query => localLiterature(store.papers, query),
              scholar: searchConnector('scholar'), illustrations: true,
              onStage: (_stage, snapshot) => { retrieved = snapshot; },
              localPdf: async (id, signal) => {
                const path = paperPath(paperDirectory, id);
                return (await stat(path)).size <= 12 * 1024 * 1024 ? readFile(path, { signal }) : null;
              },
            });
            literature = useLiterature(found);
          }
        } catch (error) {
          signal.throwIfAborted();
          literature = { ...(retrieved ? useLiterature(retrieved) : { queries, searches: [], papers: [] }),
            error: retrieved ? '部分论文检索或正文读取超时，已保留取得的结果。' : '论文检索未完成，可重试生成。' };
        }
        const styleVersion = projectId && store.studio.get(projectId)?.versions.some(version => version.id === input.flowStyleVersion)
          ? studioArtifact(input.flowStyleVersion) : null;
        const remembered = styleVersion?.figure?.designBrief;
        const preferredStyle = remembered ? { layout: remembered.layout, frame: remembered.frame, palette: remembered.palette,
          nodeStyle: remembered.nodeStyle, leader: remembered.leader,
          referenceProfileId: remembered.referenceProfileId } : undefined;
        const draftProfileId = clean(input?.flowReferenceId, 60);
        const requestedProfileId = reference ? reference.figure.designBrief?.referenceProfileId : draftProfileId;
        const requestedProfile = getFlowReferenceProfile(requestedProfileId);
        const initialRecommendation = recommendFlowReference({ description: flowPrompt, steps: specification.data,
          requirements: flowNeeds.requirements, constraints: flowNeeds.constraints });
        const rememberedProfile = !hasFlowNeeds && getFlowReferenceProfile(preferredStyle?.referenceProfileId);
        const initialProfile = requestedProfile || rememberedProfile || initialRecommendation.profile;
        const referenceMetadata = figures.map(({ bytes, mime, ...source }) => source);
        const designInput = { steps: specification.data, description: flowPrompt, brief, revision, preferredStyle,
          ...flowNeeds, canvas: { width: specification.width, theme: specification.theme },
          referenceGallery: { mode: requestedProfile ? 'user-selected' : 'auto-recommended', id: initialProfile.id,
            label: initialProfile.label, description: initialProfile.description, archetype: initialProfile.archetype,
            layout: initialProfile.layout, nodeStyle: initialProfile.nodeStyle, leader: initialProfile.leader,
            frame: initialProfile.frame, palette: initialProfile.palette } };
        if (!figures.length) {
          throw new Error('尚未取得匹配的论文参考图。请导入含相关流程图的论文，或补充领域和方法关键词后重试。');
        }
        let designBrief;
        try {
          designBrief = normalizeFlowDesign(await requestResearchJson(provider, connection, designInstructions, {
            ...designInput, references: referenceMetadata,
          }, AbortSignal.any([signal, AbortSignal.timeout(35000)]), 4096, figures));
        } catch (error) {
          signal.throwIfAborted();
          throw new Error('论文参考图分析未完成。请重试，或切换支持图片输入的绘图模型。', { cause: error });
        }
        const modelProfile = getFlowReferenceProfile(designBrief?.referenceProfileId);
        const selectedProfile = requestedProfile || rememberedProfile || modelProfile || recommendFlowReference({ description: flowPrompt,
          steps: specification.data, requirements: flowNeeds.requirements, constraints: flowNeeds.constraints,
          archetype: designBrief?.archetype });
        const actualProfile = selectedProfile.profile || selectedProfile;
        const profileReason = requestedProfile ? (reference ? '沿用原版本的构图参考。' : '使用你选择的构图参考。') : rememberedProfile
          ? '沿用项目中收藏版本的构图范式。' : modelProfile
            ? 'AI 根据流程拓扑选择了该构图范式。' : selectedProfile.reason;
        designBrief = {
          ...applyFlowReferenceDefaults(designBrief || preferredStyle || {}, actualProfile,
            { preferProfile: Boolean(requestedProfile && !reference && !hasFlowNeeds && !flowPrompt),
              useDefaults: Boolean(designBrief || !hasFlowNeeds && !flowPrompt) }),
          ...(preferredStyle && !hasFlowNeeds && !requestedProfile ? preferredStyle : {}),
          referenceProfileId: actualProfile.id,
          referenceProfile: { id: actualProfile.id, label: actualProfile.label, description: actualProfile.description,
            selectedBy: requestedProfile ? 'user' : 'recommended', reason: profileReason },
          ...(preferredStyle && !hasFlowNeeds && !requestedProfile ? { styleVersionId: styleVersion.id } : {}),
          references: figures.map(({ bytes, mime, ...source }) => ({
            ...source, data: 'data:' + mime + ';base64,' + bytes.toString('base64'), used: true,
          })),
        };
        const needsSnapshot = { ...(flowNeeds.requirements ? { flowRequirements: flowNeeds.requirements } : {}),
          ...(flowNeeds.constraints ? { flowConstraints: flowNeeds.constraints } : {}) };
        const reviewNeeds = { ...flowNeeds, designChecks: designBrief.checks,
          material: specification.data, description: flowPrompt };
        const material = {
          material: specification.data, ...(flowPrompt ? { description: flowPrompt } : {}), brief, skills: plottingSkills,
          drawingPrompt: designBrief.prompt, ...flowNeeds, designChecks: designBrief.checks,
          figureSpec: { purpose: designBrief.purpose, archetype: designBrief.archetype, layout: designBrief.layout,
            nodeStyle: designBrief.nodeStyle, leader: designBrief.leader, referenceProfileId: designBrief.referenceProfileId,
            frame: designBrief.frame, palette: designBrief.palette },
          ...(literature ? { literature } : {}),
          ...(revision ? { revision, previousPlan: reference.figure.flowPlan } : {}),
        };
        let groundedPlan = normalizeCompositeFlow(await requestResearchJson(provider, connection, compositeFlowInstructions, material, signal));
        let grounding = verifyFlowEvidence(groundedPlan, literature);
        try {
          requireFlowStageEvidence(groundedPlan, grounding);
        } catch {
          const bindings = await requestResearchJson(provider, connection, flowEvidenceInstructions,
            { stages: groundedPlan, literature }, AbortSignal.any([signal, AbortSignal.timeout(30_000)]));
          const citedPlan = normalizeCompositeFlow({ stages: applyFlowEvidence(groundedPlan, bindings) });
          const cited = verifyFlowEvidence(citedPlan, literature);
          const alreadyVerified = new Set(grounding.nodes.filter(node => node.verified).map(node => node.key));
          const additions = cited.nodes.filter(node => node.verified &&
            !alreadyVerified.has(node.key));
          groundedPlan = normalizeCompositeFlow({ stages: applyFlowEvidence(groundedPlan, { bindings:
            additions.map(node => ({ key: node.key, evidence: node.citations.filter(citation => citation.verified) })) }) });
          grounding = verifyFlowEvidence(groundedPlan, literature);
          requireFlowStageEvidence(groundedPlan, grounding);
        }
        const hasComplexTopology = groundedPlan.some(stage => stage.columns.some(column => column.length > 1) ||
          stage.links.some(([from, to]) => to[0] <= from[0]));
        if (detailedFlow || workflow === 'agent' || requestedProfile?.id === 'swimlane' ||
            designBrief.renderer === 'detailed' || hasComplexTopology) {
          const composition = normalizeFlowComposition(await requestResearchJson(provider, connection, flowCompositionInstructions, {
            material: specification.data, description: flowPrompt, ...flowNeeds,
            canvas: { width: specification.width, theme: specification.theme },
            design: { purpose: designBrief.purpose, prompt: designBrief.prompt },
            stages: groundedPlan.map(stage => ({ title: stage.title, columns: stage.columns.map(column =>
              column.map(({ label, shape, expression }) => ({ label, shape, expression }))), links: stage.links })),
            references: referenceMetadata,
          }, AbortSignal.any([signal, AbortSignal.timeout(45_000)]), 4096, figures), groundedPlan.length);
          designBrief = { ...designBrief, renderer: 'detailed', composition };
          let drawingImages = figures;
          if (useVisualDraft) {
            const key = unseal(studioImageSecret(config, 'openai'));
            const [source] = designBrief.references;
            const visualDraft = await makeGptFigure({
              prompt: flowVisualDraftPrompt({ composition, stages: groundedPlan, title: specification.title,
                description: flowPrompt, ...flowNeeds }),
              title: specification.title, key, signal, reference: source.data, model: config.imageModel || undefined,
            });
            drawingImages = [...figures, { bytes: Buffer.from(visualDraft.data.split(',')[1], 'base64'), mime: 'image/png' }];
            designBrief.visualDraft = { provider: 'OpenAI Images', referenceUrl: source.url };
          }
          const drawingInput = {
            description: flowPrompt, confirmedSteps: specification.data, brief, drawingPrompt: designBrief.prompt,
            ...flowNeeds, designChecks: designBrief.checks,
            figureSpec: { purpose: designBrief.purpose, archetype: designBrief.archetype },
            composition, references: referenceMetadata,
            ...(useVisualDraft ? { visualDraftImage: drawingImages.length } : {}),
            groundedPlan, verifiedEvidence: grounding.nodes.filter(node => node.verified)
              .map(node => ({ ...node, citations: node.citations.filter(citation => citation.verified) })),
            referenceStyle: { palette: designBrief.palette },
            ...(revision ? { revision, previousSvg: Buffer.from(reference.data.split(',')[1], 'base64').toString('utf8') } : {}),
          };
          const metadata = { brief, engine: 'detailed', flowPrompt, designBrief, evidence: grounding, ...needsSnapshot,
            ...(literature ? { literature } : {}), model: connection.model || providers[provider],
            ...(reference ? { revision, referenceId: reference.id } : {}) };
          const draw = async (input, deadline) => modelFigureArtifact(
            await requestResearchJson(provider, connection, detailedFlowInstructions, input, deadline, 16000, drawingImages),
            specification, metadata);
          artifact = await draw(drawingInput, signal);
          async function reviewDetailed(value) {
            const { previewImage, ...checks } = await inspectRenderedFigure(value.data, { preview: true });
            value.figure.renderChecks = checks;
            if (!previewImage) return;
            const reviewImages = [{ bytes: Buffer.from(previewImage.split(',')[1], 'base64'), mime: 'image/png' }];
            if (useVisualDraft) reviewImages.push(drawingImages.at(-1));
            value.figure.visualReview = normalizeFlowCritique(await requestResearchJson(provider, connection,
              compositeFlowCritiqueInstructions, { ...reviewNeeds, checks, composition, ...(useVisualDraft ? { visualDraftImage: 2 } : {}) },
              AbortSignal.any([signal, AbortSignal.timeout(30_000)]), 3000,
              reviewImages));
          }
          try { await reviewDetailed(artifact); }
          catch { signal.throwIfAborted(); }
          const score = value => {
            const checks = value.figure.renderChecks;
            const review = value.figure.visualReview;
            if (!checks || artifact.figure.visualReview && !review) return Infinity;
            return (review?.issues || []).filter(issue => issue.severity !== 'minor')
              .reduce((total, issue) => total + (issue.severity === 'critical' ? 100 : 10), flowGeometryScore(checks));
          };
          if (Number.isFinite(score(artifact)) && score(artifact) > 0) {
            try {
              const improved = await draw({ ...drawingInput, review: artifact.figure.visualReview || { issues: [] },
                renderChecks: artifact.figure.renderChecks,
                previousSvg: Buffer.from(artifact.data.split(',')[1], 'base64').toString('utf8'),
              }, AbortSignal.any([signal, AbortSignal.timeout(70_000)]));
              await reviewDetailed(improved);
              if (preservesSvgLabels(artifact.data, improved.data) && score(improved) < score(artifact)) artifact = improved;
            } catch { signal.throwIfAborted(); }
          }
        } else {
          async function candidate(output, drawingStyle = designBrief) {
            const flowPlan = normalizeCompositeFlow(output);
            const evidence = verifyFlowEvidence(flowPlan, literature);
            requireFlowStageEvidence(flowPlan, evidence);
            const structure = inspectCompositeStructure(flowPlan);
            const resolvedDesign = flowDesignFromStages(flowPlan, drawingStyle);
            const svg = renderCompositeFlow(flowPlan, specification, resolvedDesign);
            const value = modelFigureArtifact({ svg, summary: `流程总览 · ${flowPlan.length} 个阶段详图` }, specification, {
              brief, flowPlan, evidence, structure, designBrief: resolvedDesign, ...needsSnapshot, flowLayout: { ...flowLayoutEngine },
              ...(flowPrompt ? { flowPrompt } : {}), ...(literature ? { literature } : {}),
              conceptLayout: overviewDetailLayout, model: connection.model || providers[provider],
              ...(reference ? { revision, referenceId: reference.id } : {}),
            });
            try { value.figure.renderChecks = await inspectRenderedFigure(value.data, { preview: true }); }
            catch { value.figure.renderChecks = { unavailable: true }; }
            return value;
          }
          const initialPlan = { stages: groundedPlan };
          artifact = await candidate(initialPlan);
          if (!hasFlowNeeds && !preferredStyle && !designBrief.layout?.match(/^(?:stacked|panels)$/) &&
              flowGeometryScore(artifact.figure.renderChecks) > 0 && !artifact.figure.renderChecks.unavailable) {
            try {
              const compact = await candidate(initialPlan, { ...designBrief, compactSpacing: true });
              if (flowGeometryScore(compact.figure.renderChecks) < flowGeometryScore(artifact.figure.renderChecks)) artifact = compact;
            } catch { signal.throwIfAborted(); }
          }
          const report = artifact.figure.renderChecks;
          const previewImage = report.previewImage;
          delete report.previewImage;
          const defects = flowGeometryScore(report, artifact.figure.structure.isolated.length);
          let critique;
          if (previewImage) {
            try {
              const bytes = Buffer.from(previewImage.split(',')[1], 'base64');
              critique = normalizeFlowCritique(await requestResearchJson(provider, connection,
                compositeFlowCritiqueInstructions, {
                  stages: artifact.figure.flowPlan, checks: report, structure: artifact.figure.structure,
                  referenceNotes: designBrief.prompt, ...reviewNeeds,
                }, AbortSignal.any([signal, AbortSignal.timeout(30000)]), 3000,
                [{ bytes, mime: 'image/png' }]));
            } catch { signal.throwIfAborted(); }
          }
          if (critique) artifact.figure.visualReview = critique;
          if ((!report.unavailable && defects > 0) || artifact.figure.structure.isolated.length || critique?.verdict === 'revise') {
            const refineSignal = AbortSignal.any([signal, AbortSignal.timeout(25_000)]);
            try {
              const improved = await candidate(await requestResearchJson(provider, connection, compositeFlowRevisionInstructions, {
                ...material, draftPlan: artifact.figure.flowPlan, report, critique,
                structuralIssues: artifact.figure.structure.isolated,
              }, refineSignal), artifact.figure.designBrief);
              const next = improved.figure.renderChecks;
              const nextPreview = next.previewImage;
              delete next.previewImage;
              let visualImproved = false;
              if (nextPreview && critique) {
                try {
                  const revised = normalizeFlowCritique(await requestResearchJson(provider, connection,
                    compositeFlowCritiqueInstructions, {
                      stages: improved.figure.flowPlan, checks: next, referenceNotes: designBrief.prompt, ...reviewNeeds,
                    }, AbortSignal.any([signal, AbortSignal.timeout(25000)]), 3000,
                    [{ bytes: Buffer.from(nextPreview.split(',')[1], 'base64'), mime: 'image/png' }]));
                  const severity = review => review.issues.reduce((sum, issue) =>
                    sum + (issue.severity === 'critical' ? 100 : issue.severity === 'major' ? 10 : 1), 0);
                  visualImproved = severity(revised) < severity(critique);
                  improved.figure.visualReview = revised;
                } catch { signal.throwIfAborted(); }
              }
              const nextDefects = flowGeometryScore(next, improved.figure.structure.isolated.length);
              if (preservesFlowContent(artifact.figure.flowPlan, improved.figure.flowPlan) &&
                  Number.isFinite(nextDefects) && nextDefects <= defects &&
                  (visualImproved || !critique && nextDefects < defects ||
                    nextDefects < defects && improved.figure.visualReview?.issues.length === 0)) artifact = improved;
            } catch { signal.throwIfAborted(); }
          }
          if (literature?.papers?.length) {
            try {
              const citationSignal = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
              const bindings = await requestResearchJson(provider, connection, flowEvidenceInstructions,
                { stages: artifact.figure.flowPlan, literature }, citationSignal);
              const citedPlan = normalizeCompositeFlow({ stages: applyFlowEvidence(artifact.figure.flowPlan, bindings) });
              const citedEvidence = verifyFlowEvidence(citedPlan, literature);
              const citedByKey = new Map(citedEvidence.nodes.map(node => [node.key, node]));
              if (artifact.figure.evidence.nodes.every(node => !node.verified || citedByKey.get(node.key)?.verified)) {
                artifact.figure.flowPlan = citedPlan;
                artifact.figure.evidence = citedEvidence;
              }
            } catch (error) {
              signal.throwIfAborted();
              artifact.figure.evidence.error = '节点引文补全未完成，当前仅显示已取得的引用。';
            }
          }
        }
      } else if (dataFigure) {
        const [provider, connection] = studioFigureConnection(config);
        const brief = figureBriefRecord(answers);
        const instructions = conceptLayout ? figureGenerationInstructions + '\n\n' + overviewDetailInstructions : figureGenerationInstructions;
        const basePayload = {
          specification, brief, checks, skills: plottingSkills,
          ...(vectorConcept ? { concept, deliverable: '概念示意、机制图或图形摘要。按材料设计完整矢量插图，突出实体、关系和阅读路径。' } : {}),
          ...(reference ? { revision, previousSvg: Buffer.from(reference.data.split(',')[1], 'base64').toString('utf8') } : {}),
        };
        const baseMeta = {
          brief, model: config.model || connection.model || providers[provider],
          ...(vectorConcept ? { concept } : {}), ...(conceptLayout ? { conceptLayout } : {}),
          ...(reference ? { revision, referenceId: reference.id } : {}),
        };
        artifact = await agentFigureArtifact(provider, connection, instructions, basePayload, specification, baseMeta, signal, 16000);
        if (input?.visionRefine !== false) {
          artifact = await runVisionRefineLoop(artifact, config, signal, pictureType, async ({ artifact: prev, hint, renderedPng, round }) => {
            const canSeeImage = detectCapability(provider, connection.model || providers[provider],
              normalizeCapabilityOverrides(store.setting('studio:capabilities'))).vision;
            return agentFigureArtifact(provider, connection, instructions, {
              ...basePayload,
              revision: hint,
              previousSvg: svgTextOf(prev.data),
              visionRefineRound: round,
            }, specification, { ...baseMeta, engine: 'vision-refined' }, signal, 16000, canSeeImage && renderedPng ? [renderedPng] : []);
          }, 2);
        }
      } else if (gptConcept) {
        const record = figureBriefRecord(answers, { includeSkipped: true });
        const brief = record.filter(item => !item.skipped);
        const title = reference?.title || clean(input.figure?.title, 120) || 'GPT 科研示意图';
        const original = reference?.concept.prompt || concept;
        artifact = rasterChoice === 'minimax'
          ? await makeReadableMiniMaxImage(conceptImagePrompt({ title, audience: record[2]?.selections, brief, concept: original, revision, skills: plottingSkills, conceptLayout }),
            unseal(studioImageSecret(config, 'minimax')), signal, config)
          : await makeGptFigure({
            prompt: conceptImagePrompt({ title, audience: record[2]?.selections, brief, concept: original, revision, skills: plottingSkills, conceptLayout }),
            title, key: unseal(studioImageSecret(config, 'openai')), signal, reference: reference?.data, model: config.imageModel || undefined,
          });
        artifact.concept = { brief, prompt: original, ...(conceptLayout ? { conceptLayout } : {}),
          ...(reference ? { revision, referenceId: reference.id } : {}) };
      } else if (gptIllustration) {
        const description = [prompt, context?.summary?.abstract || context?.title].filter(Boolean).join('\n');
        artifact = rasterChoice === 'minimax'
          ? await makeReadableMiniMaxImage(description, unseal(studioImageSecret(config, 'minimax')), signal, config)
          : await makeGptFigure({ prompt: description, title: '自由配图',
            key: unseal(studioImageSecret(config, 'openai')), signal, model: config.imageModel || undefined });
      } else if (type === 'image' && workflow !== 'agent' && config.imageMode === 'minimax' && rasterChoice === 'minimax') {
        const brief = [prompt, context?.summary?.abstract || context?.title, ...skills.map(skill => skill.text.slice(0, 250))].filter(Boolean).join('\n');
        artifact = await makeReadableMiniMaxImage(brief, unseal(studioImageSecret(config, 'minimax')), signal, config);
      } else {
        const [provider, connection] = studioFigureConnection(config);
        const instructions = type === 'slides' ?
          '生成适合研究汇报的 PPT。讨论材料仅作内容来源，区分事实与计划。返回 {"title":"总标题","slides":[{"title":"页标题","points":["要点"]}]}，最多十页，每页一到五条。' :
          figureGenerationInstructions;
        if (type === 'slides') {
          artifact = normalizeStudioSlides(await requestResearchJson(provider, connection, instructions,
            { prompt, context, skills }, signal, 4096));
        } else {
          const fallbackSpec = normalizeFigureDraft();
          const fallbackMeta = { model: config.model || connection.model || providers[provider] };
          artifact = await agentFigureArtifact(provider, connection, instructions, { prompt, context, skills: plottingSkills },
            fallbackSpec, fallbackMeta, signal, 16000);
          if (input?.visionRefine !== false) {
            artifact = await runVisionRefineLoop(artifact, config, signal, pictureType, async ({ artifact: prev, hint, renderedPng, round }) => {
              const canSeeImage = detectCapability(provider, connection.model || providers[provider],
                normalizeCapabilityOverrides(store.setting('studio:capabilities'))).vision;
              return agentFigureArtifact(provider, connection, instructions, {
                prompt, context, skills: plottingSkills,
                revision: hint,
                previousSvg: svgTextOf(prev.data),
                visionRefineRound: round,
              }, fallbackSpec, { ...fallbackMeta, engine: 'vision-refined' }, signal, 16000, canSeeImage && renderedPng ? [renderedPng] : []);
            }, 2);
          }
        }
        const image = studioArtifact(input?.coverId);
        if (type === 'slides' && image?.type === 'image' && /^data:image\/(png|jpeg);base64,/.test(image.data)) artifact.cover = image.data;
      }
      if (artifact.figure && !artifact.figure.renderChecks) {
        signal.throwIfAborted();
        try { artifact.figure.renderChecks = await inspectRenderedFigure(artifact.data); }
        catch { artifact.figure.renderChecks = { unavailable: true }; }
      }
      if (artifact.figure) {
        artifact.figure.quality = lintVenueFigure(svgTextOf(artifact.data), artifact.figure.renderChecks);
        if (input?.visionRefine !== false && artifact.figure.engine !== 'local-fallback' && !artifact.figure.visionReview) {
          const review = await visionReviewOf(artifact, config, signal, pictureType);
          if (review) {
            const { _pngImage, ...cleanReview } = review;
            artifact.figure.visionReview = { ...cleanReview, rounds: 1, refined: false };
          }
        }
        const vr = artifact.figure.visionReview;
        artifact.figure.superAgentTrace = [
          { role: 'router', label: '规划', status: 'done', detail: `${pictureType} · ${workflow || 'auto'}` },
          { role: 'researcher', label: '核验', status: 'done', detail: artifact.figure.evidence?.nodes?.length ? `${artifact.figure.evidence.nodes.length} 条引文核验` : '结构与数据校验' },
          { role: 'drawer', label: '出图', status: 'done', detail: `${artifact.figure.model || '本机绘制'}${vr?.refined ? ` · 精修 ${vr.rounds} 轮` : ''}` },
          { role: 'critic', label: '视觉质检', status: vr ? (vr.valid ? 'done' : 'attention') : 'skipped', detail: vr ? (vr.valid ? `视觉通过${vr.score != null ? ` (${vr.score}/10)` : ''}` : `发现 ${vr.issues.length} 项可修问题${vr.score != null ? ` (${vr.score}/10)` : ''}`) : '未接入视觉模型' },
        ];
      }
      signal.throwIfAborted();
      store.studio.record(artifact, projectId);
      return artifact;
    } catch (error) {
      if (controller.signal.aborted || quitting) return null;
      if (signal.aborted) throw new Error('图文生成超时：所选模型绘制过慢，建议改用非推理型绘图模型后重试。');
      const message = String(error?.message || '');
      const isUserConfigError = /请先|未配置|缺失|密钥|API Key|请选择|至少需要/.test(message);
      if (!isUserConfigError && (input?.type === 'image' || input?.type === 'concept' || dataFigure)) {
        // 保证出图：模型或接口失败时仍产出可编辑的本地兜底流程图，并记录失败原因。
        const fallback = localFallbackArtifact({
          title: clean(input?.figure?.title, 60) || '研究方法流程',
          text: [prompt, concept, input?.flowPrompt].filter(Boolean).join('；'),
          specification: specification || input?.figure,
        });
        fallback.figure.fallbackReason = (message || '生成失败').slice(0, 160);
        if (!quitting) store.studio.record(fallback, projectId);
        return fallback;
      }
      throw error;
    } finally {
      studioRequest = undefined;
      publishStudio();
    }
  });
  handle('studio:cancel', workspace, () => studioRequest?.controller.abort());
  handle('studio:export', workspace, async (id, format) => {
    const artifact = studioArtifact(id);
    if (!artifact) throw new Error('图文内容已不可用。');
    const allowed = artifact.figure?.designBrief ? ['svg', 'pdf', 'png', 'json', 'zip'] : ['svg', 'pdf', 'png', 'json'];
    if (Array.isArray(artifact.figure?.flowPlan)) allowed.push('d2');
    const dataStr = typeof artifact.data === 'string' ? artifact.data : '';
    const extension = artifact.figure && allowed.includes(format) ? format :
      artifact.type === 'slides' ? 'pptx' : dataStr.startsWith('data:image/jpeg') ? 'jpg' :
      dataStr.startsWith('data:image/png') ? 'png' : 'svg';
    const defaultPath = clean(artifact.title, 80).replace(/[<>:"/\\|?*]/g, '').slice(0, 65) || 'Sparkseed';
    const picked = await dialog.showSaveDialog(main, { defaultPath: defaultPath + '.' + extension,
      filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
    if (picked.canceled || !picked.filePath) return false;
    let data;
    if (artifact.type === 'slides') data = await makePresentation(artifact);
    else if (extension === 'zip') data = await exportFlowArchive(artifact);
    else if (extension === 'json') data = JSON.stringify({
      format: 'sparkseed-scientific-figure', version: 1, ...artifact.figure,
    }, null, 2);
    else if (extension === 'd2') data = flowPlanToD2(artifact.figure.flowPlan, {
      title: artifact.figure.specification?.title || artifact.title,
      layout: artifact.figure.flowLayout?.name === 'ELK' ? 'elk' : 'tala',
    });
    else if (artifact.figure && extension !== 'svg') data = await renderFigureExport(dataStr, extension);
    else {
      const comma = dataStr.indexOf(',');
      if (comma < 0) throw new Error('作品数据不完整，无法导出。');
      data = Buffer.from(dataStr.slice(comma + 1), 'base64');
    }
    await writeFile(picked.filePath, data);
    return true;
  });
  handle('notebook:get', workspace, () => store.setting('notebook:draft') || { html: '', text: '' });
  handle('notebook:save', workspace, value => {
    if (typeof value?.html !== 'string' || typeof value?.text !== 'string' || value.html.length > 100_000 || value.text.length > 32_000) {
      throw new Error('记录本内容过长。');
    }
    store.set('notebook:draft', { html: value.html, text: value.text });
  });
  handle('notes:list', workspace, filter => store.notes.list({
    sourceType: clean(filter?.sourceType, 20), query: clean(filter?.query, 100), tag: clean(filter?.tag, 30),
  }));
  handle('notes:get', workspace, id => store.notes.get(clean(id, 80)));
  handle('notes:save', workspace, input => {
    const row = store.notes.save({ ...input, id: clean(input?.id, 80) || undefined });
    publishNotes();
    return row;
  });
  handle('notes:remove', workspace, id => {
    store.notes.remove(clean(id, 80));
    publishNotes();
    return true;
  });
  handle('latex:pdf', workspace, async input => {
    const source = typeof input?.source === 'string' ? input.source.slice(0, 100_000) : '';
    const html = typeof input?.html === 'string' ? input.html.slice(0, 1_500_000) : '';
    const compiled = source ? await compileTex(source) : null;
    if (compiled?.pdf?.length) return { mode: 'tex', engine: compiled.engine, pdf: compiled.pdf, log: '' };
    if (!html.trim()) throw new Error('没有可生成的文稿。');
    const pdf = await printHtmlToPdf(html);
    return { mode: 'preview', engine: '', pdf, log: compiled?.log || '' };
  });
  handle('latex:assist', workspace, async input => {
    const task = ['guide', 'rewrite', 'formula', 'explain'].includes(input?.task) ? input.task : 'guide';
    const source = typeof input?.source === 'string' ? input.source.slice(0, 12_000) : '';
    const selection = typeof input?.selection === 'string' ? input.selection.slice(0, 4_000) : '';
    const instruction = typeof input?.instruction === 'string' ? input.instruction.trim().slice(0, 500) : '';
    if (!source.trim() && !selection.trim()) throw new Error('先打开一篇文稿，再请 AI 指导。');
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请先在设置中连接可用的模型，再打开 AI 指导。');
    const result = await requestResearchJson(provider, configFor(provider), latexAssistInstructions(task), {
      task, instruction, selection, source,
    }, appSignal(45_000), 1800);
    return normalizeLatexAssist(result, providers[provider] || provider);
  });
  handle('notes:pin', workspace, (id, pinned) => {
    store.notes.pin(clean(id, 80), pinned === true);
    publishNotes();
  });
  handle('notes:for-idea', workspace, ideaId => {
    const idea = store.get(clean(ideaId, 80));
    if (!idea) throw new Error('讨论不存在。');
    return store.notes.forIdea(idea.id) || { html: '', text: '' };
  });
  handle('notes:save-idea', workspace, (ideaId, value) => {
    const idea = store.get(clean(ideaId, 80));
    if (!idea) throw new Error('讨论不存在。');
    const derivedTitle = clean(idea.analysis?.title || (idea.body || '').trim().split(/\r?\n/)[0] || idea.paper || '讨论记录本', 80);
    const row = store.notes.ensureIdea(idea.id, derivedTitle || '讨论记录本');
    const saved = store.notes.save({ ...row, ...value, id: row.id, sourceType: 'idea', sourceId: idea.id });
    publishNotes();
    return saved;
  });
  handle('ideas:organize', workspace, id => {
    const idea = store.get(clean(id, 80));
    const provider = store.setting('provider');
    if (!idea || !provider || !agentAvailable(provider) || (idea.analysis?.title && idea.analysis?.abstract) ||
        ['queued', 'running', 'failed', 'paused'].includes(idea.synthesisStatus)) return;
    scheduleResearch(idea, ['synthesis']);
  });
  handle('papers:citations', workspace, async (id, options = {}) => {
    const paper = store.papers.get(clean(id, 80));
    if (!paper) throw new Error('论文不存在。');
    const cached = store.papers.citation.get(paper.id);
    const direction = options?.direction === 'citations' ? 'citations' : 'references';
    const hasCache = direction === 'references' ? cached.meta.referenceAt : cached.meta.citationAt;
    if (!options?.refresh && hasCache) return citationView(paper, cached);
    try {
      const graph = await fetchCitationGraph(paper, {
        openalexKey: unseal(store.setting('openalexKey')),
        semanticKey: unseal(store.setting('semanticScholarKey')),
        signal: appSignal(25000),
      });
      if (quitting) return citationView(paper, cached);
      store.papers.citation.save(paper.id, graph);
      if (Number.isFinite(graph.seedCitationCount) && graph.seedCitationCount !== paper.citation_count) {
        store.papers.updateMeta(paper.id, { citationCount: graph.seedCitationCount });
        sendToMain('papers:changed');
      }
    } catch (error) {
      const value = citationView(paper, cached);
      value.error = error.message;
      return value;
    }
    return citationView(paper, store.papers.citation.get(paper.id));
  });
  handle('papers:compare', workspace, async (ids, options = {}) => {
    const paperIds = [...new Set((Array.isArray(ids) ? ids : []).map(id => clean(id, 80)).filter(Boolean))];
    if (paperIds.length < 2 || paperIds.length > 4) throw new Error('请选择 2 到 4 篇论文。');
    const papers = paperIds.map(id => store.papers.get(id));
    if (papers.some(paper => !paper)) throw new Error('有论文已不在库中。');
    const enriched = papers.map(paper => ({
      ...paper,
      triage: store.papers.triage.get(paper.id),
      note: store.papers.notes.get(paper.id).text,
    }));
    const key = comparisonCacheKey(paperIds);
    const metadata = metadataRows(enriched);
    const summary = papers.map(paper => ({ id: paper.id, title: paper.title, year: paper.year }));
    let cached = store.papers.comparison.get(key);
    if (cached && options?.generate !== true) {
      const savedIndex = new Map(cached.paperIds.map((id, index) => [id, index]));
      cached = paperIds.every(id => savedIndex.has(id))
        ? { ...cached, rows: cached.rows.map(row => ({
          label: row.label, values: paperIds.map(id =>
            (Array.isArray(row.values) ? row.values[savedIndex.get(id)] : '') ?? ''),
        })) }
        : null;
    }
    if (options?.generate === true) {
      const provider = store.setting('provider');
      if (!provider || !agentAvailable(provider)) throw new Error('请先在偏好设置中接入 Agent，再生成对比。');
      const output = await requestResearchJson(provider, configFor(provider), withSkillGuide(comparisonInstructions(), 'verification'),
        { papers: comparisonPayload(enriched) }, appSignal(45000));
      if (quitting) return { paperIds, metadata, papers: summary, rows: [], generated: false, model: '', updated: null, notice: '' };
      const rows = normalizeComparison(output, papers.length);
      cached = store.papers.comparison.save(key, paperIds, rows, { generated: true, model: provider });
    }
    return {
      paperIds, metadata, papers: summary,
      rows: cached?.rows || [], generated: Boolean(cached?.generated),
      model: cached?.model || '', updated: cached?.updated || null,
      notice: cached?.generated ? '' : '元数据对比',
    };
  });
  handle('papers:list', workspace, () => store.papers.list());
  handle('papers:search-config', workspace, () => {
    const saved = store.setting('paperSearchSources');
    const upgradedV2 = Boolean(store.setting('paperSearchSourcesV2'));
    const upgradedV3 = Boolean(store.setting('paperSearchSourcesV3'));
    let sources = Array.isArray(saved) ? saved.filter(id => SOURCE_IDS.includes(id)) : SOURCE_IDS;
    if (!upgradedV2 && Array.isArray(saved)) {
      const addedV2 = ['pubmed', 'dblp', 'doaj', 'openaire'];
      sources = [...new Set([...sources, ...addedV2])].filter(id => SOURCE_IDS.includes(id));
      store.set('paperSearchSources', sources);
      store.set('paperSearchSourcesV2', true);
    }
    if (!upgradedV3 && Array.isArray(saved)) {
      const addedV3 = ['openreview', 'biorxiv', 'hal', 'datacite', 'zenodo', 'eric', 'plos', 'core'];
      sources = [...new Set([...sources, ...addedV3])].filter(id => SOURCE_IDS.includes(id));
      store.set('paperSearchSources', sources);
      store.set('paperSearchSourcesV3', true);
    }
    if (!sources.length) sources = SOURCE_IDS;
    return {
      sources,
      hasSemanticKey: Boolean(store.setting('semanticScholarKey')),
      hasOpenAlexKey: Boolean(store.setting('openalexKey')),
      hasPubMedKey: Boolean(store.setting('pubmedKey')),
      hasCoreKey: Boolean(store.setting('coreApiKey')),
      hasTavilyKey: Boolean(store.setting('tavilyApiKey')),
      hasBraveKey: Boolean(store.setting('braveApiKey')),
    };
  });
  handle('papers:search-config-save', workspace, input => {
    const sources = Array.isArray(input?.sources) ? input.sources.filter(id => SOURCE_IDS.includes(id)) : SOURCE_IDS;
    if (!sources.length) throw new Error('请至少保留一个检索来源。');
    store.set('paperSearchSources', sources);
    store.set('paperSearchSourcesV2', true);
    store.set('paperSearchSourcesV3', true);
    if (input?.clearSemanticKey) store.set('semanticScholarKey', '');
    else if (clean(input?.semanticKey, 200)) store.set('semanticScholarKey', seal(clean(input.semanticKey, 200)));
    if (input?.clearOpenAlexKey) store.set('openalexKey', '');
    else if (clean(input?.openalexKey, 200)) store.set('openalexKey', seal(clean(input.openalexKey, 200)));
    if (input?.clearPubMedKey) store.set('pubmedKey', '');
    else if (clean(input?.pubmedKey, 200)) store.set('pubmedKey', seal(clean(input.pubmedKey, 200)));
    if (input?.clearCoreKey) store.set('coreApiKey', '');
    else if (clean(input?.coreKey, 200)) store.set('coreApiKey', seal(clean(input.coreKey, 200)));
    if (input?.clearTavilyKey) store.set('tavilyApiKey', '');
    else if (clean(input?.tavilyKey, 200)) store.set('tavilyApiKey', seal(clean(input.tavilyKey, 200)));
    if (input?.clearBraveKey) store.set('braveApiKey', '');
    else if (clean(input?.braveKey, 200)) store.set('braveApiKey', seal(clean(input.braveKey, 200)));
  });
  handle('papers:analyze-domain', workspace, async input => {
    const query = clean(input?.query, 300);
    if (!query) throw new Error('请先输入检索主题。');
    const fallback = parseDomainQueryHeuristic(query);
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) return fallback;
    try {
      const output = await requestResearchJson(
        provider,
        configFor(provider),
        buildDomainParsePrompt(query),
        { query },
        appSignal(18000),
        1200,
      );
      return normalizeDomainPlan(output, query);
    } catch {
      return { ...fallback, notice: 'AI 领域解析暂时不可用，已切换为本地词法解析。' };
    }
  });
  handle('papers:search-sources', workspace, async input => {
    const requestId = clean(input?.requestId, 80) || randomUUID();
    const queryText = clean(input?.query, 300);
    const requested = Array.isArray(input?.sources) ? input.sources.filter(id => SOURCE_IDS.includes(id)) : SOURCE_IDS;
    const domainPlan = input?.domainPlan && typeof input.domainPlan === 'object' ? input.domainPlan : null;
    const depth = input?.depth === 'deep' ? 'deep' : 'standard';
    const pageNum = Math.max(1, Math.min(20, Math.floor(Number(input?.page) || 1)));
    searchControllers.get(requestId)?.abort();
    const controller = new AbortController();
    searchControllers.set(requestId, controller);
    try {
      const semanticKey = unseal(store.setting('semanticScholarKey'));
      const openalexKey = unseal(store.setting('openalexKey'));
      const pubmedKey = unseal(store.setting('pubmedKey'));
      const coreKey = unseal(store.setting('coreApiKey'));
      const tavilyKey = unseal(store.setting('tavilyApiKey'));
      const braveKey = unseal(store.setting('braveApiKey'));
      const combinedSignal = appSignal(0, controller.signal);

      const expandedAll = Array.isArray(domainPlan?.expandedQueries)
        ? domainPlan.expandedQueries.map(q => clean(q, 140)).filter(Boolean)
        : [];
      const hasCjk = isCjkQuery(queryText);
      const englishQuery = hasCjk && expandedAll.find(q => !isCjkQuery(q))
        ? expandedAll.find(q => !isCjkQuery(q))
        : queryText;
      const EN_ONLY_SOURCES = new Set([
        'arxiv', 'pubmed', 'dblp', 'europepmc', 'doaj', 'openaire',
        'openreview', 'biorxiv', 'datacite', 'zenodo', 'eric', 'plos', 'core',
      ]);
      const primaryMultiSources = requested.filter(id => !hasCjk || !EN_ONLY_SOURCES.has(id));
      const primaryEnSources = hasCjk ? requested.filter(id => EN_ONLY_SOURCES.has(id)) : [];

      const flagshipQuery = englishQuery || queryText;
      const flagshipPromise = requested.includes('openalex')
        ? searchOpenAlexFlagship(flagshipQuery, {
          signal: combinedSignal, openalexKey,
          limit: depth === 'deep' ? 35 : 25, page: pageNum,
        }).catch(() => [])
        : Promise.resolve([]);

      const [primary, primaryEn, flagshipRows] = await Promise.all([
        primaryMultiSources.length
          ? searchAll(queryText, {
            sources: primaryMultiSources, signal: combinedSignal,
            semanticKey, openalexKey, pubmedKey, coreKey, tavilyKey, braveKey,
            depth, page: pageNum,
          })
          : Promise.resolve({ results: [], sources: [], rawCount: 0 }),
        primaryEnSources.length
          ? searchAll(englishQuery, {
            sources: primaryEnSources, signal: combinedSignal,
            semanticKey, openalexKey, pubmedKey, coreKey, tavilyKey, braveKey,
            depth, page: pageNum,
          })
          : Promise.resolve({ results: [], sources: [], rawCount: 0 }),
        flagshipPromise,
      ]);

      const combinedSources = [...primary.sources, ...primaryEn.sources];
      let allRows = mergeResults([...primary.results, ...primaryEn.results, ...flagshipRows]);
      let rawCount = (Number(primary.rawCount) || primary.results.length)
        + (Number(primaryEn.rawCount) || primaryEn.results.length)
        + flagshipRows.length;
      const maxExpanded = depth === 'deep' ? 3 : 2;
      const expanded = pageNum === 1
        ? expandedAll
          .filter(q => q.toLowerCase() !== queryText.toLowerCase() && q.toLowerCase() !== englishQuery.toLowerCase())
          .slice(0, maxExpanded)
        : [];
      const expandSources = requested.filter(id => [
        'openalex', 'crossref', 'semantic', 'pubmed', 'europepmc', 'openaire',
        'openreview', 'biorxiv', 'hal', 'datacite', 'zenodo', 'core',
      ].includes(id));

      if (expanded.length && expandSources.length && !combinedSignal.aborted) {
        const extraRuns = await Promise.all(expanded.map(eq =>
          searchAll(eq, {
            sources: expandSources, signal: combinedSignal,
            semanticKey, openalexKey, pubmedKey, coreKey, tavilyKey, braveKey,
            depth, page: 1, limit: depth === 'deep' ? 40 : 25,
          }).catch(() => ({ results: [], sources: [], rawCount: 0 })),
        ));
        rawCount += extraRuns.reduce((sum, run) => sum + (Number(run.rawCount) || 0), 0);
        allRows = mergeResults([...allRows, ...extraRuns.flatMap(run => run.results)]);
      }

      const currentYear = new Date().getFullYear();
      const decorated = allRows.map(row => {
        const rel = computeRelevanceScore(row, domainPlan, queryText);
        const tier = classifyVenueTier(row.venue);
        const citationRate = computeCitationRate(row.citationCount, row.year, currentYear);
        const authorityScore = computeAuthorityScore({ ...row, citationRate });
        const isOa = row.openAccess === true;
        return {
          ...row,
          // Strictly strip abstracts from non-OA rows before returning to renderer
          abstract: isOa ? row.abstract : '',
          pdfUrl: isOa ? row.pdfUrl : '',
          venueTier: row.venueTier || tier.tier,
          venueTierLabel: row.venueTierLabel || tier.label,
          relevanceScore: rel.score,
          matchedTerms: rel.matchedTerms,
          citationRate,
          authorityScore,
        };
      }).sort((a, b) =>
        ((b.relevanceScore * 0.62 + b.authorityScore * 0.38) - (a.relevanceScore * 0.62 + a.authorityScore * 0.38))
        || ((b.citationCount || 0) - (a.citationCount || 0)));

      return {
        results: decorated,
        sources: combinedSources,
        requestId,
        rawCount,
        flagshipCount: flagshipRows.length,
        page: pageNum,
        depth,
        expandedQueriesUsed: expanded,
      };
    } finally {
      if (searchControllers.get(requestId) === controller) searchControllers.delete(requestId);
    }
  });
  handle('papers:enrich-metrics', workspace, async input => {
    const venues = Array.isArray(input?.venues) ? input.venues.map(v => clean(v, 160)).filter(Boolean).slice(0, 18) : [];
    if (!venues.length) return {};
    const openalexKey = unseal(store.setting('openalexKey'));
    const easySecret = unseal(store.setting('easyScholarSecret'));
    const metrics = await fetchOpenAlexVenueMetrics(venues, { signal: appSignal(12000), openalexKey });

    if (easySecret) {
      const targets = venues.filter(v => !/^(arxiv|biorxiv|medrxiv|网页)$/i.test(v)).slice(0, 8);
      await Promise.all(targets.map(async venue => {
        try {
          const rank = await fetchJournalRank(venue, easySecret, { signal: appSignal(6000) });
          const parsed = extractImpactFactorFromRank(rank);
          if (parsed.impactFactor !== null || parsed.rankLabel) {
            metrics[venue] = {
              impactFactor: parsed.impactFactor ?? metrics[venue]?.impactFactor ?? null,
              hIndex: metrics[venue]?.hIndex ?? null,
              rankLabel: parsed.rankLabel || metrics[venue]?.rankLabel || '',
              source: parsed.impactFactor !== null ? 'easyScholar' : (metrics[venue]?.source || 'easyScholar'),
            };
          }
        } catch {
          // Keep OpenAlex fallback silently on individual failure
        }
      }));
    }
    return metrics;
  });
  handle('papers:ai-rank', workspace, async input => {
    const query = clean(input?.query, 240);
    const criterion = clean(input?.criterion, 300);
    const list = Array.isArray(input?.papers) ? input.papers.slice(0, 50) : [];
    if (!criterion) throw new Error('请输入你希望 AI 遵循的排序依据。');
    if (!list.length) return { summary: '没有可排序的论文。', rankings: [], aiUsed: false };
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) {
      return rankPapersByCriterionHeuristic(list, criterion);
    }
    try {
      const output = await requestResearchJson(
        provider,
        configFor(provider),
        buildAiRankPrompt({ query, criterion, papers: list }),
        { query, criterion, count: list.length },
        appSignal(25000),
        2200,
      );
      const normalized = normalizeAiRankings(output, list);
      if (!normalized.rankings.length) {
        return { ...rankPapersByCriterionHeuristic(list, criterion), notice: 'AI 未返回有效顺序，已使用本地规则重排。' };
      }
      return normalized;
    } catch {
      return { ...rankPapersByCriterionHeuristic(list, criterion), notice: 'AI 排序暂时不可用，已切换为本地规则重排。' };
    }
  });
  handle('papers:synthesize-search', workspace, async input => {
    const query = clean(input?.query, 240);
    const list = Array.isArray(input?.papers) ? input.papers.slice(0, 18) : [];
    if (!list.length) return synthesizePapersHeuristic([], query);
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) return synthesizePapersHeuristic(list, query);
    try {
      const output = await requestResearchJson(
        provider,
        configFor(provider),
        buildSynthesisPrompt({ query, papers: list }),
        { query, count: list.length },
        appSignal(25000),
        1800,
      );
      return normalizeSynthesis(output, list);
    } catch {
      return { ...synthesizePapersHeuristic(list, query), notice: 'AI 领域综述暂时不可用，已切换为本地元数据速览。' };
    }
  });
  handle('academic-browser:state', workspace, () => {
    if (!academicBrowser || academicBrowser.isDestroyed()) {
      return { open: false, url: '', title: '', canGoBack: false, canGoForward: false };
    }
    const wc = academicBrowser.webContents;
    return {
      open: true,
      url: wc.getURL(),
      title: wc.getTitle(),
      canGoBack: wc.canGoBack(),
      canGoForward: wc.canGoForward(),
    };
  });
  const emitBrowserState = () => {
    if (!academicBrowser || academicBrowser.isDestroyed()) {
      sendToMain('academic-browser:changed', { open: false, url: '', title: '', canGoBack: false, canGoForward: false });
      return;
    }
    const wc = academicBrowser.webContents;
    sendToMain('academic-browser:changed', {
      open: true,
      url: wc.getURL(),
      title: wc.getTitle(),
      canGoBack: wc.canGoBack(),
      canGoForward: wc.canGoForward(),
    });
  };
  handle('academic-browser:open', workspace, async input => {
    const rawUrl = clean(input?.url, 1500) || 'https://scholar.google.com/';
    const safeUrl = validateDownloadUrl(rawUrl);
    if (!academicBrowser || academicBrowser.isDestroyed()) {
      const bounds = main && !main.isDestroyed() ? main.getBounds() : { x: 100, y: 100, width: 1200, height: 800 };
      academicBrowser = new BrowserWindow({
        title: 'Sparkseed · 学术浏览器（正版与校园网通道）',
        x: bounds.x + 80,
        y: bounds.y + 40,
        width: Math.min(1120, Math.max(820, bounds.width - 80)),
        height: Math.min(820, Math.max(600, bounds.height - 60)),
        backgroundColor: '#ffffff',
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          partition: 'persist:academic-browser',
        },
      });
      academicBrowser.webContents.setWindowOpenHandler(({ url }) => {
        try {
          const valid = validateDownloadUrl(url);
          void academicBrowser?.loadURL(valid);
        } catch { /* reject unsafe schemes */ }
        return { action: 'deny' };
      });
      academicBrowser.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
      academicBrowser.webContents.on('will-attach-webview', event => event.preventDefault());
      academicBrowser.webContents.on('will-navigate', (event, url) => {
        try {
          validateDownloadUrl(url);
        } catch {
          event.preventDefault();
        }
      });
      academicBrowser.webContents.on('will-redirect', (event, url) => {
        try {
          validateDownloadUrl(url);
        } catch {
          event.preventDefault();
        }
      });
      academicBrowser.webContents.on('did-navigate', emitBrowserState);
      academicBrowser.webContents.on('did-navigate-in-page', emitBrowserState);
      academicBrowser.webContents.on('page-title-updated', emitBrowserState);
      academicBrowser.on('closed', () => { academicBrowser = null; emitBrowserState(); });
    } else {
      academicBrowser.show();
      academicBrowser.focus();
    }
    await academicBrowser.loadURL(safeUrl);
    emitBrowserState();
    return { open: true, url: academicBrowser.webContents.getURL(), title: academicBrowser.webContents.getTitle() };
  });
  handle('academic-browser:navigate', workspace, async input => {
    if (!academicBrowser || academicBrowser.isDestroyed()) throw new Error('学术浏览器尚未打开。');
    const wc = academicBrowser.webContents;
    const action = clean(input?.action, 20);
    if (action === 'back' && wc.canGoBack()) wc.goBack();
    else if (action === 'forward' && wc.canGoForward()) wc.goForward();
    else if (action === 'reload') wc.reload();
    else if (action === 'url' && input?.url) await wc.loadURL(validateDownloadUrl(clean(input.url, 1500)));
    emitBrowserState();
    return { open: true, url: wc.getURL(), title: wc.getTitle(), canGoBack: wc.canGoBack(), canGoForward: wc.canGoForward() };
  });
  handle('academic-browser:capture', workspace, async () => {
    if (!academicBrowser || academicBrowser.isDestroyed()) throw new Error('请先打开学术浏览器并浏览到具体论文页面。');
    const pageUrl = academicBrowser.webContents.getURL();
    const raw = await academicBrowser.webContents.executeJavaScript(EXTRACT_BIBLIO_META_SCRIPT, true);
    if (raw?.isSearchPage) throw new Error('当前是检索列表页，请先点击进入某篇论文的详情页后再采集题录。');
    const title = clean(raw?.title, 400);
    if (!title) throw new Error('当前页面没有检测到可用的标准题录信息（citation_* / title）。');
    const pageHost = (() => { try { return new URL(pageUrl).hostname.toLowerCase(); } catch { return ''; } })();
    const oaHosts = ['arxiv.org', 'europepmc.org', 'pmc.ncbi.nlm.nih.gov', 'doaj.org', 'biorxiv.org', 'medrxiv.org', 'openreview.net', 'aclanthology.org', 'proceedings.mlr.press', 'openaccess.thecvf.com'];
    const trustedOa = oaHosts.some(h => pageHost === h || pageHost.endsWith('.' + h));
    const safePdfUrl = trustedOa && raw?.pdfUrl && /^https?:\/\//i.test(String(raw.pdfUrl)) ? (() => {
      try { return validateDownloadUrl(String(raw.pdfUrl)); } catch { return ''; }
    })() : '';
    const doi = typeof raw?.doi === 'string' && /^10\.\d{4,9}\/\S+$/.test(raw.doi) ? raw.doi.toLowerCase().slice(0, 120) : '';
    const arxiv = typeof raw?.arxiv === 'string' ? raw.arxiv.trim().slice(0, 64) : '';
    const authors = Array.isArray(raw?.authors)
      ? raw.authors.slice(0, 20).map(a => clean(a, 120)).filter(Boolean)
      : [];
    const cleanItem = {
      title,
      authors,
      year: Number.isInteger(raw?.year) && raw.year >= 1900 && raw.year <= 2100 ? raw.year : null,
      venue: clean(raw?.venue, 200),
      doi,
      arxiv,
      abstract: trustedOa ? clean(raw?.abstract, 2000) : '',
      url: pageUrl,
      pdfUrl: safePdfUrl,
      openAccess: Boolean(trustedOa && safePdfUrl),
      source: '学术浏览器采集',
    };
    const tier = classifyVenueTier(cleanItem.venue);
    return {
      ...cleanItem,
      id: cleanItem.doi ? 'doi:' + cleanItem.doi : cleanItem.arxiv ? 'arxiv:' + cleanItem.arxiv.toLowerCase() : 'browser:' + randomUUID().slice(0, 12),
      venueTier: tier.tier,
      venueTierLabel: tier.label,
      sources: ['学术浏览器采集'],
      citationCount: null,
      relevanceScore: 80,
      authorityScore: computeAuthorityScore(cleanItem),
    };
  });
  handle('academic-browser:close', workspace, () => {
    if (academicBrowser && !academicBrowser.isDestroyed()) academicBrowser.close();
    academicBrowser = null;
    emitBrowserState();
  });
  handle('papers:search-cancel', workspace, requestId => {
    searchControllers.get(clean(requestId, 80))?.abort();
  });
  handle('papers:import-from-search', workspace, async input => {
    const meta = resultMeta(input?.result);
    const targetId = clean(input?.paperId, 80);
    const existing = (targetId ? store.papers.get(targetId) : null)
      || (meta.doi ? store.papers.byDoi(meta.doi) : null)
      || (meta.arxiv ? store.papers.byArxiv(meta.arxiv) : null);
    if (existing && !(input?.retry === true && existing.status === 'linked')) {
      return { paperId: existing.id, downloaded: existing.status !== 'linked',
        reason: existing.status === 'linked' ? '这篇论文已在库中，目前只有论文信息。' : '' };
    }
    let paperId = existing?.id || '';
    let downloaded = false;
    let reason = '';
    const isExplicitOa = input?.result?.openAccess === true;
    // Copyright compliance: NEVER auto-download PDFs for non-open-access / potentially copyrighted papers.
    if (meta.pdfUrl && isExplicitOa) {
      try {
        const { data } = await downloadPdf(meta.pdfUrl, { signal: appSignal(25000) });
        if (quitting) return { paperId: '', downloaded: false, reason: '' };
        const filename = ((meta.arxiv || meta.doi || 'paper').replace(/[^\w.-]+/g, '-')) + '.pdf';
        if (existing?.status === 'linked') {
          const hash = createHash('sha256').update(data).digest('hex');
          const duplicate = store.papers.byHash(hash);
          if (duplicate && duplicate.id !== existing.id) {
            paperId = existing.id;
            reason = '相同 PDF 已在论文库中。';
          } else {
            await mkdir(paperDirectory, { recursive: true });
            await writeFile(paperPath(paperDirectory, existing.id), data);
            store.papers.upgradeLinked(existing.id, { hash, filename });
            paperId = existing.id;
            downloaded = true;
          }
        } else {
          const imported = await importPaperBytes(store.papers, paperDirectory, filename, data);
          paperId = imported.id;
          downloaded = true;
        }
      } catch (error) {
        reason = error?.message || 'PDF 下载失败，请通过官方链接自行查看。';
      }
    } else if (!isExplicitOa) {
      reason = '该文献可能受版权保护（非开放获取），软件不自动下载，仅保存名称与官方访问地址，请通过校园网/图书馆正版渠道自行获取。';
    } else {
      reason = '这篇论文没有开放 PDF，已仅收入名称与官方访问地址。';
    }
    if (quitting) return { paperId, downloaded, reason };
    if (!paperId) {
      paperId = randomUUID();
      store.papers.createLinked({ id: paperId, title: meta.title, author: meta.author, doi: meta.doi,
        arxivId: meta.arxiv, year: meta.year, venue: meta.venue,
        abstract: isExplicitOa ? meta.abstract : '',
        sourceUrl: meta.sourceUrl, pdfUrl: isExplicitOa ? meta.pdfUrl : '',
        citationCount: meta.citationCount });
    } else {
      store.papers.updateMeta(paperId, { doi: meta.doi, arxivId: meta.arxiv, year: meta.year,
        venue: meta.venue, abstract: isExplicitOa ? meta.abstract : '',
        sourceUrl: meta.sourceUrl, pdfUrl: isExplicitOa ? meta.pdfUrl : '',
        citationCount: meta.citationCount ?? undefined });
    }
    if (!quitting) {
      sendToMain('papers:changed');
      paperQueue.run();
    }
    if (!existing && paperId) usageStats?.track('papers');
    return { paperId, downloaded, reason };
  });
  handle('paper-categories:list', workspace, () => store.papers.categories.list());
  handle('paper-categories:save', workspace, input => {
    const rows = store.papers.categories.save({
      id: clean(input?.id, 80) || undefined, name: clean(input?.name, 60),
      parentId: clean(input?.parentId, 80) || null,
      color: /^#[0-9a-f]{6}$/i.test(input?.color || '') ? input.color : '',
    });
    sendToMain('papers:changed');
    return rows;
  });
  handle('paper-categories:remove', workspace, id => {
    const rows = store.papers.categories.remove(clean(id, 80));
    sendToMain('papers:changed');
    return rows;
  });
  handle('paper-categories:assign', workspace, (paperId, categoryId, assigned) => {
    store.papers.categories.assign(clean(paperId, 80), clean(categoryId, 80), assigned === true);
    sendToMain('papers:changed');
  });
  handle('papers:favorite', workspace, (id, value) => {
    store.papers.setFavorite(clean(id, 80), value === true);
    sendToMain('papers:changed');
  });
  handle('papers:rate', workspace, (id, value) => {
    store.papers.setRating(clean(id, 80), Number.isInteger(value) && value >= 1 && value <= 5 ? value : null);
    sendToMain('papers:changed');
  });
  handle('papers:read-status', workspace, (id, value) => {
    store.papers.setReadStatus(clean(id, 80), value);
    sendToMain('papers:changed');
  });
  handle('papers:rating-config', workspace, () => ({ hasEasyScholar: Boolean(store.setting('easyScholarSecret')) }));
  handle('papers:rating-config-save', workspace, input => {
    if (input?.clear) store.set('easyScholarSecret', '');
    else if (clean(input?.secret, 200)) store.set('easyScholarSecret', seal(clean(input.secret, 200)));
  });
  handle('papers:journal-rating', workspace, async (id, refresh) => {
    const paper = store.papers.get(clean(id, 80));
    if (!paper) throw new Error('论文不存在。');
    let cached = null;
    try { cached = paper.journal_rating ? JSON.parse(paper.journal_rating) : null; } catch { cached = null; }
    const age = paper.journal_rating_at ? Date.now() - Date.parse(paper.journal_rating_at) : Infinity;
    if (!refresh && cached && age < 30 * 24 * 60 * 60 * 1000) return cached;
    const secret = unseal(store.setting('easyScholarSecret'));
    if (!secret) {
      if (cached) return cached;
      throw new Error('请先在论文库设置中填写 easyScholar 密钥。');
    }
    const value = await fetchJournalRank(paper.venue, secret, { signal: appSignal(15000) });
    if (quitting) return value;
    store.papers.saveJournalRating(paper.id, value);
    sendToMain('papers:changed');
    return value;
  });
  handle('papers:auto-classify', workspace, async id => {
    const paper = store.papers.get(clean(id, 80));
    if (!paper) throw new Error('论文不存在。');
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请先在偏好设置中接入可用的 Agent。');
    const existing = [...new Set(store.papers.categories.list().map(row => row.name))];
    const controller = new AbortController();
    classifyRequests.add(controller);
    try {
      const output = await requestResearchJson(provider, configFor(provider),
        classifyInstructions(existing), { title: paper.title, abstract: paper.abstract,
          venue: paper.venue, author: paper.author },
        AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]));
      const names = cleanCategoryNames(output?.categories, existing);
      if (!names.length) throw new Error('Agent 没有给出可用的分类建议。');
      return { categories: names, current: paper.categoryIds || [] };
    } finally { classifyRequests.delete(controller); }
  });
  handle('paper-annotations:list', workspace, paperId => store.papers.annotations.list(clean(paperId, 80)));
  handle('paper-annotations:save', workspace, input => {
    const row = store.papers.annotations.save({ ...input, paperId: clean(input?.paperId, 80) });
    if (row?.paperId) sendToMain('annotations:changed', row.paperId);
    return row;
  });
  handle('paper-annotations:remove', workspace, id => {
    const paperId = store.papers.annotations.remove(clean(id, 80));
    if (paperId) sendToMain('annotations:changed', paperId);
    return true;
  });
  handle('paper-notes:get', workspace, paperId => store.papers.notes.get(clean(paperId, 80)));
  handle('paper-notes:save', workspace, (paperId, value) => {
    const id = clean(paperId, 80);
    const saved = store.papers.notes.save(id, value);
    sendToMain('paper-notes:changed', id);
    return saved;
  });
  handle('reader:layout-get', workspace, () => normalizeReaderLayout(store.setting('readerLayout')));
  handle('reader:layout-save', workspace, value => {
    const layout = normalizeReaderLayout(value);
    store.set('readerLayout', layout);
    return layout;
  });
  handle('desk:triage-get', workspace, id => store.papers.triage.get(clean(id, 80)));
  handle('desk:triage-save', workspace, (id, value) => store.papers.triage.save(clean(id, 80), value));
  handle('desk:plain-get', workspace, (id, page) => store.papers.insights.get(clean(id, 80), Number(page) || 1, 'plain'));
  handle('desk:insight-get', workspace, (id, page, kind) => store.papers.insights.get(clean(id, 80), Number(page) || 1, clean(kind, 30) || 'plain'));
  handle('desk:insight-save', workspace, input => store.papers.insights.save({ ...input, paperId: clean(input?.paperId, 80) }));
  handle('desk:plain', workspace, async (id, page, refresh) => {
    const paper = store.papers.get(clean(id, 80));
    if (!paper) throw new Error('论文不存在。');
    const pageNumber = Math.max(1, Number(page) || 1);
    const cached = store.papers.insights.get(paper.id, pageNumber, 'plain');
    if (cached && refresh !== true) return cached;
    const text = store.papers.page(paper.id, pageNumber)?.text;
    if (!text) throw new Error('本页没有可提取的文字。');
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请先在偏好设置中接入可用的 Agent。');
    const output = await requestResearchJson(provider, configFor(provider), withSkillGuide(plainInstructions(), 'reading'), {
      title: paper.title, page: pageNumber, text: text.slice(0, 12000),
    }, appSignal(40000));
    if (quitting) return null;
    const value = normalizePlain(output, { [pageNumber]: text });
    return store.papers.insights.save({ paperId: paper.id, page: pageNumber, kind: 'plain',
      text: value.summary, citations: value.citations, supported: value.supported });
  });
  handle('desk:glossary-list', workspace, id => store.papers.glossary.list(clean(id, 80)));
  handle('desk:glossary-define', workspace, async input => {
    const paper = store.papers.get(clean(input?.paperId, 80));
    if (!paper) throw new Error('论文不存在。');
    const term = clean(input?.term, 120);
    if (!term) throw new Error('请先选择要解释的术语。');
    const page = Math.max(1, Number(input?.page) || 1);
    const text = store.papers.page(paper.id, page)?.text || '';
    if (!text) throw new Error('本页没有可提取的文字。');
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请先在偏好设置中接入可用的 Agent。');
    const output = await requestResearchJson(provider, configFor(provider), withSkillGuide(glossaryInstructions(), 'reading'), {
      title: paper.title, page, term, context: text.slice(0, 8000),
    }, appSignal(30000));
    if (quitting) return null;
    const value = normalizeGlossary(output, { term, page, text });
    return store.papers.glossary.save({ paperId: paper.id, ...value });
  });
  handle('desk:glossary-remove', workspace, id => store.papers.glossary.remove(clean(id, 80)));
  handle('desk:quiz-list', workspace, id => store.papers.review.list(clean(id, 80)));
  handle('desk:quiz-generate', workspace, async id => {
    const paper = store.papers.get(clean(id, 80));
    if (!paper) throw new Error('论文不存在。');
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请先在偏好设置中接入可用的 Agent。');
    await generateQuizForPaper(paper, appSignal(45000));
    if (quitting) return [];
    return store.papers.review.list(paper.id);
  });
  handle('desk:quiz-review', workspace, (id, rating) => store.papers.review.review(clean(id, 80), rating));
  handle('desk:quiz-remove', workspace, id => store.papers.review.remove(clean(id, 80)));
  handle('papers:save-arxiv', workspace, async (jobId, paperId) => {
    const job = store.work.get(clean(jobId, 80));
    const paper = job?.progress.result?.papers?.find(row => row.id === paperId);
    if (!paper?.arxiv) throw new Error('当前来源没有可收录的开放 PDF。');
    const data = await fetchArxivPdf(paper.arxiv, appSignal(25000));
    if (quitting) return null;
    const result = await importPaperBytes(store.papers, paperDirectory, paper.arxiv.replace(/[^\w.-]+/g, '-') + '.pdf', data);
    if (!quitting) {
      sendToMain('papers:changed');
      paperQueue.run();
    }
    return result.id;
  });
  handle('window:star-surface', workspace, enabled => {
    starSurface = enabled === true;
    if (process.platform === 'win32' && main && !main.isDestroyed()) {
      try {
        main.setTitleBarOverlay(titlebar(starSurface
          ? { canvas: '#080b17', symbols: '#eceaff' } : palettes[appearance().palette]));
      } catch {}
    }
  });
  handle('papers:bytes', workspace, async id => {
    const paper = store.papers.get(clean(id, 80));
    if (!paper) throw new Error('这份 PDF 已不可用。');
    return new Uint8Array(await readFile(paperPath(paperDirectory, paper.id)));
  });
  handle('papers:asset', workspace, async (kind, filename) => {
    if (!Object.hasOwn(pdfAssets, kind) || typeof filename !== 'string' ||
        !/^[\w-]+\.(?:bcmap|pfb|ttf|wasm)$/.test(filename)) throw new Error('无效的 PDF 字体或渲染资源。');
    return new Uint8Array(await readFile(join(runtime.pdfjs, pdfAssets[kind], filename)));
  });
  handle('papers:translations-all', workspace, id => {
    const paper = store.papers.get(clean(id, 80));
    if (!paper) return { pageCount: 0, translations: {}, blocks: {} };
    return {
      ...store.papers.translationsAll(paper.id),
      blocks: store.papers.blockTranslations.list(paper.id),
    };
  });
  const glossaryForPaper = (paperId, paperRow, autoLimit = 12) => {
    const savedTerms = typeof store.papers.glossary?.list === 'function' ? store.papers.glossary.list(paperId) : [];
    const seedText = `${paperRow?.title || ''}\n${paperRow?.abstract || ''}\n${(store.papers.page(paperId, 1)?.text || '').slice(0, 2400)}`;
    return [...(Array.isArray(savedTerms) ? savedTerms : []), ...extractAutoTerminology(seedText, autoLimit)];
  };
  const blockHash = source => createHash('sha256').update('zh-CN\0block\0').update(source).digest('hex');
  const matchesBlockHash = (saved, source, hash) => Boolean(saved) && (saved === hash || saved === translationCacheKey(source));
  const indexBlockPage = (id, page) => {
    const stitched = stitchPageBlockTranslations(store.papers.blockTranslations.page(id, page));
    if (stitched) store.papers.qaIndex.upsertPage(id, page, store.papers.page(id, page)?.text || '', stitched);
  };
  const pageContextBefore = (id, page) => {
    if (page <= 1) return '';
    const prevSource = store.papers.page(id, page - 1)?.text;
    const lookup = text => store.papers.translation(id, page - 1, createHash('sha256').update('zh-CN\0').update(text).digest('hex'));
    const prev = prevSource ? (lookup(prevSource) || lookup(prevSource.trim())) : '';
    return buildContextTail(prev || stitchPageBlockTranslations(store.papers.blockTranslations.page(id, page - 1)));
  };
  handle('papers:translate-block', workspace, async input => {
    const id = clean(input?.id, 80);
    const blockId = clean(input?.blockId, 80);
    const request = clean(input?.request, 80) || randomUUID();
    const page = Number(input?.page);
    const source = typeof input?.source === 'string' ? input.source.trim().slice(0, 8000) : '';
    const force = input?.force === true;
    const paper = store.papers.get(id);
    if (!paper || !blockId || !Number.isSafeInteger(page) || page < 1 || (paper.page_count && page > paper.page_count) || !source) return null;
    const sourceHash = blockHash(source);
    if (!force) {
      const cached = store.papers.blockTranslations.get(id, page, blockId);
      if (cached?.text && matchesBlockHash(cached.source_hash, source, sourceHash)) return cached.text;
    }
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请在设置中选择并配置可用的默认 Agent，再开始翻译。');
    const controller = new AbortController();
    translations.get(request)?.controller.abort();
    const entry = { controller, paperId: id };
    translations.set(request, entry);
    try {
      const context = typeof input?.context === 'string' ? buildContextTail(input.context) : '';
      const text = await translatePaperText(
        provider,
        configFor(provider),
        source,
        appSignal(0, controller.signal),
        skillGuidanceFor(store, 'reading', 900),
        {
          glossary: glossaryForPaper(id, paper, 12), kind: clean(input?.kind, 24), force,
          contextTail: context, paperTitle: paper.title || '', autoRetry: input?.autoRetry !== false,
        }
      );
      if (quitting) return null;
      controller.signal.throwIfAborted();
      store.papers.blockTranslations.save(id, page, blockId, sourceHash, text);
      usageStats?.translated(id);
      indexBlockPage(id, page);
      return text;
    } catch (error) {
      if (controller.signal.aborted || quitting) return null;
      if (error?.name === 'TimeoutError') throw new Error('段落翻译超时，请重试。');
      throw error;
    } finally {
      if (translations.get(request) === entry) translations.delete(request);
    }
  });
  handle('papers:translate-blocks', workspace, async input => {
    const id = clean(input?.id, 80);
    const request = clean(input?.request, 80) || randomUUID();
    const page = Number(input?.page);
    const force = input?.force === true;
    const skipReferences = input?.skipReferences !== false;
    const paper = store.papers.get(id);
    const blocks = Array.isArray(input?.blocks) ? input.blocks.slice(0, 400) : [];
    const translated = {};
    const failed = [];
    let cached = 0;
    let skipped = 0;
    if (!paper || !Number.isSafeInteger(page) || page < 1 || (paper.page_count && page > paper.page_count) || !blocks.length) {
      return { translated, skipped, cached, failed, calls: 0 };
    }
    const saved = store.papers.blockTranslations.page(id, page);
    const byHash = new Map();
    for (const rec of Object.values(saved)) if (rec.sourceHash && rec.text) byHash.set(rec.sourceHash, rec.text);
    const live = new Set();
    const groups = new Map();
    const pending = [];
    for (const blk of blocks) {
      const blockId = clean(blk?.id, 80);
      const source = typeof blk?.text === 'string' ? blk.text.trim().slice(0, 8000) : '';
      if (!blockId || !source) continue;
      live.add(blockId);
      const kind = clean(blk?.kind, 24);
      const hash = blockHash(source);
      if (!force) {
        const hit = byHash.get(hash) || byHash.get(translationCacheKey(source));
        if (hit) {
          translated[blockId] = hit;
          cached += 1;
          if (saved[blockId]?.sourceHash !== hash) store.papers.blockTranslations.save(id, page, blockId, hash, hit);
          continue;
        }
      }
      const cleaned = prepareSourceForTranslation(source);
      if (shouldSkipAcademicTranslation(cleaned, { kind, role: clean(blk?.role, 24), force, skipReferences }).skip) {
        translated[blockId] = cleaned;
        skipped += 1;
        store.papers.blockTranslations.save(id, page, blockId, hash, cleaned);
        continue;
      }
      if (groups.has(hash)) { groups.get(hash).push(blockId); cached += 1; continue; }
      groups.set(hash, [blockId]);
      pending.push({ id: blockId, hash, kind, text: cleaned });
    }
    // Drop records left over from an older segmentation of this page.
    for (const blockId of Object.keys(saved)) if (!live.has(blockId)) store.papers.blockTranslations.remove(id, page, blockId);
    if (Object.keys(translated).length) sendToMain('papers:translation-batch', { paperId: id, page, request, blocks: { ...translated } });
    if (!pending.length) {
      indexBlockPage(id, page);
      return { translated, skipped, cached, failed, calls: 0 };
    }
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请在设置中选择并配置可用的默认 Agent，再开始翻译。');
    const controller = new AbortController();
    translations.get(request)?.controller.abort();
    const entry = { controller, paperId: id };
    translations.set(request, entry);
    try {
      const calls = await translatePaperBlocks(provider, configFor(provider), pending, appSignal(0, controller.signal), skillGuidanceFor(store, 'reading', 900), {
        glossary: glossaryForPaper(id, paper, 12),
        paperTitle: paper.title || '',
        contextTail: pageContextBefore(id, page),
        autoRetry: input?.autoRetry !== false,
        onBatch: ({ done, failed: misses }) => {
          if (quitting) return;
          const updates = {};
          for (const { item, text } of done) {
            for (const blockId of groups.get(item.hash)) {
              translated[blockId] = updates[blockId] = text;
              store.papers.blockTranslations.save(id, page, blockId, item.hash, text);
            }
          }
          for (const { item, reason } of misses) {
            for (const blockId of groups.get(item.hash)) failed.push({ blockId, page, reason });
          }
          if (done.length) {
            usageStats?.translated(id);
            indexBlockPage(id, page);
            sendToMain('papers:translation-batch', { paperId: id, page, request, blocks: updates });
          }
        },
      });
      return { translated, skipped, cached, failed, calls };
    } catch (error) {
      if (controller.signal.aborted || quitting) return { translated, skipped, cached, failed, calls: 0 };
      if (error?.name === 'TimeoutError') throw new Error('本页翻译超时，请重试。');
      throw error;
    } finally {
      if (translations.get(request) === entry) translations.delete(request);
    }
  });
  handle('papers:translate', workspace, async input => {
    const id = clean(input?.id, 80);
    const request = clean(input?.request, 80);
    const { page, lookup } = input || {};
    const paper = store.papers.get(id);
    const isSelection = typeof input?.selection === 'string' && input.selection.trim().length > 0;
    if (!paper || !Number.isSafeInteger(page) || page < 1 || (!isSelection && page > paper.page_count)) return null;
    const source = isSelection ? input.selection.trim() : store.papers.page(id, page)?.text;
    if (!source) return null;
    if (source.length > 24000) throw new Error('选区过长，请缩小选择范围。');
    const key = createHash('sha256').update('zh-CN\0').update(source).digest('hex');
    const saved = store.papers.translation(id, page, key);
    if (saved || lookup) return saved || null;
    if (!request || [...translations.values()].some(item => item.paperId === id)) {
      throw new Error('这篇论文已有翻译任务在运行，请稍后再试。');
    }
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请在设置中选择并配置可用的默认 Agent，再开始翻译。');
    const controller = new AbortController();
    translations.get(request)?.controller.abort();
    const entry = { controller, paperId: id };
    translations.set(request, entry);
    try {
      const text = await translatePaperText(
        provider,
        configFor(provider),
        source,
        appSignal(0, controller.signal),
        skillGuidanceFor(store, 'reading', 900),
        {
          glossary: glossaryForPaper(id, paper, 12), contextTail: isSelection ? '' : pageContextBefore(id, page),
          paperTitle: paper.title || '', reflow: true, autoRetry: input?.autoRetry !== false,
        }
      );
      if (quitting) return null;
      controller.signal.throwIfAborted();
      store.papers.saveTranslation(id, page, key, text);
      usageStats?.translated(id);
      if (!isSelection) store.papers.qaIndex.upsertPage(id, page, source, text);
      return text;
    } catch (error) {
      if (controller.signal.aborted || quitting) return null;
      if (error?.name === 'TimeoutError') throw new Error('翻译超时，可以重试。');
      throw error;
    } finally {
      if (translations.get(request) === entry) translations.delete(request);
    }
  });
  handle('papers:translate-full', workspace, async input => {
    const id = clean(input?.id, 80);
    const request = clean(input?.request, 80) || randomUUID();
    const skipReferences = input?.skipReferences !== false;
    const force = input?.force === true;
    const maxPages = Number.isInteger(input?.pageLimit) && input.pageLimit > 0 ? input.pageLimit : 0;
    const paper = store.papers.get(id);
    if (!paper) throw new Error('论文不存在。');
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请在设置中选择并配置可用的默认 Agent，再开始全文翻译入库。');
    if ([...translations.values()].some(item => item.paperId === id)) {
      throw new Error('这篇论文已有翻译任务在运行，请稍后再试。');
    }
    const controller = new AbortController();
    const entry = { controller, paperId: id };
    translations.set(request, entry);
    const totalPages = Number(paper.page_count) || store.papers.translationsAll(id).pageCount || 0;
    const targetTotal = maxPages > 0 ? Math.min(totalPages, maxPages) : totalPages;
    let done = 0;
    let cached = 0;
    let skipped = 0;
    const failedPages = [];
    const readingSkill = skillGuidanceFor(store, 'reading', 900);
    const fullGlossary = glossaryForPaper(id, paper, 14);
    let rollingPageContext = '';
    const emitProgress = (page, status, message = '') => {
      sendToMain('papers:full-translation-progress', {
        paperId: id,
        request,
        done,
        total: targetTotal,
        page,
        cached,
        skipped,
        failed: failedPages.length,
        status,
        message,
      });
    };
    try {
      emitProgress(0, 'running', `准备解析并翻译全文（共 ${targetTotal} 页）`);
      for (let page = 1; page <= targetTotal; page++) {
        if (quitting || controller.signal.aborted) break;
        const source = (store.papers.page(id, page)?.text || '').trim();
        if (!source) {
          skipped += 1;
          done += 1;
          emitProgress(page, 'running', `第 ${page} 页无可用文本，已跳过`);
          continue;
        }
        if (skipReferences && isLikelyReferencePageText(source)) {
          skipped += 1;
          done += 1;
          store.papers.qaIndex.upsertPage(id, page, source, '');
          emitProgress(page, 'running', `第 ${page} 页为参考文献页，已跳过翻译并保留原文索引`);
          continue;
        }
        const key = createHash('sha256').update('zh-CN\0').update(source).digest('hex');
        const existing = !force ? store.papers.translation(id, page, key) : null;
        if (existing) {
          store.papers.qaIndex.upsertPage(id, page, source, existing);
          rollingPageContext = buildContextTail(existing);
          cached += 1;
          done += 1;
          emitProgress(page, 'running', `第 ${page} 页命中数据库缓存`);
          continue;
        }
        try {
          const text = await translatePaperText(
            provider,
            configFor(provider),
            source.slice(0, 24000),
            appSignal(0, controller.signal),
            readingSkill,
            { glossary: fullGlossary, contextTail: rollingPageContext, paperTitle: paper.title || '', reflow: true, autoRetry: input?.autoRetry !== false }
          );
          if (quitting || controller.signal.aborted) break;
          store.papers.saveTranslation(id, page, key, text);
          usageStats?.translated(id);
          store.papers.qaIndex.upsertPage(id, page, source, text);
          rollingPageContext = buildContextTail(text);
          done += 1;
          emitProgress(page, 'running', `第 ${page} 页已翻译并写入数据库`);
        } catch (err) {
          if (quitting || controller.signal.aborted) break;
          store.papers.qaIndex.upsertPage(id, page, source, '');
          failedPages.push({ page, error: err?.message || '翻译失败' });
          done += 1;
          emitProgress(page, 'running', `第 ${page} 页翻译失败，已保留原文并继续`);
        }
      }
      const status = store.papers.qaIndex.status(id);
      const stopped = controller.signal.aborted || quitting;
      emitProgress(done, stopped ? 'cancelled' : 'done', stopped ? '已停止全文入库' : `全文入库完成（已索引 ${status.indexedPages}/${status.pageCount} 页）`);
      return { ...status, request, done, total: targetTotal, cached, skipped, failedPages, stopped };
    } finally {
      if (translations.get(request) === entry) translations.delete(request);
    }
  });
  handle('papers:qa-status', workspace, id => store.papers.qaIndex.status(clean(id, 80)));
  handle('papers:ask-qa', workspace, async input => {
    const id = clean(input?.id, 80);
    const question = clean(input?.question, 2000);
    if (!question) throw new Error('请输入要提问的问题。');
    const paper = id ? store.papers.get(id) : null;
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请先在偏好设置中配置可用的默认 Agent。');
    let chunks = id ? store.papers.qaIndex.listByPaper(id) : store.papers.qaIndex.listAll();
    if (id && !chunks.length && paper) {
      const trAll = store.papers.translationsAll(id);
      const blockAll = store.papers.blockTranslations.list(id);
      const maxP = Number(paper.page_count) || trAll.pageCount || 0;
      for (let p = 1; p <= maxP; p++) {
        const src = store.papers.page(id, p)?.text || '';
        const zh = trAll.translations?.[p] || stitchPageBlockTranslations(blockAll?.[p] || {});
        if (src || zh) store.papers.qaIndex.upsertPage(id, p, src, zh);
      }
      chunks = store.papers.qaIndex.listByPaper(id);
    }
    const snippets = retrievePaperQaSnippets({ chunks, query: question, activePaperId: id, maxChunks: 6, maxChars: 5400 });
    const prompt = buildPaperQaPrompt({
      title: paper?.title || '',
      question,
      snippets,
      history: Array.isArray(input?.history) ? input.history : [],
    });
    const answer = await requestAgent(provider, configFor(provider), prompt, appSignal(90000));
    const citedPages = extractCitedPages(answer, snippets.map(s => s.page));
    return {
      answer: String(answer || '').trim(),
      citations: snippets.filter(s => !citedPages.length || citedPages.includes(s.page)).map(s => ({
        paperId: s.paperId,
        title: s.title,
        page: s.page,
        excerpt: (s.translatedText || s.sourceText || '').slice(0, 160),
      })),
    };
  });
  handle('papers:stop-translation', workspace, request => translations.get(clean(request, 80))?.controller.abort());
  handle('papers:import', workspace, async (paths) => {
    let filePaths = [];
    if (Array.isArray(paths) && paths.length > 0) {
      filePaths = [...new Set(paths
        .filter(item => typeof item === 'string' && /\.pdf$/i.test(item.trim()))
        .map(item => item.trim()))].slice(0, 40);
    } else {
      const result = await dialog.showOpenDialog(main, { title: '导入论文 PDF', properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'PDF 文档', extensions: ['pdf'] }] });
      if (result.canceled) return { added: 0, duplicates: 0, errors: [] };
      filePaths = result.filePaths;
    }
    const report = { added: 0, duplicates: 0, errors: [] };
    if (!filePaths.length) return report;
    for (const file of filePaths) {
      if (quitting) return report;
      try {
        const paper = await importPaper(store.papers, paperDirectory, file);
        if (paper.duplicate) report.duplicates++;
        else report.added++;
      } catch (error) {
        const reason = error.code ? '无法读取或保存 PDF。' : error.message;
        report.errors.push(basename(file) + ' · ' + reason);
      }
    }
    if (!quitting) {
      sendToMain('papers:changed');
      paperQueue.run();
    }
    return report;
  });
  handle('papers:page', workspace, (id, page) => {
    if (!Number.isSafeInteger(page) || page < 1) throw new Error('页码无效。');
    return store.papers.page(clean(id, 80), page) || null;
  });
  handle('papers:search', workspace, (id, query) => {
    const term = clean(query, 160);
    return term ? store.papers.search(clean(id, 80), term) : [];
  });
  handle('papers:retry', workspace, id => {
    const paper = store.papers.get(clean(id, 80));
    if (paper?.status !== 'failed') return;
    store.papers.finish(paper.id, 'queued');
    sendToMain('papers:changed');
    paperQueue.run();
  });
  handle('papers:open', workspace, async id => {
    const paper = store.papers.get(clean(id, 80));
    if (!paper) throw new Error('这份 PDF 已不可用。');
    if (await shell.openPath(paperPath(paperDirectory, paper.id))) throw new Error('无法打开 PDF，请检查本机 PDF 阅读器。');
  });
  handle('papers:remove', workspace, async id => {
    const safeId = clean(id, 80);
    if (!safeId) throw new Error('论文不存在。');
    for (const [reqId, entry] of translations.entries()) {
      if (entry.paperId === safeId) {
        entry.controller.abort();
        translations.delete(reqId);
      }
    }
    paperQueue?.cancel?.(safeId);
    const removed = store.papers.remove(safeId);
    const removedJobs = store.automation.removeSubject('paper', safeId);
    if (removed && removed.status !== 'linked') {
      await rm(paperPath(paperDirectory, safeId), { force: true }).catch(() => {});
    }
    if (removedJobs > 0) publishAutomation();
    sendToMain('papers:changed');
    return true;
  });
  handle('ideas:rate', workspace, (id, field, rating) => {
    store.rateIdea(clean(id, 80), field, rating);
    publish();
  });
  handle('ideas:pin', workspace, (id, pinned) => {
    store.pinIdea(clean(id, 80), pinned);
    publish();
  });
  handle('ideas:remove', workspace, input => {
    const id = clean(input, 80);
    if (!store.get(id)) return;
    clearTimeout(memoryTimers.get(id));
    memoryTimers.delete(id);
    if (active?.id === id) active.controller.abort();
    for (const task of researchTasks()) if (task.ideaId === id) task.controller.abort();
    store.removeIdea(id);
    publish();
    publishNotes();
    publishResearch(id);
  });
  handle('settings:library-view', workspace, view => {
    if (view !== 'cards' && view !== 'stars') throw new Error('未知 Idea 库视图。');
    store.set('libraryView', view);
  });
  handle('settings:sidebar-width', workspace, width => {
    store.set('sidebarWidth', normalizeSidebarWidth(width));
  });
  handle('ideas:create', workspace, (input, openDiscussion = true) => {
    const saved = createIdea(input);
    publish(openDiscussion === false ? undefined : saved.id);
    void processQueue();
    scheduleResearch(saved, ['initial', 'synthesis']);
    return saved.id;
  });
  handle('capture:clipboard', workspace, () => clipboard.readText().slice(0, 16000));
  handle('capture:dictate', workspace, async id => {
    if (dictation) throw new Error('已有一处正在听写。');
    const controller = new AbortController();
    dictation = { id: clean(id, 80), controller };
    try { return await dictate(controller.signal); }
    finally { dictation = null; }
  });
  handle('capture:stop-dictation', workspace, id => {
    if (dictation?.id === clean(id, 80)) dictation.controller.abort();
  });
  handle('capture:take', workspace, () => {
    const requested = captureRequested;
    captureRequested = false;
    return requested;
  });
  handle('ideas:ask', workspace, (id, response, selectedProvider) => {
    const idea = store.get(clean(id, 80));
    if (!idea || ['queued', 'running'].includes(idea.status)) return;
    if (selectedProvider && (response || !agentAvailable(selectedProvider))) throw new Error('请选择一个可用的 Agent 重试。');
    const provider = selectedProvider || store.setting('provider');
    const discussion = idea.discussion;
    const previous = discussion.at(-1);
    const artifact = studioReference(response?.artifact);
    const paperTitle = clean(response?.paper?.title, 500);
    const paper = paperTitle && Number.isSafeInteger(response?.paper?.page) && response.paper.page > 0
      ? { title: paperTitle, page: response.paper.page, excerpt: clean(response.paper.excerpt, 8000),
        ...(response.paper.translation ? { translation: clean(response.paper.translation, 8000) } : {}) } : null;
    const paused = response?.pause === true;
    const recordOnly = paused || response?.recordOnly === true;
    if (response && previous?.question && !previous.answer) {
      const indexes = Array.isArray(response.options) ? new Set(response.options) : new Set();
      const options = (Array.isArray(previous.options) ? previous.options : []).filter((_, index) => indexes.has(index));
      const note = clean(response.note, 1500);
      const skipped = response.skip === true || (paused && !options.length && !note && !paper && !artifact);
      if (!options.length && !note && !skipped && !paper && !artifact) throw new Error('请选择、补一句、带入材料，或者跳过。');
      previous.answer = {
        options,
        note,
        skipped,
        ...(paused ? { paused: true } : {}),
        ...(paper && !skipped ? { paper } : {}),
        ...(artifact && !skipped ? { artifact } : {}),
      };
    } else if (previous?.question && !previous.answer) {
      return;
    } else if (response) {
      const message = clean(response.note, 8000);
      if (!message && !paper && !artifact) throw new Error('请先写下一点线索。');
      discussion.push({ message, ...(paper ? { paper } : {}), ...(artifact ? { artifact } : {}) });
    } else if (!provider) {
      throw new Error('请先在设置里选择 AI 后端。');
    }
    const nextProvider = recordOnly ? '' : provider;
    store.update(idea.id, nextProvider ? 'queued' : 'idle', nextProvider, null, discussion);
    if (response && response.skip !== true) rememberExplicitRequest(store, idea.id, response.note);
    publish();
    if (nextProvider) void processQueue().catch(err => logRuntimeError('processQueue', err));
    if (response && response.skip !== true && (!paused || response.note || response.options?.length)) {
      const current = store.get(idea.id);
      scheduleResearch(current, ['synthesis', 'initial'], recordDiscussionReply(store, current));
      scheduleMemorySummary(idea.id);
    }
  });
  handle('ideas:cancel', workspace, id => {
    const ideaId = clean(id, 80);
    if (active?.id === ideaId) active.controller.abort();
    else {
      const idea = store.get(ideaId);
      if (idea?.status === 'queued') {
        store.update(idea.id, 'idle', idea.provider);
        publish();
      }
    }
  });
  handle('notifications:test', workspace, () => {
    if (!Notification.isSupported()) throw new Error('当前系统不支持桌面通知。');
    const notification = new Notification({
      title: 'Sparkseed · 通知已开启',
      body: '重要研究结果或需要处理的票据会在这里提醒你。',
      icon: brandIcon,
    });
    notification.on('click', showMain);
    notification.show();
    return true;
  });
  const buildSettingsSnapshot = () => ({
    provider: store.setting('provider') || '',
    automaticResearch: store.setting('automaticResearch') !== false,
    researchNotifications: store.setting('researchNotifications') !== false,
    dataFolder: app.getPath('userData'),
    appVersion: app.getVersion(),
    updateSource: customUpdateSource(store.setting('updateSource')) || DEFAULT_UPDATE_SOURCE,
    defaultUpdateSource: DEFAULT_UPDATE_SOURCE,
    autoCheckUpdates: store.setting('autoCheckUpdates') !== false,
    updateState: updateSnapshot(),
    sidebarWidth: normalizeSidebarWidth(store.setting('sidebarWidth')),
    libraryView: store.setting('libraryView') === 'stars' ? 'stars' : 'cards',
    shortcut: shortcuts[registered] || '',
    voiceShortcut: voiceShortcutRegistered ? 'Ctrl+Shift+Alt+Space' : '',
    shortcutChoice: store.setting('shortcut') || defaultShortcut,
    shortcuts,
    entries: [
      ...Object.entries(providers).map(([id, label]) => {
        const isApi = isApiProvider(id);
        const config = isApi ? store.setting(id) : undefined;
        const defaults = apiPresetDefaults(id);
        const meta = apiPresetMeta(id);
        return {
          id, label, ready: agentAvailable(id), installed: !isApi && Boolean(findCli(id)),
          base: config?.base || defaults.base, model: config?.model || defaults.model || store.setting('cli:model:' + id) || '',
          hasKey: Boolean(config?.secret),
          protocol: config?.protocol || meta?.protocol || 'openai',
          preset: isApi && !meta?.campus && id !== 'custom' && id !== 'custom-anthropic',
          campus: Boolean(meta?.campus),
          hint: meta?.hint || '',
          placeholderBase: meta?.placeholderBase || '',
          placeholderModel: meta?.placeholderModel || '',
          api: isApi,
          custom: false,
          enabled: !isApi || config?.enabled !== false,
          models: Array.isArray(config?.models) ? config.models : [],
          ...(isTokenShark(id) ? { options: normalizeTokenSharkOptions(config?.options) } : {}),
          test: connectionResults.get(id),
        };
      }),
      ...customApiList().map(item => {
        const config = store.setting(item.id);
        return {
          id: item.id,
          label: item.label,
          ready: Boolean(config?.base && config?.model),
          installed: false,
          base: config?.base || '',
          model: config?.model || '',
          hasKey: Boolean(config?.secret),
          protocol: config?.protocol || item.protocol || 'openai',
          preset: false,
          campus: false,
          hint: '',
          placeholderBase: 'https://api.example.com/v1',
          placeholderModel: '模型 ID',
          api: true,
          custom: true,
          enabled: config?.enabled !== false,
          models: Array.isArray(config?.models) ? config.models : [],
          test: connectionResults.get(item.id),
        };
      }),
    ],
  });
  handle('settings:get', workspace, buildSettingsSnapshot);
  handle('notifications:research', workspace, enabled => store.set('researchNotifications', enabled === true));
  handle('updates:check', workspace, async source => {
    const raw = typeof source === 'string' && source.trim() ? (customUpdateSource(source) || DEFAULT_UPDATE_SOURCE) : (customUpdateSource(store.setting('updateSource')) || DEFAULT_UPDATE_SOURCE);
    const url = updateUrl(raw);
    const result = await checkRelease(url, app.getVersion());
    store.set('updateSource', url === DEFAULT_UPDATE_SOURCE ? '' : url);
    syncUpdateChannel();
    rememberRelease(result);
    return { ...result, source: url };
  });
  handle('updates:clear', workspace, () => {
    store.set('updateSource', '');
    syncUpdateChannel();
    if (updateState.state !== 'downloading') {
      updateState = {
        state: 'idle',
        version: '',
        receivedBytes: 0,
        totalBytes: 0,
        percent: 0,
        filePath: '',
        fileName: '',
        verified: false,
        error: '',
        release: null,
      };
      broadcastUpdateState();
    }
    return DEFAULT_UPDATE_SOURCE;
  });
  handle('updates:auto', workspace, enabled => {
    const next = enabled === true;
    store.set('autoCheckUpdates', next);
    syncUpdateChannel();
    if (next) void updateScheduler?.runNow();
    return next;
  });
  handle('updates:status', workspace, () => updateSnapshot());
  handle('updates:decide', workspace, action => {
    store.set('updatePrefs', applyUpdateDecision(store.setting('updatePrefs'), updateState.release, action));
    broadcastUpdateState();
    return updateSnapshot();
  });
  handle('updates:download', workspace, async () => {
    if (updateDownloadController) throw new Error('正在下载更新安装包，请稍候。');
    let release = updateState.release;
    if (!release?.available) {
      const url = updateUrl(customUpdateSource(store.setting('updateSource')) || DEFAULT_UPDATE_SOURCE);
      release = await checkRelease(url, app.getVersion());
    }
    if (!release?.available) throw new Error('当前已是最新版本，无需下载。');
    if (!release.installer?.url) throw new Error('当前版本暂未提供当前系统的直连安装包，请点击「前往下载」查看。');
    const updatesDir = join(app.getPath('userData'), 'updates');
    if (updateState.state === 'downloaded' && updateState.version === release.latest && updateState.filePath) {
      try {
        const verifiedPath = verifyLocalInstallerPath(updateState.filePath, updatesDir);
        await stat(verifiedPath);
        return { ...updateState };
      } catch { /* re-download if missing */ }
    }
    const controller = new AbortController();
    updateDownloadController = controller;
    updateState = {
      state: 'downloading',
      version: release.latest,
      receivedBytes: 0,
      totalBytes: release.installer.size || 0,
      percent: 0,
      filePath: '',
      fileName: release.installer.name,
      verified: false,
      error: '',
      release,
    };
    broadcastUpdateState();
    try {
      const downloaded = await downloadReleaseInstaller(release.installer, updatesDir, {
        signal: appSignal(0, controller.signal),
        onProgress: ({ receivedBytes, totalBytes, percent }) => {
          updateState = { ...updateState, receivedBytes, totalBytes, percent };
          broadcastUpdateState();
        },
      });
      updateState = {
        ...updateState,
        state: 'downloaded',
        receivedBytes: downloaded.bytes,
        totalBytes: downloaded.bytes,
        percent: 100,
        filePath: downloaded.filePath,
        fileName: downloaded.fileName,
        verified: downloaded.verified,
        error: '',
      };
      broadcastUpdateState();
      return { ...updateState };
    } catch (error) {
      const cancelled = controller.signal.aborted;
      const message = cancelled ? '已取消下载。' : (error?.message || '安装包下载失败。');
      updateState = {
        ...updateState,
        state: cancelled ? 'available' : 'error',
        error: cancelled ? '' : message,
        receivedBytes: 0,
        percent: 0,
        filePath: '',
      };
      broadcastUpdateState();
      if (!cancelled) throw new Error(message);
      return { ...updateState };
    } finally {
      updateDownloadController = null;
    }
  });
  handle('updates:cancel', workspace, () => {
    if (!updateDownloadController) return false;
    updateDownloadController.abort();
    return true;
  });
  handle('updates:install', workspace, async () => {
    if (updateState.state !== 'downloaded' || !updateState.filePath) {
      throw new Error('请先下载新版本安装包。');
    }
    if (updateState.verified !== true) {
      throw new Error('安装包尚未通过 SHA-256 完整性校验，已阻止自动安装。');
    }
    const updatesDir = join(app.getPath('userData'), 'updates');
    const installerPath = verifyLocalInstallerPath(updateState.filePath, updatesDir);
    await stat(installerPath).catch(() => { throw new Error('已下载的安装包不存在，请重新下载。'); });
    try {
      await verifyInstallerHash(installerPath, updateState.release?.installer?.sha256);
    } catch (error) {
      updateState = { ...updateState, state: 'error', filePath: '', verified: false, receivedBytes: 0, percent: 0, error: error.message };
      broadcastUpdateState();
      throw error;
    }
    if (process.platform === 'win32') {
      const child = spawn(installerPath, [], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref();
      setTimeout(() => app.quit(), 450);
      return { launched: true, restarting: true };
    }
    const openError = await shell.openPath(installerPath);
    if (openError) throw new Error('无法打开安装包：' + openError);
    return { launched: true, restarting: false };
  });
  let lanSyncNotified = '';
  let lanSyncedAt = store.setting('lanSync')?.history?.[0]?.at || '';
  const lanSyncOptions = {
    appVersion: app.getVersion(),
    loadState: () => store.setting('lanSync'),
    saveState: value => store.set('lanSync', value),
    onChange: status => {
      sendToMain('lan-sync:changed', status);
      const syncedAt = status.history?.[0]?.at || '';
      if (syncedAt && syncedAt !== lanSyncedAt) { lanSyncedAt = syncedAt; usageStats?.track('lanSyncs'); }
      const request = status.pending?.[0];
      if (request && request.id !== lanSyncNotified) {
        lanSyncNotified = request.id;
        if (main && !main.isDestroyed() && !main.isFocused() && Notification.isSupported()) {
          const notification = new Notification({ title: 'Sparkseed · 有设备请求连接', body: `${request.name} 想与这台电脑同步，请打开 Sparkseed 确认。` });
          notification.on('click', showMain);
          notification.show();
        }
      }
    },
    getExportSnapshot: ({ summaryOnly, scopes } = {}) => {
      const ideas = store.list();
      const notes = store.notes?.list ? store.notes.list() : [];
      const papers = store.papers?.list ? store.papers.list() : [];
      if (summaryOnly) {
        return { counts: { ideas: ideas.length, notes: notes.length, papers: papers.length } };
      }
      const paperTranslations = {};
      const paperBlockTranslations = {};
      const paperAnnotations = {};
      const paperNotes = {};
      for (const p of scopes && !scopes.includes('papers') ? [] : papers.slice(0, 80)) {
        try {
          const tr = store.papers.translationsAll?.(p.id);
          if (tr?.translations && Object.keys(tr.translations).length) {
            paperTranslations[p.id] = tr.translations;
          }
          const blocks = store.papers.blockTranslations?.list?.(p.id);
          if (blocks && Object.keys(blocks).length) {
            paperBlockTranslations[p.id] = blocks;
          }
          const ann = store.papers.annotations?.list?.(p.id);
          if (Array.isArray(ann) && ann.length) {
            paperAnnotations[p.id] = ann;
          }
          const pn = store.papers.notes?.get?.(p.id);
          if (pn?.text || pn?.html) {
            paperNotes[p.id] = pn;
          }
        } catch { /* skip */ }
      }
      return {
        counts: { ideas: ideas.length, notes: notes.length, papers: papers.length },
        ideas: ideas.slice(0, 300),
        notes: notes.slice(0, 300),
        papers: papers.slice(0, 200),
        paperTranslations,
        paperBlockTranslations,
        paperAnnotations,
        paperNotes,
      };
    },
    applyImportSnapshot: incoming => {
      let mergedIdeas = 0;
      let mergedNotes = 0;
      let mergedPapers = 0;
      let mergedTranslations = 0;
      const existingIdeas = store.list();
      const existingIdeaIds = new Set(existingIdeas.map(i => i.id));
      const existingIdeaBodies = new Set(existingIdeas.map(i => String(i.body || '').trim()));
      for (const item of Array.isArray(incoming?.ideas) ? incoming.ideas.slice(0, 300) : []) {
        const body = String(item?.body || '').trim();
        if (!body || existingIdeaIds.has(item?.id) || existingIdeaBodies.has(body)) continue;
        try {
          store.add({
            body: body.slice(0, 8000),
            excerpt: String(item?.excerpt || '').slice(0, 8000),
            paper: String(item?.paper || '').slice(0, 300),
            page: String(item?.page || '').slice(0, 40),
          });
          existingIdeaBodies.add(body);
          mergedIdeas += 1;
        } catch { /* skip invalid */ }
      }
      if (store.notes?.list && store.notes?.create) {
        const existingNotes = store.notes.list();
        const noteKeys = new Set(existingNotes.map(n => `${String(n.title || '').trim()}\0${String(n.content || '').slice(0, 120)}`));
        for (const n of Array.isArray(incoming?.notes) ? incoming.notes.slice(0, 300) : []) {
          const title = String(n?.title || '').trim();
          const content = String(n?.content || '');
          const key = `${title}\0${content.slice(0, 120)}`;
          if ((!title && !content.trim()) || noteKeys.has(key)) continue;
          try {
            store.notes.create({ title: title || '移动端同步笔记', content, format: n?.format || 'md' });
            noteKeys.add(key);
            mergedNotes += 1;
          } catch { /* skip */ }
        }
      }
      const paperIdMap = new Map();
      if (store.papers?.list && store.papers?.saveLinked) {
        const existingPapers = store.papers.list();
        const byTitle = new Map(existingPapers.map(p => [String(p.title || '').trim().toLowerCase(), p.id]));
        for (const p of Array.isArray(incoming?.papers) ? incoming.papers.slice(0, 200) : []) {
          const title = String(p?.title || '').trim();
          if (!title) continue;
          const key = title.toLowerCase();
          if (byTitle.has(key)) {
            if (p.id) paperIdMap.set(p.id, byTitle.get(key));
            continue;
          }
          try {
            const saved = store.papers.saveLinked({
              title,
              author: String(p?.author || ''),
              year: p?.year || null,
              venue: String(p?.venue || ''),
              doi: String(p?.doi || ''),
              arxivId: String(p?.arxiv_id || ''),
              abstract: String(p?.abstract || ''),
              sourceUrl: String(p?.source_url || ''),
              pdfUrl: String(p?.pdf_url || ''),
            });
            const localId = saved?.id || saved;
            if (localId) {
              byTitle.set(key, localId);
              if (p.id) paperIdMap.set(p.id, localId);
            }
            mergedPapers += 1;
          } catch { /* skip */ }
        }
      }
      // Merge translated pages & block translations + QA index so desktop never re-translates mobile/pad work
      const incomingTr = incoming?.paperTranslations && typeof incoming.paperTranslations === 'object' ? incoming.paperTranslations : {};
      for (const [remotePid, pageMap] of Object.entries(incomingTr)) {
        const localPid = paperIdMap.get(remotePid) || (store.papers?.get?.(remotePid) ? remotePid : '');
        if (!localPid || !pageMap || typeof pageMap !== 'object') continue;
        for (const [pageStr, trText] of Object.entries(pageMap)) {
          const pageNum = Number(pageStr);
          const text = String(trText || '').trim();
          if (!Number.isInteger(pageNum) || pageNum < 1 || !text) continue;
          try {
            const src = store.papers.page?.(localPid, pageNum)?.text || '';
            const hash = createHash('sha256').update('zh-CN\0').update(src || text).digest('hex');
            if (!store.papers.translation?.(localPid, pageNum, hash)) {
              store.papers.saveTranslation?.(localPid, pageNum, hash, text);
              store.papers.qaIndex?.upsertPage?.(localPid, pageNum, src, text);
              mergedTranslations += 1;
            }
          } catch { /* skip */ }
        }
      }
      const incomingBlocks = incoming?.paperBlockTranslations && typeof incoming.paperBlockTranslations === 'object' ? incoming.paperBlockTranslations : {};
      for (const [remotePid, pagesObj] of Object.entries(incomingBlocks)) {
        const localPid = paperIdMap.get(remotePid) || (store.papers?.get?.(remotePid) ? remotePid : '');
        if (!localPid || !pagesObj || typeof pagesObj !== 'object') continue;
        for (const [pageStr, blkMap] of Object.entries(pagesObj)) {
          const pageNum = Number(pageStr);
          if (!Number.isInteger(pageNum) || pageNum < 1 || !blkMap || typeof blkMap !== 'object') continue;
          for (const [blockId, rec] of Object.entries(blkMap)) {
            const text = String(rec?.text || '').trim();
            if (!text) continue;
            try {
              const existing = store.papers.blockTranslations?.get?.(localPid, pageNum, blockId);
              if (!existing?.text) {
                store.papers.blockTranslations?.save?.(localPid, pageNum, blockId, rec?.source_hash || rec?.sourceHash || 'synced', text);
                mergedTranslations += 1;
              }
            } catch { /* skip */ }
          }
        }
      }
      let mergedAnnotations = 0;
      const localPaper = remotePid => paperIdMap.get(remotePid) || (store.papers?.get?.(remotePid) ? remotePid : '');
      const incomingAnn = incoming?.paperAnnotations && typeof incoming.paperAnnotations === 'object' ? incoming.paperAnnotations : {};
      for (const [remotePid, list] of Object.entries(incomingAnn)) {
        const localPid = localPaper(remotePid);
        if (!localPid || !Array.isArray(list) || !store.papers?.annotations) continue;
        const seen = new Set(store.papers.annotations.list(localPid).map(annotationKey));
        for (const a of list.slice(0, 500)) {
          const key = annotationKey(a);
          if (!a || seen.has(key)) continue;
          try {
            store.papers.annotations.save({ ...a, id: undefined, paperId: localPid });
            seen.add(key);
            mergedAnnotations += 1;
            sendToMain('annotations:changed', localPid);
          } catch { /* skip invalid */ }
        }
      }
      const incomingPNotes = incoming?.paperNotes && typeof incoming.paperNotes === 'object' ? incoming.paperNotes : {};
      for (const [remotePid, pn] of Object.entries(incomingPNotes)) {
        const localPid = localPaper(remotePid);
        if (!localPid || !(pn?.text || pn?.html) || !store.papers?.notes) continue;
        try {
          const current = store.papers.notes.get(localPid);
          if (current?.text || current?.html) continue;
          store.papers.notes.save(localPid, { text: String(pn.text || ''), html: String(pn.html || '') });
          sendToMain('paper-notes:changed', localPid);
          mergedAnnotations += 1;
        } catch { /* skip invalid */ }
      }
      if (mergedIdeas > 0) sendToMain('ideas:changed');
      if (mergedNotes > 0) sendToMain('notes:changed');
      if (mergedPapers > 0 || mergedTranslations > 0 || mergedAnnotations > 0) sendToMain('papers:changed');
      return { ideas: mergedIdeas, notes: mergedNotes, papers: mergedPapers, translations: mergedTranslations, annotations: mergedAnnotations };
    },
  };
  const lanSync = createLanSyncServer(lanSyncOptions);
  app.once('before-quit', () => { void lanSync.stop().catch(() => {}); });

  const sealedSetting = (name, secretKeys) => {
    let cache = { plain: '', sealed: '' };
    return {
      loadState: () => {
        const saved = store.setting(name);
        if (!saved || typeof saved !== 'object') return {};
        const { secret, ...rest } = saved;
        const plain = unseal(secret);
        if (!plain) return rest;
        cache = { plain, sealed: secret };
        try { return { ...rest, ...JSON.parse(plain) }; } catch { return rest; }
      },
      saveState: value => {
        const rest = { ...value };
        const secrets = {};
        for (const key of secretKeys) { if (rest[key]) secrets[key] = rest[key]; delete rest[key]; }
        const plain = Object.keys(secrets).length ? JSON.stringify(secrets) : '';
        if (plain !== cache.plain) cache = { plain, sealed: plain ? seal(plain) : '' };
        store.set(name, { ...rest, secret: cache.sealed });
      },
    };
  };
  const account = createAccountClient({
    deviceName: lanSync.status().deviceName,
    kind: 'desktop',
    ...sealedSetting('account', ['token']),
    onChange: status => sendToMain('account:changed', status),
  });
  handle('account:call', workspace, async (action, payload) => {
    try { return { ok: true, value: await account.call(String(action || ''), payload) }; }
    catch (error) { return { ok: false, error: error?.message || '账户操作没有完成，请稍后重试。', code: error?.code || '' }; }
  });
  const stats = createUsageStats({
    account,
    loadState: () => store.setting('usageStats'),
    saveState: value => store.set('usageStats', value),
    platform: { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform] || 'web',
    version: app.getVersion(),
    live: app.isPackaged,
  });
  stats.subscribe(next => sendToMain('usage-stats:changed', next));
  usageStats = stats;
  handle('usage-stats:call', workspace, async (action, payload) => {
    try { return { ok: true, value: await stats.call(String(action || ''), payload) }; }
    catch (error) { return { ok: false, error: error?.message || '设置没有保存，请稍后重试。' }; }
  });
  stats.track('launches');
  stats.start();
  void account.status().catch(() => {});
  const cloudRelay = createCloudRelay({
    account,
    ...sealedSetting('cloudSync', ['priv']),
    exportSnapshot: scopes => lanSyncOptions.getExportSnapshot({ summaryOnly: false, scopes }),
    importSnapshot: incoming => lanSyncOptions.applyImportSnapshot(incoming),
    onChange: status => sendToMain('cloud-sync:changed', status),
  });
  handle('cloud-sync:call', workspace, async (action, payload) => {
    try { return { ok: true, value: await cloudRelay.call(String(action || ''), payload) }; }
    catch (error) { return { ok: false, error: error?.message || '云端互联没有完成，请稍后重试。', code: error?.code || '' }; }
  });
  cloudRelay.startAuto();
  app.on('browser-window-focus', () => cloudRelay.nudge());
  app.once('before-quit', () => { usageStats = null; void stats.dispose(); cloudRelay.dispose(); account.dispose(); });

  handle('lan-sync:status', workspace, () => lanSync.status());
  handle('lan-sync:start', workspace, async () => lanSync.start());
  handle('lan-sync:stop', workspace, async () => lanSync.stop());
  handle('lan-sync:rotate-pin', workspace, async () => lanSync.rotatePin());
  handle('lan-sync:configure', workspace, async patch => lanSync.configure(patch && typeof patch === 'object' ? patch : {}));
  handle('lan-sync:respond', workspace, (id, approve) => lanSync.respond(String(id || ''), approve === true));
  if (lanSync.status().autoStart) void lanSync.start().catch(() => {});
  handle('settings:open-data-folder', workspace, async () => {
    const failure = await shell.openPath(app.getPath('userData'));
    if (failure) throw new Error('无法打开本地数据文件夹。');
  });
  handle('appearance:get', workspace, appearance);
  handle('research:get', workspace, () => readResearchProfile(store));
  handle('research:save', workspace, change => saveResearchSection(store, change));
  handle('research:entries', workspace, () => store.work.memories());
  handle('research:learned', workspace, () => learnedResearch(store));
  handle('research:approve-observation', workspace, (rawIdeaId, rawText) => {
    const ideaId = clean(rawIdeaId, 80);
    const text = clean(rawText, 400);
    const item = learnedResearch(store).find(row => row.ideaId === ideaId && row.text === text);
    if (!item || !store.get(ideaId)) throw new Error('这条建议已更新，请重新打开。');
    const id = 'observation-' + createHash('sha256').update(ideaId + text).digest('hex').slice(0, 40);
    store.work.addMemory({ id, idea_id: ideaId }, { text: item.text, reason: '用户确认研究画像；依据：' + item.evidence });
    publishResearch(ideaId);
  });
  handle('research:entry', workspace, (id, action, value) => {
    if (action === 'add') {
      const text = clean(value, 1000);
      if (!text) throw new Error('请输入要保留的记忆。');
      store.work.addManualMemory(text);
    } else if (action === 'edit') {
      store.work.editMemory(clean(id, 80), clean(value, 1001));
    } else if (['active', 'withdrawn'].includes(action)) {
      store.work.setMemoryStatus(clean(id, 80), action);
    }
    publishResearch('');
    return store.work.memories();
  });
  handle('ideas:relations', workspace, () => store.work.relations());
  handle('memory:summaries', workspace, () => store.work.suggestions());
  handle('memory:summarize', workspace, ideaId => summarizeMemory(clean(ideaId, 80)));
  handle('memory:decide', workspace, (id, action) => {
    const row = store.work.suggestion(clean(id, 80));
    if (!row) throw new Error('记忆建议不存在。');
    if (action === 'ignore') {
      const updated = store.work.decideSuggestion(row.id, 'ignored');
      publishMemory();
      return updated;
    }
    if (action !== 'accept') throw new Error('未知的记忆操作。');
    const updated = store.work.decideSuggestion(row.id, 'accepted');
    const withdrawn = store.work.memories().find(entry => entry.text === row.text && entry.status === 'withdrawn');
    if (withdrawn) {
      store.work.setMemoryStatus(withdrawn.id, 'active');
      store.work.reinforceMemory(withdrawn.id, 0.2);
    } else {
      store.work.addMemory({ id: 'accepted-' + row.id, idea_id: row.idea_id }, {
        text: row.text, reason: '用户采纳 Agent 总结' + (row.evidence ? '；依据：' + row.evidence : ''),
      });
    }
    appendMemoryProfile(store, [row.text], { ideaId: row.idea_id });
    publishMemory();
    publishResearch(row.idea_id);
    return updated;
  });
  handle('memory:auto', workspace, value => {
    if (value === undefined) return store.setting('autoMemory') !== false;
    store.set('autoMemory', value === true);
    publishMemory();
    return store.setting('autoMemory') !== false;
  });
  handle('memory:pin', workspace, (id, pinned) => {
    store.work.pinMemory(clean(id, 80), pinned === true);
    publishMemory();
    return store.work.memories();
  });
  handle('memory:consolidate-preview', workspace, async () => {
    const provider = store.setting('provider');
    if (!provider || !agentAvailable(provider)) throw new Error('请先在偏好设置中接入可用的 Agent。');
    const memories = store.work.memories().filter(row => row.status === 'active');
    if (memories.length < 3) throw new Error('至少需要三条已启用记忆才能整理。');
    const output = await requestResearchJson(provider, configFor(provider), consolidateInstructions(), {
      memories: memories.map(({ id, text, kind, strength, hits }) => ({ id, text, kind, strength, hits })),
    }, AbortSignal.timeout(40000));
    const groups = normalizeConsolidation(output, memories);
    if (!groups.length) throw new Error('没有找到可以合并的记忆。');
    return { groups, before: memories.length,
      after: memories.length - groups.reduce((total, group) => total + group.ids.length, 0) + groups.length };
  });
  handle('memory:consolidate-apply', workspace, groups => {
    const active = store.work.memories().filter(row => row.status === 'active');
    const normalized = normalizeConsolidation({ groups }, active);
    if (!normalized.length) throw new Error('整理结果已失效，请重新生成。');
    const profile = readResearchProfile(store);
    const previousTexts = active.map(row => row.text);
    const manual = profile.memory.text.split(/\n\s*\n/).map(part => part.trim()).filter(part =>
      part && !previousTexts.some(text => part.includes(text) || text.includes(part)));
    store.work.consolidateMemory(normalized);
    const memories = store.work.memories().filter(row => row.status === 'active')
      .sort((first, second) => (second.strength || 1) - (first.strength || 1) || (second.hits || 1) - (first.hits || 1));
    const parts = [...manual];
    for (const row of memories.slice(0, 12)) {
      if (parts.some(part => part.includes(row.text))) continue;
      const next = parts.concat('· ' + row.text).join('\n\n');
      if (next.length > researchLimits.memory) break;
      parts.push('· ' + row.text);
    }
    const text = parts.join('\n\n');
    if (text && text !== profile.memory.text) {
      saveResearchSection(store, { section: 'memory', text, revision: profile.memory.revision });
    }
    publishMemory();
    publishResearch('');
    return store.work.memories();
  });
  const automationState = () => ({
    mode: automationMode(),
    autoPlain: store.setting('autoPlain') !== false,
    autoQuiz: store.setting('autoQuiz') === true,
    attention: store.automation.attention(),
    jobs: store.automation.list().map(job => ({ ...job, workStage: automationWorkStage(job),
      attention: attentionOf(job, 'automation'), canRetry: ['waiting', 'failed'].includes(job.status) })),
  });
  handle('automation:get', workspace, automationState);
  const applyAutomationPatch = input => {
    const before = currentWorkPolicy();
    if (['off', 'record', 'act'].includes(input?.mode)) store.set('automationMode', input.mode);
    if (input?.autoPlain !== undefined) store.set('autoPlain', input.autoPlain === true);
    if (input?.autoQuiz !== undefined) store.set('autoQuiz', input.autoQuiz === true);
    if (automationMode() !== 'act') store.automation.downgradeAct();
    else schedulePaperAutomation();
    applyWorkPolicyChange(before, currentWorkPolicy());
    publishAutomation();
    return automationState();
  };
  handle('automation:save', workspace, applyAutomationPatch);
  handle('automation:scan', workspace, () => {
    schedulePaperAutomation({ manual: true });
    return automationState();
  });
  handle('automation:approve', workspace, id => {
    const job = store.automation.approve(clean(id, 80));
    publishAutomation();
    void processAutomation().catch(err => logRuntimeError('processAutomation', err));
    return job;
  });
  handle('automation:retry', workspace, id => {
    const job = store.automation.retry(clean(id, 80));
    publishAutomation();
    void processAutomation().catch(err => logRuntimeError('processAutomation', err));
    return job;
  });
  handle('automation:dismiss', workspace, id => {
    const job = store.automation.dismiss(clean(id, 80));
    publishAutomation();
    return job;
  });
  handle('ideas:memo', workspace, async id => {
    const idea = store.get(clean(id, 80));
    if (!idea) throw new Error('找不到要导出的 Idea。');
    const picked = await dialog.showOpenDialog(main, { title: '选择备忘录导出位置', properties: ['openDirectory', 'createDirectory'] });
    if (picked.canceled) return null;
    return exportMemo(picked.filePaths[0], idea, store.work.list(idea.id));
  });
  handle('work:list', workspace, id => store.work.public(clean(id, 80)));
  handle('work:dashboard', workspace, () => store.work.dashboard());
  handle('work:health', workspace, () => ({
    effects: workEffects?.health() || store.work.effects.health(),
    receipts: store.work.receipts.list(20),
  }));
  handle('work:remove', workspace, id => {
    const safeId = clean(id, 80);
    if (activeResearch.has(safeId)) activeResearch.get(safeId).controller.abort();
    for (const [key, controller] of combinationRequests) {
      if (key.startsWith(safeId + ':')) controller.abort();
    }
    const job = store.work.remove(safeId);
    if (!job) return;
    publishResearch(job.idea_id);
    if (job.kind === 'synthesis') publish();
  });
  handle('work:auto', workspace, enabled => {
    const before = currentWorkPolicy();
    store.set('automaticResearch', enabled === true);
    applyWorkPolicyChange(before, currentWorkPolicy());
  });
  handle('work:start', workspace, (id, kind, question, parentId) => {
    const idea = store.get(clean(id, 80));
    const provider = store.setting('provider');
    if (!idea || !provider) throw new Error('请先选择默认 Agent，再开始研究。');
    if (!agentAvailable(provider)) throw new Error('默认 Agent 当前不可用，请重新选择或检查安装与登录。');
    if (!['initial', 'deep', 'synthesis'].includes(kind)) throw new Error('未知研究任务。');
    const focus = kind === 'deep' ? clean(question, 300) : '';
    if (kind === 'deep' && !focus) throw new Error('请选择或写下要查证的问题。');
    const parent = kind === 'deep' && parentId ? store.work.get(clean(parentId, 80)) : null;
    if (parentId && (!parent || parent.idea_id !== idea.id || parent.kind !== 'initial' || !['waiting', 'ready'].includes(parent.status) || !parent.progress.result)) {
      throw new Error('原文献初查已不可用，请从当前结果重新确认。');
    }
    const job = enqueueResearch(store, idea, provider, kind, focus, true, currentWorkPolicy());
    if (parent) store.work.update(parent.id, parent.status === 'waiting' ? 'ready' : parent.status, confirmResearchQuestion(parent.progress, focus), parent.error || null);
    publishResearch(idea.id);
    void processResearch();
    return job.id;
  });
  handle('work:state', workspace, (id, action, selectedProvider) => {
    const job = store.work.get(clean(id, 80));
    if (!job) throw new Error('找不到这项研究任务。');
    const task = activeResearch.get(job.id);
    if (action === 'pause' && job.status === 'running' && task) {
      task.controller.abort();
    } else if (action === 'pause' && job.status === 'queued') {
      store.work.update(job.id, 'paused', job.progress);
    } else if (action === 'resume' && ['paused', 'failed'].includes(job.status)) {
      const provider = selectedProvider || job.provider;
      if (!agentAvailable(provider)) throw new Error('这个 Agent 尚未配置或安装，请选择另一个。');
      store.work.retry(job.id, provider);
      void processResearch();
    }
    publishResearch(job.idea_id);
  });
  handle('work:relation', workspace, (id, rawCandidate, action) => {
    const candidate = clean(rawCandidate, 80);
    const job = store.work.get(clean(id, 80));
    const row = job?.progress.result?.connections?.find(item => item.id === candidate);
    if (!row || !store.get(candidate) || !['confirmed', 'ignored'].includes(action)) throw new Error('找不到可处理的 Idea 关系。');
    store.work.decideRelation(job.idea_id, candidate, row.kind || '互补', row.reason, action);
    publishResearch(job.idea_id);
    publishResearch(candidate);
  });
  handle('work:combine', workspace, (id, rawCandidate, body) => {
    const candidate = clean(rawCandidate, 80);
    const job = store.work.get(clean(id, 80));
    const other = job?.progress.result?.connections?.find(row => row.id === candidate);
    const draft = clean(body, 2400);
    if (!other || !['互补', '可迁移方法'].includes(other.kind || '互补') || !draft || !store.get(candidate)) {
      throw new Error('组合草稿或来源不可用。');
    }
    const created = store.combine(job, candidate, draft);
    publish(created);
    return created;
  });
  handle('work:combination-draft', workspace, async (id, rawCandidate) => {
    const candidate = clean(rawCandidate, 80);
    const job = store.work.get(clean(id, 80));
    const relation = job?.progress.result?.connections?.find(row => row.id === candidate);
    const first = job && store.get(job.idea_id);
    const second = store.get(candidate);
    if (!first || !second || !relation || !['互补', '可迁移方法'].includes(relation.kind || '互补')) throw new Error('关联来源不可用。');
    if (relation.draft) return relation.draft;
    const key = job.id + ':' + candidate;
    if (combinationRequests.has(key)) throw new Error('组合草稿正在生成。');
    const provider = store.setting('provider') || job.provider;
    if (!provider || !agentAvailable(provider)) throw new Error('请先在偏好设置中接入可用的 Agent，再生成组合草稿。');
    const controller = new AbortController();
    combinationRequests.set(key, controller);
    try {
      const output = await requestResearchJson(provider, configFor(provider),
        '用户已点击生成组合草稿。根据两个原始想法及讨论，说明各自贡献、组合思路和待查证缺口。只做文献研究构想，不执行实验。返回 {"draft":"可编辑的中文草稿"}，最多 2400 字。',
        { first: { body: first.body, discussion: first.discussion.slice(-8) }, second: { body: second.body, discussion: second.discussion.slice(-8) }, relation: relation.reason }, controller.signal);
      controller.signal.throwIfAborted();
      if (quitting || !store) return '';
      const draft = clean(output?.draft, 2400);
      if (!draft) throw new Error('模型没有返回组合草稿，请重试。');
      const latest = store.work.get(job.id);
      const current = latest?.progress.result?.connections?.find(row => row.id === candidate);
      if (!current || !store.get(first.id) || !store.get(second.id)) throw new Error('来源已变更，请重新打开。');
      current.draft = draft;
      store.work.update(latest.id, latest.status, latest.progress, latest.error);
      publishResearch(job.idea_id);
      return draft;
    } finally { combinationRequests.delete(key); }
  });
  handle('work:memory', workspace, (id, action) => {
    const job = store.work.get(clean(id, 80));
    const proposal = job?.progress.result?.memory;
    if (!proposal || proposal.decision || !['accept', 'reject'].includes(action)) throw new Error('这条记忆建议已处理或不可用。');
    store.work.resolveMemory(job, action, () => {
      if (action !== 'accept') return;
      store.work.addMemory(job, proposal);
    });
    publishResearch(job.idea_id);
  });
  handle('skills:list', workspace, () => listSkills(store));
  handle('skills:find', workspace, async (scope, input) => {
    const provider = store.setting('provider');
    const intent = clean(input, 220) || (scope === 'studio' ? 'presentation' : 'scientific research');
    const controller = new AbortController();
    skillRequests.add(controller);
    try {
      let keywords = intent;
      if (provider) {
        const budget = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const output = await requestResearchJson(provider, configFor(provider),
          '给 GitHub 仓库搜索拟定一组英文关键词，目标是发现可复用 Agent skills。去掉个人项目名，仅返回 {"keywords":"2 到 5 个关键词"}。',
          { scope, intent }, budget).catch(() => null);
        controller.signal.throwIfAborted();
        if (typeof output?.keywords === 'string' && output.keywords.trim()) keywords = output.keywords;
      }
      const query = keywords.replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim().split(/\s+/).slice(0, 7).join(' ');
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(16000)]);
      const search = async term => (await findGitHubSkills(term, signal)).filter(item => item.files.length);
      const matches = await search(query + ' skills');
      const fallback = scope === 'studio' ? 'pptx agent skills' : 'research agent skills';
      return matches.length || query + ' skills' === fallback ? matches : await search(fallback);
    } catch (error) {
      if (error.name === 'TimeoutError') throw new Error('GitHub 技能检索超时，请重试。');
      throw error;
    } finally { skillRequests.delete(controller); }
  });
  handle('skills:save', workspace, change => saveSkill(store, { ...change, origin: clean(change?.origin, 80) }));
  handle('skills:remove', workspace, id => removeSkill(store, clean(id, 80)));
  handle('skills:download', workspace, async value => {
    const controller = new AbortController();
    skillRequests.add(controller);
    try { return await downloadGitHubSkill(value, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])); }
    catch (error) {
      if (error.name === 'TimeoutError') throw new Error('下载 SKILL.md 超时，请重试。');
      throw error;
    } finally { skillRequests.delete(controller); }
  });
  handle('skills:import', workspace, async () => {
    const picked = await dialog.showOpenDialog(main, { title: '导入 SKILL.md', properties: ['openFile'],
      filters: [{ name: 'Markdown 技能', extensions: ['md', 'markdown'] }] });
    if (picked.canceled) return null;
    const file = picked.filePaths[0];
    if ((await stat(file)).size > 64000) throw new Error('技能文件过大。');
    const fallback = /^skill\.md$/i.test(basename(file)) ? basename(dirname(file)) : basename(file).replace(/\.(md|markdown)$/i, '');
    return skillFromMarkdown(await readFile(file, 'utf8'), fallback, 64000);
  });
  handle('skills:draft', workspace, async id => {
    const idea = store.get(clean(id, 80));
    const provider = store.setting('provider');
    if (!idea || !provider) throw new Error('请选择一个已接入的 Agent，并从已保存的讨论发起提炼。');
    const controller = new AbortController();
    skillRequests.add(controller);
    try { return await draftSkillFromDiscussion(provider, configFor(provider), idea, controller.signal); }
    catch (error) {
      if (error.name === 'TimeoutError') throw new Error('提炼超时，当前草稿仍可继续编辑。');
      if (error instanceof TypeError || error instanceof SyntaxError) throw new Error('Agent 连接或响应异常。');
      throw error;
    } finally { skillRequests.delete(controller); }
  });
  handle('sources:list', workspace, () => Object.entries(researchSources).map(([id, defaults]) => {
    const config = store.setting('mcp:' + id);
    return { id, label: defaults.label, endpoint: config?.endpoint || defaults.endpoint,
      tool: config?.tool || defaults.tool, queryField: config?.queryField || '', configured: Boolean(config), hasToken: Boolean(config?.secret) };
  }));
  handle('sources:save', workspace, (id, input) => {
    if (!Object.hasOwn(researchSources, id)) throw new Error('未知研究工具。');
    const endpoint = mcpEndpoint(clean(input?.endpoint, 1500)).href;
    const tool = validateSearchTool(clean(input?.tool, 100));
    const queryField = clean(input?.queryField, 70);
    if (queryField && !/^[a-z_][a-z\d_-]*$/i.test(queryField)) throw new Error('查询字段格式不正确。');
    const key = 'mcp:' + id;
    const previous = store.setting(key);
    const token = clean(input?.token, 4000);
    const secret = token ? seal(token) :
      (previous?.endpoint === endpoint && !input?.clearToken ? previous.secret : '') || '';
    store.set(key, { endpoint, tool, queryField, secret });
  });
  handle('sources:run', workspace, (id, query, mode) => {
    if (!Object.hasOwn(researchSources, id)) throw new Error('未知研究工具。');
    if (mode === 'public') return searchPublicSource(id, query);
    const config = store.setting('mcp:' + id);
    if (!config) throw new Error('请先保存 MCP 连接。');
    const text = query == null ? undefined : clean(query, 600);
    if (query != null && !text) throw new Error('请填写检索词。');
    return useResearchSource({ ...config, token: config.secret ? unseal(config.secret, { optional: false }) : '' }, text);
  });
  handle('sources:scholar', workspace, query => {
    const text = clean(query, 600);
    if (!text) throw new Error('请填写检索词。');
    return shell.openExternal(scholarUrl(text));
  });
  handle('sources:browser', workspace, (id, query) => shell.openExternal(sourceBrowserUrl(id, query)));
  handle('sources:open', workspace, value => {
    const url = new URL(clean(value, 1500));
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('无法打开此来源链接。');
    return shell.openExternal(url.href);
  });
  const applyAppearancePatch = choice => {
    const merged = choice && typeof choice === 'object' ? { ...(store.setting('appearance') || {}), ...choice } : choice;
    store.set('appearance', normalizeAppearance(merged));
    applyAppearance();
    return appearance();
  };
  handle('appearance:save', workspace, choice => {
    store.set('appearance', normalizeAppearance(choice));
    applyAppearance();
    return appearance();
  });
  handle('settings:shortcut', workspace, next => {
    if (!Object.hasOwn(shortcuts, next)) throw new Error('请选择可用的快捷键。');
    if (next !== registered) {
      if (!globalShortcut.register(next, showCapture)) throw new Error('此快捷键已被占用，请选择另一组。');
      if (registered) globalShortcut.unregister(registered);
      registered = next;
    }
    store.set('shortcut', next);
  });
  const applyDefaultAgent = provider => {
    if (!knownProvider(provider) && provider !== '') throw new Error('未知 Agent。');
    if (isApiProvider(provider) && !store.setting(provider)) throw new Error('请先保存 API 配置。');
    if (provider && !isApiProvider(provider) && !findCli(provider)) throw new Error('尚未找到这个 CLI。');
    store.set('provider', provider);
    publish();
    schedulePaperAutomation();
  };
  handle('settings:default', workspace, applyDefaultAgent);
  handle('settings:configure', workspace, (provider, input) => {
    if (!isApiProvider(provider) || !knownProvider(provider)) throw new Error('请选择 API 协议。');
    if (connectionTests.has(provider)) throw new Error('此连接正在测试，请等待测试结束。');
    const previous = store.setting(provider);
    let url;
    const rawBase = clean(input?.base, 1200) || (typeof previous?.base === 'string' ? previous.base : '');
    const rawOverride = rawBase.endsWith('#');
    try { url = new URL(rawOverride ? rawBase.slice(0, -1).trim() : rawBase); } catch { throw new Error('请填写完整的 API 地址。'); }
    const meta = apiPresetMeta(provider);
    const customMeta = customApiEntry(provider);
    const allowCampusLan = Boolean(meta?.campus || provider === 'custom' || provider === 'custom-anthropic' || customMeta);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || (allowCampusLan && isCampusOrLanHost(url.hostname));
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) {
      throw new Error(allowCampusLan ? '请使用 HTTPS 地址，或本机 / 校园内网 HTTP 地址。' : '请使用 HTTPS API 地址。本机服务可用 HTTP。');
    }
    const storedBase = rawOverride ? url.href.replace(/#$/, '') + '#' : url.href;
    const prevBaseNormalized = (() => {
      if (typeof previous?.base !== 'string' || !previous.base.trim()) return '';
      const pRaw = previous.base.trim();
      const pOverride = pRaw.endsWith('#');
      try {
        const u = new URL(pOverride ? pRaw.slice(0, -1).trim() : pRaw);
        return pOverride ? u.href.replace(/#$/, '') + '#' : u.href;
      } catch {
        return pRaw;
      }
    })();
    const model = clean(input?.model, 240);
    if (!model) throw new Error('请填写模型名称。');
    const endpointChanged = Boolean(prevBaseNormalized && prevBaseNormalized !== storedBase);
    if (endpointChanged && (active?.provider === provider || researchUsesProvider(provider))) throw new Error('此连接正在处理讨论或研究任务，请等它完成或停止后再更换地址。');
    const shark = isTokenShark(provider);
    const key = shark ? normalizeTokenSharkKey(clean(input?.key, 4000)) : clean(input?.key, 4000);
    if (shark && input?.options !== undefined) {
      const invalid = validateTokenSharkOptions(input.options);
      if (invalid) throw new Error(invalid);
    }
    const keepKey = prevBaseNormalized === storedBase && !input?.clearKey;
    const secret = key ? seal(key) : (keepKey ? previous.secret : '') || '';
    const protocol = input?.protocol === 'anthropic' ? 'anthropic' : input?.protocol === 'openai' ? 'openai' : (customMeta?.protocol || meta?.protocol || 'openai');
    if (customMeta) {
      const nextLabel = clean(input?.label, 60) || customMeta.label;
      const nextList = customApiList().map(item => item.id === provider ? { ...item, label: nextLabel, protocol } : item);
      store.set('customApiProviders', nextList);
    }
    const enabled = input?.enabled === undefined ? (previous?.enabled !== false) : Boolean(input.enabled);
    const incomingModels = Array.isArray(input?.models)
      ? [...new Set(input.models.map(m => clean(m, 240)).filter(Boolean))].slice(0, 60)
      : (Array.isArray(previous?.models) ? previous.models : []);
    if (model && !incomingModels.includes(model)) incomingModels.unshift(model);
    const options = shark ? normalizeTokenSharkOptions(input?.options === undefined ? previous?.options : input.options) : null;
    store.saveConnection(provider, {
      base: storedBase, model, secret, protocol, enabled, models: incomingModels,
      ...(options && Object.keys(options).length ? { options } : {}),
    }, endpointChanged);
    connectionResults.delete(provider);
    if (endpointChanged || previous?.enabled !== enabled) {
      publish();
      publishResearch();
    }
    if (!meta?.campus) schedulePaperAutomation();
  });
  handle('settings:custom-api-add', workspace, input => {
    const label = clean(input?.label, 60);
    if (!label) throw new Error('请填写自定义服务名称。');
    const protocol = input?.protocol === 'anthropic' ? 'anthropic' : 'openai';
    const rawBase = clean(input?.base, 1200);
    const rawOverride = rawBase.endsWith('#');
    let url;
    try { url = new URL(rawOverride ? rawBase.slice(0, -1).trim() : rawBase); } catch { throw new Error('请填写完整的 API 地址。'); }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || isCampusOrLanHost(url.hostname);
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) {
      throw new Error('请使用 HTTPS 地址，或本机 / 校园内网 HTTP 地址。');
    }
    const storedBase = rawOverride ? url.href.replace(/#$/, '') + '#' : url.href;
    const model = clean(input?.model, 240);
    if (!model) throw new Error('请填写默认模型 ID。');
    const list = customApiList();
    if (list.length >= 20) throw new Error('最多可添加 20 个自定义模型服务。');
    const id = 'custom:' + randomUUID().replaceAll('-', '').slice(0, 12);
    const key = clean(input?.key, 4000);
    const secret = key ? seal(key) : '';
    const initModels = Array.isArray(input?.models)
      ? [...new Set(input.models.map(m => clean(m, 240)).filter(Boolean))].slice(0, 60)
      : [];
    if (!initModels.includes(model)) initModels.unshift(model);
    store.set('customApiProviders', [...list, { id, label, protocol }]);
    store.saveConnection(id, { base: storedBase, model, secret, protocol, enabled: input?.enabled !== false, models: initModels }, false);
    schedulePaperAutomation();
    return id;
  });
  handle('settings:custom-api-remove', workspace, rawId => {
    const id = clean(rawId, 80);
    if (!isCustomApiId(id) || !customApiEntry(id)) throw new Error('找不到该自定义服务。');
    const agentRunning = [...activeAgentRunProviders.values()].includes(id);
    if (connectionTests.has(id) || active?.provider === id || researchUsesProvider(id) || agentRunning) {
      throw new Error('该服务正在执行任务或测试，请先停止后再删除。');
    }
    store.set('customApiProviders', customApiList().filter(item => item.id !== id));
    store.set(id, undefined);
    connectionResults.delete(id);
    const studioOptions = store.setting('studio:options');
    if (studioOptions && typeof studioOptions === 'object' &&
        (studioOptions.provider === id || studioOptions.vision === id || studioOptions.leader === id)) {
      store.set('studio:options', {
        ...studioOptions,
        ...(studioOptions.provider === id ? { provider: '' } : {}),
        ...(studioOptions.vision === id ? { vision: '' } : {}),
        ...(studioOptions.leader === id ? { leader: '' } : {}),
      });
    }
    store.work.pauseProvider(id);
    if (store.setting('provider') === id) {
      store.set('provider', '');
      publish();
    }
    publishResearch();
    return true;
  });
  handle('settings:cli-model', workspace, (provider, value) => {
    if (!Object.hasOwn(providers, provider) || isApiProvider(provider)) throw new Error('请选择一个本机 CLI。');
    const model = normalizeCliModel(value);
    const key = 'cli:model:' + provider;
    if (model === (store.setting(key) || '')) return;
    if (active?.provider === provider || researchUsesProvider(provider) || connectionTests.has(provider)) {
      throw new Error('这个 Agent 正在运行，请等待完成或先停止，再修改模型。');
    }
    store.set(key, model);
    connectionResults.delete(provider);
  });
  handle('settings:cli-models', workspace, (provider, options) => listCliModels(provider, options));
  handle('settings:api-models', workspace, (provider, draft) => {
    if (!isApiProvider(provider) || !knownProvider(provider)) throw new Error('请选择兼容 API。');
    const saved = configFor(provider) || {};
    let config;
    if (draft && typeof draft === 'object') {
      const rawBase = clean(draft.base, 1200) || saved.base || '';
      if (!rawBase) throw new Error('请先填写或保存 API 地址。');
      const rawOverride = rawBase.endsWith('#');
      const candidate = rawOverride ? rawBase.slice(0, -1).trim() : rawBase;
      let parsedDraft;
      try { parsedDraft = new URL(candidate); } catch { throw new Error('请填写完整的 API 地址。'); }
      const meta = apiPresetMeta(provider);
      const customMeta = customApiEntry(provider);
      const allowCampusLan = Boolean(meta?.campus || provider === 'custom' || provider === 'custom-anthropic' || customMeta);
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsedDraft.hostname)
        || (allowCampusLan && isCampusOrLanHost(parsedDraft.hostname));
      if ((parsedDraft.protocol !== 'https:' && !(local && parsedDraft.protocol === 'http:')) || parsedDraft.username || parsedDraft.password || parsedDraft.search) {
        throw new Error(allowCampusLan ? '请使用 HTTPS 地址，或本机 / 校园内网 HTTP 地址。' : '请使用 HTTPS API 地址。本机服务可用 HTTP。');
      }
      const sameOrigin = (() => {
        if (!saved.base) return false;
        try { return new URL(String(saved.base).replace(/#$/, '')).origin === parsedDraft.origin; } catch { return false; }
      })();
      const draftKey = clean(draft.key, 4000);
      config = {
        base: rawOverride ? parsedDraft.href.replace(/#$/, '') + '#' : parsedDraft.href,
        key: draftKey || (!draft.clearKey && sameOrigin ? saved.key || '' : ''),
        protocol: draft.protocol === 'anthropic' || draft.protocol === 'openai' ? draft.protocol : (saved.protocol || apiPresetMeta(provider)?.protocol || 'openai'),
      };
    } else {
      config = saved;
    }
    if (!config?.base) throw new Error('请先填写或保存 API 地址。');
    return listApiModels(provider, config);
  });
  handle('settings:test', workspace, async provider => {
    if (!knownProvider(provider)) throw new Error('请选择要测试的连接。');
    if (connectionTests.has(provider)) throw new Error('此连接正在测试。');
    const controller = new AbortController();
    connectionTests.set(provider, controller);
    const stages = {};
    function update(stage, status, message) {
      stages[stage] = { status, message };
      connectionResults.set(provider, { status: 'running', stages });
      sendToMain('agents:diagnostic');
    }
    try {
      const ready = await diagnoseAgent(provider, configFor(provider), appSignal(0, controller.signal), update);
      connectionResults.set(provider, { status: ready ? 'ready' : 'failed', stages });
    } catch (error) {
      const cancelled = controller.signal.aborted;
      const message = cancelled ? '已停止测试。' : diagnosticMessage(error);
      for (const row of Object.values(stages)) if (row.status === 'running') Object.assign(row, { status: cancelled ? 'cancelled' : 'failed', message });
      connectionResults.set(provider, { status: cancelled ? 'cancelled' : 'failed', stages, message });
    } finally {
      connectionTests.delete(provider);
      sendToMain('agents:diagnostic');
    }
  });
  handle('settings:stop-test', workspace, provider => { connectionTests.get(provider)?.abort(); });
  const tokenSharkDraftBase = value => {
    const raw = clean(value, 1200) || store.setting(TOKENSHARK_ID)?.base || TOKENSHARK_BASE;
    const override = raw.endsWith('#');
    let url;
    try { url = new URL(override ? raw.slice(0, -1).trim() : raw); } catch { throw new Error('请填写完整的 API 地址。'); }
    const local = isCampusOrLanHost(url.hostname);
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) {
      throw new Error('请使用 HTTPS 地址，或本机 / 校园内网 HTTP 地址。');
    }
    return { url, base: override ? url.href.replace(/#$/, '') + '#' : url.href };
  };
  handle('settings:tokenshark-network', workspace, base => {
    const draft = tokenSharkDraftBase(base);
    return checkTokenSharkNetwork(draft.base);
  });
  handle('settings:tokenshark-verify', workspace, draft => {
    const { url, base } = tokenSharkDraftBase(draft?.base);
    const saved = configFor(TOKENSHARK_ID) || {};
    const sameOrigin = Boolean(saved.base) && URL.parse(String(saved.base).replace(/#$/, ''))?.origin === url.origin;
    const model = clean(draft?.model, 240);
    if (!model) throw new Error('请填写模型名称。');
    const key = normalizeTokenSharkKey(clean(draft?.key, 4000)) || (sameOrigin ? saved.key || '' : '');
    return verifyTokenShark({
      base, model, key,
      protocol: saved.protocol || 'openai',
      options: normalizeTokenSharkOptions(draft?.options === undefined ? saved.options : draft.options),
    }, appSignal(0));
  });
  tokenSharkWatch.subscribe(event => sendToMain('tokenshark:offline', event));

  const buildWorkbenchAppTools = () => createAppControlTools({
    getOverview: () => ({
      ideas: store.list().length,
      papers: store.papers.list().length,
      notes: store.notes.list().length,
      tasks: store.work.dashboard().length,
      skills: listSkills(store).length,
      mcpServers: store.agentWorkbench.listMcpServers().length,
      provider: store.setting('provider') || '',
    }),
    getAppearance: () => appearance(),
    getSettings: () => buildSettingsSnapshot(),
    listSkills: () => listSkills(store),
    listMcpServers: () => store.agentWorkbench.listMcpServers().map(s => ({ ...s, status: mcpHub?.statusOf(s.id) || { connected: false, toolCount: 0 } })),
    getAutomation: () => automationState(),
    updateAppearance: patch => applyAppearancePatch(patch),
    setDefaultAgent: provider => applyDefaultAgent(provider),
    updateAutomation: patch => applyAutomationPatch(patch),
    toggleSkill: (id, enabled) => {
      const all = listSkills(store);
      const target = all.find(s => s.id === id) || all.find(s => s.name === id);
      if (!target) throw new Error('找不到技能：' + id);
      return saveSkill(store, { ...target, enabled: Boolean(enabled) });
    },
    toggleMcpServer: (id, enabled) => {
      const all = store.agentWorkbench.listMcpServers();
      const target = all.find(s => s.id === id) || all.find(s => s.name === id);
      if (!target) throw new Error('找不到 MCP 服务：' + id);
      const updated = store.agentWorkbench.setMcpEnabled(target.id, Boolean(enabled));
      if (!enabled) void mcpHub?.disconnect(target.id);
      return updated;
    },
    setFlag: (key, value) => {
      if (key === 'automaticResearch') store.set('automaticResearch', value === true);
      if (key === 'researchNotifications') store.set('researchNotifications', value === true);
      publish();
    },
    navigate: target => { sendToMain('app:navigate', target); },
  });

  handle('agent:sessions', workspace, mode => store.agentWorkbench.listSessions(mode === 'work' ? 'work' : mode === 'chat' ? 'chat' : undefined));
  handle('agent:session', workspace, id => store.agentWorkbench.getSession(clean(id, 80)));
  handle('agent:session-create', workspace, input => store.agentWorkbench.createSession({
    mode: input?.mode === 'work' ? 'work' : 'chat',
    title: clean(input?.title, 80),
    cwd: clean(input?.cwd, 1000),
  }));
  handle('agent:session-update', workspace, (id, patch) => store.agentWorkbench.updateSession(clean(id, 80), {
    title: typeof patch?.title === 'string' ? clean(patch.title, 80) : undefined,
    cwd: typeof patch?.cwd === 'string' ? clean(patch.cwd, 1000) : undefined,
  }));
  handle('agent:session-remove', workspace, id => {
    const safeId = clean(id, 80);
    const runIds = activeAgentSessionRuns.get(safeId);
    if (runIds) {
      for (const rid of runIds) {
        activeAgentRuns.get(rid)?.abort();
        for (const [approvalId, pending] of pendingApprovals.entries()) {
          if (pending.runId === rid) {
            pendingApprovals.delete(approvalId);
            pending.resolve(false);
          }
        }
      }
      activeAgentSessionRuns.delete(safeId);
    }
    return store.agentWorkbench.removeSession(safeId);
  });
  handle('agent:session-branch', workspace, (sessionId, messageId) =>
    store.agentWorkbench.branchSession(clean(sessionId, 80), clean(messageId, 80)));
  handle('agent:session-rewind', workspace, (sessionId, messageId, options) => {
    const safeId = clean(sessionId, 80);
    const runIds = activeAgentSessionRuns.get(safeId);
    if (runIds) {
      for (const rid of runIds) {
        activeAgentRuns.get(rid)?.abort();
        for (const [approvalId, pending] of pendingApprovals.entries()) {
          if (pending.runId === rid) {
            pendingApprovals.delete(approvalId);
            pending.resolve(false);
          }
        }
      }
      activeAgentSessionRuns.delete(safeId);
    }
    return store.agentWorkbench.rewindSession(safeId, clean(messageId, 80), {
      inclusive: options?.inclusive === true,
    });
  });
  handle('agent:pick-cwd', workspace, async () => {
    const picked = await dialog.showOpenDialog(main, { title: '选择工作目录', properties: ['openDirectory', 'createDirectory'] });
    return picked.canceled ? '' : (picked.filePaths[0] || '');
  });
  handle('agent:stop', workspace, runId => {
    const id = clean(runId, 80);
    if (!id) {
      let stopped = false;
      for (const ctrl of activeAgentRuns.values()) { ctrl.abort(); stopped = true; }
      for (const [approvalId, pending] of pendingApprovals.entries()) {
        pendingApprovals.delete(approvalId);
        pending.resolve(false);
      }
      return stopped;
    }
    const controller = activeAgentRuns.get(id);
    if (controller) controller.abort();
    for (const [approvalId, pending] of pendingApprovals.entries()) {
      if (pending.runId === id) {
        pendingApprovals.delete(approvalId);
        pending.resolve(false);
      }
    }
    return Boolean(controller);
  });
  handle('agent:approve', workspace, (approvalId, approved) => {
    const id = clean(approvalId, 120);
    const pending = pendingApprovals.get(id);
    if (!pending) return false;
    pendingApprovals.delete(id);
    pending.resolve(approved === true);
    return true;
  });
  handle('agent:send', workspace, async input => {
    const sessionId = clean(input?.sessionId, 80);
    const message = String(input?.message ?? '').trim().slice(0, 100_000);
    if (!message) throw new Error('请输入要发送的内容。');
    const provider = clean(input?.provider, 80) || store.setting('provider') || '';
    if (!provider || !knownProvider(provider)) throw new Error('请先在偏好设置中选择并连接一个可用的 Agent。');
    if (isApiProvider(provider) && !store.setting(provider)) throw new Error('请先在偏好设置中保存该 API 配置。');
    if (!isApiProvider(provider) && !findCli(provider)) throw new Error('未检测到当前 CLI 工具，请先安装或切换其他 Agent。');

    let session = sessionId ? store.agentWorkbench.getSession(sessionId) : null;
    if (!session) {
      session = store.agentWorkbench.createSession({
        mode: input?.mode === 'work' ? 'work' : 'chat',
        title: message.slice(0, 32),
        cwd: clean(input?.cwd, 1000),
      });
    }
    if (session.title === '新对话' || session.title === '新工作会话') {
      store.agentWorkbench.updateSession(session.id, { title: message.replace(/\s+/g, ' ').slice(0, 32) });
    }
    const history = (session.messages || []).map(m => ({ role: m.role, content: m.content }));
    const userMsg = store.agentWorkbench.appendMessage(session.id, { role: 'user', content: message, steps: [], status: 'done' });
    const runId = clean(input?.runId, 80) || randomUUID();
    const controller = new AbortController();
    activeAgentRuns.set(runId, controller);
    activeAgentRunProviders.set(runId, provider);
    let sessionRunSet = activeAgentSessionRuns.get(session.id);
    if (!sessionRunSet) {
      sessionRunSet = new Set();
      activeAgentSessionRuns.set(session.id, sessionRunSet);
    }
    sessionRunSet.add(runId);

    const isWork = session.mode === 'work';
    const appTools = buildWorkbenchAppTools();
    const computerEnabled = () => store.setting('computerControlEnabled') === true;
    const captureDesktopSnapshot = async () => {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1280, height: 720 },
      });
      const primary = sources[0];
      if (!primary) throw new Error('未检测到可用屏幕画面。');
      const size = primary.thumbnail.getSize();
      return {
        name: primary.name || '主屏幕',
        width: size.width,
        height: size.height,
        dataUrl: `data:image/jpeg;base64,${primary.thumbnail.toJPEG(72).toString('base64')}`,
      };
    };
    const tools = isWork
      ? [
          ...createWorkspaceTools(() => store.agentWorkbench.getSession(session.id)?.cwd || ''),
          ...createWebTools(),
          ...(mcpHub?.createProxyTools() || []),
          ...(computerEnabled() ? createComputerTools({
            isEnabled: computerEnabled,
            captureScreen: captureDesktopSnapshot,
            openExternal: url => shell.openExternal(url),
          }) : []),
          ...appTools,
        ]
      : appTools;
    const skillsText = isWork ? skillGuidanceFor(store, 'all', 4000) : '';
    const computerNote = isWork && computerEnabled()
      ? '「电脑操控」已开启：可读取分辨率/窗口/截屏，执行点击、滚轮、输入、快捷键与前置窗口前必须提交确认。'
      : '「电脑操控」当前关闭；如需操作桌面请提示用户在左侧工作栏开启。';
    const qaChunks = typeof store.papers.qaIndex.searchCandidates === 'function'
      ? store.papers.qaIndex.searchCandidates(message, 60)
      : store.papers.qaIndex.listAll();
    const qaSnippets = qaChunks.length
      ? retrievePaperQaSnippets({ chunks: qaChunks, query: message, maxChunks: 4, maxChars: 2800 })
      : [];
    const qaNote = qaSnippets.length
      ? `\n\n【数据库中已解析并翻译的相关论文片段（回答时请引用页码）】\n${formatPaperQaContext(qaSnippets)}`
      : '';
    const systemRole = (isWork
      ? `你是 Sparkseed「工作」模式的成熟智能体助手。多步复杂任务先调用 plan_tasks 维护右侧计划清单；可协同使用工作目录文件/检索/命令工具（list_dir/read_file/write_file/edit_file/glob_files/grep_text/run_command）、网页正文读取（web_fetch）、本地 Stdio 与远程 StreamableHTTP MCP 服务、Sparkseed 应用控制工具，并遵循已启用的 SKILL.md 规范。${computerNote} 所有写入文件、执行命令、调用 MCP、操控桌面和修改应用设置的操作，都必须先提出并等待用户点击确认。回答使用清晰简洁的中文。`
      : '你是 Sparkseed「对话」模式的直连 Agent 助手（与「思辨-灵感」追问流程完全独立）。你拥有 Sparkseed 应用的完整读取与设置修改权限：可以查看全局状态、外观、设置、技能与 MCP 服务；仅当用户明确提出修改要求时，才调用修改类工具提交变更建议，所有修改必须由用户点击确认卡片后才会真正生效。不要进行苏格拉底式连续追问，直接高效完成用户请求。回答使用清晰简洁的中文。') + qaNote;

    const emitEvent = payload => sendToMain('agent:event', { ...payload, runId, sessionId: session.id });
    emitEvent({ type: 'run_start', mode: session.mode, userMessage: userMsg, provider });

    try {
      const outcome = await runAgentTurn({
        systemRole,
        skillsText,
        tools,
        history,
        userMessage: message,
        signal: appSignal(0, controller.signal),
        invokeModel: (prompt, sig) => requestAgent(
          provider,
          configFor(provider),
          prompt,
          sig,
          4096,
          () => {},
          stage => emitEvent({ type: 'stage', stage }),
        ),
        hooks: {
          onEvent: emitEvent,
          requestApproval: ({ id, name, args, preview }, sig) => new Promise(resolveApproval => {
            if (sig?.aborted) return resolveApproval(false);
            const approvalId = `${runId}:${id}`;
            const onAbort = () => {
              if (pendingApprovals.has(approvalId)) {
                pendingApprovals.delete(approvalId);
                resolveApproval(false);
              }
            };
            pendingApprovals.set(approvalId, {
              runId,
              resolve: ok => {
                try { sig?.removeEventListener('abort', onAbort); } catch {}
                resolveApproval(ok);
              },
            });
            sig?.addEventListener('abort', onAbort, { once: true });
            emitEvent({ type: 'approval_request', approvalId, id, name, args, preview });
          }),
        },
      });
      if (quitting || !store || !store.agentWorkbench.getSession(session.id)) {
        return { runId, session: null, stopped: true };
      }
      const assistantMsg = store.agentWorkbench.appendMessage(session.id, {
        role: 'assistant',
        content: outcome.final,
        steps: outcome.steps,
        status: outcome.stopped ? 'stopped' : 'done',
      });
      emitEvent({ type: 'run_end', assistantMessage: assistantMsg, stopped: outcome.stopped, stepCount: outcome.stepCount });
      return { runId, session: store.agentWorkbench.getSession(session.id), stopped: outcome.stopped };
    } catch (error) {
      const text = controller.signal.aborted ? '已停止执行。' : (error?.message || String(error));
      if (quitting || !store || !store.agentWorkbench.getSession(session.id)) {
        return { runId, session: null, stopped: true };
      }
      const assistantMsg = store.agentWorkbench.appendMessage(session.id, {
        role: 'assistant',
        content: text,
        steps: [],
        status: controller.signal.aborted ? 'stopped' : 'error',
      });
      emitEvent({ type: 'run_error', error: text, assistantMessage: assistantMsg, stopped: controller.signal.aborted });
      return { runId, session: store.agentWorkbench.getSession(session.id), stopped: controller.signal.aborted, error: text };
    } finally {
      activeAgentRuns.delete(runId);
      activeAgentRunProviders.delete(runId);
      const runSet = activeAgentSessionRuns.get(session.id);
      if (runSet) {
        runSet.delete(runId);
        if (!runSet.size) activeAgentSessionRuns.delete(session.id);
      }
      for (const [approvalId, pending] of pendingApprovals.entries()) {
        if (pending.runId === runId) {
          pendingApprovals.delete(approvalId);
          pending.resolve(false);
        }
      }
    }
  });

  handle('mcp:list', workspace, () => store.agentWorkbench.listMcpServers().map(server => ({
    ...server,
    status: mcpHub?.statusOf(server.id) || { connected: false, toolCount: 0, updatedAt: '' },
  })));
  handle('mcp:save', workspace, input => {
    const valid = validateMcpServerInput(input);
    const id = input?.id ? clean(input.id, 80) : undefined;
    const sealedSecret = valid.transport === 'http'
      ? (valid.token ? seal(clean(valid.token, 4000)) : (valid.clearToken ? '' : undefined))
      : '';
    const saved = store.agentWorkbench.saveMcpServer({ ...valid, id }, sealedSecret);
    void mcpHub?.disconnect(saved.id);
    return { ...saved, status: mcpHub?.statusOf(saved.id) || { connected: false, toolCount: 0, updatedAt: '' } };
  });
  handle('mcp:toggle', workspace, (id, enabled) => {
    const safeId = clean(id, 80);
    const saved = store.agentWorkbench.setMcpEnabled(safeId, enabled === true);
    if (!saved.enabled) void mcpHub?.disconnect(safeId);
    return { ...saved, status: mcpHub?.statusOf(safeId) || { connected: false, toolCount: 0, updatedAt: '' } };
  });
  handle('mcp:remove', workspace, async id => {
    const safeId = clean(id, 80);
    await mcpHub?.disconnect(safeId);
    store.agentWorkbench.removeMcpServer(safeId);
    return true;
  });
  handle('mcp:diagnose', workspace, async id => mcpHub.diagnose(clean(id, 80)));
  handle('mcp:tools', workspace, async id => mcpHub.listServerTools(clean(id, 80)));
  handle('agent:computer-get', workspace, () => ({
    enabled: store.setting('computerControlEnabled') === true,
    platform: process.platform,
    supported: process.platform === 'win32',
  }));
  handle('agent:computer-set', workspace, enabled => {
    const next = enabled === true;
    store.set('computerControlEnabled', next);
    return { enabled: next, platform: process.platform, supported: process.platform === 'win32' };
  });
  handle('agent:computer-screenshot', workspace, async () => {
    if (store.setting('computerControlEnabled') !== true) {
      throw new Error('请先开启「电脑操控」开关。');
    }
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1280, height: 720 },
    });
    const primary = sources[0];
    if (!primary) throw new Error('未检测到可用屏幕画面。');
    const size = primary.thumbnail.getSize();
    return {
      name: primary.name || '主屏幕',
      width: size.width,
      height: size.height,
      dataUrl: `data:image/jpeg;base64,${primary.thumbnail.toJPEG(72).toString('base64')}`,
    };
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { showMain(); });
  app.on('activate', () => { showMain(); });
  app.on('child-process-gone', (_event, details) => {
    logRuntimeError('child-process-gone', `${details?.type || 'unknown'} reason=${details?.reason || 'unknown'} exitCode=${details?.exitCode ?? 'n/a'}`);
  });
  app.on('before-quit', () => {
    quitting = true;
    shutdownController.abort();
    workEffects?.stop();
    active?.controller.abort();
    for (const task of researchTasks()) task.controller.abort();
    dictation?.controller.abort();
    for (const item of translations.values()) item.controller.abort();
    for (const controller of searchControllers.values()) controller.abort();
    paperQueue?.stop();
    for (const controller of connectionTests.values()) controller.abort();
    for (const controller of skillRequests) controller.abort();
    for (const controller of combinationRequests.values()) controller.abort();
    for (const controller of classifyRequests) controller.abort();
    for (const timer of memoryTimers.values()) clearTimeout(timer);
    memoryTimers.clear();
    studioRequest?.controller.abort();
    disposeFigureWindow();
    if (academicBrowser && !academicBrowser.isDestroyed()) {
      try { academicBrowser.destroy(); } catch {}
      academicBrowser = null;
    }
    automationController?.abort();
    updateScheduler?.stop();
    updateChannel?.stop();
    updateDownloadController?.abort();
    for (const controller of activeAgentRuns.values()) controller.abort();
    activeAgentRuns.clear();
    activeAgentRunProviders.clear();
    for (const pending of pendingApprovals.values()) pending.resolve(false);
    pendingApprovals.clear();
    void mcpHub?.closeAll();
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    try { tray?.destroy(); } catch {}
    tray = null;
    try { store?.close(); } catch (error) { logRuntimeError('store:close', error); }
    store = null;
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    store = openStore(join(app.getPath('userData'), 'ideas.sqlite'));
    mcpHub = createMcpHub({
      listServers: () => store.agentWorkbench.listMcpServers({ includeSecrets: true }),
      unsealToken: secret => unseal(secret, { optional: false }),
    });
    try {
      seedDefaultFigureSkill(store, readFileSync(join(root, 'desktop', 'bundled-skills', 'figgenie-paper-diagram', 'SKILL.md'), 'utf8'));
    } catch {}
    try {
      seedDefaultResearchSkills(store);
    } catch {}
    paperDirectory = join(app.getPath('userData'), 'papers');
    const savedWindow = store.setting('mainWindow');
    const savedBounds = isWindowBounds(savedWindow?.bounds) ? savedWindow.bounds : undefined;
    const display = savedBounds ? screen.getDisplayMatching(savedBounds) : screen.getPrimaryDisplay();
    brandIcon = nativeImage.createFromPath(brandPath);
    paperQueue = createPaperQueue(store.papers, paperDirectory, paperId => {
      sendToMain('papers:changed');
      if (paperId && !quitting && store) {
        try { recordPaperParsed(store, store.papers.get(paperId)); } catch (err) { logRuntimeError('recordPaperParsed', err); }
      }
      schedulePaperAutomation();
      workEffects?.kick();
    });
    installHandlers();
    main = createWindow(fitMainWindow(savedBounds, display.workArea), brandIcon.isEmpty() ? undefined : brandIcon);
    rememberMainWindow(main);
    installWorkEffects();
    nativeTheme.on('updated', applyAppearance);
    screen.on('display-removed', () => {
      if (quitting || !main || main.isDestroyed() || main.isMaximized()) return;
      try {
        const area = screen.getDisplayMatching(main.getBounds()).workArea;
        const fitted = fitMainWindow(main.getBounds(), area);
        main.setBounds({ x: fitted.x, y: fitted.y, width: fitted.width, height: fitted.height });
      } catch {}
    });
    try {
      if (!brandIcon.isEmpty()) {
        tray = new Tray(brandIcon.resize({ width: 32, height: 32, quality: 'best' }));
        tray.setToolTip(appTitle);
        tray.setContextMenu(Menu.buildFromTemplate([
          { label: '快速记录', click: showCapture },
          { label: '语音记录', click: () => showCapture(true) },
          { label: '打开 Sparkseed', click: () => showMain() },
          { type: 'separator' },
          { label: '退出', click: () => app.quit() },
        ]));
        tray.on('double-click', () => showMain());
      }
    } catch (error) {
      logRuntimeError('tray:init', error);
      tray = null;
    }
    const preference = store.setting('shortcut') || defaultShortcut;
    if (globalShortcut.register(preference, showCapture)) registered = preference;
    voiceShortcutRegistered = globalShortcut.register(voiceShortcut, () => showCapture(true));
    main.once('ready-to-show', () => {
      if (quitting || !main || main.isDestroyed()) return;
      if (savedWindow?.maximized === true) main.maximize();
      showMain();
      updateScheduler = createUpdateScheduler({ check: pollForUpdate });
      updateScheduler.start();
      updateChannel = createUpdateChannel({ onChange: () => updateScheduler?.notify() });
      syncUpdateChannel();
      main.on('focus', () => updateScheduler?.resume());
      powerMonitor.on('resume', () => { updateChannel?.restart(); updateScheduler?.resume(); });
    });
    void processQueue().catch(err => logRuntimeError('processQueue', err));
    processResearch();
    paperQueue.run();
    const lastDecay = store.setting('memoryDecayAt');
    if (shouldDecay(lastDecay)) {
      store.work.decayMemories(45);
      store.set('memoryDecayAt', new Date().toISOString());
    }
    schedulePaperAutomation();
    void processAutomation().catch(err => logRuntimeError('processAutomation', err));
    if (store.setting('autoMemory') !== false) {
      for (const idea of store.list().filter(row => row.discussion.length > 0).slice(0, 3)) {
        const last = store.setting('memorySummary:' + idea.id);
        if (!last || Date.now() - Date.parse(last) > 86400000) scheduleMemorySummary(idea.id);
      }
    }
  }).catch(error => {
    logRuntimeError('whenReady', error);
    try { dialog.showErrorBox('Sparkseed 无法启动', '启动异常：' + (error?.message || error)); } catch {}
    app.quit();
  });
}

