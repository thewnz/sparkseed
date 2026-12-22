const cleanStr = (value, max = 160) => typeof value === 'string'
  ? value.replace(/\s+/g, ' ').trim().slice(0, max)
  : '';

const cleanList = (value, limit = 6, maxLen = 80) => {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of value) {
    if (typeof raw !== 'string' && typeof raw !== 'number') continue;
    const item = cleanStr(String(raw), maxLen);
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'via', 'using',
  'based', 'over', 'under', 'about', 'study', 'paper', 'papers', 'research',
  'analysis', 'method', 'methods', 'approach', 'review', 'survey', 'novel',
  'deep', 'learning', 'model', 'models', 'system', 'systems', 'data', 'new',
  '研究', '论文', '关于', '相关', '方法', '基于', '模型', '系统', '分析', '综述', '应用', '的', '与', '和', '及', '在', '中', '对',
]);

function extractTokens(text) {
  const source = cleanStr(text, 400).toLowerCase();
  if (!source) return [];
  const tokens = source.match(/[a-z0-9][a-z0-9+.-]{1,}|[\u4e00-\u9fff]{2,}/g) || [];
  const seen = new Set();
  const out = [];
  for (const token of tokens) {
    if (token.length < 2 || STOP_WORDS.has(token) || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
    if (out.length >= 24) break;
  }
  return out;
}

export function isCjkQuery(text) {
  return /[\u4e00-\u9fff]/.test(String(text || ''));
}

export function buildDomainParsePrompt(query) {
  return [
    '你是学术文献检索领域解析助手。请把用户输入的中文或英文研究主题解析为聚焦核心领域的结构化检索方案。',
    '只输出严格 JSON，不要包含解释文字或 Markdown 代码块。',
    '字段规范：',
    '- domain: 简洁的核心研究领域名称（优先中文，不超过 24 字）',
    '- summary: 一句话说明检索核心边界与聚焦点（不超过 70 字）',
    '- coreTerms: 3~6 个核心术语（英文优先，可含中文关键术语）',
    '- subTopics: 3~6 个紧密相关的细分方向（简短可读，适合作为筛选标签）',
    '- expandedQueries: 2~3 条精准的英文学术检索式（3~6 个实词，避免过长句子）',
    '- excludeTerms: 0~4 个容易混淆但非本主题核心的排除词',
    '- venueHints: 0~4 个该领域代表性期刊或顶会简称',
    '用户输入的检索词：' + cleanStr(query, 300),
  ].join('\n');
}

export function parseDomainQueryHeuristic(query) {
  const original = cleanStr(query, 300);
  const tokens = extractTokens(original);
  const english = tokens.filter(t => /^[a-z0-9]/i.test(t));
  const coreTerms = cleanList([...english, ...tokens], 6, 48);
  const expanded = [];
  if (english.length >= 2) {
    expanded.push(english.slice(0, 5).join(' '));
  }
  if (original) {
    const cleaned = original.replace(/[，。；、？！?!,;]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned && cleaned.toLowerCase() !== expanded[0]?.toLowerCase()) {
      expanded.push(cleaned);
    }
  }
  const domain = original.length <= 24 ? original : original.slice(0, 22) + '…';
  return {
    domain: domain || '未命名领域',
    summary: isCjkQuery(original)
      ? '本地词法解析（未连接 Agent）：保留原始主题词；接入 Agent 后可自动翻译并扩展英文核心检索式。'
      : '本地词法解析（未连接 Agent）：已提取核心术语用于多源检索与相关度重排。',
    coreTerms: coreTerms.length ? coreTerms : (original ? [original] : []),
    subTopics: [],
    expandedQueries: cleanList(expanded, 3, 120),
    excludeTerms: [],
    venueHints: [],
    aiUsed: false,
  };
}

export function normalizeDomainPlan(parsed, fallbackQuery) {
  const fallback = parseDomainQueryHeuristic(fallbackQuery);
  if (!parsed || typeof parsed !== 'object') return fallback;
  const domain = cleanStr(parsed.domain, 40) || fallback.domain;
  const summary = cleanStr(parsed.summary, 120) || fallback.summary;
  const coreTerms = cleanList(parsed.coreTerms, 6, 60);
  const subTopics = cleanList(parsed.subTopics, 6, 48);
  const expandedQueries = cleanList(parsed.expandedQueries, 3, 120);
  const excludeTerms = cleanList(parsed.excludeTerms, 4, 48);
  const venueHints = cleanList(parsed.venueHints, 4, 48);
  return {
    domain,
    summary,
    coreTerms: coreTerms.length ? coreTerms : fallback.coreTerms,
    subTopics,
    expandedQueries: expandedQueries.length ? expandedQueries : fallback.expandedQueries,
    excludeTerms,
    venueHints,
    aiUsed: true,
  };
}

export function computeCitationRate(citationCount, year, currentYear = new Date().getFullYear()) {
  if (!Number.isFinite(citationCount) || citationCount < 0) return null;
  const y = Number.isInteger(year) && year >= 1800 && year <= currentYear + 1 ? year : currentYear;
  const ageYears = Math.max(1, currentYear - y + 1);
  return Math.round((citationCount / ageYears) * 100) / 100;
}

export function extractImpactFactorFromRank(rankObj) {
  if (!rankObj || typeof rankObj !== 'object') return { impactFactor: null, rankLabel: '' };
  const entries = Array.isArray(rankObj.entries) ? rankObj.entries : [];
  let impactFactor = null;
  let zone = '';

  for (const entry of entries) {
    const key = String(entry?.key || '').toLowerCase().trim();
    const rawVal = String(entry?.value ?? '').trim();
    if (!rawVal) continue;

    if (impactFactor === null && /(^if$|^sciif$|^jcrif$|impact|影响因子|2yr_mean_citedness)/i.test(key)) {
      const match = /\d+(?:\.\d+)?/.exec(rawVal);
      if (match) {
        const num = Number(match[0]);
        if (Number.isFinite(num) && num >= 0 && num < 500) impactFactor = Math.round(num * 100) / 100;
      }
    }
    if (!zone && /(sciup|sci|jcr|中科院|分区|ccf)/i.test(key)) {
      if (/(q[1-4]|[1-4]区|top|[abc]类?)/i.test(rawVal)) {
        zone = `${entry.key.toUpperCase()} ${rawVal}`.slice(0, 28);
      }
    }
  }

  return {
    impactFactor,
    rankLabel: zone || cleanStr(rankObj.label, 36),
  };
}

function countTermHits(haystack, term) {
  if (!haystack || !term) return 0;
  const needle = term.toLowerCase().trim();
  if (!needle) return 0;
  if (/^[a-z0-9+.-]+$/i.test(needle) && needle.length <= 4) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(haystack) ? 1 : 0;
  }
  return haystack.includes(needle) ? 1 : 0;
}

