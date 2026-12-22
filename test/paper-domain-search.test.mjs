import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAiRankPrompt,
  buildDomainParsePrompt,
  computeCitationRate,
  computeRelevanceScore,
  extractImpactFactorFromRank,
  normalizeAiRankings,
  normalizeDomainPlan,
  parseDomainQueryHeuristic,
  rankPapersByCriterionHeuristic,
  sortPapers,
} from '../desktop/paper-domain-search.mjs';

test('parseDomainQueryHeuristic extracts English and Chinese core terms cleanly', () => {
  const plan = parseDomainQueryHeuristic('Koopman operator data-driven control 综述');
  assert.equal(plan.aiUsed, false);
  assert.ok(plan.coreTerms.some(t => /koopman/i.test(t)));
  assert.ok(plan.coreTerms.some(t => /control/i.test(t)));
  assert.ok(plan.expandedQueries.length >= 1);
  assert.ok(plan.domain.includes('Koopman'));
});

test('normalizeDomainPlan sanitizes and deduplicates AI output', () => {
  const plan = normalizeDomainPlan({
    domain: '农作物病害轻量识别',
    summary: '聚焦移动端部署与少样本泛化',
    coreTerms: ['plant disease', 'Plant Disease', 'lightweight CNN', 'edge'],
    subTopics: ['知识蒸馏', '模型剪枝', '知识蒸馏'],
    expandedQueries: ['lightweight crop disease detection', 'edge plant disease CNN'],
    excludeTerms: ['stock prediction'],
    venueHints: ['Computers and Electronics in Agriculture'],
  }, '病害识别');

  assert.equal(plan.aiUsed, true);
  assert.equal(plan.domain, '农作物病害轻量识别');
  assert.equal(plan.coreTerms.length, 3);
  assert.equal(plan.subTopics.length, 2);
  assert.equal(plan.expandedQueries.length, 2);
  assert.ok(buildDomainParsePrompt('病害识别').includes('expandedQueries'));
});

test('computeRelevanceScore prioritizes core domain hits and penalizes excluded noise', () => {
  const plan = normalizeDomainPlan({
    domain: 'Koopman 控制',
    summary: '核心算子理论与数据驱动控制',
    coreTerms: ['Koopman', 'control', 'spectral'],
    subTopics: ['MPC'],
    expandedQueries: ['Koopman operator control'],
    excludeTerms: ['finance', 'stock'],
    venueHints: ['IEEE TAC'],
  }, 'Koopman control');

  const core = computeRelevanceScore({
    title: 'Koopman Operator Spectral Methods for MPC Control',
    abstract: 'Data-driven control with spectral convergence.',
    venue: 'IEEE TAC',
  }, plan, 'Koopman control');

  const partial = computeRelevanceScore({
    title: 'A General Survey of Time Series Forecasting',
    abstract: 'Briefly mentions Koopman theory.',
    venue: 'Other Journal',
  }, plan, 'Koopman control');

  const noisy = computeRelevanceScore({
    title: 'Koopman Control in Stock Finance Trading',
    abstract: 'Predict stock finance returns.',
    venue: 'Finance Letters',
  }, plan, 'Koopman control');

  assert.ok(core.score > partial.score, `expected ${core.score} > ${partial.score}`);
  assert.ok(core.score > noisy.score, `expected ${core.score} > ${noisy.score}`);
  assert.ok(core.matchedTerms.length >= 2);
});

test('computeCitationRate handles missing and historical years', () => {
  assert.equal(computeCitationRate(null, 2024, 2026), null);
  assert.equal(computeCitationRate(90, 2024, 2026), 30);
  assert.equal(computeCitationRate(10, 2026, 2026), 10);
});

test('extractImpactFactorFromRank parses IF and zone badges', () => {
  const res = extractImpactFactorFromRank({
    label: 'sci Q1 · sciif 8.2',
    entries: [
      { key: 'sci', value: 'Q1' },
      { key: 'sciif', value: '8.2' },
    ],
  });
  assert.equal(res.impactFactor, 8.2);
  assert.equal(res.rankLabel, 'SCI Q1');
});

test('sortPapers orders by all numeric keys with null values placed last', () => {
  const items = [
    { id: 'a', title: 'A', relevanceScore: 80, citationCount: 20, citationRate: 5, impactFactor: null, year: 2022 },
    { id: 'b', title: 'B', relevanceScore: 95, citationCount: 100, citationRate: 25, impactFactor: 14.2, year: 2023 },
    { id: 'c', title: 'C', relevanceScore: 70, citationCount: 40, citationRate: 40, impactFactor: 6.5, year: 2026 },
  ];

  assert.deepEqual(sortPapers(items, 'relevance').map(i => i.id), ['b', 'a', 'c']);
  assert.deepEqual(sortPapers(items, 'citationRate').map(i => i.id), ['c', 'b', 'a']);
  assert.deepEqual(sortPapers(items, 'citations').map(i => i.id), ['b', 'c', 'a']);
  assert.deepEqual(sortPapers(items, 'impactFactor').map(i => i.id), ['b', 'c', 'a']);
  assert.deepEqual(sortPapers(items, 'year').map(i => i.id), ['c', 'b', 'a']);
});

test('normalizeAiRankings and heuristic custom criterion ranking work end-to-end', () => {
  const papers = [
    { id: 'p1', title: 'Classic Foundational Paper', year: 2016, citationCount: 900, citationRate: 81.8, impactFactor: 5.0, relevanceScore: 78, openAccess: false, abstract: 'Foundational work.' },
    { id: 'p2', title: 'A Comprehensive Survey on Edge Models', year: 2025, citationCount: 20, citationRate: 10, impactFactor: 12.6, relevanceScore: 82, openAccess: true, abstract: 'Recent survey with open source code and PDF.' },
  ];

  const prompt = buildAiRankPrompt({ query: 'edge models', criterion: '优先近年顶刊综述', papers });
  assert.ok(prompt.includes('优先近年顶刊综述'));

  const normalized = normalizeAiRankings({
    summary: '已优先推荐最新综述',
    rankings: [
      { id: 'p2', score: 96, reason: '最新顶刊综述且开源' },
      { id: 'ghost', score: 99, reason: 'should be ignored' },
      { id: 'p1', score: 74, reason: '经典奠基高引' },
    ],
  }, papers);
  assert.equal(normalized.rankings.length, 2);
  assert.equal(normalized.rankings[0].id, 'p2');
  const aiMap = new Map(normalized.rankings.map(r => [r.id, r]));
  assert.deepEqual(sortPapers(papers, 'ai', aiMap).map(i => i.id), ['p2', 'p1']);

  const heuristicSurvey = rankPapersByCriterionHeuristic(papers, '优先近年顶刊综述和开源 PDF', 2026);
  assert.equal(heuristicSurvey.aiUsed, false);
  assert.equal(heuristicSurvey.rankings[0].id, 'p2');

  const heuristicClassic = rankPapersByCriterionHeuristic(papers, '经典奠基高引权威论文', 2026);
  assert.equal(heuristicClassic.rankings[0].id, 'p1');
});
