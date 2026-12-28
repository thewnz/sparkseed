import { errorText, zhCompare } from './ui-utils.mjs';
import { readPageCache, writePageCache } from './page-cache.mjs';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { safeGet, safeRemove, safeSet } from './safe-storage.mjs';
import { isMobileRuntime } from './platform.mjs';
import './paper-search.css';

const api = window.recorder;
const sources = [
  ['openalex', 'OpenAlex', '全球综合学术图谱（2.5亿+文献）'],
  ['crossref', 'Crossref', '国际期刊与出版商 DOI 索引'],
  ['semantic', 'Semantic Scholar', 'AI 语义学术图谱'],
  ['pubmed', 'PubMed', '生物医学与临床核心索引'],
  ['europepmc', 'Europe PMC', '欧洲生命科学开放全文库'],
  ['dblp', 'DBLP', '计算机科学顶会与期刊索引'],
  ['doaj', 'DOAJ', '全球同行评议开放获取期刊'],
  ['openaire', 'OpenAIRE', '欧洲开放科学科研成果库'],
  ['arxiv', 'arXiv', '物理/数学/计算机预印本'],
  ['openreview', 'OpenReview', 'ICLR/NeurIPS/ICML 顶会评审与论文'],
  ['biorxiv', 'bioRxiv/medRxiv', '生命科学与医学预印本'],
  ['hal', 'HAL', '欧洲多学科开放学术档案'],
  ['datacite', 'DataCite', '全球论文、数据集与预印本 DOI'],
  ['zenodo', 'Zenodo', 'CERN 开放论文、会议与数据集'],
  ['eric', 'ERIC', '教育科学、心理与社科文献库'],
  ['plos', 'PLOS', 'PLOS 全系列开放获取期刊'],
  ['core', 'CORE', '全球高校与机构开放仓储（3亿+）'],
  ['web', '网页检索', '全网学术页面补充检索'],
];
const defaults = sources.filter(([id]) => id !== 'web').map(([id]) => id);
const SCOPE_PRESETS = [
  ['all', '全部 18 源', sources.map(([id]) => id)],
  ['academic', '学术全库 (17)', defaults],
  ['cs', 'AI / 计算机', ['openalex', 'semantic', 'dblp', 'arxiv', 'openreview', 'hal', 'zenodo']],
  ['bio', '生医 / 生命', ['pubmed', 'europepmc', 'biorxiv', 'plos', 'openalex', 'crossref', 'doaj']],
  ['social', '人文 / 社科 / 教育', ['openalex', 'crossref', 'eric', 'doaj', 'hal', 'openaire', 'core']],
  ['preprint', '预印本与开放库', ['arxiv', 'openreview', 'biorxiv', 'hal', 'zenodo', 'datacite', 'core']],
];
const statusText = row => row.status === 'ok' ? row.count + ' 条' : row.status === 'empty' ? '0 条'
  : row.status === 'error' ? '限流/异常' : '检索中';

const SORT_OPTIONS = [
  ['relevance', '相关度'],
  ['citationRate', '年均引用率'],
  ['citations', '总被引'],
  ['impactFactor', '影响因子'],
  ['year', '最新年份'],
  ['ai', 'AI 自定义'],
];

const AI_SORT_PRESETS = [
  '优先近年顶刊综述',
  '经典奠基高引论文',
  '开源可复现与 PDF',
  '年均热度飙升前沿',
  '入门综述',
];

const ENGINE_GROUPS = [
  {
    group: '国际索引与出版商',
    items: [
      ['Google Scholar', q => 'https://scholar.google.com/scholar?q=' + encodeURIComponent(q)],
      ['IEEE Xplore', q => 'https://ieeexplore.ieee.org/search/searchresult.jsp?newsearch=true&queryText=' + encodeURIComponent(q)],
      ['ACM DL', q => 'https://dl.acm.org/action/doSearch?AllField=' + encodeURIComponent(q)],
      ['ScienceDirect', q => 'https://www.sciencedirect.com/search?qs=' + encodeURIComponent(q)],
      ['SpringerLink', q => 'https://link.springer.com/search?query=' + encodeURIComponent(q)],
      ['Nature', q => 'https://www.nature.com/search?q=' + encodeURIComponent(q)],
      ['Wiley', q => 'https://onlinelibrary.wiley.com/action/doSearch?AllField=' + encodeURIComponent(q)],
      ['PubMed', q => 'https://pubmed.ncbi.nlm.nih.gov/?term=' + encodeURIComponent(q)],
      ['Semantic Scholar', q => 'https://www.semanticscholar.org/search?q=' + encodeURIComponent(q)],
      ['DBLP', q => 'https://dblp.org/search?q=' + encodeURIComponent(q)],
      ['CORE', q => 'https://core.ac.uk/search?q=' + encodeURIComponent(q)],
    ],
  },
  {
    group: '预印本与开放库',
    items: [
      ['arXiv', q => 'https://arxiv.org/search/?query=' + encodeURIComponent(q) + '&searchtype=all'],
      ['OpenReview', q => 'https://openreview.net/search?term=' + encodeURIComponent(q)],
      ['bioRxiv', q => 'https://www.biorxiv.org/search/' + encodeURIComponent(q)],
      ['medRxiv', q => 'https://www.medrxiv.org/search/' + encodeURIComponent(q)],
      ['SSRN', q => 'https://papers.ssrn.com/sol3/results.cfm?txtKey_Words=' + encodeURIComponent(q)],
      ['HAL', q => 'https://hal.science/search/index?q=' + encodeURIComponent(q)],
    ],
  },
  {
    group: '中文文献库',
    items: [
      ['知网 CNKI', q => 'https://kns.cnki.net/kns8s/defaultresult/index?kw=' + encodeURIComponent(q)],
      ['万方数据', q => 'https://s.wanfangdata.com.cn/paper?q=' + encodeURIComponent(q)],
      ['维普 VIP', q => 'https://qikan.cqvip.com/Qikan/Search/Index?key=' + encodeURIComponent(q)],
      ['百度学术', q => 'https://xueshu.baidu.com/s?wd=' + encodeURIComponent(q)],
      ['ChinaXiv', q => 'https://chinaxiv.org/search.htm?q=' + encodeURIComponent(q)],
      ['国家哲社', q => 'https://www.ncpssd.org/Literature/articlelist.aspx?sType=0&sKey=' + encodeURIComponent(q)],
    ],
  },
];
const ENGINE_LINKS = ENGINE_GROUPS.flatMap(g => g.items);

const HISTORY_KEY = 'sparkseed:paper-search-history';

function buildExistingPaperIndex(existingPapers) {
  const byDoi = new Map();
  const byArxiv = new Map();
  const byTitle = new Map();
  for (const p of existingPapers || []) {
    const doi = (p.doi || '').trim().toLowerCase();
    const arxiv = (p.arxiv_id || '').trim().toLowerCase();
    const title = (p.title || '').trim().toLowerCase();
    if (doi && !byDoi.has(doi)) byDoi.set(doi, p);
    if (arxiv && !byArxiv.has(arxiv)) byArxiv.set(arxiv, p);
    if (title && !byTitle.has(title)) byTitle.set(title, p);
  }
  return { byDoi, byArxiv, byTitle };
}

function matchExistingPaper(item, index) {
  if (!index) return null;
  const doi = (item.doi || '').trim().toLowerCase();
  if (doi && index.byDoi.has(doi)) return index.byDoi.get(doi);
  const arxiv = (item.arxiv || '').trim().toLowerCase();
  if (arxiv && index.byArxiv.has(arxiv)) return index.byArxiv.get(arxiv);
  const title = (item.title || '').trim().toLowerCase();
  if (title && index.byTitle.has(title)) return index.byTitle.get(title);
  return null;
}