export function computeRelevanceScore(paper, plan, originalQuery = '') {
  const title = String(paper?.title || '').toLowerCase();
  const abstract = String(paper?.abstract || '').toLowerCase();
  const venue = String(paper?.venue || '').toLowerCase();
  const combined = `${title} ${abstract}`;

  const corePool = cleanList([
    ...(plan?.coreTerms || []),
    ...extractTokens(originalQuery),
  ], 10, 60);
  const subPool = cleanList(plan?.subTopics || [], 6, 48);
  const expandedTokens = cleanList(
    (plan?.expandedQueries || []).flatMap(q => extractTokens(q)),
    10,
    40,
  );
  const excludePool = cleanList(plan?.excludeTerms || [], 6, 48);
  const venuePool = cleanList(plan?.venueHints || [], 6, 48);

  if (!corePool.length && !expandedTokens.length) {
    return { score: 50, matchedTerms: [] };
  }

  const matched = [];
  const seenMatch = new Set();
  const recordMatch = term => {
    const k = term.toLowerCase();
    if (!seenMatch.has(k) && matched.length < 5) {
      seenMatch.add(k);
      matched.push(term);
    }
  };

  let weightedHits = 0;
  let maxPossible = 0;

  for (const term of corePool) {
    maxPossible += 10;
    const inTitle = countTermHits(title, term);
    const inAbs = countTermHits(abstract, term);
    if (inTitle) {
      weightedHits += 10;
      recordMatch(term);
    } else if (inAbs) {
      weightedHits += 6;
      recordMatch(term);
    }
  }

  for (const term of expandedTokens) {
    if (corePool.some(c => c.toLowerCase() === term.toLowerCase())) continue;
    maxPossible += 4;
    if (countTermHits(title, term)) {
      weightedHits += 4;
      recordMatch(term);
    } else if (countTermHits(abstract, term)) {
      weightedHits += 2.5;
    }
  }

  let bonus = 0;
  for (const term of subPool) {
    if (countTermHits(title, term)) {
      bonus += 5;
      recordMatch(term);
    } else if (countTermHits(abstract, term)) {
      bonus += 2.5;
    }
  }
  for (const hint of venuePool) {
    if (countTermHits(venue, hint)) {
      bonus += 6;
      break;
    }
  }

  // Exact original query phrase bonus
  const exact = cleanStr(originalQuery, 100).toLowerCase();
  if (exact.length >= 4 && title.includes(exact)) bonus += 12;
  else if (exact.length >= 4 && abstract.includes(exact)) bonus += 6;

  let penalty = 0;
  for (const bad of excludePool) {
    if (countTermHits(title, bad)) penalty += 20;
    else if (countTermHits(combined, bad)) penalty += 8;
  }

  const ratio = maxPossible > 0 ? weightedHits / maxPossible : 0.4;
  // Soft curve so strong core matches land around 80-98 and weak matches sit cleanly lower
  const baseScore = Math.round(Math.pow(Math.min(1, ratio), 0.72) * 86 + bonus - penalty);
  return {
    score: Math.max(0, Math.min(100, baseScore)),
    matchedTerms: matched,
  };
}

