const common = new Set([
  'the', 'and', 'for', 'with', 'using', 'this', 'that', 'from', 'into', 'idea',
  '想法', '这个', '一个', '我们', '讨论', '可以', '可能', '需要', '论文', '研究', '一种',
]);

export const mapSize = { width: 960, height: 560 };

const termCache = new WeakMap();

function terms(idea) {
  const cached = termCache.get(idea);
  if (cached && cached.body === idea.body && cached.paper === idea.paper && cached.excerpt === idea.excerpt
    && cached.discussion === idea.discussion && cached.turns === idea.discussion.length) return cached.counts;
  const counts = computeTerms(idea);
  termCache.set(idea, { body: idea.body, paper: idea.paper, excerpt: idea.excerpt, discussion: idea.discussion, turns: idea.discussion.length, counts });
  return counts;
}

function computeTerms(idea) {
  const discussion = idea.discussion.flatMap(turn => [turn.message, turn.answer?.note, turn.paper?.title, turn.answer?.paper?.title,
    ...(turn.answer?.options || [])]);
  const text = [idea.body, idea.body, idea.paper, idea.excerpt.slice(0, 4500), ...discussion].filter(Boolean).join(' ').slice(0, 18000).toLowerCase();
  const counts = new Map();
  function add(token) {
    if (!common.has(token)) counts.set(token, (counts.get(token) || 0) + 1);
  }
  for (const token of text.match(/[a-z][a-z0-9-]{2,}|\p{Script=Han}+/gu) || []) {
    if (/^[a-z]/.test(token)) add(token);
    else {
      const letters = [...token];
      for (let index = 1; index < letters.length; index++) add(letters[index - 1] + letters[index]);
    }
  }
  return counts;
}

