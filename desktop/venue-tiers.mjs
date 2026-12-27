const clean = (value, max = 200) => typeof value === 'string'
  ? value.replace(/\s+/g, ' ').trim().slice(0, max)
  : '';

const TOP_JOURNAL_PATTERNS = [
  /^nature$/i,
  /^nature\s+(communications|methods|biotechnology|machine intelligence|plants|medicine|physics|chemistry|genetics|neuroscience|materials|energy|food|ecology|sustainability|climate change|microbiology|electronics|computational science|catalysis|photonics|nanotechnology)/i,
  /^science$/i,
  /^science\s+(advances|robotics|immunology|signaling|translational medicine)/i,
  /^cell$/i,
  /^cell\s+(reports|systems|metabolism|stem cell|host|genomics|chemical biology)/i,
  /^pnas$|^proceedings of the national academy of sciences/i,
  /^the lancet|^lancet\b|^new england journal of medicine|^nejm$|^jama\b|^bmj\b/i,
  /^ieee transactions on\s+(pattern analysis|automatic control|neural networks|image processing|signal processing|information theory|cybernetics|knowledge and data engineering|software engineering|robotics|communications|medical imaging|multimedia|fuzzy systems|industrial informatics|geoscience and remote sensing|visualization and computer graphics)/i,
  /^ieee tpami$|^ieee tac$|^ieee tnnls$|^ieee tip$|^ieee tsp$|^ieee tit$|^ieee tkde$|^ieee tro$|^ieee tmi$|^ieee tgrs$/i,
  /^proceedings of the ieee$/i,
  /^acm computing surveys$|^acm transactions on\s+(graphics|computer systems|database systems|information systems|software engineering|intelligent systems|embedded computing|mathematical software)/i,
  /^journal of machine learning research$|^jmlr$|^artificial intelligence$|^international journal of computer vision$|^ijcv$/i,
  /^automatica$|^siam review$|^siam journal on/i,
  /^physical review letters$|^reviews of modern physics$|^chemical reviews$|^journal of the american chemical society$|^angewandte chemie/i,
  // Agriculture, Plant Science & Life Science top journals
  /^the plant cell$|^plant cell$|^plant physiology$|^new phytologist$|^molecular plant$|^plant biotechnology journal$|^plant journal$|^the plant journal$|^plant phenomics$/i,
  /^computers and electronics in agriculture$|^agricultural systems$|^field crops research$|^agronomy for sustainable development$|^remote sensing of environment$|^isprs journal of photogrammetry/i,
  /^journal of experimental botany$|^trends in plant science$|^annual review of plant biology$|^global change biology$/i,
];

const TOP_CONF_PATTERNS = [
  /\b(neurips|nips|advances in neural information processing systems)\b/i,
  /\b(icml|international conference on machine learning)\b/i,
  /\b(iclr|international conference on learning representations)\b/i,
  /\b(cvpr|computer vision and pattern recognition)\b/i,
  /\b(iccv|international conference on computer vision)\b/i,
  /\b(eccv|european conference on computer vision)\b/i,
  /\b(aaai|association for the advancement of artificial intelligence)\b/i,
  /\b(ijcai|international joint conference on artificial intelligence)\b/i,
  /\b(acl|association for computational linguistics)\b/i,
  /\b(emnlp|empirical methods in natural language processing)\b/i,
  /\b(naacl|coling)\b/i,
  /\b(kdd|sigkdd|knowledge discovery and data mining)\b/i,
  /\b(sigir|www|the web conference|wsdm|icde|vldb|pvldb|sigmod)\b/i,
  /\b(siggraph|chi|uist|ubicomp|mobicom|sigcomm|nsdi|sosp|osdi|asplos|isca|micro|hpca)\b/i,
  /\b(icse|fse|ase|issta|ccs|s&p|sp|usenix security|ndss|stoc|focs|soda|popl|pldi)\b/i,
  /\b(icra|iros|rss|corl|miccai)\b/i,
];

const AUTHORITATIVE_PATTERNS = [
  /\bieee transactions\b|\bacm transactions\b|\bspringer nature\b/i,
  /\bjournal of\b.*\b(machine learning|artificial intelligence|agricultural|agronomy|control|robotics|optimization|statistical|computational)/i,
  /\b(bioinformatics|nucleic acids research|genome research|genome biology|plos biology|plos computational biology|elife)\b/i,
  /\b(international journal of forecasting|neural computation|pattern recognition|information sciences|expert systems with applications|knowledge-based systems|applied soft computing)\b/i,
  /\b(agronomy|horticulture research|food chemistry|postharvest biology and technology|soil biology and biochemistry|european journal of agronomy|precision agriculture|biosystems engineering|frontiers in plant science)\b/i,
  /\b(interspeech|icassp|cikm|ecml|pkdd|wacv|bmvc|iros|cdc|acc)\b/i,
];

