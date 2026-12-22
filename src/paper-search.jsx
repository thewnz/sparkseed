import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import './paper-search.css';

const api = window.recorder;
const errorText = error => error.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
const sources = [
  ['openalex', 'OpenAlex', '2.5亿+ 跨学科文献与引用图谱'],
  ['crossref', 'Crossref', '1.6亿+ 正式发表题录与 DOI'],
  ['semantic', 'Semantic Scholar', '2.2亿+ 摘要、引用与开放 PDF'],
  ['pubmed', 'PubMed', '3700万+ 农学、生物、医学权威库'],
  ['europepmc', 'Europe PMC', '4300万+ MEDLINE/PMC 全库'],
  ['dblp', 'DBLP', '700万+ 计算机/AI 顶会期刊'],
  ['doaj', 'DOAJ', '1000万+ 同行评审开放获取期刊'],
  ['openaire', 'OpenAIRE', '1.7亿+ 论文、学位论文与报告'],
  ['arxiv', 'arXiv', '250万+ 预印本与开放 PDF'],
  ['web', '公开网页', '学术主页、机构库与公开报告'],
];
const defaults = sources.map(([id]) => id);
const statusText = row => row.status === 'ok' ? row.count + ' 条' : row.status === 'empty' ? '0 条'
  : row.status === 'error' ? '限流/异常' : '检索中';

const SORT_OPTIONS = [
  ['relevance', '核心相关度'],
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
  '适合快速入门精读',
];

const HISTORY_KEY = 'sparkseed:paper-search-history';

function matchExistingPaper(item, existingPapers) {
  if (!existingPapers?.length) return null;
  const doi = (item.doi || '').trim().toLowerCase();
  const arxiv = (item.arxiv || '').trim().toLowerCase();
  const title = (item.title || '').trim().toLowerCase();
  return existingPapers.find(p =>
    (doi && (p.doi || '').trim().toLowerCase() === doi)
    || (arxiv && (p.arxiv_id || '').trim().toLowerCase() === arxiv)
    || (title && (p.title || '').trim().toLowerCase() === title)
  ) || null;
}

function compareNullableDesc(a, b, fallback) {
  const hasA = Number.isFinite(a);
  const hasB = Number.isFinite(b);
  if (hasA && hasB && b !== a) return b - a;
  if (hasA && !hasB) return -1;
  if (!hasA && hasB) return 1;
  return fallback();
}

function Result({
  item, existing, open, importing, aiInfo, aiRankPosition,
  toggle, collect, openExisting, openLink,
}) {
  const authorList = Array.isArray(item.authors) ? item.authors : [];
  const relScore = Number.isFinite(item.relevanceScore) ? item.relevanceScore : null;
  const citeRate = Number.isFinite(item.citationRate) ? item.citationRate : null;
  const impactFactor = Number.isFinite(item.impactFactor) ? item.impactFactor : null;
  const hasHighRel = relScore !== null && relScore >= 82;

  return <article className="search-result" data-open={open || undefined} data-ai-top={aiRankPosition && aiRankPosition <= 3 || undefined}>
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

        {aiInfo?.reason && (
          <p className="search-ai-reason">
            <Icon name="spark" />
            <span><strong>AI 评分 {aiInfo.score}</strong> · {aiInfo.reason}</span>
          </p>
        )}

        <div className="search-result-tags">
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
          {item.openAccess && <span className="source-chip" data-badge="oa">开放获取 PDF</span>}
          {existing && <span className="source-chip" data-badge="saved">已收录</span>}
        </div>
      </div>
      <div className="search-result-actions">
        {item.url && <button className="quiet icon-label" type="button" title="在浏览器打开论文页面"
          onClick={() => openLink(item.url)}><Icon name="external" />原文</button>}
        {existing ? <button className="quiet icon-label" type="button" onClick={() => openExisting(existing)}>
          <Icon name="book" />打开研读
        </button> : <button className="search-collect-btn icon-label" type="button" disabled={Boolean(importing)} onClick={() => collect(item)}>
          <Icon name="import" />{importing === item.id ? '正在收录…' : item.pdfUrl ? '收录 PDF' : '收入文献库'}
        </button>}
      </div>
    </div>

    {open && <div className="search-result-detail">
      {item.abstract ? <p className="search-result-abstract">{item.abstract}</p> : <p className="muted">这个来源没有提供摘要预览。</p>}
      <dl>
        {item.matchedTerms?.length > 0 && <div><dt>命中</dt><dd>{item.matchedTerms.join(' · ')}</dd></div>}
        {item.doi && <div><dt>DOI</dt><dd className="meta-mono-value">{item.doi}</dd></div>}
        {item.arxiv && <div><dt>arXiv</dt><dd className="meta-mono-value">{item.arxiv}</dd></div>}
        {item.venue && <div><dt>出处</dt><dd>{item.venue}{item.metricSource ? `（指标来源：${item.metricSource}）` : ''}</dd></div>}
      </dl>
      <div className="inline-actions">
        {item.url && <button className="quiet icon-label" type="button" onClick={() => openLink(item.url)}>
          <Icon name="external" />打开详情页
        </button>}
        {item.pdfUrl && <button className="quiet icon-label" type="button" onClick={() => openLink(item.pdfUrl)}>
          <Icon name="document" />浏览器查看 PDF
        </button>}
      </div>
    </div>}
  </article>;
}

