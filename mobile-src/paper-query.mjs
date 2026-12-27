export function paperMatcher(query) {
  const terms = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  if (!terms.length) return () => true;
  return paper => {
    const fields = [paper.title, paper.author, paper.year, paper.venue, paper.filename, paper.doi, paper.abstract];
    // Normalize the abstract only when shorter fields have not satisfied a term.
    const normalized = [];
    return terms.every(term => fields.some((value, i) =>
      (normalized[i] ??= String(value ?? '').toLowerCase()).includes(term)));
  };
}
