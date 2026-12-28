import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { classifyVenueTier, computeAuthorityScore } from './venue-tiers.mjs';

const USER_AGENT = 'Sparkseed/0.1 (research workspace)';
const BROWSER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

export const SOURCE_IDS = [
  'openalex', 'crossref', 'semantic', 'pubmed', 'europepmc',
  'dblp', 'doaj', 'openaire', 'arxiv', 'openreview',
  'biorxiv', 'hal', 'datacite', 'zenodo', 'eric',
  'plos', 'core', 'web',
];
export const SOURCE_LABELS = {
  openalex: 'OpenAlex',
  crossref: 'Crossref',
  semantic: 'Semantic Scholar',
  pubmed: 'PubMed',
  europepmc: 'Europe PMC',
  dblp: 'DBLP',
  doaj: 'DOAJ',
  openaire: 'OpenAIRE',
  arxiv: 'arXiv',
  openreview: 'OpenReview',
  biorxiv: 'bioRxiv / medRxiv',
  hal: 'HAL',
  datacite: 'DataCite',
  zenodo: 'Zenodo',
  eric: 'ERIC',
  plos: 'PLOS',
  core: 'CORE',
  web: '网页',
};
let previousArxiv = 0;

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const codePoint = (value, radix) => {
  const number = parseInt(value, radix);
  return Number.isFinite(number) && number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : ' ';
};
export const normalizeText = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const plain = value => normalizeText(String(value ?? '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (_, hex) => codePoint(hex, 16))
  .replace(/&#(\d+);/g, (_, number) => codePoint(number, 10))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/gi, (_, name) => entities[name.toLowerCase()]));
const slug = value => normalizeText(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 120);
const yearOf = value => {
  const year = Number(value);
  return Number.isInteger(year) && year >= 1800 && year <= 2200 ? year : null;
};
const doiOf = value => {
  const text = normalizeText(value);
  const match = /^https?:\/\/(?:dx\.)?doi\.org\/(.+)$/i.exec(text);
  const doi = match ? match[1] : text;
  return /^10\.\d{4,9}\/\S+$/.test(doi) ? doi.toLowerCase() : '';
};
const arxivOf = value => {
  const text = normalizeText(value);
  if (/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(text)) return text;
  return /arxiv\.org\/(?:abs|pdf)\/([^?#]+?)(?:\.pdf)?$/i.exec(text)?.[1] || '';
};
const urlOf = value => {
  const text = normalizeText(value);
  return /^https?:\/\//i.test(text) ? text : '';
};

const BLOCKED_PIRATE_HOST_RE = /(^|\.)(sci-hub|libgen|library\.lol|annas-archive|z-lib|zlibrary|b-ok|pdfdrive|1lib)\./i;
const TRUSTED_OA_HOST_RE = /(^|\.)(arxiv\.org|europepmc\.org|pmc\.ncbi\.nlm\.nih\.gov|doaj\.org|biorxiv\.org|medrxiv\.org|openreview\.net|aclanthology\.org|proceedings\.mlr\.press|proceedings\.neurips\.cc|openaccess\.thecvf\.com|hal\.science|archives-ouvertes\.fr|zenodo\.org|osf\.io|plos\.org|frontiersin\.org|mdpi\.com|biomedcentral\.com|elifesciences\.org|files\.eric\.ed\.gov|core\.ac\.uk)$/i;

export function isBlockedPirateUrl(value) {
  try {
    const host = new URL(normalizeText(value)).hostname.toLowerCase();
    return BLOCKED_PIRATE_HOST_RE.test(host);
  } catch { return false; }
}

export function isTrustedOaPdfUrl(value) {
  try {
    const url = new URL(normalizeText(value));
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    if (BLOCKED_PIRATE_HOST_RE.test(url.hostname.toLowerCase())) return false;
    return TRUSTED_OA_HOST_RE.test(url.hostname.toLowerCase());
  } catch { return false; }
}

export function normalizeQuery(value) {
  const text = normalizeText(value);
  if (!text) throw new Error('请填写检索词。');
  if (text.length > 300) throw new Error('检索词过长，请控制在 300 字以内。');
  return text;
}

function requestOptions(options = {}) {
  return {
    ...options,
    redirect: options.redirect || 'follow',
    headers: { 'User-Agent': USER_AGENT, ...(options.headers || {}) },
  };
}

const clampInt = (value, min, max, fallback) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

const cancelBody = response => response?.body?.cancel?.().catch?.(() => {});

export async function searchCrossref(query, { request = fetch, signal, limit = 30, page = 1 } = {}) {
  const rowsCount = clampInt(limit, 1, 50, 30);
  const offset = (clampInt(page, 1, 10, 1) - 1) * rowsCount;
  const url = new URL('https://api.crossref.org/works');
  url.search = new URLSearchParams({
    'query.bibliographic': query, rows: String(rowsCount), offset: String(offset),
    select: 'DOI,title,abstract,published,type,author,container-title,is-referenced-by-count,URL,link,license',
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('Crossref 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (data.message?.items || []).flatMap(row => {
    const title = plain(row.title?.[0]);
    if (!title) return [];
    const doi = doiOf(row.DOI);
    const pdf = (row.link || []).find(item => /pdf/i.test(String(item['content-type'] || '')) || /\.pdf(?:$|\?)/i.test(String(item.URL || '')))?.URL;
    const rawPdf = urlOf(pdf);
    const safePdf = rawPdf && !isBlockedPirateUrl(rawPdf) ? rawPdf : '';
    const hasOpenLicense = (Array.isArray(row.license) ? row.license : [])
      .some(lic => /creativecommons\.org\/licenses\//i.test(String(lic?.URL || '')));
    const isVerifiedOa = Boolean(safePdf && (isTrustedOaPdfUrl(safePdf) || hasOpenLicense));
    return [{
      id: doi ? 'doi:' + doi : 'title:' + slug(title),
      title, authors: (row.author || []).map(author => plain([author.given, author.family].filter(Boolean).join(' ')) || plain(author.name)).filter(Boolean).slice(0, 20),
      year: yearOf(row.published?.['date-parts']?.[0]?.[0]), venue: plain(row['container-title']?.[0]),
      abstract: plain(row.abstract).slice(0, 2400), doi, arxiv: '',
      url: doi ? 'https://doi.org/' + encodeURI(doi) : urlOf(row.URL),
      pdfUrl: safePdf, source: 'Crossref',
      citationCount: Number.isFinite(row['is-referenced-by-count']) ? row['is-referenced-by-count'] : null,
      openAccess: isVerifiedOa,
    }];
  });
}

export async function searchArxiv(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const words = (query.match(/[\p{L}\p{N}-]+/gu) || []).slice(0, 8);
  if (!words.length) return [];
  const maxResults = clampInt(limit, 1, 50, 25);
  const start = (clampInt(page, 1, 10, 1) - 1) * maxResults;
  const url = new URL('https://export.arxiv.org/api/query');
  url.search = new URLSearchParams({
    search_query: words.map(word => 'all:"' + word + '"').join(' AND '),
    start: String(start),
    max_results: String(maxResults),
  });
  const response = await (async () => {
    const wait = Math.max(0, previousArxiv + 3100 - Date.now());
    if (wait) await delay(wait, undefined, { signal });
    previousArxiv = Date.now();
    const first = await request(url, requestOptions({ signal, headers: { Accept: 'application/atom+xml' } }));
    if (first.status !== 429) return first;
    await cancelBody(first);
    await delay(1600, undefined, { signal });
    return request(url, requestOptions({ signal, headers: { Accept: 'application/atom+xml' } }));
  })();
  if (!response.ok) {
    await cancelBody(response);
    throw new Error(response.status === 429
      ? 'arXiv 限流，请稍后重试。' : 'arXiv 返回 HTTP ' + response.status);
  }
  const xml = await response.text();
  const field = (entry, name) => plain(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>').exec(entry)?.[1]);
  return Array.from(xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)).flatMap(([, entry]) => {
    const arxiv = arxivOf(field(entry, 'id'));
    const title = field(entry, 'title');
    if (!arxiv || !title) return [];
    return [{
      id: 'arxiv:' + arxiv.toLowerCase(), title,
      authors: Array.from(entry.matchAll(/<author>([\s\S]*?)<\/author>/g), ([, author]) => field(author, 'name')).filter(Boolean),
      year: yearOf(field(entry, 'published').slice(0, 4)), venue: 'arXiv',
      abstract: field(entry, 'summary').slice(0, 2400), doi: doiOf(field(entry, 'arxiv:doi')), arxiv,
      url: 'https://arxiv.org/abs/' + arxiv, pdfUrl: 'https://arxiv.org/pdf/' + arxiv,
      source: 'arXiv', citationCount: null, openAccess: true,
    }];
  });
}

function invertedAbstract(index) {
  if (!index || typeof index !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of Array.isArray(positions) ? positions : []) {
      if (Number.isInteger(position) && position >= 0 && position < 20000) words[position] = word;
    }
  }
  return plain(words.filter(Boolean).join(' ')).slice(0, 2400);
}

export async function searchOpenAlex(query, { request = fetch, signal, openalexKey = '', limit = 35, page = 1 } = {}) {
  const perPage = clampInt(limit, 1, 50, 35);
  const pageNum = clampInt(page, 1, 10, 1);
  const url = new URL('https://api.openalex.org/works');
  url.search = new URLSearchParams({ search: query, 'per-page': String(perPage), page: String(pageNum) });
  if (openalexKey) url.searchParams.set('api_key', openalexKey);
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (response.status === 429) {
    await cancelBody(response);
    throw new Error('OpenAlex 匿名额度已用尽，可在检索设置中填写 API Key。');
  }
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('OpenAlex 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return mapOpenAlexWorks(data.results, 'OpenAlex');
}

export async function searchOpenAlexFlagship(query, { request = fetch, signal, openalexKey = '', limit = 25, page = 1 } = {}) {
  const perPage = clampInt(limit, 1, 50, 25);
  const pageNum = clampInt(page, 1, 10, 1);
  const url = new URL('https://api.openalex.org/works');
  url.search = new URLSearchParams({
    search: query,
    filter: 'primary_location.source.type:journal|conference',
    sort: 'cited_by_count:desc',
    'per-page': String(perPage),
    page: String(pageNum),
  });
  if (openalexKey) url.searchParams.set('api_key', openalexKey);
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('OpenAlex 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return mapOpenAlexWorks(data.results, 'OpenAlex');
}

function mapOpenAlexWorks(results, sourceLabel) {
  return (results || []).flatMap(row => {
    const title = plain(row.title || row.display_name);
    if (!title) return [];
    const doi = doiOf(row.doi);
    const isOa = Boolean(row.open_access?.is_oa);
    const rawPdf = isOa
      ? (urlOf(row.best_oa_location?.pdf_url) || urlOf(row.open_access?.oa_url) || urlOf(row.primary_location?.pdf_url))
      : '';
    const pdfUrl = rawPdf && !isBlockedPirateUrl(rawPdf) ? rawPdf : '';
    const venue = plain(row.primary_location?.source?.display_name);
    const tier = classifyVenueTier(venue);
    return [{
      id: doi ? 'doi:' + doi : 'openalex:' + String(row.id || '').split('/').pop(),
      title, authors: (row.authorships || []).map(item => plain(item.author?.display_name)).filter(Boolean).slice(0, 20),
      year: yearOf(row.publication_year), venue,
      venueTier: tier.tier, venueTierLabel: tier.label,
      abstract: invertedAbstract(row.abstract_inverted_index), doi, arxiv: '',
      url: doi ? 'https://doi.org/' + encodeURI(doi) : urlOf(row.id),
      pdfUrl, source: sourceLabel,
      citationCount: Number.isFinite(row.cited_by_count) ? row.cited_by_count : null,
      openAccess: isOa,
    }];
  });
}

export async function searchSemantic(query, { request = fetch, signal, semanticKey = '', limit = 30, page = 1 } = {}) {
  const count = clampInt(limit, 1, 50, 30);
  const offset = (clampInt(page, 1, 10, 1) - 1) * count;
  const url = new URL('https://api.semanticscholar.org/graph/v1/paper/search');
  url.search = new URLSearchParams({
    query, limit: String(count), offset: String(offset),
    fields: 'title,abstract,year,venue,authors,externalIds,openAccessPdf,citationCount,url',
  });
  const headers = { Accept: 'application/json' };
  if (semanticKey) headers['x-api-key'] = semanticKey;
  const response = await request(url, requestOptions({ signal, headers }));
  if (response.status === 429) {
    await cancelBody(response);
    throw new Error('Semantic Scholar 请求过多，请稍后再试。');
  }
  if (response.status === 403) {
    await cancelBody(response);
    throw new Error('Semantic Scholar 拒绝访问，可在设置中补充密钥。');
  }
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('Semantic Scholar 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (data.data || []).flatMap(row => {
    const title = plain(row.title).replace(/\.$/, '');
    if (!title) return [];
    const rawPdf = urlOf(row.openAccessPdf?.url);
    const doi = doiOf(row.externalIds?.DOI);
    const arxiv = arxivOf(row.externalIds?.ArXiv);
    const pdfUrl = rawPdf && !isBlockedPirateUrl(rawPdf) ? rawPdf : '';
    const isVerifiedOa = Boolean(pdfUrl && (isTrustedOaPdfUrl(pdfUrl) || row.isOpenAccess === true || arxiv));
    return [{
      id: doi ? 'doi:' + doi : arxiv ? 'arxiv:' + arxiv.toLowerCase() : 's2:' + row.paperId,
      title, authors: (row.authors || []).map(author => plain(author.name)).filter(Boolean).slice(0, 20),
      year: yearOf(row.year), venue: plain(row.venue), abstract: isVerifiedOa ? plain(row.abstract).slice(0, 2400) : '',
      doi, arxiv, url: urlOf(row.url) || (row.paperId ? 'https://www.semanticscholar.org/paper/' + row.paperId : ''),
      pdfUrl: isVerifiedOa ? pdfUrl : '', source: 'Semantic Scholar',
      citationCount: Number.isFinite(row.citationCount) ? row.citationCount : null,
      openAccess: isVerifiedOa,
    }];
  });
}

export async function searchEuropePmc(query, { request = fetch, signal, limit = 30, page = 1 } = {}) {
  const cleaned = query.replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim();
  if (!cleaned) return [];
  const pageSize = clampInt(limit, 1, 50, 30);
  const pageNum = clampInt(page, 1, 10, 1);
  const url = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
  url.search = new URLSearchParams({
    query: cleaned, format: 'json', resultType: 'core',
    pageSize: String(pageSize), page: String(pageNum),
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('Europe PMC 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (data.resultList?.result || []).flatMap(row => {
    const title = plain(row.title).replace(/\.$/, '');
    const pmcid = /^PMC\d+$/.test(row.pmcid || '') ? row.pmcid : '';
    if (!title || (!pmcid && !row.doi && !row.pmid)) return [];
    const doi = doiOf(row.doi);
    const url = pmcid ? 'https://europepmc.org/articles/' + pmcid
      : row.pmid ? 'https://europepmc.org/article/MED/' + row.pmid : 'https://doi.org/' + encodeURI(doi);
    const isOa = row.isOpenAccess === 'Y' || Boolean(pmcid);
    return [{
      id: pmcid || doi ? (pmcid ? pmcid : 'doi:' + doi) : 'epmc:' + (row.pmid || row.id),
      title, authors: (row.authorList?.author || []).map(author => plain(author.fullName)).filter(Boolean).slice(0, 20),
      year: yearOf(row.pubYear), venue: plain(row.journalTitle || row.journalInfo?.journal?.title),
      abstract: plain(row.abstractText).slice(0, 2400), doi, arxiv: '', pmcid,
      url, pdfUrl: pmcid ? 'https://europepmc.org/articles/' + pmcid + '?pdf=render' : '',
      source: 'Europe PMC',
      citationCount: Number.isFinite(row.citedByCount) ? row.citedByCount : null, openAccess: isOa,
    }];
  });
}

export async function searchPubMed(query, { request = fetch, signal, pubmedKey = '', limit = 30, page = 1 } = {}) {
  const term = normalizeText(query);
  if (!term) return [];
  const retmax = clampInt(limit, 1, 50, 30);
  const retstart = (clampInt(page, 1, 10, 1) - 1) * retmax;
  const searchUrl = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi');
  searchUrl.search = new URLSearchParams({
    db: 'pubmed', term, retmode: 'json', retmax: String(retmax), retstart: String(retstart), sort: 'relevance',
  });
  if (pubmedKey) searchUrl.searchParams.set('api_key', pubmedKey);
  const searchResp = await request(searchUrl, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (searchResp.status === 429) {
    await cancelBody(searchResp);
    throw new Error('PubMed 请求限流，可填写 NCBI Key 或稍后重试。');
  }
  if (!searchResp.ok) {
    await cancelBody(searchResp);
    throw new Error('PubMed 返回 HTTP ' + searchResp.status);
  }
  const searchData = await searchResp.json();
  const idList = (searchData?.esearchresult?.idlist || []).filter(id => /^\d+$/.test(String(id))).slice(0, retmax);
  if (!idList.length) return [];

  const summaryUrl = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi');
  summaryUrl.search = new URLSearchParams({ db: 'pubmed', id: idList.join(','), retmode: 'json' });
  if (pubmedKey) summaryUrl.searchParams.set('api_key', pubmedKey);
  const sumResp = await request(summaryUrl, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!sumResp.ok) {
    await cancelBody(sumResp);
    throw new Error('PubMed 摘要接口返回 HTTP ' + sumResp.status);
  }
  const sumData = await sumResp.json();
  const records = sumData?.result || {};

  return idList.flatMap(pmid => {
    const row = records[pmid];
    if (!row || typeof row !== 'object') return [];
    const title = plain(row.title).replace(/\.$/, '');
    if (!title) return [];
    const articleIds = Array.isArray(row.articleids) ? row.articleids : [];
    const doi = doiOf(articleIds.find(a => a.idtype === 'doi')?.value || '');
    const pmcRaw = String(articleIds.find(a => a.idtype === 'pmc')?.value || '').trim();
    const pmcid = /^PMC\d+$/.test(pmcRaw) ? pmcRaw : '';
    const pubDate = String(row.pubdate || row.sortpubdate || '');
    const yearMatch = /\b(19|20)\d{2}\b/.exec(pubDate);
    return [{
      id: doi ? 'doi:' + doi : 'pmid:' + pmid,
      title,
      authors: (Array.isArray(row.authors) ? row.authors : []).map(a => plain(a?.name)).filter(Boolean).slice(0, 20),
      year: yearMatch ? yearOf(yearMatch[0]) : null,
      venue: plain(row.fulljournalname || row.source),
      abstract: '',
      doi,
      arxiv: '',
      pmcid,
      url: doi ? 'https://doi.org/' + encodeURI(doi) : 'https://pubmed.ncbi.nlm.nih.gov/' + pmid + '/',
      pdfUrl: pmcid ? 'https://europepmc.org/articles/' + pmcid + '?pdf=render' : '',
      source: 'PubMed',
      citationCount: null,
      openAccess: Boolean(pmcid),
    }];
  });
}

export async function searchDblp(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const count = clampInt(limit, 1, 50, 25);
  const first = (clampInt(page, 1, 10, 1) - 1) * count;
  const url = new URL('https://dblp.org/search/publ/api');
  url.search = new URLSearchParams({
    q: query, format: 'json', h: String(count), f: String(first),
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('DBLP 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  const hits = data?.result?.hits?.hit || [];
  return (Array.isArray(hits) ? hits : [hits]).flatMap(hit => {
    const info = hit?.info;
    const title = plain(info?.title).replace(/\.$/, '');
    if (!title) return [];
    const authorField = info?.authors?.author;
    const authorList = Array.isArray(authorField) ? authorField : authorField ? [authorField] : [];
    const authors = authorList.map(a => plain(typeof a === 'string' ? a : a?.text)).filter(Boolean).slice(0, 20);
    const doi = doiOf(info?.doi);
    const ee = urlOf(typeof info?.ee === 'string' ? info.ee : Array.isArray(info?.ee) ? info.ee[0] : '');
    const arxiv = arxivOf(ee);
    const rawPdf = arxiv ? 'https://arxiv.org/pdf/' + arxiv : /\.pdf(?:$|\?)/i.test(ee) ? ee : '';
    const isOa = Boolean(rawPdf && isTrustedOaPdfUrl(rawPdf));
    return [{
      id: doi ? 'doi:' + doi : arxiv ? 'arxiv:' + arxiv.toLowerCase() : 'dblp:' + slug(info?.key || title),
      title,
      authors,
      year: yearOf(info?.year),
      venue: plain(info?.venue),
      abstract: '',
      doi,
      arxiv,
      url: doi ? 'https://doi.org/' + encodeURI(doi) : (ee || urlOf(info?.url)),
      pdfUrl: isOa ? rawPdf : '',
      source: 'DBLP',
      citationCount: null,
      openAccess: isOa,
    }];
  });
}

export async function searchDoaj(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const pageSize = clampInt(limit, 1, 50, 25);
  const pageNum = clampInt(page, 1, 10, 1);
  const url = new URL('https://doaj.org/api/search/articles/' + encodeURIComponent(query));
  url.search = new URLSearchParams({ pageSize: String(pageSize), page: String(pageNum) });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('DOAJ 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (data?.results || []).flatMap(row => {
    const bib = row?.bibjson;
    const title = plain(bib?.title);
    if (!title) return [];
    const identifiers = Array.isArray(bib?.identifier) ? bib.identifier : [];
    const doi = doiOf(identifiers.find(item => String(item?.type || '').toLowerCase() === 'doi')?.id || '');
    const links = Array.isArray(bib?.link) ? bib.link : [];
    const fulltext = urlOf(links.find(l => l?.type === 'fulltext')?.url || links[0]?.url || '');
    const pdfUrl = /\.pdf(?:$|\?)/i.test(fulltext) && !isBlockedPirateUrl(fulltext) ? fulltext : '';
    return [{
      id: doi ? 'doi:' + doi : 'doaj:' + (row.id || slug(title)),
      title,
      authors: (Array.isArray(bib?.author) ? bib.author : []).map(a => plain(a?.name)).filter(Boolean).slice(0, 20),
      year: yearOf(bib?.year),
      venue: plain(bib?.journal?.title),
      abstract: plain(bib?.abstract).slice(0, 2400),
      doi,
      arxiv: '',
      url: doi ? 'https://doi.org/' + encodeURI(doi) : fulltext,
      pdfUrl,
      source: 'DOAJ',
      citationCount: null,
      openAccess: true,
    }];
  });
}

const asArray = value => Array.isArray(value) ? value : value ? [value] : [];
const dollarText = value => {
  if (typeof value === 'string') return plain(value);
  if (value && typeof value === 'object') return plain(value.$ ?? value._ ?? '');
  return '';
};

export async function searchOpenAire(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const size = clampInt(limit, 1, 50, 25);
  const pageNum = clampInt(page, 1, 10, 1);
  const url = new URL('https://api.openaire.eu/search/publications');
  url.search = new URLSearchParams({
    keywords: query, size: String(size), page: String(pageNum), format: 'json',
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('OpenAIRE 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  const records = asArray(data?.response?.results?.result);
  return records.flatMap(entry => {
    const result = entry?.metadata?.['oaf:entity']?.['oaf:result'];
    if (!result) return [];
    const title = dollarText(asArray(result.title)[0]);
    if (!title) return [];
    const pids = asArray(result.pid);
    const doiRaw = pids.find(p => String(p?.['@classid'] || p?.classid || '').toLowerCase() === 'doi');
    const doi = doiOf(dollarText(doiRaw));
    const authors = asArray(result.creator).map(dollarText).filter(Boolean).slice(0, 20);
    const dateStr = dollarText(result.dateofacceptance);
    const yearMatch = /\b(19|20)\d{2}\b/.exec(dateStr);
    const venue = dollarText(result.journal) || dollarText(asArray(result.publisher)[0]);
    const abstract = dollarText(asArray(result.description)[0]).slice(0, 2400);
    const instances = asArray(result.children?.instance);
    const webLinks = instances.flatMap(inst => asArray(inst?.webresource?.url).map(dollarText))
      .filter(u => urlOf(u) && !isBlockedPirateUrl(u));
    const pdfUrl = webLinks.find(u => /\.pdf(?:$|\?)/i.test(u)) || '';
    const bestUrl = doi ? 'https://doi.org/' + encodeURI(doi) : (webLinks[0] || '');
    const access = dollarText(result.bestaccessright?.['@classname'] || result.bestaccessright);
    const isOa = /open/i.test(access) || Boolean(pdfUrl && isTrustedOaPdfUrl(pdfUrl));
    return [{
      id: doi ? 'doi:' + doi : 'openaire:' + slug(title) + '-' + (yearMatch?.[0] || ''),
      title,
      authors,
      year: yearMatch ? yearOf(yearMatch[0]) : null,
      venue,
      abstract,
      doi,
      arxiv: '',
      url: bestUrl,
      pdfUrl: isOa ? pdfUrl : '',
      source: 'OpenAIRE',
      citationCount: null,
      openAccess: isOa,
    }];
  });
}

export async function searchOpenReview(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const count = clampInt(limit, 1, 50, 25);
  const offset = (clampInt(page, 1, 20, 1) - 1) * count;
  const url = new URL('https://api2.openreview.net/notes/search');
  url.search = new URLSearchParams({
    term: query,
    limit: String(count),
    offset: String(offset),
    content: 'all',
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('OpenReview 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  const fieldVal = v => (v && typeof v === 'object' && 'value' in v ? v.value : v);
  return (Array.isArray(data?.notes) ? data.notes : []).flatMap(note => {
    const content = note?.content || {};
    const title = plain(fieldVal(content.title));
    const noteId = normalizeText(note?.forum || note?.id);
    if (!title || !noteId) return [];
    const rawAuthors = fieldVal(content.authors);
    const authors = (Array.isArray(rawAuthors) ? rawAuthors : [])
      .map(a => plain(typeof a === 'string' ? a : a?.name))
      .filter(Boolean)
      .slice(0, 20);
    const venueRaw = plain(fieldVal(content.venue) || fieldVal(content.venueid) || 'OpenReview');
    const cdate = Number(note?.pdate || note?.cdate || note?.tcdate);
    const year = Number.isFinite(cdate) && cdate > 0 ? yearOf(new Date(cdate).getUTCFullYear()) : null;
    const abstract = plain(fieldVal(content.abstract) || fieldVal(content.TLDR)).slice(0, 2400);
    const hasPdf = Boolean(fieldVal(content.pdf));
    return [{
      id: 'openreview:' + noteId,
      title,
      authors,
      year,
      venue: venueRaw || 'OpenReview',
      abstract,
      doi: '',
      arxiv: '',
      url: 'https://openreview.net/forum?id=' + encodeURIComponent(noteId),
      pdfUrl: hasPdf ? 'https://openreview.net/pdf?id=' + encodeURIComponent(noteId) : '',
      source: 'OpenReview',
      citationCount: null,
      openAccess: true,
    }];
  });
}

export async function searchBioRxiv(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const cleaned = query.replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim();
  if (!cleaned) return [];
  const pageSize = clampInt(limit, 1, 50, 25);
  const pageNum = clampInt(page, 1, 20, 1);
  const url = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
  url.search = new URLSearchParams({
    query: `(${cleaned}) AND SRC:PPR AND (PUBLISHER:"bioRxiv" OR PUBLISHER:"medRxiv")`,
    format: 'json',
    resultType: 'core',
    pageSize: String(pageSize),
    page: String(pageNum),
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('bioRxiv/medRxiv 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (data?.resultList?.result || []).flatMap(row => {
    const title = plain(row.title).replace(/\.$/, '');
    if (!title) return [];
    const doi = doiOf(row.doi);
    const publisher = plain(row.bookOrReportDetails?.publisher || row.journalTitle || 'bioRxiv');
    const isMed = /medrxiv/i.test(publisher);
    const venue = isMed ? 'medRxiv' : 'bioRxiv';
    const pdfUrl = doi ? `https://www.${isMed ? 'medrxiv' : 'biorxiv'}.org/content/${encodeURI(doi)}.full.pdf` : '';
    const safePdf = pdfUrl && isTrustedOaPdfUrl(pdfUrl) ? pdfUrl : '';
    return [{
      id: doi ? 'doi:' + doi : 'biorxiv:' + (row.id || slug(title)),
      title,
      authors: (row.authorList?.author || []).map(a => plain(a.fullName)).filter(Boolean).slice(0, 20),
      year: yearOf(row.pubYear),
      venue,
      abstract: plain(row.abstractText).slice(0, 2400),
      doi,
      arxiv: '',
      url: doi ? 'https://doi.org/' + encodeURI(doi) : (row.id ? 'https://europepmc.org/article/PPR/' + row.id : ''),
      pdfUrl: safePdf,
      source: 'bioRxiv / medRxiv',
      citationCount: Number.isFinite(row.citedByCount) ? row.citedByCount : null,
      openAccess: true,
    }];
  });
}

export async function searchHal(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const rowsCount = clampInt(limit, 1, 50, 25);
  const start = (clampInt(page, 1, 20, 1) - 1) * rowsCount;
  const url = new URL('https://api.archives-ouvertes.fr/search/');
  url.search = new URLSearchParams({
    q: query,
    wt: 'json',
    rows: String(rowsCount),
    start: String(start),
    fl: 'docid,halId_s,title_s,authFullName_s,producedDateY_i,journalTitle_s,conferenceTitle_s,abstract_s,doiId_s,uri_s,fileMain_s',
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('HAL 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (data?.response?.docs || []).flatMap(doc => {
    const title = plain(asArray(doc.title_s)[0]);
    if (!title) return [];
    const doi = doiOf(doc.doiId_s);
    const rawPdf = urlOf(doc.fileMain_s);
    const safePdf = rawPdf && !isBlockedPirateUrl(rawPdf) ? rawPdf : '';
    const isOa = Boolean(safePdf && isTrustedOaPdfUrl(safePdf));
    return [{
      id: doi ? 'doi:' + doi : 'hal:' + (doc.halId_s || doc.docid || slug(title)),
      title,
      authors: asArray(doc.authFullName_s).map(plain).filter(Boolean).slice(0, 20),
      year: yearOf(doc.producedDateY_i),
      venue: plain(doc.journalTitle_s || doc.conferenceTitle_s || 'HAL'),
      abstract: plain(asArray(doc.abstract_s)[0]).slice(0, 2400),
      doi,
      arxiv: '',
      url: urlOf(doc.uri_s) || (doi ? 'https://doi.org/' + encodeURI(doi) : ''),
      pdfUrl: isOa ? safePdf : '',
      source: 'HAL',
      citationCount: null,
      openAccess: isOa,
    }];
  });
}

export async function searchDataCite(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const size = clampInt(limit, 1, 50, 25);
  const pageNum = clampInt(page, 1, 20, 1);
  const url = new URL('https://api.datacite.org/dois');
  url.search = new URLSearchParams({
    query,
    'page[size]': String(size),
    'page[number]': String(pageNum),
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/vnd.api+json, application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('DataCite 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (Array.isArray(data?.data) ? data.data : []).flatMap(entry => {
    const attrs = entry?.attributes || {};
    const title = plain(attrs.titles?.[0]?.title);
    if (!title) return [];
    const doi = doiOf(attrs.doi || entry?.id);
    const authors = (Array.isArray(attrs.creators) ? attrs.creators : [])
      .map(c => plain(c?.name || [c?.givenName, c?.familyName].filter(Boolean).join(' ')))
      .filter(Boolean)
      .slice(0, 20);
    const desc = (Array.isArray(attrs.descriptions) ? attrs.descriptions : [])
      .find(d => /abstract/i.test(String(d?.descriptionType || '')))?.description
      || attrs.descriptions?.[0]?.description || '';
    const rights = Array.isArray(attrs.rightsList) ? attrs.rightsList : [];
    const hasOpenLicense = rights.some(r => /creativecommons\.org\/licenses\/|cc-by|open/i.test(String(r?.rightsUri || r?.rights || '')));
    const targetUrl = doi ? 'https://doi.org/' + encodeURI(doi) : urlOf(attrs.url);
    return [{
      id: doi ? 'doi:' + doi : 'datacite:' + slug(title),
      title,
      authors,
      year: yearOf(attrs.publicationYear),
      venue: plain(attrs.container?.title || attrs.publisher || 'DataCite'),
      abstract: plain(desc).slice(0, 2400),
      doi,
      arxiv: '',
      url: targetUrl,
      pdfUrl: '',
      source: 'DataCite',
      citationCount: Number.isFinite(attrs.citationCount) ? attrs.citationCount : null,
      openAccess: hasOpenLicense,
    }];
  });
}

export async function searchZenodo(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const size = clampInt(limit, 1, 50, 25);
  const pageNum = clampInt(page, 1, 20, 1);
  const url = new URL('https://zenodo.org/api/records');
  url.search = new URLSearchParams({
    q: query,
    size: String(size),
    page: String(pageNum),
    type: 'publication',
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('Zenodo 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (Array.isArray(data?.hits?.hits) ? data.hits.hits : []).flatMap(hit => {
    const meta = hit?.metadata || {};
    const title = plain(meta.title);
    if (!title) return [];
    const doi = doiOf(hit?.doi || meta.doi);
    const isOa = String(meta.access_right || '').toLowerCase() === 'open';
    const pdfFile = (Array.isArray(hit?.files) ? hit.files : [])
      .find(f => /\.pdf$/i.test(String(f?.key || f?.filename || '')));
    const rawPdf = isOa ? urlOf(pdfFile?.links?.self || '') : '';
    const safePdf = rawPdf && isTrustedOaPdfUrl(rawPdf) ? rawPdf : '';
    const yearMatch = /\b(19|20)\d{2}\b/.exec(String(meta.publication_date || ''));
    return [{
      id: doi ? 'doi:' + doi : 'zenodo:' + (hit?.id || slug(title)),
      title,
      authors: (Array.isArray(meta.creators) ? meta.creators : []).map(c => plain(c?.name)).filter(Boolean).slice(0, 20),
      year: yearMatch ? yearOf(yearMatch[0]) : null,
      venue: plain(meta.journal?.title || meta.conference?.title || 'Zenodo'),
      abstract: plain(meta.description).slice(0, 2400),
      doi,
      arxiv: '',
      url: urlOf(hit?.links?.self_html || hit?.links?.html) || (doi ? 'https://doi.org/' + encodeURI(doi) : ''),
      pdfUrl: safePdf,
      source: 'Zenodo',
      citationCount: null,
      openAccess: isOa,
    }];
  });
}

export async function searchEric(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const rowsCount = clampInt(limit, 1, 50, 25);
  const start = (clampInt(page, 1, 20, 1) - 1) * rowsCount;
  const url = new URL('https://api.ies.ed.gov/eric/');
  url.search = new URLSearchParams({
    search: query,
    format: 'json',
    rows: String(rowsCount),
    start: String(start),
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('ERIC 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (Array.isArray(data?.response?.docs) ? data.response.docs : []).flatMap(doc => {
    const title = plain(doc?.title);
    const ericId = normalizeText(doc?.id);
    if (!title || !ericId) return [];
    const hasFulltext = Boolean(doc?.e_fulltextauth === 1 || doc?.e_fulltextauth === true);
    const pdfUrl = hasFulltext && /^E[DJ]\d+$/i.test(ericId)
      ? `https://files.eric.ed.gov/fulltext/${ericId}.pdf`
      : '';
    return [{
      id: 'eric:' + ericId.toLowerCase(),
      title,
      authors: asArray(doc?.author).map(plain).filter(Boolean).slice(0, 20),
      year: yearOf(doc?.publicationdateyear),
      venue: plain(doc?.source || 'ERIC'),
      abstract: plain(doc?.description).slice(0, 2400),
      doi: '',
      arxiv: '',
      url: urlOf(doc?.url) || `https://eric.ed.gov/?id=${encodeURIComponent(ericId)}`,
      pdfUrl,
      source: 'ERIC',
      citationCount: null,
      openAccess: hasFulltext,
    }];
  });
}

export async function searchPlos(query, { request = fetch, signal, limit = 25, page = 1 } = {}) {
  const rowsCount = clampInt(limit, 1, 50, 25);
  const start = (clampInt(page, 1, 20, 1) - 1) * rowsCount;
  const url = new URL('https://api.plos.org/search');
  url.search = new URLSearchParams({
    q: query,
    wt: 'json',
    rows: String(rowsCount),
    start: String(start),
    fq: 'doc_type:full',
    fl: 'id,title_display,author_display,publication_date,journal,abstract',
  });
  const response = await request(url, requestOptions({ signal, headers: { Accept: 'application/json' } }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('PLOS 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (Array.isArray(data?.response?.docs) ? data.response.docs : []).flatMap(doc => {
    const title = plain(doc?.title_display);
    const doi = doiOf(doc?.id);
    if (!title || !doi) return [];
    const yearMatch = /\b(19|20)\d{2}\b/.exec(String(doc?.publication_date || ''));
    const pdfUrl = `https://journals.plos.org/plosone/article/file?id=${encodeURIComponent(doi)}&type=printable`;
    return [{
      id: 'doi:' + doi,
      title,
      authors: asArray(doc?.author_display).map(plain).filter(Boolean).slice(0, 20),
      year: yearMatch ? yearOf(yearMatch[0]) : null,
      venue: plain(doc?.journal || 'PLOS'),
      abstract: plain(asArray(doc?.abstract)[0]).slice(0, 2400),
      doi,
      arxiv: '',
      url: 'https://doi.org/' + encodeURI(doi),
      pdfUrl,
      source: 'PLOS',
      citationCount: null,
      openAccess: true,
    }];
  });
}

export async function searchCore(query, { request = fetch, signal, coreKey = '', limit = 25, page = 1 } = {}) {
  const count = clampInt(limit, 1, 50, 25);
  const offset = (clampInt(page, 1, 20, 1) - 1) * count;
  const url = new URL('https://api.core.ac.uk/v3/search/works');
  url.search = new URLSearchParams({
    q: query,
    limit: String(count),
    offset: String(offset),
  });
  const headers = { Accept: 'application/json' };
  if (coreKey) headers.Authorization = 'Bearer ' + coreKey;
  const response = await request(url, requestOptions({ signal, headers }));
  if (response.status === 429) {
    await cancelBody(response);
    throw new Error('CORE 请求限流，可在检索设置中填写 CORE API Key。');
  }
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('CORE 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (Array.isArray(data?.results) ? data.results : []).flatMap(row => {
    const title = plain(row?.title);
    if (!title) return [];
    const doi = doiOf(row?.doi);
    const rawPdf = urlOf(row?.downloadUrl || row?.sourceFulltextUrls?.[0] || '');
    const safePdf = rawPdf && !isBlockedPirateUrl(rawPdf) ? rawPdf : '';
    const isOa = Boolean(safePdf && (isTrustedOaPdfUrl(safePdf) || row?.fullText));
    const venue = plain(row?.journals?.[0]?.title || row?.publisher || row?.dataProviders?.[0]?.name || 'CORE');
    return [{
      id: doi ? 'doi:' + doi : 'core:' + (row?.id || slug(title)),
      title,
      authors: (Array.isArray(row?.authors) ? row.authors : [])
        .map(a => plain(typeof a === 'string' ? a : a?.name))
        .filter(Boolean)
        .slice(0, 20),
      year: yearOf(row?.yearPublished),
      venue,
      abstract: plain(row?.abstract).slice(0, 2400),
      doi,
      arxiv: arxivOf(row?.arxivId || ''),
      url: doi ? 'https://doi.org/' + encodeURI(doi) : (urlOf(row?.links?.[0]?.url) || safePdf),
      pdfUrl: isOa ? safePdf : '',
      source: 'CORE',
      citationCount: Number.isFinite(row?.citationCount) ? row.citationCount : null,
      openAccess: isOa,
    }];
  });
}

function realUrl(href) {
  try {
    const url = new URL(href, 'https://duckduckgo.com');
    if (/(^|\.)duckduckgo\.com$/i.test(url.hostname) && url.pathname.startsWith('/l/')) {
      const target = url.searchParams.get('uddg');
      return target ? new URL(target).href : '';
    }
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function bingUrl(href) {
  try {
    const url = new URL(href, 'https://www.bing.com');
    if (/(^|\.)bing\.com$/i.test(url.hostname) && url.pathname === '/ck/a') {
      const raw = url.searchParams.get('u');
      if (raw?.startsWith('a1')) {
        const decoded = Buffer.from(raw.slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) return decoded;
      }
    }
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function webRow(target, title, snippet) {
  const host = (() => { try { return new URL(target).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  if (isBlockedPirateUrl(target)) return null;
  // Unverified generic web results are NEVER assumed to be open-access PDFs for auto-download.
  const isVerifiedOa = isTrustedOaPdfUrl(target) && /arxiv\.org\/abs\/|openreview\.net|aclanthology\.org/i.test(host);
  return {
    id: 'url:' + target, title, authors: [], year: null, venue: host,
    abstract: plain(snippet).slice(0, 1200), doi: '', arxiv: arxivOf(target), url: target,
    pdfUrl: '', source: '网页',
    citationCount: null, openAccess: isVerifiedOa,
  };
}

async function searchBing(query, { request = fetch, signal } = {}) {
  const url = new URL('https://www.bing.com/search');
  url.searchParams.set('q', query);
  url.searchParams.set('setlang', 'zh-Hans');
  const response = await request(url, requestOptions({
    signal, redirect: 'follow', headers: { Accept: 'text/html', 'User-Agent': BROWSER_AGENT },
  }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('Bing 返回 HTTP ' + response.status);
  }
  const source = await response.text();
  if (/captcha|verify you are human|unusual traffic/i.test(source.slice(0, 20000))) {
    throw new Error('网页检索需要人工验证，请用浏览器打开。');
  }
  const rows = [];
  for (const block of source.split(/<li[^>]+class="[^"]*\bb_algo\b/i).slice(1)) {
    const heading = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(block)?.[1];
    const anchor = heading && /<a\b([^>]*)>([\s\S]*?)<\/a>/i.exec(heading);
    if (!anchor) continue;
    const href = /\bhref\s*=\s*"([^"]*)"/i.exec(anchor[1])?.[1] || /\bhref\s*=\s*'([^']*)'/i.exec(anchor[1])?.[1] || '';
    const target = bingUrl(href.replace(/&amp;/gi, '&'));
    const title = plain(anchor[2]);
    if (!target || !title) continue;
    const snippet = /<div[^>]+class="[^"]*b_caption[^"]*"[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block)?.[1] || '';
    const row = webRow(target, title, snippet);
    if (row) rows.push(row);
  }
  return rows.slice(0, 10);
}

async function searchDuckDuckGo(query, { request = fetch, signal } = {}) {
  const url = new URL('https://html.duckduckgo.com/html/');
  url.searchParams.set('q', query);
  const response = await request(url, requestOptions({
    signal, redirect: 'follow', headers: { Accept: 'text/html', 'User-Agent': BROWSER_AGENT },
  }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('网页检索暂时不可用。');
  }
  const source = await response.text();
  if (/anomaly-modal|captcha|challenge-form/i.test(source.slice(0, 12000))) {
    throw new Error('网页检索需要人工验证，请用浏览器打开。');
  }
  const rows = [];
  const anchors = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchors.exec(source))) {
    const attributes = match[1];
    if (!/class\s*=\s*["'][^"']*result__a/i.test(attributes)) continue;
    const href = /\bhref\s*=\s*"([^"]*)"/i.exec(attributes)?.[1] || /\bhref\s*=\s*'([^']*)'/i.exec(attributes)?.[1] || '';
    const target = realUrl(href.replace(/&amp;/g, '&'));
    const title = plain(match[2]);
    if (!target || !title) continue;
    const tail = source.slice(match.index, match.index + 3200);
    const snippet = /<a\b[^>]*class\s*=\s*"[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(tail)?.[1] ||
      /<div\b[^>]*class\s*=\s*"[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(tail)?.[1] || '';
    const row = webRow(target, title, snippet);
    if (row) rows.push(row);
  }
  return rows;
}

export async function searchTavily(query, { request = fetch, signal, apiKey = '', limit = 10 } = {}) {
  if (!apiKey) return [];
  const response = await request('https://api.tavily.com/search', requestOptions({
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: 'advanced',
      max_results: clampInt(limit, 1, 20, 10),
      include_domains: [
        'arxiv.org', 'openreview.net', 'aclanthology.org', 'proceedings.mlr.press',
        'proceedings.neurips.cc', 'openaccess.thecvf.com', 'nature.com', 'science.org',
        'cell.com', 'ieeexplore.ieee.org', 'dl.acm.org', 'pubmed.ncbi.nlm.nih.gov',
        'semanticscholar.org', 'biorxiv.org', 'medrxiv.org', 'springer.com',
        'sciencedirect.com', 'wiley.com', 'ssrn.com', 'hal.science', 'zenodo.org',
        'cnki.net', 'wanfangdata.com.cn', 'chinaxiv.org',
      ],
    }),
  }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('Tavily API 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (Array.isArray(data?.results) ? data.results : []).flatMap(item => {
    const target = urlOf(item?.url);
    const title = plain(item?.title);
    if (!target || !title || isBlockedPirateUrl(target)) return [];
    const host = (() => { try { return new URL(target).hostname.replace(/^www\./, ''); } catch { return ''; } })();
    const arxiv = arxivOf(target);
    const yearMatch = /\b(20[12]\d)\b/.exec(`${title} ${item?.content || ''}`);
    const isLegalOa = /arxiv\.org|openreview\.net|aclanthology\.org|proceedings\.mlr\.press|proceedings\.neurips\.cc|openaccess\.thecvf\.com/i.test(host);
    return [{
      id: arxiv ? 'arxiv:' + arxiv.toLowerCase() : 'tavily:' + target,
      title,
      authors: [],
      year: yearMatch ? yearOf(yearMatch[1]) : null,
      venue: host,
      abstract: plain(item?.content).slice(0, 1600),
      doi: '',
      arxiv,
      url: target,
      pdfUrl: isLegalOa && (arxiv ? true : /\.pdf(?:$|\?)/i.test(target))
        ? (arxiv ? 'https://arxiv.org/pdf/' + arxiv : target) : '',
      source: 'Tavily API',
      citationCount: null,
      openAccess: isLegalOa,
    }];
  });
}

export async function searchBrave(query, { request = fetch, signal, apiKey = '', limit = 10 } = {}) {
  if (!apiKey) return [];
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.search = new URLSearchParams({
    q: `${query} (site:arxiv.org OR site:openreview.net OR site:aclanthology.org OR site:nature.com OR site:ieee.org OR site:acm.org OR site:pubmed.ncbi.nlm.nih.gov)`,
    count: String(clampInt(limit, 1, 20, 10)),
  });
  const response = await request(url, requestOptions({
    signal,
    headers: { Accept: 'application/json', 'X-Subscription-Token': apiKey },
  }));
  if (!response.ok) {
    await cancelBody(response);
    throw new Error('Brave Search API 返回 HTTP ' + response.status);
  }
  const data = await response.json();
  return (Array.isArray(data?.web?.results) ? data.web.results : []).flatMap(item => {
    const target = urlOf(item?.url);
    const title = plain(item?.title);
    if (!target || !title || isBlockedPirateUrl(target)) return [];
    const host = (() => { try { return new URL(target).hostname.replace(/^www\./, ''); } catch { return ''; } })();
    const arxiv = arxivOf(target);
    const yearMatch = /\b(20[12]\d)\b/.exec(`${title} ${item?.description || ''}`);
    const isLegalOa = /arxiv\.org|openreview\.net|aclanthology\.org|proceedings\.mlr\.press|openaccess\.thecvf\.com/i.test(host);
    return [{
      id: arxiv ? 'arxiv:' + arxiv.toLowerCase() : 'brave:' + target,
      title,
      authors: [],
      year: yearMatch ? yearOf(yearMatch[1]) : null,
      venue: host,
      abstract: plain(item?.description).slice(0, 1600),
      doi: '',
      arxiv,
      url: target,
      pdfUrl: isLegalOa && (arxiv ? true : /\.pdf(?:$|\?)/i.test(target))
        ? (arxiv ? 'https://arxiv.org/pdf/' + arxiv : target) : '',
      source: 'Brave API',
      citationCount: null,
      openAccess: isLegalOa,
    }];
  });
}

export async function searchWeb(query, { request = fetch, signal, tavilyKey = '', braveKey = '' } = {}) {
  const failures = [];
  if (tavilyKey) {
    try {
      const rows = await searchTavily(query, { request, signal, apiKey: tavilyKey });
      if (rows.length) return rows;
    } catch (error) {
      if (signal?.aborted) throw error;
      failures.push(error.message);
    }
  }
  if (braveKey) {
    try {
      const rows = await searchBrave(query, { request, signal, apiKey: braveKey });
      if (rows.length) return rows;
    } catch (error) {
      if (signal?.aborted) throw error;
      failures.push(error.message);
    }
  }
  for (const engine of [searchBing, searchDuckDuckGo]) {
    const deadline = signal ? AbortSignal.any([signal, AbortSignal.timeout(6000)]) : AbortSignal.timeout(6000);
    try {
      const rows = await engine(query, { request, signal: deadline });
      if (rows.length) return rows;
      failures.push('没有结果');
    } catch (error) {
      if (signal?.aborted) throw error;
      failures.push(error.message);
    }
  }
  throw new Error('网页检索暂时不可用：' + (failures[0] || '连接失败'));
}

const runners = {
  openalex: searchOpenAlex,
  crossref: searchCrossref,
  semantic: searchSemantic,
  pubmed: searchPubMed,
  europepmc: searchEuropePmc,
  dblp: searchDblp,
  doaj: searchDoaj,
  openaire: searchOpenAire,
  arxiv: searchArxiv,
  openreview: searchOpenReview,
  biorxiv: searchBioRxiv,
  hal: searchHal,
  datacite: searchDataCite,
  zenodo: searchZenodo,
  eric: searchEric,
  plos: searchPlos,
  core: searchCore,
  web: searchWeb,
};

function identity(row) {
  if (row.doi) return 'doi:' + row.doi.toLowerCase();
  if (row.arxiv) return 'arxiv:' + row.arxiv.toLowerCase();
  return 'title:' + slug(row.title) + '|' + (row.year || '');
}

const zhCompare = new Intl.Collator('zh-CN').compare;

export function mergeResults(rows) {
  const found = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || !normalizeText(row.title)) continue;
    const venue = normalizeText(row.venue);
    const tier = classifyVenueTier(venue);
    const item = {
      ...row,
      title: normalizeText(row.title), abstract: normalizeText(row.abstract).slice(0, 2400),
      venue,
      venueTier: row.venueTier || tier.tier,
      venueTierLabel: row.venueTierLabel || tier.label,
      authors: Array.isArray(row.authors) ? [...new Set(row.authors.map(normalizeText).filter(Boolean))].slice(0, 20) : [],
      sources: [...new Set([...(row.sources || []), row.source].filter(Boolean))],
    };
    const key = identity(item);
    const previous = found.get(key);
    if (!previous) { found.set(key, item); continue; }
    const mergedVenue = previous.venue || item.venue;
    const mergedTier = classifyVenueTier(mergedVenue);
    const prevSafePdf = previous.pdfUrl && !isBlockedPirateUrl(previous.pdfUrl) ? previous.pdfUrl : '';
    const itemSafePdf = item.pdfUrl && !isBlockedPirateUrl(item.pdfUrl) ? item.pdfUrl : '';
    const prevOaPdf = prevSafePdf && (previous.openAccess || isTrustedOaPdfUrl(prevSafePdf)) ? prevSafePdf : '';
    const itemOaPdf = itemSafePdf && (item.openAccess || isTrustedOaPdfUrl(itemSafePdf)) ? itemSafePdf : '';
    const mergedOpenAccess = Boolean(previous.openAccess || item.openAccess);
    const mergedPdf = isTrustedOaPdfUrl(prevOaPdf) ? prevOaPdf
      : isTrustedOaPdfUrl(itemOaPdf) ? itemOaPdf
        : (prevOaPdf || itemOaPdf || (!mergedOpenAccess ? (prevSafePdf || itemSafePdf) : ''));
    found.set(key, {
      ...previous,
      ...Object.fromEntries(Object.entries(item).filter(([, value]) =>
        value !== '' && value !== null && value !== undefined && !(Array.isArray(value) && !value.length))),
      title: previous.title || item.title,
      authors: item.authors.length ? item.authors : previous.authors,
      abstract: item.abstract.length > previous.abstract.length ? item.abstract : previous.abstract,
      doi: previous.doi || item.doi, arxiv: previous.arxiv || item.arxiv,
      venue: mergedVenue,
      venueTier: previous.venueTier || item.venueTier || mergedTier.tier,
      venueTierLabel: previous.venueTierLabel || item.venueTierLabel || mergedTier.label,
      year: previous.year || item.year,
      url: previous.url || item.url, pdfUrl: mergedPdf,
      openAccess: mergedOpenAccess,
      citationCount: Math.max(previous.citationCount || 0, item.citationCount || 0) || null,
      sources: [...new Set([...(previous.sources || []), ...(item.sources || [])])],
    });
  }
  return [...found.values()]
    .map(row => ({ row, score: computeAuthorityScore(row) }))
    .sort((a, b) =>
      b.score - a.score ||
      (b.row.citationCount || 0) - (a.row.citationCount || 0) ||
      (b.row.year || 0) - (a.row.year || 0) ||
      zhCompare(a.row.title, b.row.title))
    .map(item => item.row);
}

export function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); });
  });
}

export async function searchAll(query, {
  sources, signal, request = fetch, semanticKey = '', openalexKey = '', pubmedKey = '',
  coreKey = '', tavilyKey = '', braveKey = '',
  limit, page = 1, depth = 'standard',
} = {}) {
  const text = normalizeQuery(query);
  const selected = (Array.isArray(sources) && sources.length ? sources : SOURCE_IDS).filter(id => Object.hasOwn(runners, id));
  if (!selected.length) throw new Error('请至少选择一个检索来源。');
  const isDeep = depth === 'deep';
  const perSourceLimit = clampInt(limit ?? (isDeep ? 50 : 30), 5, 50, isDeep ? 50 : 30);
  const pageNum = clampInt(page, 1, 20, 1);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), isDeep ? 32000 : 25000);
  const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  const statuses = selected.map(id => ({ id, label: SOURCE_LABELS[id], status: 'running', count: 0 }));
  const rows = [];
  await Promise.all(selected.map(async (id, index) => {
    const sourceTimeout = id === 'web' ? 12000 : isDeep ? 12000 : 10000;
    const runOnce = async () => {
      const perSource = new AbortController();
      const perTimer = setTimeout(() => perSource.abort(new Error('该来源响应超时。')), sourceTimeout);
      const sourceSignal = AbortSignal.any([combined, perSource.signal]);
      try {
        return await withTimeout(
          runners[id](text, {
            request, signal: sourceSignal, semanticKey, openalexKey, pubmedKey,
            coreKey, tavilyKey, braveKey,
            limit: perSourceLimit, page: pageNum,
          }),
          sourceTimeout,
          '该来源响应超时。',
        );
      } finally {
        clearTimeout(perTimer);
      }
    };
    try {
      let value;
      try {
        value = await runOnce();
      } catch (error) {
        const network = /fetch failed|ECONN|ETIMEDOUT|UND_ERR|socket/i.test(
          String(error?.message) + ' ' + String(error?.cause?.code));
        if (!network || combined.aborted) throw error;
        await delay(350, undefined, { signal: combined });
        value = await runOnce();
      }
      rows.push(...value);
      statuses[index] = { ...statuses[index], status: value.length ? 'ok' : 'empty', count: value.length };
    } catch (error) {
      const cause = error?.cause?.code && !String(error.message).includes(error.cause.code) ? '（' + error.cause.code + '）' : '';
      const message = controller.signal.aborted ? '检索超时，请稍后重试。'
        : normalizeText(error?.message).slice(0, 160) + cause || '连接失败';
      statuses[index] = { ...statuses[index], status: 'error', count: 0, message };
    }
  }));
  clearTimeout(timer);
  return { results: mergeResults(rows), sources: statuses, rawCount: rows.length };
}

const venueMetricsCache = new Map();
const VENUE_CACHE_MAX = 500;
const VENUE_CACHE_TTL = 12 * 60 * 60 * 1000;
const setVenueCache = (key, entry) => {
  if (!venueMetricsCache.has(key) && venueMetricsCache.size >= VENUE_CACHE_MAX) {
    venueMetricsCache.delete(venueMetricsCache.keys().next().value);
  }
  venueMetricsCache.set(key, entry);
};
const SKIP_VENUE_RE = /^(arxiv|biorxiv|medrxiv|ssrn|research square|preprints|网页)$/i;
const BARE_HOST_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export async function fetchOpenAlexVenueMetrics(venues, { request = fetch, signal, openalexKey = '' } = {}) {
  const unique = [...new Set((Array.isArray(venues) ? venues : [])
    .map(normalizeText)
    .filter(v => v.length >= 2 && v.length <= 160 && !SKIP_VENUE_RE.test(v) && !BARE_HOST_RE.test(v)))].slice(0, 18);
  const out = {};
  const pending = [];

  for (const venue of unique) {
    const key = venue.toLowerCase();
    const cached = venueMetricsCache.get(key);
    if (cached && Date.now() - cached.at < VENUE_CACHE_TTL) {
      if (cached.value) out[venue] = cached.value;
      continue;
    }
    pending.push(venue);
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < pending.length) {
      if (signal?.aborted) break;
      const venue = pending[cursor++];
      const key = venue.toLowerCase();
      try {
        const url = new URL('https://api.openalex.org/sources');
        url.search = new URLSearchParams({ search: venue, 'per-page': '1' });
        if (openalexKey) url.searchParams.set('api_key', openalexKey);
        const deadline = signal ? AbortSignal.any([signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000);
        const response = await request(url, requestOptions({ signal: deadline, headers: { Accept: 'application/json' } }));
        if (!response.ok) {
          await cancelBody(response);
          setVenueCache(key, { at: Date.now() - VENUE_CACHE_TTL + 60_000, value: null });
          continue;
        }
        const data = await response.json();
        const top = data?.results?.[0];
        const stats = top?.summary_stats || {};
        const mean2yr = Number(stats['2yr_mean_citedness']);
        const hIndex = Number(stats.h_index);
        if (Number.isFinite(mean2yr) && mean2yr > 0) {
          const rounded = Math.round(mean2yr * 100) / 100;
          const value = {
            impactFactor: rounded,
            hIndex: Number.isFinite(hIndex) ? Math.round(hIndex) : null,
            rankLabel: `2yr均引 ${rounded}`,
            source: 'OpenAlex',
          };
          setVenueCache(key, { at: Date.now(), value });
          out[venue] = value;
        } else {
          setVenueCache(key, { at: Date.now(), value: null });
        }
      } catch {
        // Ignore single-venue lookup failures gracefully
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(4, pending.length) }, () => worker()));
  return out;
}

const privateIPv4 = host => {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 0 || parts[0] === 10 || parts[0] === 127 ||
    (parts[0] === 169 && parts[1] === 254) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168) ||
    (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127);
};

const privateHost = hostname => {
  const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (host === 'localhost' || host === 'localhost.' || host.endsWith('.localhost') || host.endsWith('.localhost.') || host === 'metadata.google.internal') return true;
  if (isIP(host) === 4) return privateIPv4(host);
  if (isIP(host) === 6) {
    if (host === '::' || host === '::1') return true;
    if (/^fe[89ab][0-9a-f]:/.test(host)) return true;
    if (/^f[cd][0-9a-f]{2}:/.test(host)) return true;
    if (/^64:ff9b:/.test(host)) return true;
    const mapped = /^::ffff:(.+)$/.exec(host);
    if (mapped) {
      const tail = mapped[1];
      if (isIP(tail) === 4) return privateIPv4(tail);
      const pair = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail);
      if (pair) {
        const high = parseInt(pair[1], 16);
        const low = parseInt(pair[2], 16);
        return privateIPv4([high >> 8, high & 255, low >> 8, low & 255].join('.'));
      }
    }
    return false;
  }
  return false;
};

function httpUrl(value) {
  try {
    const url = new URL(normalizeText(value));
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

export function resultMeta(result) {
  const title = normalizeText(result?.title).slice(0, 500);
  if (!title) throw new Error('检索结果缺少标题。');
  const citationCount = Number(result?.citationCount);
  const rawPdf = httpUrl(result?.pdfUrl);
  return {
    title, doi: doiOf(result?.doi), arxiv: arxivOf(result?.arxiv), year: yearOf(result?.year),
    venue: normalizeText(result?.venue).slice(0, 300),
    abstract: normalizeText(result?.abstract).slice(0, 4000),
    sourceUrl: httpUrl(result?.url), pdfUrl: rawPdf && !isBlockedPirateUrl(rawPdf) ? rawPdf : '',
    author: Array.isArray(result?.authors) ? normalizeText(result.authors.join(', ')).slice(0, 600) : '',
    citationCount: Number.isFinite(citationCount) && citationCount >= 0 ? Math.round(citationCount) : null,
  };
}

export function validateDownloadUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('下载地址无效。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('下载地址无效。');
  if (privateHost(url.hostname)) throw new Error('不能从本机或私网地址下载。');
  if (BLOCKED_PIRATE_HOST_RE.test(url.hostname.toLowerCase())) throw new Error('出于版权合规要求，已拦截该非授权站点。');
  return url.href;
}

export async function downloadPdf(value, { request = fetch, signal, maxBytes = 25 * 1024 * 1024, lookupHost } = {}) {
  const effectiveSignal = signal || AbortSignal.timeout(30_000);
  const resolveHost = lookupHost || (request === fetch ? (host => lookup(host, { all: true, verbatim: true })) : null);
  const checkResolvedHost = async href => {
    if (!resolveHost) return;
    const host = new URL(href).hostname.replace(/^\[|\]$/g, '');
    if (isIP(host)) return;
    const records = await resolveHost(host);
    for (const rec of Array.isArray(records) ? records : []) {
      if (rec?.address && privateHost(rec.address)) {
        throw new Error('不能从本机或私网地址下载。');
      }
    }
  };
  let currentUrl = validateDownloadUrl(value);
  let response;
  for (let hops = 0; hops < 6; hops++) {
    await checkResolvedHost(currentUrl);
    response = await request(currentUrl, requestOptions({
      signal: effectiveSignal,
      redirect: 'manual',
      headers: { Accept: 'application/pdf' },
    }));
    const status = response.status;
    if ([301, 302, 303, 307, 308].includes(status)) {
      const location = response.headers?.get?.('location');
      await response.body?.cancel?.().catch(() => {});
      if (!location) throw new Error('PDF 下载跳转地址缺失。');
      currentUrl = validateDownloadUrl(new URL(location, currentUrl).href);
      continue;
    }
    break;
  }
  if (!response?.ok) {
    await response?.body?.cancel?.().catch(() => {});
    throw new Error('PDF 下载失败（HTTP ' + (response?.status ?? '未知') + '）。');
  }
  if (response.url) validateDownloadUrl(response.url);
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error('PDF 过大，超过下载上限。');
  }
  const chunks = [];
  let total = 0;
  if (response.body) {
    for await (const chunk of response.body) {
      const bytes = Buffer.from(chunk);
      total += bytes.length;
      if (total > maxBytes) {
        await response.body?.cancel?.().catch(() => {});
        throw new Error('PDF 过大，超过下载上限。');
      }
      chunks.push(bytes);
    }
  }
  const data = Buffer.concat(chunks);
  if (!data.subarray(0, 1024).includes(Buffer.from('%PDF-'))) throw new Error('该链接不是可下载的 PDF。');
  return { data, finalUrl: response.url || currentUrl };
}
