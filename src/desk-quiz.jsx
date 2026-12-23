import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

const api = window.recorder;
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');
const ratings = [
  ['again', '重来', '1'],
  ['hard', '吃力', '2'],
  ['good', '记得', '3'],
  ['easy', '熟练', '4'],
];

export function DeskQuiz({ paperId, onGo }) {
  const [cards, setCards] = useState([]);
  const [queue, setQueue] = useState([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState('');
  const paperIdRef = useRef(paperId);
  paperIdRef.current = paperId;
  const [error, setError] = useState('');
  const cardRef = useRef(null);
  const card = queue[index];

  useEffect(() => {
    if (!confirmRemoveId) return undefined;
    function cancel(event) {
      if (event.key === 'Escape') setConfirmRemoveId('');
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [confirmRemoveId]);

  useEffect(() => {
    let live = true;
    setCards([]);
    setQueue([]);
    setIndex(0);
    setRevealed(false);
    setConfirmRemoveId('');
    setError('');
    void api.listQuiz(paperId).then(rows => {
      if (!live) return;
      setCards(rows);
      const due = rows.filter(row => Date.parse(row.due) <= Date.now());
      setQueue(due.length ? due : rows);
      setIndex(0);
      setRevealed(false);
    }, err => { if (live) setError(errorText(err)); });
    return () => { live = false; };
  }, [paperId]);

  async function generate() {
    if (busy) return;
    const reqPaperId = paperId;
    setBusy('generate');
    setError('');
    try {
      const rows = await api.generateQuiz(reqPaperId);
      if (paperIdRef.current !== reqPaperId) return;
      setCards(rows);
      const due = rows.filter(row => Date.parse(row.due) <= Date.now());
      setQueue(due.length ? due : rows);
      setIndex(0);
      setRevealed(false);
      setConfirmRemoveId('');
    } catch (err) { if (paperIdRef.current === reqPaperId) setError(errorText(err)); }
    finally { if (paperIdRef.current === reqPaperId) setBusy(''); }
  }

  async function review(rating) {
    if (busy || !card) return;
    const reqPaperId = paperId;
    setBusy(rating);
    setError('');
    try {
      const updated = await api.reviewQuiz(card.id, rating);
      if (paperIdRef.current !== reqPaperId) return;
      setCards(previous => previous.map(item => item.id === updated.id ? updated : item));
      setQueue(previous => {
        const next = previous.map((item, position) => position === index ? updated : item);
        if (rating === 'again') next.push(updated);
        return next;
      });
      setIndex(previous => previous + 1);
      setRevealed(false);
      setConfirmRemoveId('');
      requestAnimationFrame(() => cardRef.current?.focus({ preventScroll: true }));
    } catch (err) { if (paperIdRef.current === reqPaperId) setError(errorText(err)); }
    finally { if (paperIdRef.current === reqPaperId) setBusy(''); }
  }

  async function removeCard(targetCard) {
    if (busy || !targetCard) return;
    if (confirmRemoveId !== targetCard.id) {
      setConfirmRemoveId(targetCard.id);
      return;
    }
    const reqPaperId = paperId;
    setConfirmRemoveId('');
    setBusy('remove');
    setError('');
    try {
      await api.removeQuiz(targetCard.id);
      if (paperIdRef.current !== reqPaperId) return;
      setCards(previous => previous.filter(item => item.id !== targetCard.id));
      setQueue(previous => previous.filter(item => item.id !== targetCard.id));
      setRevealed(false);
    } catch (err) { if (paperIdRef.current === reqPaperId) setError(errorText(err)); }
    finally { if (paperIdRef.current === reqPaperId) setBusy(''); }
  }

  const dueCount = cards.filter(item => Date.parse(item.due) <= Date.now()).length;
  const pct = queue.length ? Math.round((Math.min(index, queue.length) / queue.length) * 100) : 0;

  return <section className="desk-quiz" aria-label="自测复习" onKeyDown={event => {
    if (!card || busy) return;
    if ((event.key === ' ' || event.key === 'Enter') && !revealed && !event.target.closest?.('button')) {
      event.preventDefault();
      setRevealed(true);
    } else if (revealed && ['1', '2', '3', '4'].includes(event.key)) {
      event.preventDefault();
      void review(ratings[Number(event.key) - 1][0]);
    }
  }}>
    <div className="desk-section-head">
      <div>
        <h3>间隔回忆题卡</h3>
        <p className="muted tabular-val">待复习 {dueCount} 张 · 共 {cards.length} 张。主动检索记忆远胜重复阅读</p>
      </div>
      <button type="button" className="quiet icon-label" disabled={Boolean(busy)} onClick={() => void generate()}>
        <Icon name="refresh" />{busy === 'generate' ? '生成中…' : cards.length ? '增补新题' : '生成题卡'}
      </button>
    </div>

    {!cards.length && <div className="desk-quiz-empty workbench-empty-card">
      <Icon name="check" />
      <strong>用闪卡检验真实理解</strong>
      <p>从原文关键命题生成带逐字依据的问答题卡，按记忆熟练度动态排期复习。</p>
      <button type="button" className="primary icon-label" disabled={Boolean(busy)} onClick={() => void generate()}>
        <Icon name="stars" />{busy === 'generate' ? '正在提炼原文题卡…' : '从原文生成自测题'}
      </button>
    </div>}

    {cards.length > 0 && !card && <div className="desk-quiz-empty workbench-empty-card">
      <Icon name="check" />
      <strong>本轮间隔复习已全部通关</strong>
      <p>下一批题卡将在记忆衰减节点自动浮现。</p>
      <button type="button" className="quiet icon-label" onClick={() => { setQueue(cards); setIndex(0); setRevealed(false); }}>
        <Icon name="refresh" />立即重温全套题卡
      </button>
    </div>}

    {card && <article className="desk-quiz-card" ref={cardRef} tabIndex={0}>
      <header>
        <span className="desk-quiz-count tabular-val">题卡 {index + 1} / {queue.length}</span>
        <div className="inline-actions">
          {card.source_page > 0 && <button type="button" className="quiet desk-quiz-page" onClick={() => onGo(card.source_page)}>
            定位第 {card.source_page} 页 →
          </button>}
          <button type="button" className={confirmRemoveId === card.id ? 'quiet error' : 'quiet icon-only-btn'}
            disabled={Boolean(busy)}
            title={confirmRemoveId === card.id ? '再次点击确认删除该题卡，Esc 取消' : '删除这道自测题'}
            aria-label={confirmRemoveId === card.id ? '确认删除题卡' : '删除题卡'}
            onClick={() => void removeCard(card)}>
            {confirmRemoveId === card.id ? '确认删除' : <Icon name="trash" />}
          </button>
        </div>
      </header>
      <div className="triage-timer-track" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      <h4>{card.question}</h4>

      {!revealed
        ? <button type="button" className="primary icon-label" onClick={() => {
            setRevealed(true);
            requestAnimationFrame(() => cardRef.current?.focus({ preventScroll: true }));
          }}>
            <Icon name="eye" />翻转核对答案
          </button>
        : <>
            <div className="desk-answer-box">
              <p className="desk-prose desk-answer">{card.answer}</p>
              {card.source_quote && <blockquote className="desk-quote">
                <span>原文逐字依据</span>
                {card.source_quote}
              </blockquote>}
            </div>
            <div className="desk-review-buttons" role="group" aria-label="复习熟练度评分">
              {ratings.map(([id, label, keyHint]) => <button key={id} type="button" data-rating={id}
                disabled={Boolean(busy)} onClick={() => void review(id)}>
                <span>{busy === id ? '…' : label}</span>
                <kbd>{keyHint}</kbd>
              </button>)}
            </div>
          </>}
    </article>}

    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