function compareNullableDesc(a, b, fallback) {
  const hasA = Number.isFinite(a);
  const hasB = Number.isFinite(b);
  if (hasA && hasB && b !== a) return b - a;
  if (hasA && !hasB) return -1;
  if (!hasA && hasB) return 1;
  return fallback();
}

function blendedScore(item) {
  const rel = Number.isFinite(item.relevanceScore) ? item.relevanceScore : 50;
  const auth = Number.isFinite(item.authorityScore) ? item.authorityScore : 0;
  return rel * 0.62 + auth * 0.38;
}

function formatCopyCitation(item) {
  const authors = Array.isArray(item.authors) && item.authors.length ? item.authors.slice(0, 5).join(', ') : '';
  const url = item.url || (item.doi ? 'https://doi.org/' + item.doi : '');
  return [authors, item.year ? `(${item.year})` : '', item.title, item.venue, item.doi ? `DOI: ${item.doi}` : '', url]
    .filter(Boolean).join('. ');
}

function normalizeBrowserUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) return 'https://' + trimmed;
  return trimmed;
}

const Result = memo(function Result({
  item, existing, open, highlighted, importing, aiInfo, aiRankPosition,
  toggle, collect, openExisting, openInBrowser, openLink, onCopy,
}) {
  const authorList = Array.isArray(item.authors) ? item.authors : [];
  const relScore = Number.isFinite(item.relevanceScore) ? item.relevanceScore : null;
  const citeRate = Number.isFinite(item.citationRate) ? item.citationRate : null;
  const impactFactor = Number.isFinite(item.impactFactor) ? item.impactFactor : null;
  const hasHighRel = relScore !== null && relScore >= 82;
  const isOa = item.openAccess === true;
  const accessUrl = item.url || (item.doi ? 'https://doi.org/' + item.doi : '');
  const tierLabel = item.venueTierLabel || '';

  return <article
    id={'sr-' + encodeURIComponent(item.id)}
    className="search-result"
    data-open={open || undefined}
    data-oa={isOa ? 'true' : 'false'}
    data-highlighted={highlighted || undefined}
    data-ai-top={aiRankPosition && aiRankPosition <= 3 || undefined}
  >
    <div className="search-result-main">
      <div className="search-result-text">
        <button className="search-result-title" type="button" aria-expanded={open} onClick={toggle}>
          {aiRankPosition && <span className="ai-rank-order">#{aiRankPosition}</span>}
          {item.title}
        </button>
        <p className="search-result-meta">
          {[authorList.slice(0, 3).join('、') + (authorList.length > 3 ? ' 等' : ''), item.year, item.venue]
            .filter(Boolean).join(' · ') || '作者与出处未提供'}
        </p>

        {!isOa && accessUrl && (
          <p className="search-copyright-link">
            <span className="copyright-tag">版权受限</span>
            <button type="button" className="link-inline" onClick={() => openInBrowser(accessUrl)}>
              {accessUrl}
            </button>
          </p>
        )}

        {aiInfo?.reason && (
          <p className="search-ai-reason">
            <Icon name="spark" />
            <span><strong>AI 评分 {aiInfo.score}</strong> · {aiInfo.reason}</span>
          </p>
        )}

        <div className="search-result-tags">
          {tierLabel && (
            <span className="venue-tier-chip" data-tier={item.venueTier || 'authoritative'}>
              {tierLabel}
            </span>
          )}
          {relScore !== null && (
            <span className="metric-chip" data-kind="relevance" data-high={hasHighRel || undefined}
              title={item.matchedTerms?.length ? `命中核心词：${item.matchedTerms.join('、')}` : '与核心领域的匹配度'}>
              相关度 {relScore}%
            </span>
          )}
          {impactFactor !== null && (
            <span className="metric-chip" data-kind="impact"
              title={item.metricSource ? `来源：${item.metricSource}${item.rankLabel ? ' · ' + item.rankLabel : ''}` : '期刊影响力指标'}>
              IF {impactFactor}
              {item.rankLabel && !/2yr均引/.test(item.rankLabel) ? ` · ${item.rankLabel}` : ''}
            </span>
          )}
          {citeRate !== null && citeRate > 0 && (
            <span className="metric-chip" data-kind="rate" title="按发表年份折算的年均被引速率">
              年均 {citeRate}/年
            </span>
          )}
          {item.citationCount > 0 && (
            <span className="search-cites">总被引 {item.citationCount}</span>
          )}
          {(item.sources || [item.source]).map(name => <span className="source-chip" key={name}>{name}</span>)}
          {isOa && <span className="source-chip" data-badge="oa">开放获取 PDF</span>}
          {!isOa && <span className="source-chip" data-badge="restricted">版权受限</span>}
          {existing && <span className="source-chip" data-badge="saved">已收录</span>}
        </div>
      </div>

      <div className="search-result-actions">
        {accessUrl && (
          <button className="quiet icon-label" type="button"
            title={isOa ? '打开原文' : '打开官方地址'}
            onClick={() => openInBrowser(accessUrl)}>
            <Icon name="web" />{isOa ? '浏览器' : '官方地址'}
          </button>
        )}
        {existing ? (
          <button className="quiet icon-label" type="button" onClick={() => openExisting(existing)}>
            <Icon name="book" />打开研读
          </button>
        ) : (
          <button className="search-collect-btn icon-label" type="button" disabled={Boolean(importing)} onClick={() => collect(item)}>
            <Icon name="import" />
            {importing === item.id ? '正在处理…' : (isOa && item.pdfUrl) ? '收录 PDF' : '仅存链接'}
          </button>
        )}
      </div>
    </div>

    {open && <div className="search-result-detail">
      {isOa ? (
        item.abstract ? <p className="search-result-abstract">{item.abstract}</p> : <p className="muted">暂无摘要</p>
      ) : (
        <p className="search-copyright-notice">
          版权受限
        </p>
      )}
      <dl>
        {item.matchedTerms?.length > 0 && <div><dt>命中</dt><dd>{item.matchedTerms.join(' · ')}</dd></div>}
        {item.doi && <div><dt>DOI</dt><dd className="meta-mono-value">{item.doi}</dd></div>}
        {item.arxiv && <div><dt>arXiv</dt><dd className="meta-mono-value">{item.arxiv}</dd></div>}
        {item.venue && <div><dt>出处</dt><dd>{item.venue}{item.metricSource ? `（指标来源：${item.metricSource}）` : ''}</dd></div>}
        {accessUrl && <div><dt>地址</dt><dd className="meta-mono-value">{accessUrl}</dd></div>}
      </dl>
      <div className="inline-actions">
        {accessUrl && <button className="quiet icon-label" type="button" onClick={() => onCopy(accessUrl, '已复制官方访问地址。')}>
          <Icon name="copy" />复制地址
        </button>}
        <button className="quiet icon-label" type="button" onClick={() => onCopy(formatCopyCitation(item), '已复制引用题录。')}>
          <Icon name="copy" />复制引用
        </button>
        {accessUrl && <button className="quiet icon-label" type="button" onClick={() => openLink(accessUrl)}>
          <Icon name="external" />系统浏览器打开
        </button>}
        {isOa && item.pdfUrl && <button className="quiet icon-label" type="button" onClick={() => openLink(item.pdfUrl)}>
          <Icon name="document" />查看开放 PDF
        </button>}
      </div>
    </div>}
  </article>;
});

const keysOf = value => ({
  semantic: Boolean(value?.hasSemanticKey),
  openalex: Boolean(value?.hasOpenAlexKey),
  pubmed: Boolean(value?.hasPubMedKey),
  core: Boolean(value?.hasCoreKey),
  tavily: Boolean(value?.hasTavilyKey),
  brave: Boolean(value?.hasBraveKey),
});

export function PaperSearch({ openPaper, existingPapers = [] }) {
  const [query, setQuery] = useState('');
  const [cachedConfig] = useState(() => readPageCache('paper-search-config'));
  const [selected, setSelected] = useState(() => (cachedConfig?.sources?.length ? cachedConfig.sources : defaults));
  const [useAiDomain, setUseAiDomain] = useState(true);
  const [searchDepth, setSearchDepth] = useState('standard');
  const [onlyTopVenue, setOnlyTopVenue] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [rawHitCount, setRawHitCount] = useState(0);
  const [flagshipCount, setFlagshipCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [domainPlan, setDomainPlan] = useState(null);
  const [domainDirty, setDomainDirty] = useState(false);
  const [domainExpanded, setDomainExpanded] = useState(true);
  const [newCoreTerm, setNewCoreTerm] = useState('');
  const [stage, setStage] = useState('');
  const [results, setResults] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [metricsBusy, setMetricsBusy] = useState(false);
  const [metricsLoaded, setMetricsLoaded] = useState(false);
  const [onlyOa, setOnlyOa] = useState(false);
  const [yearMin, setYearMin] = useState(0);
  const [sourceFilter, setSourceFilter] = useState('');
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'matrix'
  const [resultSort, setResultSort] = useState('relevance');
  const [showAiSortBar, setShowAiSortBar] = useState(false);
  const [aiCriterion, setAiCriterion] = useState('');
  const [aiRankBusy, setAiRankBusy] = useState(false);
  const [aiRankState, setAiRankState] = useState(null);
  // B: AI synthesis state
  const [synthesis, setSynthesis] = useState(null);
  const [synthBusy, setSynthBusy] = useState(false);
  const [highlightedId, setHighlightedId] = useState('');
  // C: Sandboxed Academic Browser state
  const [showBrowserBar, setShowBrowserBar] = useState(false);
  const [browserState, setBrowserState] = useState({ open: false, url: '', title: '', canGoBack: false, canGoForward: false });
  const [browserUrlInput, setBrowserUrlInput] = useState('');
  const [capturing, setCapturing] = useState(false);

  const [history, setHistory] = useState(() => {
    try {
      const parsed = JSON.parse(safeGet(HISTORY_KEY, '[]') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [collectedRef, setCollectedRef] = useState(null);
  const [expanded, setExpanded] = useState('');
  const [importing, setImporting] = useState('');
  const [collectedIds, setCollectedIds] = useState(() => new Map());
  const [keys, setKeys] = useState({ semantic: '', openalex: '', pubmed: '', core: '', tavily: '', brave: '' });
  const [hasKeys, setHasKeys] = useState(() => keysOf(cachedConfig));
  const [keyNotice, setKeyNotice] = useState('');
  const request = useRef('');
  const searchEpoch = useRef(0);
  const highlightTimer = useRef(null);
  const input = useRef(null);
  const aiInput = useRef(null);

  useEffect(() => {
    let live = true;
    void api.getPaperSearchConfig?.().then(value => {
      if (value) writePageCache('paper-search-config', value);
      if (!live) return;
      if (value?.sources?.length) setSelected(value.sources);
      setHasKeys(keysOf(value));
    }, () => {});
    void api.getAcademicBrowserState?.().then(st => {
      if (!live || !st) return;
      setBrowserState(st);
      if (st.url) setBrowserUrlInput(st.url);
    }, () => {});
    const offBrowser = api.onAcademicBrowserChanged?.(st => {
      if (!st) return;
      setBrowserState(st);
      if (st.url) setBrowserUrlInput(st.url);
    });
    input.current?.focus();
    return () => { live = false; offBrowser?.(); };
  }, []);

  useEffect(() => {
    const config = readPageCache('paper-search-config');
    if (!config) return;
    writePageCache('paper-search-config', {
      ...config, sources: selected,
      hasSemanticKey: hasKeys.semantic, hasOpenAlexKey: hasKeys.openalex, hasPubMedKey: hasKeys.pubmed,
      hasCoreKey: hasKeys.core, hasTavilyKey: hasKeys.tavily, hasBraveKey: hasKeys.brave,
    });
  }, [selected, hasKeys]);

  useEffect(() => () => {
    clearTimeout(highlightTimer.current);
    if (request.current) void api.cancelPaperSearch?.(request.current)?.catch(() => {});
  }, []);

  function toggleSource(id) {
    const next = selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id];
    if (!next.length) return;
    setSelected(next);
    void api.savePaperSearchConfig?.({ sources: next }).catch(() => {});
  }

  function applyScopePreset(ids) {
    if (!ids?.length) return;
    setSelected(ids);
    void api.savePaperSearchConfig?.({ sources: ids }).catch(() => {});
  }

  async function saveKeys(event) {
    event.preventDefault();
    setKeyNotice('');
    try {
      await api.savePaperSearchConfig({
        sources: selected,
        ...(keys.semantic ? { semanticKey: keys.semantic } : {}),
        ...(keys.openalex ? { openalexKey: keys.openalex } : {}),
        ...(keys.pubmed ? { pubmedKey: keys.pubmed } : {}),
        ...(keys.core ? { coreKey: keys.core } : {}),
        ...(keys.tavily ? { tavilyKey: keys.tavily } : {}),
        ...(keys.brave ? { braveKey: keys.brave } : {}),
      });
      setHasKeys(previous => ({
        semantic: previous.semantic || Boolean(keys.semantic),
        openalex: previous.openalex || Boolean(keys.openalex),
        pubmed: previous.pubmed || Boolean(keys.pubmed),
        core: previous.core || Boolean(keys.core),
        tavily: previous.tavily || Boolean(keys.tavily),
        brave: previous.brave || Boolean(keys.brave),
      }));
      setKeys({ semantic: '', openalex: '', pubmed: '', core: '', tavily: '', brave: '' });
      setKeyNotice('Key 已加密保存，下次检索生效。');
    } catch (err) { setKeyNotice(errorText(err)); }
  }

  async function copyText(text, successMsg) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setNotice(successMsg || '已复制到剪贴板。');
    } catch {
      setError('剪贴板写入失败，请手动选中复制。');
    }
  }

  async function enrichVenueMetrics(rows, epoch) {
    if (!api.enrichPaperMetrics || !rows?.length) return;
    const venues = [...new Set(rows.map(r => (r.venue || '').trim()).filter(Boolean))].slice(0, 18);
    if (!venues.length) return;
    setMetricsBusy(true);
    try {
      const map = await api.enrichPaperMetrics({ venues });
      if (epoch !== searchEpoch.current) return;
      if (map && typeof map === 'object' && Object.keys(map).length) {
        setResults(prev => prev.map(row => {
          const hit = map[(row.venue || '').trim()];
          if (!hit) return row;
          return {
            ...row,
            impactFactor: Number.isFinite(hit.impactFactor) ? hit.impactFactor : row.impactFactor,
            rankLabel: hit.rankLabel || row.rankLabel || '',
            metricSource: hit.source || row.metricSource || '',
          };
        }));
      }
      setMetricsLoaded(true);
    } catch { /* ignore */ } finally {
      if (epoch === searchEpoch.current) setMetricsBusy(false);
    }
  }

  async function runSynthesis(rows, queryText) {
    if (!api.synthesizeSearch || !rows?.length || synthBusy) return;
    const epoch = searchEpoch.current;
    setSynthBusy(true);
    try {
      const payload = rows.slice(0, 18).map(r => ({
        id: r.id,
        title: r.title,
        year: r.year,
        venue: r.venue,
        venueTierLabel: r.venueTierLabel || '',
        citationCount: r.citationCount,
        openAccess: r.openAccess === true,
        abstract: r.openAccess === true ? (r.abstract || '').slice(0, 300) : '',
      }));
      const res = await api.synthesizeSearch({ query: queryText, papers: payload });
      if (epoch !== searchEpoch.current) return;
      setSynthesis({ ...res, snapshotKey: `${rows.length}:${resultSort}:${onlyTopVenue}:${onlyOa}:${yearMin}:${sourceFilter}` });
    } catch (err) {
      if (epoch === searchEpoch.current) setError(errorText(err));
    } finally {
      if (epoch === searchEpoch.current) setSynthBusy(false);
    }
  }

  function formatSynthesisMarkdown() {
    if (!synthesis) return '';
    const lines = [`## 领域综述：${query.trim()}`, '', synthesis.overview];
    if (synthesis.keyThemes?.length) {
      lines.push('', '### 核心主题');
      for (const t of synthesis.keyThemes) {
        lines.push(`- **${t.label}**：${t.detail} ${t.citations.map(i => `[${i}]`).join('')}`);
      }
    }
    const refs = (synthesis.indexedIds || []).map((id, idx) => {
      const paper = results.find(r => r.id === id);
      return paper ? `[${idx + 1}] ${formatCopyCitation(paper)}` : '';
    }).filter(Boolean);
    if (refs.length) lines.push('', '### 参考题录', ...refs);
    return lines.join('\n');
  }

  function jumpToCitation(indexNum) {
    const targetId = synthesis?.indexedIds?.[indexNum - 1];
    if (!targetId) return;
    const isVisible = displayedResults.some(item => item.id === targetId);
    if (!isVisible) {
      setOnlyTopVenue(false);
      setOnlyOa(false);
      setYearMin(0);
      setSourceFilter('');
      setNotice('已自动重置筛选条件以定位被引文献 [' + indexNum + ']。');
    }
    setExpanded(targetId);
    setHighlightedId(targetId);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = document.getElementById('sr-' + encodeURIComponent(targetId));
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightedId(prev => prev === targetId ? '' : prev), 2200);
  }

  async function openInAcademicBrowser(url) {
    const target = normalizeBrowserUrl(url);
    if (!target) return;
    setBrowserUrlInput(target);
    setShowBrowserBar(true);
    setError('');
    try {
      if (api.openAcademicBrowser) {
        const st = await api.openAcademicBrowser({ url: target });
        if (st) {
          setBrowserState({ ...st, open: true });
          if (st.url) setBrowserUrlInput(st.url);
        }
      } else {
        openLink(target);
      }
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function navBrowser(action, url) {
    try {
      const st = await api.navigateAcademicBrowser?.({ action, url });
      if (st) {
        setBrowserState(st);
        if (st.url) setBrowserUrlInput(st.url);
      }
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function captureFromBrowser() {
    if (!api.captureAcademicBrowser || capturing) return;
    setCapturing(true);
    setError('');
    setNotice('');
    try {
      const item = await api.captureAcademicBrowser();
      if (item?.title) {
        setResults(prev => {
          const exists = prev.some(r => (item.doi && r.doi === item.doi) || (item.id && r.id === item.id));
          return exists ? prev : [item, ...prev];
        });
        if (item.id) {
          setExpanded(item.id);
          setHighlightedId(item.id);
          clearTimeout(highlightTimer.current);
          highlightTimer.current = setTimeout(() => setHighlightedId(prev => prev === item.id ? '' : prev), 2200);
        }
        setNotice(item.openAccess
          ? `已从学术浏览器采集开放文献《${item.title}》并加入列表。`
          : `已从学术浏览器采集《${item.title}》的名称与官方链接地址（未抓取受保护正文）。`);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setCapturing(false);
    }
  }

  async function search(event, overrideQuery, overridePlan = null) {
    event?.preventDefault();
    const text = (overrideQuery ?? query).trim();
    if (!text || busy) return;
    if (overrideQuery !== undefined) setQuery(overrideQuery);
    const nextHistory = [text, ...history.filter(item => item !== text)].slice(0, 6);
    setHistory(nextHistory);
    safeSet(HISTORY_KEY, JSON.stringify(nextHistory));

    setBusy(true);
    setError('');
    setNotice('');
    setResults([]);
    setStatuses([]);
    setSourceFilter('');
    setExpanded('');
    setAiRankState(null);
    setSynthesis(null);
    setMetricsLoaded(false);
    setCurrentPage(1);
    setRawHitCount(0);
    setFlagshipCount(0);
    setHasMore(false);
    if (resultSort === 'ai') setResultSort('relevance');

    const id = crypto.randomUUID();
    const epoch = ++searchEpoch.current;
    request.current = id;
    let activePlan = overridePlan;

    try {
      if (!activePlan && useAiDomain && api.analyzePaperDomain) {
        setStage('analyzing');
        try {
          activePlan = await api.analyzePaperDomain({ query: text });
          if (request.current !== id) return;
          setDomainPlan(activePlan);
          setDomainDirty(false);
          setDomainExpanded(true);
        } catch {
          activePlan = null;
        }
      } else if (activePlan) {
        setDomainPlan(activePlan);
        setDomainDirty(false);
      } else if (!useAiDomain) {
        setDomainPlan(null);
        setDomainDirty(false);
      }

      setStage('searching');
      const value = await api.searchPapers({
        query: text,
        sources: selected,
        requestId: id,
        depth: searchDepth,
        page: 1,
        ...(activePlan ? { domainPlan: activePlan } : {}),
      });
      if (request.current !== id) return;
      const rows = value.results || [];
      setResults(rows);
      setStatuses(value.sources || []);
      setRawHitCount(Number(value.rawCount) || rows.length);
      setFlagshipCount(Number(value.flagshipCount) || 0);
      setCurrentPage(1);
      setHasMore(rows.length >= 6);
      if (!rows.length) {
        const failed = (value.sources || []).filter(row => row.status === 'error');
        setError(failed.length ? '部分数据源暂时受限。' : '没有找到匹配论文。');
      } else {
        void enrichVenueMetrics(rows, epoch);
      }
    } catch (err) {
      if (request.current === id) setError(errorText(err));
    } finally {
      if (request.current === id) {
        setBusy(false);
        setStage('');
        request.current = '';
      }
    }
  }

  async function loadMore() {
    const text = query.trim();
    if (!text || loadingMore || busy || !hasMore) return;
    const nextPage = currentPage + 1;
    const epoch = searchEpoch.current;
    const reqId = crypto.randomUUID();
    request.current = reqId;
    setLoadingMore(true);
    setError('');
    try {
      const value = await api.searchPapers({
        query: text,
        sources: selected.filter(id => id !== 'web'),
        requestId: reqId,
        depth: searchDepth,
        page: nextPage,
        ...(domainPlan ? { domainPlan } : {}),
      });
      if (epoch !== searchEpoch.current || request.current !== reqId) return;
      const incoming = value?.results || [];
      // Compute deduplicated additions synchronously (fixes React 18 batching bug where updater-side counter stays 0).
      const seen = new Set(results.map(r => (r.doi ? 'doi:' + r.doi.toLowerCase() : r.id)));
      const fresh = [];
      for (const row of incoming) {
        const key = row.doi ? 'doi:' + row.doi.toLowerCase() : row.id;
        if (seen.has(key)) continue;
        seen.add(key);
        fresh.push(row);
      }
      if (fresh.length) {
        setResults(prev => {
          const prevSeen = new Set(prev.map(r => (r.doi ? 'doi:' + r.doi.toLowerCase() : r.id)));
          const uniq = fresh.filter(row => !prevSeen.has(row.doi ? 'doi:' + row.doi.toLowerCase() : row.id));
          return uniq.length ? [...prev, ...uniq] : prev;
        });
      }
      setRawHitCount(prev => prev + (Number(value?.rawCount) || incoming.length));
      setCurrentPage(nextPage);
      setHasMore(fresh.length > 0 && nextPage < 10);
      if (fresh.length > 0) void enrichVenueMetrics(fresh, epoch);
      else setNotice('已拉取到底部，没有更多不重复的新文献。');
    } catch (err) {
      if (epoch === searchEpoch.current) setError(errorText(err));
    } finally {
      if (request.current === reqId) request.current = '';
      if (epoch === searchEpoch.current) setLoadingMore(false);
    }
  }

  function cancel() {
    if (request.current) void api.cancelPaperSearch?.(request.current)?.catch(() => {});
    request.current = '';
    setBusy(false);
    setStage('');
  }

  function removeCoreTerm(term) {
    if (!domainPlan) return;
    setDomainPlan(prev => ({ ...prev, coreTerms: (prev.coreTerms || []).filter(t => t !== term) }));
    setDomainDirty(true);
  }

  function addCoreTerm(event) {
    event.preventDefault();
    const t = newCoreTerm.trim();
    if (!t || !domainPlan) return;
    if (!(domainPlan.coreTerms || []).some(item => item.toLowerCase() === t.toLowerCase())) {
      setDomainPlan(prev => ({ ...prev, coreTerms: [...(prev.coreTerms || []), t].slice(0, 8) }));
      setDomainDirty(true);
    }
    setNewCoreTerm('');
  }

  function focusSubTopic(topic) {
    const base = query.trim();
    const next = base.toLowerCase().includes(topic.toLowerCase()) ? base : `${base} ${topic}`.trim();
    void search(null, next);
  }

  async function runAiRank(event, overrideCriterion) {
    event?.preventDefault();
    const text = (overrideCriterion ?? aiCriterion).trim();
    const candidates = displayedResults.length ? displayedResults : results;
    if (!text || !candidates.length || aiRankBusy) return;
    if (overrideCriterion !== undefined) setAiCriterion(overrideCriterion);
    const epoch = searchEpoch.current;
    setShowAiSortBar(true);
    setAiRankBusy(true);
    setError('');
    try {
      const payload = candidates.slice(0, 50).map(r => ({
        id: r.id,
        title: r.title,
        year: r.year,
        venue: r.venue,
        abstract: r.openAccess === true ? (r.abstract || '').slice(0, 260) : '',
        citationCount: r.citationCount,
        citationRate: r.citationRate,
        impactFactor: r.impactFactor,
        openAccess: r.openAccess === true,
        relevanceScore: r.relevanceScore,
      }));
      const res = await api.aiRankPapers({ query: query.trim(), criterion: text, papers: payload });
      if (epoch !== searchEpoch.current) return;
      const map = new Map();
      const order = [];
      for (const item of res?.rankings || []) {
        if (!item?.id || map.has(item.id)) continue;
        map.set(item.id, { score: item.score, reason: item.reason });
        order.push(item.id);
      }
      setAiRankState({
        summary: res?.summary || `已按「${text}」完成重排。`,
        aiUsed: Boolean(res?.aiUsed),
        criterion: text,
        notice: res?.notice || '',
        map,
        order,
      });
      setResultSort('ai');
    } catch (err) {
      if (epoch === searchEpoch.current) setError(errorText(err));
    } finally {
      if (epoch === searchEpoch.current) setAiRankBusy(false);
    }
  }

  function handleSelectSort(sortKey) {
    if (sortKey === 'ai') {
      setShowAiSortBar(true);
      if (aiRankState?.map?.size) setResultSort('ai');
      setTimeout(() => aiInput.current?.focus(), 0);
      return;
    }
    setResultSort(sortKey);
    if (sortKey === 'impactFactor' && !metricsLoaded && !metricsBusy && results.length) {
      void enrichVenueMetrics(results, searchEpoch.current);
    }
  }

  async function collect(result) {
    if (importing) return;
    setImporting(result.id);
    setError('');
    setNotice('');
    setCollectedRef(null);
    try {
      const value = await api.importSearchResult({ result });
      setNotice(value.reason || (value.downloaded
        ? `已下载开放 PDF《${result.title}》并收入馆藏。`
        : `已仅保存《${result.title}》的名称与官方链接地址。`));
      if (value.paperId) {
        setCollectedRef({ id: value.paperId, downloaded: Boolean(value.downloaded) });
        setCollectedIds(prev => {
          const next = new Map(prev);
          next.set(result.id, { id: value.paperId, downloaded: Boolean(value.downloaded), status: value.downloaded ? 'ready' : 'linked' });
          return next;
        });
      }
    } catch (err) { setError(errorText(err)); }
    finally { setImporting(''); }
  }

  function openLink(url) {
    if (!url) return;
    void api.openSourceLink?.(url).catch(err => setError(errorText(err)));
  }

  const availableResultSources = useMemo(() => {
    const counts = new Map();
    for (const item of results) {
      for (const s of (item.sources || [item.source]).filter(Boolean)) {
        counts.set(s, (counts.get(s) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [results]);

  const displayedResults = useMemo(() => {
    let list = results;
    if (onlyOa) list = list.filter(item => item.openAccess === true);
    if (onlyTopVenue) list = list.filter(item => item.venueTier === 'top-journal' || item.venueTier === 'top-conf');
    if (yearMin > 0) list = list.filter(item => (Number(item.year) || 0) >= yearMin);
    if (sourceFilter) list = list.filter(item => (item.sources || [item.source]).includes(sourceFilter));
    const byBlended = (a, b) => compareNullableDesc(
      blendedScore(a),
      blendedScore(b),
      () => compareNullableDesc(a.citationCount, b.citationCount, () => zhCompare(String(a.title || ''), String(b.title || ''))),
    );
    return [...list].sort((a, b) => {
      if (resultSort === 'ai' && aiRankState?.map?.size) {
        return compareNullableDesc(
          aiRankState.map.get(a.id)?.score ?? null,
          aiRankState.map.get(b.id)?.score ?? null,
          () => byBlended(a, b),
        );
      }
      if (resultSort === 'citationRate') return compareNullableDesc(a.citationRate, b.citationRate, () => byBlended(a, b));
      if (resultSort === 'citations') return compareNullableDesc(a.citationCount, b.citationCount, () => byBlended(a, b));
      if (resultSort === 'impactFactor') return compareNullableDesc(a.impactFactor, b.impactFactor, () => byBlended(a, b));
      if (resultSort === 'year') return compareNullableDesc(a.year, b.year, () => byBlended(a, b));
      return byBlended(a, b);
    });
  }, [results, onlyOa, onlyTopVenue, yearMin, sourceFilter, resultSort, aiRankState]);

  const existingIndex = useMemo(() => buildExistingPaperIndex(existingPapers), [existingPapers]);
  const currentSnapshotKey = `${(displayedResults.length || results.length)}:${resultSort}:${onlyTopVenue}:${onlyOa}:${yearMin}:${sourceFilter}`;
  const synthesisStale = Boolean(synthesis?.snapshotKey && synthesis.snapshotKey !== currentSnapshotKey);
  const statusMap = useMemo(() => new Map(statuses.map(item => [item.id, item])), [statuses]);
  const topVenueCount = useMemo(
    () => results.filter(r => r.venueTier === 'top-journal' || r.venueTier === 'top-conf').length,
    [results],
  );

  return <section className="paper-search" aria-label="论文检索">
    <div className="search-hero-box">
      <form className="paper-search-form" onSubmit={event => void search(event)}>
        <div className="search-input-box">
          <Icon name="search" className="search-form-lead-icon" />
          <label className="visually-hidden" htmlFor="paper-search-query">检索词</label>
          <input id="paper-search-query" ref={input} value={query} maxLength={300}
            placeholder="检索词"
            onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" className="quiet search-clear-btn" aria-label="清除检索词"
            onClick={() => { setQuery(''); input.current?.focus(); }}><Icon name="close" /></button>}
        </div>
        {busy ? <button type="button" onClick={cancel}>停止检索</button>
          : <button className="primary icon-label" type="submit" disabled={!query.trim()}>
              <Icon name={useAiDomain ? 'spark' : 'search'} />
              {useAiDomain ? 'AI 领域检索' : '多源检索'}
            </button>}
      </form>

      {history.length > 0 && <div className="search-history-chips">
        <span className="muted">近期</span>
        {history.map(term => <button key={term} type="button" className="filter-pill"
          onClick={() => void search(null, term)}>{term}</button>)}
        <button type="button" className="quiet search-history-clear" onClick={() => {
          setHistory([]);
          safeRemove(HISTORY_KEY);
        }}>清空</button>
      </div>}

      <div className="source-toggles-row">
        <div className="scope-presets-bar" role="group" aria-label="检索范围预设">
          <span className="scope-presets-label muted">检索范围</span>
          {SCOPE_PRESETS.map(([presetId, label, ids]) => {
            const active = ids.length === selected.length && ids.every(id => selected.includes(id));
            return (
              <button key={presetId} type="button" className="filter-pill" aria-pressed={active}
                onClick={() => applyScopePreset(ids)}>
                {label}
              </button>
            );
          })}
          <span className="scope-presets-count muted tabular-val">已选 {selected.length}/{sources.length} 源</span>
        </div>

        <div className="source-toggles" role="group" aria-label="检索来源与解析">
          <button className="source-toggle ai-domain-toggle" type="button"
            aria-pressed={useAiDomain}
            title="AI 领域解析"
            onClick={() => setUseAiDomain(v => !v)}>
            <Icon name="spark" />
            <span>AI 领域解析</span>
          </button>
          <button className="source-toggle depth-toggle" type="button"
            aria-pressed={searchDepth === 'deep'}
            title="深度扩搜（每源最多召回 50 条并扩展多组英文检索式）"
            onClick={() => setSearchDepth(d => d === 'deep' ? 'standard' : 'deep')}>
            <Icon name="layers" />
            <span>{searchDepth === 'deep' ? '深度扩搜' : '标准扩搜'}</span>
          </button>
          {!isMobileRuntime() && browserState.supported !== false && (
            <button className="source-toggle browser-panel-toggle" type="button"
              aria-pressed={showBrowserBar || browserState.open}
              title="学术浏览器"
              onClick={() => setShowBrowserBar(v => !v)}>
              <Icon name="web" />
              <span>学术浏览器{browserState.open ? ' · 已开' : ''}</span>
            </button>
          )}
          <span className="source-toggles-divider" aria-hidden="true" />
          {sources.map(([id, label, hint]) => {
            const st = statusMap.get(id);
            return <button className="source-toggle" type="button" key={id}
              aria-pressed={selected.includes(id)} title={st?.message || st?.error || hint} onClick={() => toggleSource(id)}>
              {selected.includes(id) && <Icon name="check" />}
              <span>{label}</span>
              {st && <em className="source-live-tag" data-status={st.status}>{statusText(st)}</em>}
            </button>;
          })}
        </div>
        {statuses.some(row => row.status === 'error') && <p className="search-source-alert" role="status">
          {statuses.filter(row => row.status === 'error').map(row => `${sources.find(([id]) => id === row.id)?.[1] || row.label || row.id}：${row.message || row.error || '暂时无法返回结果'}`).join('；')}
        </p>}

        <details className="search-advanced">
          <summary><Icon name="sliders" />API Key</summary>
          <form className="search-keys" onSubmit={event => void saveKeys(event)}>
            <label>Semantic Scholar Key
              <input type="password" autoComplete="off" value={keys.semantic} maxLength={200}
                placeholder={hasKeys.semantic ? '已保存' : 'Semantic Scholar Key'}
                onChange={event => setKeys({ ...keys, semantic: event.target.value })} />
            </label>
            <label>OpenAlex API Key
              <input type="password" autoComplete="off" value={keys.openalex} maxLength={200}
                placeholder={hasKeys.openalex ? '已保存' : 'OpenAlex API Key'}
                onChange={event => setKeys({ ...keys, openalex: event.target.value })} />
            </label>
            <label>NCBI PubMed Key
              <input type="password" autoComplete="off" value={keys.pubmed} maxLength={200}
                placeholder={hasKeys.pubmed ? '已保存' : 'NCBI PubMed Key'}
                onChange={event => setKeys({ ...keys, pubmed: event.target.value })} />
            </label>
            <label>CORE API Key
              <input type="password" autoComplete="off" value={keys.core} maxLength={200}
                placeholder={hasKeys.core ? '已保存' : 'CORE API Key'}
                onChange={event => setKeys({ ...keys, core: event.target.value })} />
            </label>
            <label>Tavily API Key
              <input type="password" autoComplete="off" value={keys.tavily} maxLength={200}
                placeholder={hasKeys.tavily ? '已保存' : 'Tavily API Key'}
                onChange={event => setKeys({ ...keys, tavily: event.target.value })} />
            </label>
            <label>Brave Search Key
              <input type="password" autoComplete="off" value={keys.brave} maxLength={200}
                placeholder={hasKeys.brave ? '已保存' : 'Brave Search Key'}
                onChange={event => setKeys({ ...keys, brave: event.target.value })} />
            </label>
            <button className="primary" type="submit"
              disabled={!keys.semantic && !keys.openalex && !keys.pubmed && !keys.core && !keys.tavily && !keys.brave}>
              保存 Key
            </button>
          </form>
          <p className="muted">本机保存</p>
          {keyNotice && <p className="success" role="status">{keyNotice}</p>}
        </details>
      </div>
    </div>

    {showBrowserBar && !isMobileRuntime() && browserState.supported !== false && (
      <section className="academic-browser-bar" aria-label="学术浏览器">
        <header className="browser-bar-head">
          <div className="browser-bar-title">
            <Icon name="web" />
            <strong>学术浏览器</strong>
            <span className="domain-origin-badge" data-ai={browserState.open || undefined}>
              {browserState.open ? '已开启' : '未开启'}
            </span>
          </div>
          <span className="muted browser-bar-hint">公开题录</span>
        </header>

        <div className="browser-engine-chips">
          {ENGINE_LINKS.map(([label, makeUrl]) => (
            <button key={label} type="button" className="filter-pill"
              onClick={() => {
                const q = query.trim();
                const target = q ? makeUrl(q) : new URL(makeUrl('paper')).origin;
                void openInAcademicBrowser(target);
              }}>
              {label}
            </button>
          ))}
        </div>

        <form className="browser-nav-form" onSubmit={e => { e.preventDefault(); void openInAcademicBrowser(browserUrlInput); }}>
          <button type="button" className="quiet" disabled={!browserState.canGoBack} title="后退" aria-label="后退"
            onClick={() => void navBrowser('back')}><Icon name="back" /></button>
          <button type="button" className="quiet" disabled={!browserState.canGoForward} title="前进" aria-label="前进"
            onClick={() => void navBrowser('forward')}><Icon name="forward" /></button>
          <button type="button" className="quiet" disabled={!browserState.open} title="刷新" aria-label="刷新"
            onClick={() => void navBrowser('reload')}><Icon name="refresh" /></button>
          <input value={browserUrlInput} placeholder="URL"
            onChange={e => setBrowserUrlInput(e.target.value)} />
          <button type="submit" className="quiet">前往</button>
          <button type="button" className="primary icon-label" disabled={!browserState.open || capturing}
            onClick={() => void captureFromBrowser()}>
            <Icon name="import" />{capturing ? '采集中…' : '采集题录'}
          </button>
          {browserState.open && (
            <button type="button" className="quiet" onClick={() => void api.closeAcademicBrowser?.()?.catch(() => {})}>关闭</button>
          )}
        </form>
        {browserState.title && <p className="browser-current-title muted">{browserState.title}</p>}
      </section>
    )}

    {busy && <p className="active-thinking-bar paper-search-progress" role="status">
      {stage === 'analyzing'
        ? '正在解析领域…'
        : '正在检索…'}
    </p>}

    {domainPlan && (
      <section className="domain-insight-card" aria-label="AI 领域解析">
        <header className="domain-insight-head">
          <div className="domain-insight-title">
            <Icon name="spark" />
            <strong>{domainPlan.domain}</strong>
            <span className="domain-origin-badge" data-ai={domainPlan.aiUsed || undefined}>
              {domainPlan.aiUsed ? 'AI 解析' : '本地解析'}
            </span>
          </div>
          <div className="inline-actions">
            {domainDirty && (
              <button type="button" className="search-collect-btn icon-label" disabled={busy}
                onClick={() => void search(null, query.trim(), domainPlan)}>
                <Icon name="refresh" />按修改重检
              </button>
            )}
            <button type="button" className="quiet domain-collapse-btn"
              onClick={() => setDomainExpanded(v => !v)}>
              {domainExpanded ? '收起' : '展开'}
            </button>
          </div>
        </header>

        {domainExpanded && (
          <div className="domain-insight-body">
            <p className="domain-insight-summary">{domainPlan.summary}</p>
            {domainPlan.notice && <p className="domain-insight-note">{domainPlan.notice}</p>}

            <div className="domain-row">
              <span className="domain-row-label">核心术语</span>
              <div className="domain-chips">
                {(domainPlan.coreTerms || []).map(term => (
                  <span className="domain-term-chip" key={term}>
                    <span>{term}</span>
                    <button type="button" aria-label={`移除 ${term}`} onClick={() => removeCoreTerm(term)}><Icon name="close" /></button>
                  </span>
                ))}
                <form className="domain-term-add" onSubmit={addCoreTerm}>
                  <input value={newCoreTerm} maxLength={48} placeholder="术语"
                    onChange={event => setNewCoreTerm(event.target.value)} />
                </form>
              </div>
            </div>

            {domainPlan.subTopics?.length > 0 && (
              <div className="domain-row">
                <span className="domain-row-label">细分方向</span>
                <div className="domain-chips">
                  {domainPlan.subTopics.map(topic => (
                    <button type="button" className="domain-subtopic-chip" key={topic}
                      title="按该方向重新检索"
                      onClick={() => focusSubTopic(topic)}>
                      {topic}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(domainPlan.expandedQueries?.length > 0 || domainPlan.excludeTerms?.length > 0) && (
              <div className="domain-meta-line">
                {domainPlan.expandedQueries?.length > 0 && (
                  <span><strong>扩展检索</strong>{domainPlan.expandedQueries.join(' · ')}</span>
                )}
                {domainPlan.excludeTerms?.length > 0 && (
                  <span className="domain-exclude"><strong>排除</strong>{domainPlan.excludeTerms.join('、')}</span>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    )}

    {results.length > 0 && (
      <section className="synthesis-card" aria-label="领域综述">
        <header className="synthesis-head">
          <div className="domain-insight-title">
            <Icon name="spark" />
            <strong>领域综述</strong>
            <span className="domain-origin-badge" data-ai={synthesis?.aiUsed || undefined}>
              {synthesis
                ? (synthesisStale ? '待更新' : (synthesis.aiUsed ? '公开摘要' : '本地题录'))
                : '编号溯源'}
            </span>
          </div>
          <div className="inline-actions">
            {synthesis && (
              <button type="button" className="quiet icon-label"
                onClick={() => void copyText(formatSynthesisMarkdown(), '已复制带引用的领域综述。')}>
                <Icon name="copy" />复制综述
              </button>
            )}
            <button type="button" className="search-collect-btn icon-label" disabled={synthBusy}
              onClick={() => void runSynthesis(displayedResults.length ? displayedResults : results, query.trim())}>
              <Icon name="spark" />{synthBusy ? '正在汇总…' : synthesis ? '重新汇总' : '生成领域综述'}
            </button>
          </div>
        </header>

        {synthesis ? (
          <div className="synthesis-body">
            <p className="synthesis-overview">{synthesis.overview}</p>
            {synthesis.notice && <p className="domain-insight-note">{synthesis.notice}</p>}
            {synthesis.keyThemes?.length > 0 && (
              <div className="synthesis-themes">
                {synthesis.keyThemes.map((theme, i) => (
                  <div className="synthesis-theme-item" key={i}>
                    <strong>{theme.label}</strong>
                    <span>{theme.detail}</span>
                    <div className="citation-jump-chips">
                      {(theme.citations || []).map(idx => (
                        <button key={idx} type="button" className="citation-jump"
                          title="定位文献"
                          onClick={() => jumpToCitation(idx)}>[{idx}]</button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {synthesis.seminalWorks?.length > 0 && (
              <div className="synthesis-seminal">
                <span className="domain-row-label">代表作</span>
                <div className="domain-chips">
                  {synthesis.seminalWorks.map((w, i) => (
                    <button key={i} type="button" className="citation-jump"
                      onClick={() => jumpToCitation(w.index)}>
                      [{w.index}] {w.note}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {synthesis.openQuestions?.length > 0 && (
              <p className="synthesis-note">{synthesis.openQuestions.join(' · ')}</p>
            )}
          </div>
        ) : (
          <p className="muted synthesis-empty-hint">
            研究脉络
          </p>
        )}
      </section>
    )}

    {results.length > 0 && (
      <div className="search-controls-stack">
        <div className="search-results-toolbar">
          <span className="muted tabular-val">
            {rawHitCount > results.length ? `召回 ${rawHitCount} 条 · ` : ''}
            {displayedResults.length} / {results.length} 条
            {topVenueCount > 0 && ` · 顶刊顶会 ${topVenueCount} 篇`}
            {flagshipCount > 0 && ` · 高引 ${flagshipCount}`}
            {metricsBusy && ' · 正在补全影响因子…'}
          </span>
          <div className="inline-actions">
            <button type="button" className="filter-pill" aria-pressed={onlyTopVenue} onClick={() => setOnlyTopVenue(v => !v)}>
              只看顶会顶刊
            </button>
            <button type="button" className="filter-pill" aria-pressed={onlyOa} onClick={() => setOnlyOa(v => !v)}>
              仅看开放 PDF
            </button>
            <select aria-label="来源筛选" value={sourceFilter} onChange={event => setSourceFilter(event.target.value)}>
              <option value="">全部来源</option>
              {availableResultSources.map(([src, cnt]) => (
                <option key={src} value={src}>{src} ({cnt})</option>
              ))}
            </select>
            <select aria-label="发表年份筛选" value={yearMin} onChange={event => setYearMin(Number(event.target.value))}>
              <option value={0}>不限年份</option>
              <option value={2025}>2025 年以来</option>
              <option value={2024}>2024 年以来</option>
              <option value={2021}>2021 年以来</option>
              <option value={2018}>2018 年以来</option>
              <option value={2015}>2015 年以来</option>
            </select>
            <div className="view-mode-switch" role="group" aria-label="视图切换">
              <button type="button" aria-pressed={viewMode === 'cards'} title="卡片视图" onClick={() => setViewMode('cards')}>
                <Icon name="list" />
              </button>
              <button type="button" aria-pressed={viewMode === 'matrix'} title="矩阵对比" onClick={() => setViewMode('matrix')}>
                <Icon name="grid" />
              </button>
            </div>
          </div>
        </div>

        <div className="search-sort-bar" role="tablist" aria-label="排序方式">
          {SORT_OPTIONS.map(([key, label]) => (
            <button key={key} type="button" role="tab"
              aria-selected={resultSort === key}
              data-panel-open={key === 'ai' && showAiSortBar ? 'true' : undefined}
              className={`sort-pill ${key === 'ai' ? 'is-ai' : ''}`}
              onClick={() => handleSelectSort(key)}>
              {key === 'ai' && <Icon name="spark" />}
              <span>{label}</span>
              {key === 'impactFactor' && metricsBusy && <em className="sort-pill-dot" />}
            </button>
          ))}
        </div>

        {showAiSortBar && (
          <div className="ai-rank-panel">
            <form className="ai-rank-form" onSubmit={event => void runAiRank(event)}>
              <div className="search-input-box ai-rank-input-box">
                <Icon name="spark" className="search-form-lead-icon" />
                <label className="visually-hidden" htmlFor="ai-rank-criterion">自定义排序依据</label>
                <input id="ai-rank-criterion" ref={aiInput} value={aiCriterion} maxLength={300}
                  placeholder="排序依据"
                  onChange={event => setAiCriterion(event.target.value)} />
                {aiCriterion && (
                  <button type="button" className="quiet search-clear-btn" aria-label="清空排序依据"
                    onClick={() => { setAiCriterion(''); aiInput.current?.focus(); }}>
                    <Icon name="close" />
                  </button>
                )}
              </div>
              <button className="primary icon-label" type="submit" disabled={!aiCriterion.trim() || aiRankBusy}>
                <Icon name="spark" />{aiRankBusy ? '正在排序…' : '排序'}
              </button>
            </form>
            <div className="ai-rank-presets">
              <span className="muted">依据</span>
              {AI_SORT_PRESETS.map(preset => (
                <button key={preset} type="button" className="filter-pill" disabled={aiRankBusy}
                  onClick={() => void runAiRank(null, preset)}>
                  {preset}
                </button>
              ))}
            </div>
            {aiRankState && (
              <div className="ai-rank-summary" role="status">
                <div className="ai-rank-summary-text">
                  <span className="domain-origin-badge" data-ai={aiRankState.aiUsed || undefined}>
                    {aiRankState.aiUsed ? 'AI 语义重排' : '本地规则重排'}
                  </span>
                  <span>{aiRankState.summary}</span>
                </div>
                <button type="button" className="quiet" onClick={() => {
                  setAiRankState(null);
                  setResultSort('relevance');
                }}>清除 AI 排序</button>
              </div>
            )}
          </div>
        )}
      </div>
    )}

    {notice && <div className="search-collect-notice" role="status">
      <span className="success">{notice}</span>
      {collectedRef && <button type="button" className="quiet icon-label"
        onClick={() => openPaper?.(collectedRef.id, collectedRef.downloaded)}>
        <Icon name="book" />立即打开研读
      </button>}
    </div>}
    {error && <p className="error" role="alert">{error}</p>}

    {displayedResults.length > 0 ? (
      viewMode === 'matrix' ? (
        <div className="search-matrix-wrap">
          <table className="search-matrix-table">
            <thead>
              <tr>
                <th>#</th>
                <th>文献标题 / 出处</th>
                <th>等级</th>
                <th>年份</th>
                <th>相关度</th>
                <th>年均引</th>
                <th>总被引</th>
                <th>IF</th>
                <th>授权</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {displayedResults.map((item, idx) => {
                const localHit = matchExistingPaper(item, existingIndex) || collectedIds.get(item.id) || null;
                const isOa = item.openAccess === true;
                const accessUrl = item.url || (item.doi ? 'https://doi.org/' + item.doi : '');
                const aiInfo = resultSort === 'ai' ? aiRankState?.map?.get(item.id) : null;
                return (
                  <tr key={item.id} id={'sr-' + encodeURIComponent(item.id)} data-highlighted={highlightedId === item.id || undefined}>
                    <td className="tabular-val muted">{idx + 1}</td>
                    <td className="matrix-title-cell">
                      <button type="button" className="matrix-title-btn" onClick={() => {
                        setViewMode('cards');
                        setExpanded(item.id);
                        setHighlightedId(item.id);
                        requestAnimationFrame(() => requestAnimationFrame(() => {
                          document.getElementById('sr-' + encodeURIComponent(item.id))?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }));
                        clearTimeout(highlightTimer.current);
                        highlightTimer.current = setTimeout(() => setHighlightedId(prev => prev === item.id ? '' : prev), 2200);
                      }}>
                        {item.title}
                      </button>
                      <div className="matrix-sub muted">
                        {item.venue || '—'}{aiInfo?.reason ? ` · AI ${aiInfo.score}：${aiInfo.reason}` : ''}
                      </div>
                    </td>
                    <td>{item.venueTierLabel ? <span className="venue-tier-chip" data-tier={item.venueTier || 'authoritative'}>{item.venueTierLabel}</span> : <span className="muted">—</span>}</td>
                    <td className="tabular-val">{item.year || '—'}</td>
                    <td className="tabular-val">{Number.isFinite(item.relevanceScore) ? `${item.relevanceScore}%` : '—'}</td>
                    <td className="tabular-val">{Number.isFinite(item.citationRate) ? item.citationRate : '—'}</td>
                    <td className="tabular-val">{item.citationCount > 0 ? item.citationCount : '—'}</td>
                    <td className="tabular-val">{Number.isFinite(item.impactFactor) ? item.impactFactor : '—'}</td>
                    <td>
                      <span className="source-chip" data-badge={isOa ? 'oa' : 'restricted'}>
                        {isOa ? '开放' : '受限'}
                      </span>
                    </td>
                    <td className="matrix-actions-cell">
                      {accessUrl && <button type="button" className="quiet" onClick={() => void openInAcademicBrowser(accessUrl)}>{isOa ? '浏览' : '官网'}</button>}
                      {localHit
                        ? <button type="button" className="quiet" onClick={() => openPaper?.(localHit.id, localHit.status !== 'linked')}>研读</button>
                        : <button type="button" className="quiet" disabled={Boolean(importing)} onClick={() => void collect(item)}>{isOa && item.pdfUrl ? '收 PDF' : '存链'}</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
      <div className="search-results">
      {displayedResults.map((item, idx) => {
        const localHit = matchExistingPaper(item, existingIndex) || collectedIds.get(item.id) || null;
        const aiActive = resultSort === 'ai' && aiRankState?.map?.has(item.id);
        return <Result key={item.id} item={item}
          existing={localHit}
          highlighted={highlightedId === item.id}
          aiInfo={aiActive ? aiRankState.map.get(item.id) : null}
          aiRankPosition={aiActive ? idx + 1 : null}
          open={expanded === item.id} importing={importing}
          toggle={() => setExpanded(previous => previous === item.id ? '' : item.id)}
          collect={collect}
          openExisting={paper => openPaper?.(paper.id, paper.status !== 'linked')}
          openInBrowser={openInAcademicBrowser}
          onCopy={copyText}
          openLink={openLink} />;
      })}
      </div>)
    ) : results.length > 0 && (
      <div className="page-empty-state" role="status">
        <Icon name="filter" />
        <h2>没有匹配的文献</h2>
        <button type="button" className="quiet" onClick={() => { setOnlyTopVenue(false); setOnlyOa(false); setYearMin(0); setSourceFilter(''); }}>重置筛选</button>
      </div>
    )}

    {displayedResults.length > 0 && hasMore && (
      <div className="search-load-more">
        <button type="button" className="quiet icon-label" disabled={loadingMore || busy} onClick={() => void loadMore()}>
          <Icon name="refresh" />
          {loadingMore ? '正在加载…' : `加载更多 · 第 ${currentPage + 1} 页`}
        </button>
      </div>
    )}

    {!busy && !results.length && !error && <div className="page-empty-state search-idle-state" role="status">
      <Icon name="spark" />
      <h2>在线检索</h2>
    </div>}

    <footer className="search-external search-external-grouped">
      {ENGINE_GROUPS.map(group => (
        <div className="search-external-group" key={group.group}>
          <span className="search-external-group-label muted">{group.group}</span>
          <div className="search-external-group-links">
            {group.items.map(([label, makeUrl]) => (
              <button key={label} className="quiet icon-label" type="button" disabled={!query.trim()}
                onClick={() => void openInAcademicBrowser(makeUrl(query.trim()))}>
                <Icon name="web" />{label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </footer>
  </section>;
}