export function classifyVenueTier(venue) {
  const name = clean(venue, 200);
  if (!name || /^(arxiv|biorxiv|medrxiv|ssrn|preprints|网页)$/i.test(name)) {
    return { tier: '', label: '', weight: 0 };
  }
  if (TOP_JOURNAL_PATTERNS.some(re => re.test(name))) {
    return { tier: 'top-journal', label: '顶刊', weight: 32 };
  }
  if (TOP_CONF_PATTERNS.some(re => re.test(name))) {
    return { tier: 'top-conf', label: '顶会', weight: 30 };
  }
  if (AUTHORITATIVE_PATTERNS.some(re => re.test(name))) {
    return { tier: 'authoritative', label: '权威', weight: 18 };
  }
  return { tier: '', label: '', weight: 0 };
}

export function computeAuthorityScore(paper) {
  const tierInfo = classifyVenueTier(paper?.venue);
  const cites = Math.max(0, Number(paper?.citationCount) || 0);
  const rate = Math.max(0, Number(paper?.citationRate) || 0);
  const impact = Number.isFinite(paper?.impactFactor) && paper.impactFactor > 0 ? paper.impactFactor : 0;
  const citeScore = cites > 0 ? Math.min(28, Math.log10(1 + cites) * 9.5) : 0;
  const rateScore = rate > 0 ? Math.min(18, Math.log10(1 + rate) * 10) : 0;
  const ifScore = impact > 0 ? Math.min(22, Math.log10(1 + impact) * 16) : 0;
  const idBonus = paper?.doi ? 4 : paper?.arxiv ? 2 : 0;
  const isWebOnly = paper?.source === '网页' && !(paper?.sources || []).some(s => s !== '网页');
  const score = Math.round(Math.min(100, tierInfo.weight + citeScore + rateScore + ifScore + idBonus - (isWebOnly ? 10 : 0)));
  return Math.max(0, score);
}

export function buildSynthesisPrompt({ query, papers }) {
  const items = (Array.isArray(papers) ? papers : []).slice(0, 18).map((p, idx) => ({
    index: idx + 1,
    title: clean(p.title, 180),
    year: p.year || null,
    venue: clean(p.venue, 80),
    venueTier: p.venueTierLabel || classifyVenueTier(p.venue).label || '',
    citationCount: p.citationCount ?? null,
    openAccess: Boolean(p.openAccess),
    abstract: clean(p.abstract, 300),
  }));

  return [
    '你是学术文献综述助手。请仅依据提供的公开题录与摘要元数据，生成简洁、客观、带数字编号引用的「领域速览综述」。',
    '严禁捏造未提供的论文、数据或结论；所有结论都必须标注对应的 [index] 引用编号。',
    '只输出严格 JSON，不要包含解释文字或 Markdown 代码块。',
    '字段规范：',
    '{',
    '  "overview": "2~3句概括该领域当前主流研究脉络与代表性顶刊/顶会布局（带 [1] 等引用）",',
    '  "keyThemes": [',
    '    { "label": "核心方向名（不超过12字）", "detail": "一句话要点（不超过65字）", "citations": [1, 2] }',
    '  ],',
    '  "seminalWorks": [',
    '    { "index": 1, "note": "为何值得精读（不超过40字）" }',
    '  ],',
    '  "openQuestions": ["1~3条值得继续深挖的空白或可落地切入点"]',
    '}',
    '',
    '研究检索词：' + clean(query, 240),
    '候选文献元数据（编号从 1 开始）：',
    JSON.stringify(items),
  ].join('\n');
}

