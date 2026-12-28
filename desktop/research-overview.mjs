/**
 * Research statistics for the account page. Computed on this device and never uploaded.
 * desktop/research-overview.mjs and mobile-src/mobile/research-overview.mjs are identical copies.
 */
const list = v => (Array.isArray(v) ? v : []);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const textOf = v => (typeof v === 'string' ? v : typeof v?.text === 'string' ? v.text : '');
const charsOf = v => [...textOf(v).replace(/[ \n\r\t]+/g, '')].length;
const timeOf = v => {
  const t = typeof v === 'number' ? v : Date.parse(v || '');
  return Number.isFinite(t) && t > 0 ? t : 0;
};
const dayKey = t => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Collects one entry per translated page, keeping the longest text and the latest time. */
export function createTranslationIndex() {
  const pages = new Map();
  return {
    add(paperId, page, chars, at) {
      const n = Number(page);
      const size = Number(chars) || 0;
      if (!paperId || !Number.isInteger(n) || n < 1 || size <= 0) return;
      const key = `${paperId}\0${n}`;
      const prev = pages.get(key);
      const time = timeOf(at);
      if (prev) { prev.chars = Math.max(prev.chars, size); prev.at = Math.max(prev.at, time); }
      else pages.set(key, { paperId, page: n, chars: size, at: time });
    },
    values: () => [...pages.values()],
  };
}

/** Reads the mobile storage layout into translation entries. */
export function mobileTranslations(translations, qa) {
  const index = createTranslationIndex();
  for (const [id, entry] of Object.entries(obj(translations))) {
    for (const [page, value] of Object.entries(obj(entry?.pages))) index.add(id, page, charsOf(value), value?.updated);
    for (const [page, blocks] of Object.entries(obj(entry?.blocks))) {
      let chars = 0;
      let at = 0;
      for (const block of Object.values(obj(blocks))) {
        chars += charsOf(block);
        at = Math.max(at, timeOf(block?.updated));
      }
      index.add(id, page, chars, at);
    }
  }
  for (const [id, pages] of Object.entries(obj(qa))) {
    for (const [page, row] of Object.entries(obj(pages))) index.add(id, page, charsOf(row?.translatedText), row?.updated);
  }
  return index.values();
}

/** Reads the desktop store. */
export function storeOverview(store, now) {
  const { rows, annotations } = store.papers.overview();
  const index = createTranslationIndex();
  for (const r of rows) index.add(r.paperId, r.page, r.chars, r.at);
  return buildResearchOverview({
    ideas: store.list(), notes: store.notes.list(), papers: store.papers.list(),
    translations: index.values(), annotations, now,
  });
}

export function buildResearchOverview({ ideas, notes, papers, translations, annotations = 0, now = Date.now() } = {}) {
  const ideaList = list(ideas);
  const noteList = list(notes).filter(n => n && !n.archived);
  const paperList = list(papers);
  const byId = new Map(paperList.map(p => [p.id, p]));

  const days = [];
  const dayIndex = new Map();
  const today = new Date(now);
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i, 12);
    const entry = { day: dayKey(d.getTime()), pages: 0, added: 0 };
    days.push(entry);
    dayIndex.set(entry.day, entry);
  }
  const bump = (at, field) => {
    const t = timeOf(at);
    const entry = t && dayIndex.get(dayKey(t));
    if (entry) entry[field] += 1;
  };
  for (const i of ideaList) bump(i?.created, 'added');
  for (const n of noteList) bump(n?.created, 'added');
  for (const p of paperList) bump(p?.imported, 'added');

  const perPaper = new Map();
  let translatedPages = 0;
  let translatedChars = 0;
  for (const t of list(translations)) {
    if (!byId.has(t.paperId)) continue;
    translatedPages += 1;
    translatedChars += t.chars;
    bump(t.at, 'pages');
    const row = perPaper.get(t.paperId) || { pages: 0, at: 0 };
    row.pages += 1;
    row.at = Math.max(row.at, t.at || 0);
    perPaper.set(t.paperId, row);
  }

  const reading = { unread: 0, reading: 0, done: 0 };
  for (const p of paperList) reading[p.read_status === 'done' || p.read_status === 'reading' ? p.read_status : 'unread'] += 1;

  const recent = [...perPaper.entries()]
    .map(([id, row]) => {
      const p = byId.get(id);
      return { id, title: String(p.title || '未命名文献'), pages: row.pages, pageCount: Math.max(Number(p.page_count) || 0, row.pages), at: row.at || timeOf(p.imported) };
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, 4)
    .map(({ at, ...rest }) => ({ ...rest, at: at ? new Date(at).toISOString() : '' }));

  return {
    ideas: ideaList.length,
    notes: noteList.length,
    papers: paperList.length,
    annotations: Math.max(0, Number(annotations) || 0),
    translatedPapers: perPaper.size,
    translatedPages,
    translatedChars,
    reading,
    days,
    recent,
  };
}
