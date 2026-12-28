const FIELDS = ['title', 'author', 'year', 'venue', 'filename', 'doi', 'abstract'];
const normalizedCache = new WeakMap();

function haystackOf(paper) {
  const cached = normalizedCache.get(paper);
  if (cached) {
    let fresh = true;
    for (let i = 0; i < FIELDS.length; i++) {
      if (cached.raw[i] !== paper[FIELDS[i]]) { fresh = false; break; }
    }
    if (fresh) return cached.text;
  }
  const raw = FIELDS.map(field => paper[field]);
  // Terms never contain whitespace, so a newline separator cannot create cross-field matches.
  const text = raw.map(value => String(value ?? '')).join('\n').toLowerCase();
  normalizedCache.set(paper, { raw, text });
  return text;
}

export function paperMatcher(query) {
  const terms = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  if (!terms.length) return () => true;
  return paper => {
    const haystack = haystackOf(paper);
    for (let i = 0; i < terms.length; i++) {
      if (!haystack.includes(terms[i])) return false;
    }
    return true;
  };
}