export function normalizeSynthesis(parsed, papers) {
  const count = Math.min(18, Array.isArray(papers) ? papers.length : 0);
  const validIdx = n => Number.isInteger(n) && n >= 1 && n <= count;
  if (!parsed || typeof parsed !== 'object' || !clean(parsed.overview, 600)) {
    return synthesizePapersHeuristic(papers);
  }
  const keyThemes = (Array.isArray(parsed.keyThemes) ? parsed.keyThemes : [])
    .slice(0, 4)
    .map(t => ({
      label: clean(t?.label, 30),
      detail: clean(t?.detail, 140),
      citations: [...new Set((Array.isArray(t?.citations) ? t.citations : []).map(Number).filter(validIdx))].slice(0, 4),
    }))
    .filter(t => t.label && t.detail);

  const seminalWorks = (Array.isArray(parsed.seminalWorks) ? parsed.seminalWorks : [])
    .map(w => ({ index: Number(w?.index), note: clean(w?.note, 90) }))
    .filter(w => validIdx(w.index) && w.note)
    .slice(0, 4);

  const openQuestions = (Array.isArray(parsed.openQuestions) ? parsed.openQuestions : [])
    .map(q => clean(String(q ?? ''), 120))
    .filter(Boolean)
    .slice(0, 3);

  return {
    overview: clean(parsed.overview, 520),
    keyThemes,
    seminalWorks,
    openQuestions,
    aiUsed: true,
    indexedIds: (papers || []).slice(0, count).map(p => p.id),
  };
}

export function synthesizePapersHeuristic(papers, query = '') {
  const list = (Array.isArray(papers) ? papers : []).slice(0, 18);
  const indexedIds = list.map(p => p.id);
  if (!list.length) {
    return {
      overview: '暂无可汇总的文献。',
      keyThemes: [],
      seminalWorks: [],
      openQuestions: [],
      aiUsed: false,
      indexedIds: [],
    };
  }

  const withIdx = list.map((p, i) => ({
    index: i + 1,
    paper: p,
    tier: p.venueTierLabel || classifyVenueTier(p.venue).label,
    cites: Number(p.citationCount) || 0,
    year: Number(p.year) || 0,
  }));

  const topVenueItems = withIdx.filter(x => x.tier === '顶刊' || x.tier === '顶会');
  const mostCited = [...withIdx].sort((a, b) => b.cites - a.cites).slice(0, 3);
  const recent = [...withIdx].filter(x => x.year >= 2023).sort((a, b) => b.year - a.year).slice(0, 3);
  const surveys = withIdx.filter(x => /\b(survey|review|tutorial|overview)\b|综述/i.test(`${x.paper.title} ${x.paper.abstract}`)).slice(0, 3);

  const refs = arr => arr.length ? arr.map(x => `[${x.index}]`).join('') : '[1]';
  const overviewParts = [
    `共基于当前召回的前 ${list.length} 篇公开元数据生成本地速览${query ? `（主题：${clean(query, 40)}）` : ''}。`,
    topVenueItems.length
      ? `已命中 ${topVenueItems.length} 篇顶刊/顶会代表作${refs(topVenueItems.slice(0, 3))}。`
      : '当前批未标注顶刊/顶会，可开启深度扩搜或通过学术浏览器补充权威出处。',
    mostCited[0]?.cites > 0 ? `最高被引文献达 ${mostCited[0].cites} 次${refs([mostCited[0]])}。` : '',
  ].filter(Boolean);

  const keyThemes = [];
  if (surveys.length) {
    keyThemes.push({
      label: '综述与脉络',
      detail: '建议先读综述类文献快速对齐术语、评估基准与常见瓶颈。',
      citations: surveys.map(x => x.index),
    });
  }
  if (topVenueItems.length) {
    keyThemes.push({
      label: '顶刊与顶会',
      detail: '代表该领域公认评审水准与核心方法论演进。',
      citations: topVenueItems.slice(0, 4).map(x => x.index),
    });
  }
  if (recent.length) {
    keyThemes.push({
      label: '近三年新进展',
      detail: '聚焦 2023 年以来发表的最新模型与工程应用方向。',
      citations: recent.map(x => x.index),
    });
  }

  const seminalWorks = mostCited.filter(x => x.cites > 0 || x.tier).slice(0, 3).map(x => ({
    index: x.index,
    note: [x.tier, x.cites > 0 ? `被引 ${x.cites}` : '', x.year || ''].filter(Boolean).join(' · ') || '综合权重靠前',
  }));

  const oaCount = list.filter(p => p.openAccess).length;
  const openQuestions = [
    `当前列表中 ${oaCount} 篇标记为合法开放获取，可直接下载全文精读；其余闭源文献可通过学术浏览器结合校园网查阅。`,
    '接入可用 Agent 后，可对摘要做更细粒度的观点归类、争议点提炼与空白选题建议。',
  ];

  return {
    overview: overviewParts.join(''),
    keyThemes,
    seminalWorks,
    openQuestions,
    aiUsed: false,
    indexedIds,
  };
}