export function PaperSearch({ openPaper, existingPapers = [] }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(defaults);
  const [useAiDomain, setUseAiDomain] = useState(true);
  const [searchDepth, setSearchDepth] = useState('standard'); // 'standard' | 'deep'
  const [currentPage, setCurrentPage] = useState(1);
  const [rawHitCount, setRawHitCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [domainPlan, setDomainPlan] = useState(null);
  const [domainDirty, setDomainDirty] = useState(false);
  const [domainExpanded, setDomainExpanded] = useState(true);
  const [newCoreTerm, setNewCoreTerm] = useState('');
  const [stage, setStage] = useState(''); // '' | 'analyzing' | 'searching'
  const [results, setResults] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [metricsBusy, setMetricsBusy] = useState(false);
  const [metricsLoaded, setMetricsLoaded] = useState(false);
  const [onlyOa, setOnlyOa] = useState(false);
  const [yearMin, setYearMin] = useState(0);
  const [resultSort, setResultSort] = useState('relevance');
  const [showAiSortBar, setShowAiSortBar] = useState(false);
  const [aiCriterion, setAiCriterion] = useState('');
  const [aiRankBusy, setAiRankBusy] = useState(false);
  const [aiRankState, setAiRankState] = useState(null); // { summary, aiUsed, criterion, map: Map<id,{score,reason}>, order: string[], notice? }
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [collectedRef, setCollectedRef] = useState(null);
  const [expanded, setExpanded] = useState('');
  const [importing, setImporting] = useState('');
  const [collectedIds, setCollectedIds] = useState(() => new Map());
  const [keys, setKeys] = useState({ semantic: '', openalex: '', pubmed: '' });
  const [hasKeys, setHasKeys] = useState({ semantic: false, openalex: false, pubmed: false });
  const [keyNotice, setKeyNotice] = useState('');
  const request = useRef('');
  const input = useRef(null);
  const aiInput = useRef(null);

  useEffect(() => {
    let live = true;
    void api.getPaperSearchConfig?.().then(value => {
      if (!live) return;
      if (value?.sources?.length) setSelected(value.sources);
      setHasKeys({
        semantic: Boolean(value?.hasSemanticKey),
        openalex: Boolean(value?.hasOpenAlexKey),
        pubmed: Boolean(value?.hasPubMedKey),
      });
    }, () => {});
    input.current?.focus();
    return () => { live = false; };
  }, []);

  useEffect(() => () => { if (request.current) void api.cancelPaperSearch?.(request.current); }, []);

  function toggleSource(id) {
    const next = selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id];
    if (!next.length) return;
    setSelected(next);
    void api.savePaperSearchConfig?.({ sources: next }).catch(() => {});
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
      });
      setHasKeys(previous => ({
        semantic: previous.semantic || Boolean(keys.semantic),
        openalex: previous.openalex || Boolean(keys.openalex),
        pubmed: previous.pubmed || Boolean(keys.pubmed),
      }));
      setKeys({ semantic: '', openalex: '', pubmed: '' });
      setKeyNotice('Key 已加密保存，下次检索生效。');
    } catch (err) { setKeyNotice(errorText(err)); }
  }

  async function enrichVenueMetrics(rows, currentReqId) {
    if (!api.enrichPaperMetrics || !rows?.length) return;
    const venues = [...new Set(rows.map(r => (r.venue || '').trim()).filter(Boolean))].slice(0, 18);
    if (!venues.length) return;
    setMetricsBusy(true);
    try {
      const map = await api.enrichPaperMetrics({ venues });
      if (currentReqId && request.current && request.current !== currentReqId) return;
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
    } catch {
      // Keep UI responsive even if venue lookup fails
    } finally {
      setMetricsBusy(false);
    }
  }

  async function search(event, overrideQuery, overridePlan = null) {
    event?.preventDefault();
    const text = (overrideQuery ?? query).trim();
    if (!text || busy) return;
    if (overrideQuery !== undefined) setQuery(overrideQuery);
    const nextHistory = [text, ...history.filter(item => item !== text)].slice(0, 6);
    setHistory(nextHistory);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory)); } catch { /* ignore */ }

    setBusy(true);
    setError('');
    setNotice('');
    setResults([]);
    setStatuses([]);
    setExpanded('');
    setAiRankState(null);
    setMetricsLoaded(false);
    setCurrentPage(1);
    setRawHitCount(0);
    setHasMore(false);
    if (resultSort === 'ai') setResultSort('relevance');

    const id = crypto.randomUUID();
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
      setCurrentPage(1);
      setHasMore(rows.length >= 6);
      if (!rows.length) {
        const failed = (value.sources || []).filter(row => row.status === 'error');
        setError(failed.length ? '部分学术数据源暂时受限，可稍后重试或使用底部浏览器检索。' : '没有找到匹配论文，试试调整核心术语或缩短短语。');
      } else {
        void enrichVenueMetrics(rows, id);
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
    setLoadingMore(true);
    setError('');
    try {
      const value = await api.searchPapers({
        query: text,
        sources: selected.filter(id => id !== 'web'),
        requestId: crypto.randomUUID(),
        depth: searchDepth,
        page: nextPage,
        ...(domainPlan ? { domainPlan } : {}),
      });
      const incoming = value?.results || [];
      let added = 0;
      setResults(prev => {
        const seen = new Set(prev.map(r => (r.doi ? 'doi:' + r.doi.toLowerCase() : r.id)));
        const fresh = [];
        for (const row of incoming) {
          const key = row.doi ? 'doi:' + row.doi.toLowerCase() : row.id;
          if (seen.has(key)) continue;
          seen.add(key);
          fresh.push(row);
        }
        added = fresh.length;
        return fresh.length ? [...prev, ...fresh] : prev;
      });
      setRawHitCount(prev => prev + (Number(value?.rawCount) || incoming.length));
      setCurrentPage(nextPage);
      setHasMore(added > 0 && nextPage < 5);
      if (added > 0) void enrichVenueMetrics(incoming, '');
      else setNotice('已拉取到底部，没有更多不重复的新文献。');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoadingMore(false);
    }
  }

  function cancel() {
    if (request.current) void api.cancelPaperSearch?.(request.current);
    request.current = '';
    setBusy(false);
    setStage('');
  }

  function removeCoreTerm(term) {
    if (!domainPlan) return;
    setDomainPlan(prev => ({ ...prev, coreTerms: prev.coreTerms.filter(t => t !== term) }));
    setDomainDirty(true);
  }

  function addCoreTerm(event) {
    event.preventDefault();
    const t = newCoreTerm.trim();
    if (!t || !domainPlan) return;
    if (!domainPlan.coreTerms.some(item => item.toLowerCase() === t.toLowerCase())) {
      setDomainPlan(prev => ({ ...prev, coreTerms: [...prev.coreTerms, t].slice(0, 8) }));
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
    if (!text || !results.length || aiRankBusy) return;
    if (overrideCriterion !== undefined) setAiCriterion(overrideCriterion);
    setShowAiSortBar(true);
    setAiRankBusy(true);
    setError('');
    try {
      const payload = results.slice(0, 40).map(r => ({
        id: r.id,
        title: r.title,
        year: r.year,
        venue: r.venue,
        abstract: (r.abstract || '').slice(0, 260),
        citationCount: r.citationCount,
        citationRate: r.citationRate,
        impactFactor: r.impactFactor,
        openAccess: Boolean(r.openAccess || r.pdfUrl),
        relevanceScore: r.relevanceScore,
      }));
      const res = await api.aiRankPapers({ query: query.trim(), criterion: text, papers: payload });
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
      setError(errorText(err));
    } finally {
      setAiRankBusy(false);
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
      void enrichVenueMetrics(results, '');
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
      setNotice(value.reason || (value.downloaded ? `已下载《${result.title}》PDF 并收入馆藏。` : `已收入《${result.title}》题录。`));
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
    void api.openSourceLink(url).catch(err => setError(errorText(err)));
  }

  const displayedResults = useMemo(() => {
    let list = results;
    if (onlyOa) list = list.filter(item => item.openAccess || item.pdfUrl);
    if (yearMin > 0) list = list.filter(item => (Number(item.year) || 0) >= yearMin);
    const byRel = (a, b) => compareNullableDesc(
      Number.isFinite(a.relevanceScore) ? a.relevanceScore : null,
      Number.isFinite(b.relevanceScore) ? b.relevanceScore : null,
      () => compareNullableDesc(a.citationCount, b.citationCount, () => String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN')),
    );
    return [...list].sort((a, b) => {
      if (resultSort === 'ai' && aiRankState?.map?.size) {
        return compareNullableDesc(
          aiRankState.map.get(a.id)?.score ?? null,
          aiRankState.map.get(b.id)?.score ?? null,
          () => byRel(a, b),
        );
      }
      if (resultSort === 'citationRate') return compareNullableDesc(a.citationRate, b.citationRate, () => byRel(a, b));
      if (resultSort === 'citations') return compareNullableDesc(a.citationCount, b.citationCount, () => byRel(a, b));
      if (resultSort === 'impactFactor') return compareNullableDesc(a.impactFactor, b.impactFactor, () => byRel(a, b));
      if (resultSort === 'year') return compareNullableDesc(a.year, b.year, () => byRel(a, b));
      return byRel(a, b);
    });
  }, [results, onlyOa, yearMin, resultSort, aiRankState]);

  const statusMap = useMemo(() => new Map(statuses.map(item => [item.id, item])), [statuses]);

  return <section className="paper-search" aria-label="论文检索">
    <div className="search-hero-box">
      <form className="paper-search-form" onSubmit={event => void search(event)}>
        <div className="search-input-box">
          <Icon name="search" className="search-form-lead-icon" />
          <label className="visually-hidden" htmlFor="paper-search-query">检索词</label>
          <input id="paper-search-query" ref={input} value={query} maxLength={300}
            placeholder="输入研究问题、中英文核心领域、方法或 DOI，AI 自动解析并扩展检索…"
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
        <span className="muted">近期：</span>
        {history.map(term => <button key={term} type="button" className="filter-pill"
          onClick={() => void search(null, term)}>{term}</button>)}
        <button type="button" className="quiet search-history-clear" onClick={() => {
          setHistory([]);
          try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
        }}>清空</button>
      </div>}

      <div className="source-toggles-row">
        <div className="source-toggles" role="group" aria-label="检索来源与解析">
          <button className="source-toggle ai-domain-toggle" type="button"
            aria-pressed={useAiDomain}
            title="开启后先用 AI 解析核心领域并扩展中英文检索式"
            onClick={() => setUseAiDomain(v => !v)}>
            <Icon name="spark" />
            <span>AI 领域解析</span>
          </button>
          <button className="source-toggle depth-toggle" type="button"
            aria-pressed={searchDepth === 'deep'}
            title="深度扩搜：每库最多 50 条并追加 3 条 AI 扩展检索式"
            onClick={() => setSearchDepth(d => d === 'deep' ? 'standard' : 'deep')}>
            <Icon name="layers" />
            <span>{searchDepth === 'deep' ? '深度扩搜' : '标准扩搜'}</span>
          </button>
          {sources.map(([id, label, hint]) => {
            const st = statusMap.get(id);
            return <button className="source-toggle" type="button" key={id}
              aria-pressed={selected.includes(id)} title={st?.message || hint} onClick={() => toggleSource(id)}>
              {selected.includes(id) && <Icon name="check" />}
              <span>{label}</span>
              {st && <em className="source-live-tag" data-status={st.status}>{statusText(st)}</em>}
            </button>;
          })}
        </div>

        <details className="search-advanced">
          <summary><Icon name="sliders" />检索配额 Key（选填）</summary>
          <form className="search-keys" onSubmit={event => void saveKeys(event)}>
            <label>Semantic Scholar Key
              <input type="password" autoComplete="off" value={keys.semantic} maxLength={200}
                placeholder={hasKeys.semantic ? '已保存，留空继续使用' : '公共额度不足时填写'}
                onChange={event => setKeys({ ...keys, semantic: event.target.value })} />
            </label>
            <label>OpenAlex API Key
              <input type="password" autoComplete="off" value={keys.openalex} maxLength={200}
                placeholder={hasKeys.openalex ? '已保存，留空继续使用' : '公共额度不足时填写'}
                onChange={event => setKeys({ ...keys, openalex: event.target.value })} />
            </label>
            <label>NCBI PubMed Key
              <input type="password" autoComplete="off" value={keys.pubmed} maxLength={200}
                placeholder={hasKeys.pubmed ? '已保存，留空继续使用' : '提升 PubMed 并发速率'}
                onChange={event => setKeys({ ...keys, pubmed: event.target.value })} />
            </label>
            <button className="primary" disabled={!keys.semantic && !keys.openalex && !keys.pubmed}>保存 Key</button>
          </form>
          <p className="muted">10 大学术库默认免登录即可并行检索；配置 Key 可提升高频检索上限，仅加密保存在本机。</p>
          {keyNotice && <p className="success" role="status">{keyNotice}</p>}
        </details>
      </div>
    </div>

    {busy && <p className="active-thinking-bar paper-search-progress" role="status">
      {stage === 'analyzing'
        ? '正在解析核心研究领域、提炼关键术语与扩展检索式…'
        : `正在并行检索 ${selected.length} 个学术数据源并按核心相关度合并…`}
    </p>}

    {domainPlan && (
      <section className="domain-insight-card" aria-label="AI 领域解析">
        <header className="domain-insight-head">
          <div className="domain-insight-title">
            <Icon name="spark" />
            <strong>{domainPlan.domain}</strong>
            <span className="domain-origin-badge" data-ai={domainPlan.aiUsed || undefined}>
              {domainPlan.aiUsed ? 'AI 已解析' : '本地词法解析'}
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
                    <button type="button" aria-label={`移除 ${term}`} onClick={() => removeCoreTerm(term)}>×</button>
                  </span>
                ))}
                <form className="domain-term-add" onSubmit={addCoreTerm}>
                  <input value={newCoreTerm} maxLength={48} placeholder="+ 添加术语"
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
                      title="点击聚焦该细分方向并重新检索"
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
                  <span><strong>扩展检索：</strong>{domainPlan.expandedQueries.join(' · ')}</span>
                )}
                {domainPlan.excludeTerms?.length > 0 && (
                  <span className="domain-exclude"><strong>排除干扰：</strong>{domainPlan.excludeTerms.join('、')}</span>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    )}

    {results.length > 0 && (
      <div className="search-controls-stack">
        <div className="search-results-toolbar">
          <span className="muted tabular-val">
            {rawHitCount > results.length ? `原始召回 ${rawHitCount} 条 · ` : ''}
            已去重合并 {displayedResults.length} / {results.length} 条
            {metricsBusy && ' · 正在补全影响因子…'}
          </span>
          <div className="inline-actions">
            <button type="button" className="filter-pill" aria-pressed={onlyOa} onClick={() => setOnlyOa(v => !v)}>
              仅看开放 PDF
            </button>
            <select aria-label="发表年份筛选" value={yearMin} onChange={event => setYearMin(Number(event.target.value))}>
              <option value={0}>不限年份</option>
              <option value={2024}>2024 年以来</option>
              <option value={2021}>2021 年以来</option>
              <option value={2018}>2018 年以来</option>
            </select>
          </div>
        </div>

        <div className="search-sort-bar" role="tablist" aria-label="排序方式">
          {SORT_OPTIONS.map(([key, label]) => (
            <button key={key} type="button" role="tab"
              aria-selected={resultSort === key || (key === 'ai' && showAiSortBar && resultSort !== 'ai')}
              className={`sort-pill ${key === 'ai' ? 'is-ai' : ''}`}
              aria-pressed={resultSort === key}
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
                  placeholder="输入你的排序依据，例如：优先近三年高影响因子综述、偏向轻量化部署或开源代码…"
                  onChange={event => setAiCriterion(event.target.value)} />
                {aiCriterion && (
                  <button type="button" className="quiet search-clear-btn" aria-label="清空排序依据"
                    onClick={() => { setAiCriterion(''); aiInput.current?.focus(); }}>
                    <Icon name="close" />
                  </button>
                )}
              </div>
              <button className="primary icon-label" type="submit" disabled={!aiCriterion.trim() || aiRankBusy}>
                <Icon name="spark" />{aiRankBusy ? 'AI 评估中…' : 'AI 决定排序'}
              </button>
            </form>
            <div className="ai-rank-presets">
              <span className="muted">常用依据：</span>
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

    {displayedResults.length > 0 ? <div className="search-results">
      {displayedResults.map((item, idx) => {
        const localHit = matchExistingPaper(item, existingPapers) || collectedIds.get(item.id) || null;
        const aiActive = resultSort === 'ai' && aiRankState?.map?.has(item.id);
        return <Result key={item.id} item={item}
          existing={localHit}
          aiInfo={aiActive ? aiRankState.map.get(item.id) : null}
          aiRankPosition={aiActive ? idx + 1 : null}
          open={expanded === item.id} importing={importing}
          toggle={() => setExpanded(previous => previous === item.id ? '' : item.id)}
          collect={collect}
          openExisting={paper => openPaper?.(paper.id, paper.status !== 'linked')}
          openLink={openLink} />;
      })}
    </div> : results.length > 0 && (
      <div className="page-empty-state" role="status">
        <Icon name="filter" />
        <h2>当前筛选条件下没有匹配文献</h2>
        <p className="muted">尝试关闭「仅看开放 PDF」或放宽年份限制。</p>
        <button type="button" className="quiet" onClick={() => { setOnlyOa(false); setYearMin(0); }}>重置筛选</button>
      </div>
    )}

    {displayedResults.length > 0 && hasMore && (
      <div className="search-load-more">
        <button type="button" className="quiet icon-label" disabled={loadingMore || busy} onClick={() => void loadMore()}>
          <Icon name="refresh" />
          {loadingMore ? '正在从十大学术库加载下一页…' : `加载更多结果（第 ${currentPage + 1} 页）`}
        </button>
      </div>
    )}

    {!busy && !results.length && !error && <div className="page-empty-state" role="status">
      <Icon name="spark" />
      <h2>AI 领域解析 · 十大学术巨库并行检索</h2>
      <p className="muted">聚合 OpenAlex（2.5亿+）、Crossref（1.6亿+）、Semantic Scholar（2.2亿+）、OpenAIRE（1.7亿+）、Europe PMC、PubMed、DOAJ、DBLP、arXiv 与公开网页，支持深度扩搜、加载更多与自定义 AI 排序。</p>
    </div>}

    <footer className="search-external">
      <span className="muted">外部大库直达：</span>
      <button className="quiet icon-label" type="button" disabled={!query.trim()}
        onClick={() => void api.openScholar?.(query.trim()).catch(err => setError(errorText(err)))}>
        <Icon name="external" />Google Scholar
      </button>
      <button className="quiet icon-label" type="button" disabled={!query.trim()}
        onClick={() => openLink('https://pubmed.ncbi.nlm.nih.gov/?term=' + encodeURIComponent(query.trim()))}>
        <Icon name="external" />PubMed
      </button>
      <button className="quiet icon-label" type="button" disabled={!query.trim()}
        onClick={() => openLink('https://www.semanticscholar.org/search?q=' + encodeURIComponent(query.trim()))}>
        <Icon name="external" />Semantic Scholar
      </button>
      <button className="quiet icon-label" type="button" disabled={!query.trim()}
        onClick={() => openLink('https://kns.cnki.net/kns8s/defaultresult/index?kw=' + encodeURIComponent(query.trim()))}>
        <Icon name="external" />知网 CNKI
      </button>
      <button className="quiet icon-label" type="button" disabled={!query.trim()}
        onClick={() => openLink('https://s.wanfangdata.com.cn/paper?q=' + encodeURIComponent(query.trim()))}>
        <Icon name="external" />万方数据
      </button>
      <button className="quiet icon-label" type="button" disabled={!query.trim()}
        onClick={() => openLink('https://xueshu.baidu.com/s?wd=' + encodeURIComponent(query.trim()))}>
        <Icon name="external" />百度学术
      </button>
      <button className="quiet icon-label" type="button" disabled={!query.trim()}
        onClick={() => openLink('https://duckduckgo.com/?q=' + encodeURIComponent(query.trim()))}>
        <Icon name="external" />DuckDuckGo
      </button>
    </footer>
  </section>;
}