export function buildAiRankPrompt({ query, criterion, papers }) {
  const compact = (Array.isArray(papers) ? papers : []).slice(0, 40).map(p => ({
    id: p.id,
    title: cleanStr(p.title, 180),
    year: p.year || null,
    venue: cleanStr(p.venue, 80),
    citations: p.citationCount ?? null,
    citationRate: p.citationRate ?? null,
    impactFactor: p.impactFactor ?? null,
    openAccess: Boolean(p.openAccess || p.pdfUrl),
    abstract: cleanStr(p.abstract, 260),
  }));

  return [
    '你是学术文献精排专家。请严格按照用户指定的「排序依据」，对候选论文进行打分和重排序。',
    '只输出严格 JSON，不要包含解释文字或 Markdown 代码块。',
    '输出格式：',
    '{',
    '  "summary": "一句话说明本次排序采用的权衡策略（不超过 70 字）",',
    '  "rankings": [',
    '    { "id": "论文id", "score": 0到100整数, "reason": "一句话推荐理由（不超过 36 字）" }',
    '  ]',
    '}',
    '要求：必须覆盖尽量多的候选论文 id，按 score 从高到低排列；若某项指标缺失，请合理权衡并在 reason 中坦诚注明。',
    '',
    '研究检索词：' + cleanStr(query, 240),
    '用户排序依据：' + cleanStr(criterion, 300),
    '候选论文列表：',
    JSON.stringify(compact),
  ].join('\n');
}