// Executed ONLY on explicit user click inside the sandboxed Academic Browser window.
// Reads ONLY standard public bibliographic <meta> tags (Highwire/Google Scholar/Dublin Core/OG).
// Never extracts paywalled article body text or bypasses login/CAPTCHA.
export const EXTRACT_BIBLIO_META_SCRIPT = `(() => {
  const metas = [...document.querySelectorAll('meta')];
  const getAll = names => metas
    .filter(m => names.includes((m.getAttribute('name') || m.getAttribute('property') || '').toLowerCase()))
    .map(m => (m.getAttribute('content') || '').trim())
    .filter(Boolean);
  const first = names => getAll(names)[0] || '';
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
  const rawUrl = canonical && /^https?:\\/\\//i.test(canonical) ? canonical : location.href;
  const host = (() => { try { return new URL(rawUrl).hostname.toLowerCase(); } catch { return ''; } })();
  const path = (() => { try { return new URL(rawUrl).pathname.toLowerCase(); } catch { return ''; } })();
  const isSearchPage =
    (host.includes('scholar.google.') && path.startsWith('/scholar')) ||
    (host.includes('pubmed.ncbi.nlm.nih.gov') && (path === '/' || !/\\/\\d+\\/?$/.test(path))) ||
    (host.includes('semanticscholar.org') && path.startsWith('/search')) ||
    (host.includes('dblp.org') && path.startsWith('/search')) ||
    (host.includes('xueshu.baidu.com') && path.startsWith('/s')) ||
    (host.includes('kns.cnki.net') && path.includes('defaultresult')) ||
    (host.includes('wanfangdata.com.cn') && path.includes('paper?'));
  const title = first(['citation_title', 'dc.title', 'og:title', 'twitter:title']) || document.title || '';
  const authors = getAll(['citation_author', 'dc.creator', 'author']).slice(0, 20);
  const venue = first(['citation_journal_title', 'citation_conference_title', 'citation_book_title', 'citation_publisher', 'dc.source', 'og:site_name']);
  const dateRaw = first(['citation_publication_date', 'citation_online_date', 'citation_date', 'dc.date', 'article:published_time']);
  const yearMatch = /\\b(19|20)\\d{2}\\b/.exec(dateRaw);
  const doi = first(['citation_doi', 'dc.identifier', 'prism.doi', 'doi']).replace(/^doi:\\s*/i, '').replace(/^https?:\\/\\/(?:dx\\.)?doi\\.org\\//i, '');
  const pdfMeta = first(['citation_pdf_url']);
  const arxivMatch = /arxiv\\.org\\/(?:abs|pdf)\\/([^?#]+?)(?:\\.pdf)?$/i.exec(rawUrl);
  const pageHost = (() => { try { return new URL(location.href).hostname.toLowerCase(); } catch { return ''; } })();
  const isOaHostname = h => ['arxiv.org', 'europepmc.org', 'pmc.ncbi.nlm.nih.gov', 'doaj.org', 'biorxiv.org', 'medrxiv.org', 'openreview.net', 'aclanthology.org', 'proceedings.mlr.press', 'openaccess.thecvf.com'].some(d => h === d || h.endsWith('.' + d));
  const isPublicOaHost = isOaHostname(pageHost);
  const abstract = isPublicOaHost ? first(['citation_abstract', 'dc.description', 'description', 'og:description']).slice(0, 2000) : '';
  return {
    isSearchPage,
    title: title.replace(/\\s+/g, ' ').trim().slice(0, 400),
    authors,
    year: yearMatch ? Number(yearMatch[0]) : null,
    venue: venue.replace(/\\s+/g, ' ').trim().slice(0, 200),
    doi: /^10\\.\\d{4,9}\\/\\S+$/.test(doi) ? doi.toLowerCase() : '',
    arxiv: arxivMatch ? arxivMatch[1] : '',
    abstract: abstract.replace(/\\s+/g, ' ').trim(),
    url: /^https?:\\/\\//i.test(rawUrl) ? rawUrl : location.href,
    pdfUrl: isPublicOaHost && pdfMeta && /^https?:\\/\\//i.test(pdfMeta) ? pdfMeta : '',
    openAccess: Boolean(isPublicOaHost && pdfMeta),
    source: '学术浏览器采集',
  };
})()`;
