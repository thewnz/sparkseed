import { classifyVenueTier, computeAuthorityScore } from '../../desktop/venue-tiers.mjs';

export const MOBILE_SEARCH_SOURCES = [
  { id: 'openalex', label: 'OpenAlex', enabled: true },
  { id: 'crossref', label: 'Crossref', enabled: true },
  { id: 'europepmc', label: 'Europe PMC', enabled: true },
  { id: 'pubmed', label: 'PubMed', enabled: true },
  { id: 'semantic', label: 'Semantic Scholar', enabled: false },
];

function cleanText(value) {
  return typeof value === 'string'
    ? value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    : '';
}

function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 1000) words[pos] = word;
    }
  }
  return cleanText(words.filter(Boolean).join(' '));
}

function decorateResult(item) {
  const venue = item.venue || '';
  const tier = classifyVenueTier(venue, { title: item.title, source: item.source });
  const tierId = typeof tier === 'string' ? tier : (tier?.tier || tier?.id || 'other');
  const tierLabel = typeof tier === 'object' && tier?.label ? tier.label : '';
  const authorityScore = computeAuthorityScore({
    venueTier: tierId,
    citationCount: item.citationCount || 0,
    year: item.year || 0,
  });
  return {
    ...item,
    venueTier: tierId,
    venueTierLabel: tierLabel,
    authorityScore: Number.isFinite(authorityScore) ? authorityScore : 0,
  };
}

async function searchOpenAlex(query, limit, signal, fetchImpl, keys = {}) {
  const apiKey = keys.openalexKey ? `&api_key=${encodeURIComponent(keys.openalexKey)}` : '';
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}${apiKey}`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = await res.json();
  return (data?.results || []).map(work => {
    const doi = String(work.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim();
    const oaUrl = work.open_access?.oa_url || work.primary_location?.pdf_url || '';
    const venue = work.primary_location?.source?.display_name || '';
    return decorateResult({
      id: doi ? `doi:${doi.toLowerCase()}` : `oa:${work.id || Math.random().toString(36).slice(2)}`,
      source: 'openalex',
      title: cleanText(work.title || work.display_name || '未命名论文'),
      authors: (work.authorships || []).map(a => a?.author?.display_name).filter(Boolean).slice(0, 8),
      year: work.publication_year || null,
      venue,
      doi,
      arxiv: '',
      citationCount: work.cited_by_count || 0,
      abstract: reconstructOpenAlexAbstract(work.abstract_inverted_index),
      url: work.id || (doi ? `https://doi.org/${doi}` : ''),
      pdfUrl: /\.pdf(?:$|\?)/i.test(oaUrl) ? oaUrl : '',
      openAccess: Boolean(work.open_access?.is_oa),
    });
  });
}

async function searchCrossref(query, limit, signal, fetchImpl) {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${limit}`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = await res.json();
  return (data?.message?.items || []).map(item => {
    const doi = String(item.DOI || '').trim();
    const title = cleanText(Array.isArray(item.title) ? item.title[0] : item.title);
    const venue = cleanText(Array.isArray(item['container-title']) ? item['container-title'][0] : item['container-title']);
    const year = item.published?.['date-parts']?.[0]?.[0]
      || item['published-print']?.['date-parts']?.[0]?.[0]
      || item['published-online']?.['date-parts']?.[0]?.[0]
      || null;
    return decorateResult({
      id: doi ? `doi:${doi.toLowerCase()}` : `cr:${Math.random().toString(36).slice(2)}`,
      source: 'crossref',
      title: title || '未命名论文',
      authors: (item.author || []).map(a => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean).slice(0, 8),
      year,
      venue,
      doi,
      arxiv: '',
      citationCount: item['is-referenced-by-count'] || 0,
      abstract: cleanText(item.abstract || ''),
      url: item.URL || (doi ? `https://doi.org/${doi}` : ''),
      pdfUrl: '',
      openAccess: false,
    });
  });
}

async function searchEuropePmc(query, limit, signal, fetchImpl) {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&pageSize=${limit}`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new Error(`Europe PMC HTTP ${res.status}`);
  const data = await res.json();
  return (data?.resultList?.result || []).map(item => {
    const doi = String(item.doi || '').trim();
    const pdfUrl = item.fullTextUrlList?.fullTextUrl?.find(u => u.documentStyle === 'pdf')?.url || '';
    return decorateResult({
      id: doi ? `doi:${doi.toLowerCase()}` : `epmc:${item.id}`,
      source: 'europepmc',
      title: cleanText(item.title || '未命名论文'),
      authors: String(item.authorString || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8),
      year: item.pubYear ? Number(item.pubYear) : null,
      venue: cleanText(item.journalTitle || ''),
      doi,
      arxiv: '',
      citationCount: Number(item.citedByCount || 0),
      abstract: cleanText(item.abstractText || ''),
      url: doi ? `https://doi.org/${doi}` : (item.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/` : ''),
      pdfUrl,
      openAccess: item.isOpenAccess === 'Y',
    });
  });
}

