import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSynthesisPrompt,
  classifyVenueTier,
  computeAuthorityScore,
  EXTRACT_BIBLIO_META_SCRIPT,
  normalizeSynthesis,
  synthesizePapersHeuristic,
} from '../desktop/venue-tiers.mjs';
import { searchBrave, searchOpenAlexFlagship, searchTavily } from '../desktop/paper-search.mjs';

const json = value => ({ ok: true, status: 200, json: async () => value, text: async () => JSON.stringify(value) });

test('classifyVenueTier recognizes top journals, top conferences, and agri flagships', () => {
  assert.equal(classifyVenueTier('Nature Communications').tier, 'top-journal');
  assert.equal(classifyVenueTier('IEEE Transactions on Automatic Control').label, '顶刊');
  assert.equal(classifyVenueTier('Computers and Electronics in Agriculture').tier, 'top-journal');
  assert.equal(classifyVenueTier('Plant Phenomics').label, '顶刊');
  assert.equal(classifyVenueTier('NeurIPS').tier, 'top-conf');
  assert.equal(classifyVenueTier('CVPR 2025').label, '顶会');
  assert.equal(classifyVenueTier('arXiv').tier, '');
  assert.equal(classifyVenueTier('example.org').label, '');
});

test('computeAuthorityScore ranks top venues and cited works above random preprints/blogs', () => {
  const nature = computeAuthorityScore({
    venue: 'Nature Communications', citationCount: 380, citationRate: 76, impactFactor: 14.7, doi: '10.1038/x',
  });
  const blog = computeAuthorityScore({
    venue: 'example.org', citationCount: null, openAccess: true, source: '网页', sources: ['网页'],
  });
  const preprint = computeAuthorityScore({
    venue: 'arXiv', citationCount: 0, openAccess: true, pdfUrl: 'https://arxiv.org/pdf/1',
  });
  assert.ok(nature > preprint && preprint >= blog, `expected ${nature} > ${preprint} >= ${blog}`);
});

test('synthesis prompt, normalization, and heuristic fallback guard citation indices', () => {
  const papers = [
    { id: 'p1', title: 'Modern Koopman Survey', year: 2022, venue: 'SIAM Review', venueTierLabel: '顶刊', citationCount: 1420, openAccess: true, abstract: 'Comprehensive survey.' },
    { id: 'p2', title: 'Crop Disease Dynamics', year: 2025, venue: 'Computers and Electronics in Agriculture', venueTierLabel: '顶刊', citationCount: 28, openAccess: false, abstract: '' },
  ];
  assert.ok(buildSynthesisPrompt({ query: 'koopman', papers }).includes('SIAM Review'));

  const normalized = normalizeSynthesis({
    overview: '领域集中在 [1] 和 [2]。',
    keyThemes: [{ label: '理论脉络', detail: '奠基综述', citations: [1, 99] }],
    seminalWorks: [{ index: 1, note: '高引综述' }, { index: 55, note: '越界应丢弃' }],
    openQuestions: ['进一步关注农业轻量化部署'],
  }, papers);
  assert.equal(normalized.aiUsed, true);
  assert.deepEqual(normalized.keyThemes[0].citations, [1]);
  assert.equal(normalized.seminalWorks.length, 1);

  const fallback = synthesizePapersHeuristic(papers, 'koopman');
  assert.equal(fallback.aiUsed, false);
  assert.ok(fallback.overview.includes('顶刊/顶会'));
  assert.deepEqual(fallback.indexedIds, ['p1', 'p2']);
});

test('OpenAlex flagship recall filters journal/conference and sorts by citations', async () => {
  let calledUrl = '';
  const rows = await searchOpenAlexFlagship('koopman', {
    request: async url => {
      calledUrl = String(url);
      return json({
        results: [{
          id: 'https://openalex.org/W9',
          doi: 'https://doi.org/10.1038/test',
          title: 'Flagship Work',
          publication_year: 2023,
          cited_by_count: 500,
          primary_location: { source: { display_name: 'Nature Communications' } },
          open_access: { is_oa: false, oa_url: 'https://example.org/should-not-download.pdf' },
        }],
      });
    },
  });
  assert.match(calledUrl, /cited_by_count%3Adesc|cited_by_count:desc/);
  assert.match(calledUrl, /journal%7Cconference|journal\|conference/);
  assert.equal(rows[0].venueTierLabel, '顶刊');
  assert.equal(rows[0].openAccess, false);
  assert.equal(rows[0].pdfUrl, '');
});

test('Tavily and Brave official APIs respect strict OA-only PDF labeling', async () => {
  const tavilyRows = await searchTavily('koopman', {
    apiKey: 'tvly-test',
    request: async () => json({
      results: [
        { title: 'Closed Nature Article', url: 'https://www.nature.com/articles/s12345', content: 'Snippet 2024' },
        { title: 'Open arXiv Paper', url: 'https://arxiv.org/abs/2409.00001', content: 'Abstract 2024' },
      ],
    }),
  });
  assert.equal(tavilyRows.find(r => r.url.includes('nature.com')).openAccess, false);
  assert.equal(tavilyRows.find(r => r.url.includes('nature.com')).pdfUrl, '');
  assert.equal(tavilyRows.find(r => r.url.includes('arxiv.org')).openAccess, true);
  assert.equal(tavilyRows.find(r => r.url.includes('arxiv.org')).pdfUrl, 'https://arxiv.org/pdf/2409.00001');

  const braveRows = await searchBrave('koopman', {
    apiKey: 'bsa-test',
    request: async () => json({
      web: { results: [{ title: 'IEEE Paper', url: 'https://ieeexplore.ieee.org/document/99', description: '2025 IEEE' }] },
    }),
  });
  assert.equal(braveRows[0].source, 'Brave API');
  assert.equal(braveRows[0].openAccess, false);
  assert.equal(braveRows[0].pdfUrl, '');
});

test('browser capture script reads only standard meta tags, never body text', () => {
  assert.ok(EXTRACT_BIBLIO_META_SCRIPT.includes('citation_title'));
  assert.ok(EXTRACT_BIBLIO_META_SCRIPT.includes('citation_doi'));
  assert.ok(!/innerText|textContent|document\.body/.test(EXTRACT_BIBLIO_META_SCRIPT));
});