export function ideaRating(idea) {
  const values = [idea.importance, idea.research_value].filter(value => Number.isInteger(value) && value >= 1 && value <= 5);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function ideaUsability(idea) {
  return Number.isInteger(idea.usability) && idea.usability >= 1 && idea.usability <= 5 ? idea.usability : null;
}

export function sortIdeasByUsability(ideas) {
  return [...ideas].sort((first, second) => Number(Boolean(second.pinned_at)) - Number(Boolean(first.pinned_at)) ||
    (ideaUsability(second) ?? 0) - (ideaUsability(first) ?? 0) ||
    second.created.localeCompare(first.created));
}

export function researchCandidates(idea, ideas) {
  const origin = terms(idea);
  const ranked = ideas.filter(row => row.id !== idea.id).map(row => {
    const candidate = terms(row);
    let shared = 0;
    for (const [word, count] of origin) shared += Math.min(count, candidate.get(word) || 0);
    return { row, shared: shared / Math.sqrt(Math.max(1, candidate.size)) };
  }).sort((a, b) => b.shared - a.shared);
  const candidates = ranked.filter(item => item.shared).slice(0, 18).map(item => item.row);
  return [...new Set([...candidates, ...ranked.slice(0, 6).map(item => item.row),
    ...ideas.filter(row => row.id !== idea.id).slice(0, 6)])];
}

export function nearestIdeas(idea, ideas, limit = 4) {
  if (!idea || !Array.isArray(ideas) || ideas.length <= 1) return [];
  const origin = terms(idea);
  if (!origin.size) return [];
  let originNorm = 0;
  for (const c of origin.values()) originNorm += c * c;
  originNorm = Math.sqrt(originNorm);
  if (!originNorm) return [];
  return ideas
    .filter(row => row.id !== idea.id)
    .map(row => {
      const target = terms(row);
      if (!target.size) return { row, score: 0 };
      let dot = 0;
      let targetNorm = 0;
      for (const [w, c] of target) {
        targetNorm += c * c;
        const oc = origin.get(w);
        if (oc) dot += c * oc;
      }
      const denom = originNorm * Math.sqrt(targetNorm);
      return { row, score: denom ? dot / denom : 0 };
    })
    .filter(item => item.score >= 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(item => item.row);
}

export function buildIdeaMap(ideas) {
  const ordered = [...ideas].sort((first, second) => first.id.localeCompare(second.id));
  const size = ordered.length;
  const counts = ordered.map(terms);
  const frequencies = new Map();
  for (const document of counts) {
    for (const word of document.keys()) frequencies.set(word, (frequencies.get(word) || 0) + 1);
  }
  // Inverted index: only documents sharing a term contribute to pairwise similarity.
  const postings = new Map();
  counts.forEach((document, index) => {
    const weights = [];
    let magnitude = 0;
    for (const [word, count] of document) {
      const weight = Math.sqrt(count) * (1 + Math.log((size + 1) / (frequencies.get(word) + 1)));
      weights.push([word, weight]);
      magnitude += weight * weight;
    }
    const length = Math.sqrt(magnitude) || 1;
    for (const [word, weight] of weights) {
      let list = postings.get(word);
      if (!list) postings.set(word, list = []);
      list.push(index, weight / length);
    }
  });
  const pairCount = size * (size - 1) / 2;
  const pairFirst = new Int32Array(pairCount);
  const pairSecond = new Int32Array(pairCount);
  const pairTarget = new Float64Array(pairCount);
  const pairGain = new Float64Array(pairCount);
  const offsets = new Int32Array(size);
  for (let i = 0, acc = 0; i < size; i++) { offsets[i] = acc - i - 1; acc += size - i - 1; }
  for (const list of postings.values()) {
    for (let i = 0; i < list.length; i += 2) {
      const base = offsets[list[i]];
      const wi = list[i + 1];
      for (let j = i + 2; j < list.length; j += 2) pairGain[base + list[j]] += wi * list[j + 1];
    }
  }
  const neighbors = new Map(ordered.map(idea => [idea.id, []]));
  for (let first = 0, k = 0; first < size; first++) {
    for (let second = first + 1; second < size; second++, k++) {
      const similarity = Math.min(1, pairGain[k]);
      pairFirst[k] = first;
      pairSecond[k] = second;
      pairTarget[k] = Math.max(46, 80 + (1 - Math.pow(similarity, .4)) * 245);
      pairGain[k] = .016 + similarity * .075;
      if (similarity > .075) {
        neighbors.get(ordered[first].id).push({ id: ordered[second].id, similarity });
        neighbors.get(ordered[second].id).push({ id: ordered[first].id, similarity });
      }
    }
  }
  for (const [id, entries] of neighbors) neighbors.set(id, entries.sort((a, b) => b.similarity - a.similarity).slice(0, 4));

  const centerX = mapSize.width / 2, centerY = mapSize.height / 2;
  const positions = ordered.map((idea, index) => {
    const angle = index * 2.399963;
    const radius = size > 1 ? Math.sqrt((index + .65) / size) : 0;
    return { idea, x: centerX + Math.cos(angle) * radius * 315, y: centerY + Math.sin(angle) * radius * 205 };
  });
  const steps = size < 90 ? 70 : size < 270 ? 30 : 14;
  const scale = 1 / Math.sqrt(Math.max(size, 1));
  const dx = new Float64Array(size), dy = new Float64Array(size);
  for (let step = 0; step < steps; step++) {
    dx.fill(0); dy.fill(0);
    for (let k = 0; k < pairCount; k++) {
      const i = pairFirst[k], j = pairSecond[k];
      const a = positions[i], b = positions[j];
      const x = b.x - a.x, y = b.y - a.y;
      const distance = Math.sqrt(x * x + y * y) || 1;
      const change = (distance - pairTarget[k]) / distance * pairGain[k] * scale;
      dx[i] += x * change; dy[i] += y * change;
      dx[j] -= x * change; dy[j] -= y * change;
    }
    positions.forEach((point, index) => {
      point.x = Math.min(mapSize.width - 40, Math.max(40, point.x + dx[index] + (centerX - point.x) * .003));
      point.y = Math.min(mapSize.height - 35, Math.max(35, point.y + dy[index] + (centerY - point.y) * .003));
    });
  }
  return { positions, neighbors };
}
