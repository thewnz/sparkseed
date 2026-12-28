/**
 * Reads and merges the content that desktop shares through LAN and cloud sync.
 */
import { randomUUID } from 'node:crypto';
import {
  annotationKey, syncEntries, syncIdeaKey, syncList, syncNote, syncPage, syncPaperKey, syncRating,
  syncRichText, syncText, syncUrl, syncYear, translationText,
} from './sync-core.mjs';
import { stitchPageBlockTranslations } from './paper-qa.mjs';

export const SYNCED_TRANSLATION = 'synced';
const MAX_IDEAS = 300;
const MAX_NOTES = 300;
const MAX_PAPERS = 200;
const MAX_DETAILED_PAPERS = 80;
const filled = v => Boolean(v && Object.keys(v).length);

export function createSyncSnapshot(getStore, notify = () => {}) {
  const storeOf = () => (typeof getStore === 'function' ? getStore() : getStore);

  function getExportSnapshot({ summaryOnly, scopes } = {}) {
    const store = storeOf();
    const ideas = store.list();
    const notes = store.notes.list();
    const papers = store.papers.list();
    const counts = { ideas: ideas.length, notes: notes.length, papers: papers.length };
    if (summaryOnly) return { counts };
    const paperTranslations = {};
    const paperBlockTranslations = {};
    const paperQaChunks = {};
    const paperAnnotations = {};
    const paperNotes = {};
    for (const p of scopes && !scopes.includes('papers') ? [] : papers.slice(0, MAX_DETAILED_PAPERS)) {
      try {
        const blocks = store.papers.blockTranslations.list(p.id);
        if (filled(blocks)) paperBlockTranslations[p.id] = blocks;
        const trAll = store.papers.translationsAll(p.id).translations;
        const tr = Object.fromEntries(Object.entries(trAll).filter(([pg]) => !blocks[pg]));
        if (filled(tr)) paperTranslations[p.id] = tr;
        const qaList = store.papers.qaIndex.listByPaper(p.id);
        if (qaList.length) {
          const qaMap = {};
          for (const row of qaList) {
            if (row.sourceText || row.translatedText) {
              qaMap[row.page] = { sourceText: row.sourceText || '', translatedText: row.translatedText || '', updated: row.updated || '' };
            }
          }
          if (filled(qaMap)) paperQaChunks[p.id] = qaMap;
        }
        const ann = store.papers.annotations.list(p.id);
        if (ann.length) paperAnnotations[p.id] = ann;
        const pn = store.papers.notes.get(p.id);
        if (pn.text || pn.html) paperNotes[p.id] = pn;
      } catch { /* skip one unreadable paper */ }
    }
    return {
      counts,
      ideas: ideas.slice(0, MAX_IDEAS),
      notes: notes.slice(0, MAX_NOTES),
      papers: papers.slice(0, MAX_PAPERS),
      paperTranslations,
      paperBlockTranslations,
      paperQaChunks,
      paperAnnotations,
      paperNotes,
    };
  }

  function applyImportSnapshot(incoming) {
    const store = storeOf();
    const data = incoming && typeof incoming === 'object' ? incoming : {};
    const merged = { ideas: 0, notes: 0, papers: 0, translations: 0, annotations: 0 };
    const pendingEvents = [];
    const deferNotify = (channel, payload) => pendingEvents.push([channel, payload]);

    const runImport = () => {
    const existingIdeas = store.list();
    const ideaIds = new Map(existingIdeas.map(i => [i.id, i.id]));
    const ideaBodies = new Map(existingIdeas.map(i => [syncIdeaKey(i), i.id]));
    const ideaMap = new Map();
    for (const item of syncList(data.ideas).slice(0, MAX_IDEAS)) {
      const body = syncIdeaKey(item);
      if (!body) continue;
      const known = ideaIds.get(item.id) || ideaBodies.get(body);
      if (known) { if (item.id) ideaMap.set(item.id, known); continue; }
      try {
        const saved = store.create({
          body,
          excerpt: syncText(item.excerpt, 16000).trim(),
          paper: syncText(item.paper, 1000).trim(),
          page: syncText(item.page, 80).trim(),
        });
        for (const field of ['importance', 'researchValue', 'usability']) {
          const rating = syncRating(item, field);
          if (rating) store.rateIdea(saved.id, field, rating);
        }
        if (item.pinned_at) store.pinIdea(saved.id, true);
        ideaBodies.set(body, saved.id);
        if (item.id) ideaMap.set(item.id, saved.id);
        merged.ideas += 1;
      } catch { /* skip invalid */ }
    }

    const existingNotes = store.notes.list();
    const noteIds = new Set(existingNotes.map(n => n.id));
    const noteKeys = new Set(existingNotes.map(n => syncNote(n)?.key));
    for (const raw of syncList(data.notes).slice(0, MAX_NOTES)) {
      const note = syncNote(raw);
      if (!note || noteIds.has(raw.id) || noteKeys.has(note.key)) continue;
      const ideaId = raw.sourceType === 'idea' ? ideaMap.get(raw.sourceId) : '';
      if (raw.sourceType === 'idea' && !note.text.trim()) continue;
      try {
        const linked = ideaId && !store.notes.forIdea(ideaId);
        const saved = store.notes.save({
          title: note.title, html: note.html, text: note.text, tags: note.tags,
          sourceType: linked ? 'idea' : 'manual', sourceId: linked ? ideaId : '',
        });
        if (raw.pinned) store.notes.pin(saved.id, true);
        noteKeys.add(note.key);
        merged.notes += 1;
      } catch { /* skip invalid */ }
    }

    const existingPapers = store.papers.list();
    const byTitle = new Map(existingPapers.map(p => [syncPaperKey(p), p.id]));
    const paperMap = new Map();
    for (const p of syncList(data.papers).slice(0, MAX_PAPERS)) {
      const key = syncPaperKey(p);
      if (!key) continue;
      const doi = syncText(p.doi, 200).trim().toLowerCase();
      const arxivId = syncText(p.arxiv_id || p.arxivId, 80).trim();
      let id = byTitle.get(key) || store.papers.byDoi(doi)?.id || store.papers.byArxiv(arxivId)?.id;
      if (!id) {
        try {
          const citations = Number(p.citation_count);
          id = randomUUID();
          store.papers.createLinked({
            id,
            title: syncText(p.title, 1000).trim(),
            author: syncText(p.author, 1000).trim(),
            year: syncYear(p.year),
            venue: syncText(p.venue, 300).trim(),
            doi: /^10\.\d{4,9}\/\S+$/.test(doi) ? doi : '',
            arxivId,
            abstract: syncText(p.abstract, 8000).trim(),
            sourceUrl: syncUrl(p.source_url),
            pdfUrl: syncUrl(p.pdf_url),
            citationCount: p.citation_count != null && Number.isInteger(citations) && citations >= 0 ? citations : null,
          });
          if (p.favorite) store.papers.setFavorite(id, true);
          if (['reading', 'done'].includes(p.read_status)) store.papers.setReadStatus(id, p.read_status);
          if (Number.isInteger(p.rating) && p.rating >= 1 && p.rating <= 5) store.papers.setRating(id, p.rating);
          merged.papers += 1;
        } catch { continue; }
      }
      byTitle.set(key, id);
      if (p.id) paperMap.set(String(p.id), id);
    }
    const localPaper = remote => paperMap.get(remote) || '';

    for (const [remote, pages] of syncEntries(data.paperTranslations)) {
      const id = localPaper(remote);
      if (!id) continue;
      const current = store.papers.translationsAll(id).translations;
      for (const [pageKey, value] of syncEntries(pages)) {
        const page = syncPage(pageKey);
        const text = translationText(value);
        if (!page || !text || current[page]) continue;
        try {
          store.papers.saveTranslation(id, page, SYNCED_TRANSLATION, text);
          store.papers.qaIndex.upsertPage(id, page, store.papers.page(id, page)?.text || '', text);
          current[page] = text;
          merged.translations += 1;
        } catch { /* skip invalid */ }
      }
    }

    for (const [remote, pages] of syncEntries(data.paperBlockTranslations)) {
      const id = localPaper(remote);
      if (!id) continue;
      for (const [pageKey, blocks] of syncEntries(pages)) {
        const page = syncPage(pageKey);
        if (!page) continue;
        let added = false;
        for (const [blockId, rec] of syncEntries(blocks).slice(0, 400)) {
          const text = translationText(rec);
          if (!text || blockId.length > 80) continue;
          try {
            if (store.papers.blockTranslations.get(id, page, blockId)?.text) continue;
            const hash = syncText(rec.sourceHash || rec.source_hash, 128) || SYNCED_TRANSLATION;
            store.papers.blockTranslations.save(id, page, blockId, hash, text);
            merged.translations += 1;
            added = true;
          } catch { /* skip invalid */ }
        }
        if (added) {
          const stitched = stitchPageBlockTranslations(store.papers.blockTranslations.page(id, page));
          if (stitched) store.papers.qaIndex.upsertPage(id, page, store.papers.page(id, page)?.text || '', stitched);
        }
      }
    }

    for (const [remote, pages] of syncEntries(data.paperQaChunks)) {
      const id = localPaper(remote);
      if (!id) continue;
      const current = new Map(store.papers.qaIndex.listByPaper(id).map(row => [row.page, row]));
      for (const [pageKey, chunk] of syncEntries(pages)) {
        const page = syncPage(pageKey);
        if (!page || !chunk || typeof chunk !== 'object') continue;
        const have = current.get(page);
        const source = have?.sourceText ? '' : syncText(chunk.sourceText, 60_000);
        const translated = have?.translatedText ? '' : syncText(chunk.translatedText, 60_000);
        if (source || translated) store.papers.qaIndex.upsertPage(id, page, source, translated);
      }
    }

    for (const [remote, list] of syncEntries(data.paperAnnotations)) {
      const id = localPaper(remote);
      if (!id) continue;
      const seen = new Set(store.papers.annotations.list(id).map(annotationKey));
      let added = false;
      for (const a of syncList(list).slice(0, 500)) {
        const key = annotationKey(a);
        if (seen.has(key)) continue;
        try {
          store.papers.annotations.save({ ...a, id: undefined, paperId: id });
          seen.add(key);
          merged.annotations += 1;
          added = true;
        } catch { /* skip invalid */ }
      }
      if (added) deferNotify('annotations:changed', id);
    }

    for (const [remote, raw] of syncEntries(data.paperNotes)) {
      const id = localPaper(remote);
      const next = syncRichText(raw);
      if (!id || !next.text.trim()) continue;
      const current = store.papers.notes.get(id);
      if (current.text || current.html) continue;
      try {
        store.papers.notes.save(id, next);
        deferNotify('paper-notes:changed', id);
        merged.annotations += 1;
      } catch { /* skip invalid */ }
    }
    };

    if (typeof store.transaction === 'function') store.transaction(runImport);
    else runImport();

    for (const [channel, payload] of pendingEvents) notify(channel, payload);
    if (merged.ideas) notify('ideas:changed');
    if (merged.notes) notify('notes:changed');
    if (merged.papers || merged.translations || merged.annotations) notify('papers:changed');
    return merged;
  }

  return { getExportSnapshot, applyImportSnapshot };
}