export function normalizeAiRankings(parsed, papers) {
  const validIds = new Set((Array.isArray(papers) ? papers : []).map(p => p.id));
  const raw = Array.isArray(parsed?.rankings) ? parsed.rankings : [];
  const seen = new Set();
  const rankings = [];
  for (const item of raw) {
    const id = cleanStr(String(item?.id ?? ''), 300);
    if (!id || !validIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    const num = Number(item?.score);
    const score = Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : 50;
    const reason = cleanStr(item?.reason, 80);
    rankings.push({ id, score, reason });
  }
  rankings.sort((a, b) => b.score - a.score);
  return {
    summary: cleanStr(parsed?.summary, 140) || '已按你的自定义依据完成智能重排。',
    rankings,
    aiUsed: true,
  };
}

export function rankPapersByCriterionHeuristic(papers, criterion, currentYear = new Date().getFullYear()) {
  const text = cleanStr(criterion, 300).toLowerCase();
  const list = Array.isArray(papers) ? papers : [];

  const wantsReview = /综述|review|survey|overview|进展|脉络|总结/.test(text);
  const wantsRecent = /近年|最新|前沿|近期|202[3-9]|新方法|recent|latest|new/.test(text);
  const wantsClassic = /经典|奠基|开创|高引|引用高|权威|classic|foundational|cited|seminal/.test(text);
  const wantsRate = /引用率|年均|飙升|爆发|热度|velocity|rate/.test(text);
  const wantsIf = /顶刊|影响因子|高分|分区|q1|一区|nature|science|cell|ieee|impact|venue|期刊/.test(text);
  const wantsOa = /开源|开放|免费|pdf|全文|可复现|代码|open|reproduc|code/.test(text);
  const wantsShortlist = /精读|入门|通俗|清晰|tutorial|intro/.test(text);
  const extraTokens = extractTokens(text).filter(t => t.length >= 2);

  const maxCite = Math.max(1, ...list.map(p => Number(p.citationCount) || 0));
  const maxRate = Math.max(1, ...list.map(p => Number(p.citationRate) || 0));
  const maxIf = Math.max(1, ...list.map(p => Number(p.impactFactor) || 0));

  const strategyNotes = [];
  if (wantsRecent) strategyNotes.push('近发表年份');
  if (wantsClassic) strategyNotes.push('总被引/经典度');
  if (wantsRate) strategyNotes.push('年均引用率');
  if (wantsIf) strategyNotes.push('期刊影响因子');
  if (wantsReview) strategyNotes.push('综述/Survey 倾向');
  if (wantsOa) strategyNotes.push('开放获取 PDF');
  if (wantsShortlist) strategyNotes.push('入门友好度');
  if (!strategyNotes.length && extraTokens.length) strategyNotes.push('依据关键词匹配');
  if (!strategyNotes.length) strategyNotes.push('核心相关度与引用综合');

  const rankings = list.map(paper => {
    const title = String(paper?.title || '').toLowerCase();
    const abstract = String(paper?.abstract || '').toLowerCase();
    const blob = `${title} ${abstract}`;
    const reasons = [];

    let score = (Number(paper?.relevanceScore) || 50) * 0.45;

    const paperYear = Number(paper.year);
    const hasYear = Number.isInteger(paperYear) && paperYear >= 1800 && paperYear <= currentYear + 1;
    if (wantsRecent && hasYear) {
      const age = Math.max(0, currentYear - paperYear);
      const boost = Math.max(0, 28 - age * 5);
      score += boost;
      if (age <= 2) reasons.push(`${paperYear} 年新近发表`);
    } else if (hasYear) {
      score += Math.max(0, 10 - Math.max(0, currentYear - paperYear) * 1.5);
    }

    if (wantsClassic) {
      const c = Number(paper.citationCount) || 0;
      score += (c / maxCite) * 32;
      if (c > 0) reasons.push(`总被引 ${c}`);
    }

    if (wantsRate) {
      const r = Number(paper.citationRate) || 0;
      score += (r / maxRate) * 30;
      if (r > 0) reasons.push(`年均被引 ${r}/年`);
    }

    if (wantsIf) {
      const inf = Number(paper.impactFactor);
      if (Number.isFinite(inf) && inf > 0) {
        score += (inf / maxIf) * 32;
        reasons.push(`IF ${inf}`);
      } else if (/nature|science|cell|ieee|acm|neurips|icml|iclr|cvpr|proceedings/.test(String(paper.venue || '').toLowerCase())) {
        score += 18;
        reasons.push('代表性期刊/会议');
      }
    }

    if (wantsReview) {
      if (/\b(survey|review|tutorial|overview|comprehensive)\b|综述|进展/.test(title)) {
        score += 26;
        reasons.push('标题含综述/Survey');
      } else if (/\b(survey|review|overview)\b|综述/.test(abstract)) {
        score += 12;
        reasons.push('摘要涉及领域综述');
      }
    }

    if (wantsOa && (paper.openAccess || paper.pdfUrl)) {
      score += 18;
      reasons.push('开放获取可直下 PDF');
    }

    if (wantsShortlist && /\b(tutorial|introduction|guide|primer|survey)\b|入门|导论/.test(blob)) {
      score += 14;
      reasons.push('适合入门精读');
    }

    const hitExtras = [];
    for (const tok of extraTokens) {
      if (countTermHits(title, tok)) { score += 10; hitExtras.push(tok); }
      else if (countTermHits(abstract, tok)) { score += 5; hitExtras.push(tok); }
    }
    if (hitExtras.length) reasons.push(`契合“${hitExtras.slice(0, 2).join('、')}”`);

    if (!reasons.length && Number.isFinite(paper.relevanceScore)) {
      reasons.push(`核心相关度 ${paper.relevanceScore}%`);
    }

    return {
      id: paper.id,
      score: Math.max(0, Math.min(100, Math.round(score))),
      reason: reasons.slice(0, 2).join(' · ') || '综合指标靠前',
    };
  }).sort((a, b) => b.score - a.score);

  return {
    summary: `本地规则重排（未连接 Agent）：已侧重「${strategyNotes.slice(0, 3).join(' + ')}」。接入 Agent 后可进行深度语义判读。`,
    rankings,
    aiUsed: false,
  };
}

function compareNullableDesc(a, b, tieBreak) {
  const hasA = Number.isFinite(a);
  const hasB = Number.isFinite(b);
  if (hasA && hasB) {
    if (b !== a) return b - a;
    return tieBreak();
  }
  if (hasA) return -1;
  if (hasB) return 1;
  return tieBreak();
}

export function sortPapers(results, sortKey = 'relevance', aiRankMap = null) {
  const list = [...(Array.isArray(results) ? results : [])];
  const byTitle = (a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN');
  const byRel = (a, b) => compareNullableDesc(
    Number.isFinite(a.relevanceScore) ? a.relevanceScore : null,
    Number.isFinite(b.relevanceScore) ? b.relevanceScore : null,
    () => compareNullableDesc(a.citationCount, b.citationCount, () => byTitle(a, b)),
  );

  return list.sort((a, b) => {
    switch (sortKey) {
      case 'ai': {
        const ra = aiRankMap?.get?.(a.id)?.score ?? null;
        const rb = aiRankMap?.get?.(b.id)?.score ?? null;
        return compareNullableDesc(ra, rb, () => byRel(a, b));
      }
      case 'citationRate':
        return compareNullableDesc(a.citationRate, b.citationRate, () => byRel(a, b));
      case 'citations':
        return compareNullableDesc(a.citationCount, b.citationCount, () => byRel(a, b));
      case 'impactFactor':
        return compareNullableDesc(a.impactFactor, b.impactFactor, () => byRel(a, b));
      case 'year':
        return compareNullableDesc(a.year, b.year, () => byRel(a, b));
      case 'relevance':
      default:
        return byRel(a, b);
    }
  });
}