async function searchPubMed(query, limit, signal, fetchImpl, keys = {}) {
  const keyParam = keys.pubmedKey ? `&api_key=${encodeURIComponent(keys.pubmedKey)}` : '';
  const sUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=${limit}&term=${encodeURIComponent(query)}${keyParam}`;
  const sRes = await fetchImpl(sUrl, { signal });
  if (!sRes.ok) throw new Error(`PubMed HTTP ${sRes.status}`);
  const sData = await sRes.json();
  const ids = sData?.esearchresult?.idlist || [];
  if (!ids.length) return [];
  const dUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}${keyParam}`;
  const dRes = await fetchImpl(dUrl, { signal });
  if (!dRes.ok) throw new Error(`PubMed summary HTTP ${dRes.status}`);
  const dData = await dRes.json();
  return ids.map(pmid => {
    const item = dData?.result?.[pmid];
    if (!item) return null;
    const doiObj = (item.articleids || []).find(a => a.idtype === 'doi');
    const doi = doiObj?.value || '';
    const yearMatch = String(item.pubdate || '').match(/\b(19|20)\d{2}\b/);
    return decorateResult({
      id: doi ? `doi:${doi.toLowerCase()}` : `pmid:${pmid}`,
      source: 'pubmed',
      title: cleanText(item.title || '未命名论文'),
      authors: (item.authors || []).map(a => a.name).filter(Boolean).slice(0, 8),
      year: yearMatch ? Number(yearMatch[0]) : null,
      venue: cleanText(item.fulljournalname || item.source || ''),
      doi,
      arxiv: '',
      citationCount: 0,
      abstract: '',
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      pdfUrl: '',
      openAccess: false,
    });
  }).filter(Boolean);
}

async function searchSemantic(query, limit, signal, fetchImpl, keys = {}) {
  const fields = 'title,authors,year,venue,abstract,citationCount,externalIds,openAccessPdf,url';
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${limit}&fields=${fields}`;
  const headers = keys.semanticKey ? { 'x-api-key': keys.semanticKey } : undefined;
  const res = await fetchImpl(url, { signal, ...(headers ? { headers } : {}) });
  if (!res.ok) throw new Error(`Semantic Scholar HTTP ${res.status}`);
  const data = await res.json();
  return (data?.data || []).map(item => {
    const doi = item.externalIds?.DOI || '';
    const arxiv = item.externalIds?.ArXiv || '';
    return decorateResult({
      id: doi ? `doi:${doi.toLowerCase()}` : `s2:${item.paperId}`,
      source: 'semantic',
      title: cleanText(item.title || '未命名论文'),
      authors: (item.authors || []).map(a => a.name).filter(Boolean).slice(0, 8),
      year: item.year || null,
      venue: cleanText(item.venue || ''),
      doi,
      arxiv,
      citationCount: item.citationCount || 0,
      abstract: cleanText(item.abstract || ''),
      url: item.url || (doi ? `https://doi.org/${doi}` : ''),
      pdfUrl: item.openAccessPdf?.url || '',
      openAccess: Boolean(item.openAccessPdf?.url),
    });
  });
}

const SOURCE_RUNNERS = {
  openalex: searchOpenAlex,
  crossref: searchCrossref,
  europepmc: searchEuropePmc,
  pubmed: searchPubMed,
  semantic: searchSemantic,
};

export async function runMobilePaperSearch(input = {}, options = {}) {
  const query = String(input.query || '').trim();
  if (!query) return { results: [], sources: {}, warnings: [] };
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const signal = options.signal;
  const limit = Math.max(3, Math.min(20, Number(input.limit) || 10));
  const requested = Array.isArray(input.sources) && input.sources.length
    ? input.sources.filter(id => Object.hasOwn(SOURCE_RUNNERS, id))
    : ['openalex', 'crossref', 'europepmc', 'pubmed'];
  const active = requested.length ? requested : ['openalex', 'crossref'];

  const dedup = new Map();
  const sources = {};
  const warnings = [];

  await Promise.all(active.map(async id => {
    const sourceCtrl = new AbortController();
    const timer = setTimeout(() => sourceCtrl.abort(new DOMException('timeout', 'TimeoutError')), 12_000);
    const onParentAbort = () => sourceCtrl.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) sourceCtrl.abort(signal.reason);
      else signal.addEventListener('abort', onParentAbort, { once: true });
    }
    try {
      const items = await SOURCE_RUNNERS[id](query, limit, sourceCtrl.signal, fetchImpl, options.keys || {});
      sources[id] = { ok: true, count: items.length };
      for (const item of items) {
        const key = item.doi
          ? `doi:${item.doi.toLowerCase()}`
          : `t:${item.title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '').slice(0, 60)}`;
        const prev = dedup.get(key);
        if (!prev) {
          dedup.set(key, { ...item, sources: [id] });
        } else {
          dedup.set(key, {
            ...prev,
            abstract: prev.abstract || item.abstract,
            pdfUrl: prev.pdfUrl || item.pdfUrl,
            citationCount: Math.max(prev.citationCount || 0, item.citationCount || 0),
            openAccess: prev.openAccess || item.openAccess,
            sources: [...new Set([...(prev.sources || []), id])],
          });
        }
      }
    } catch (err) {
      if (signal?.aborted) return;
      const msg = sourceCtrl.signal.aborted ? '检索超时' : (err?.message || '检索失败');
      sources[id] = { ok: false, count: 0, error: msg };
      warnings.push(`${id}: ${msg}`);
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onParentAbort);
    }
  }));

  const results = [...dedup.values()].sort((a, b) => (b.authorityScore || 0) - (a.authorityScore || 0));
  return { results, sources, warnings };
}
