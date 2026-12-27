import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons.jsx';
import { safeGet, safeSet } from '../safe-storage.mjs';
import { notify } from './toast.jsx';
import './star-prompt.css';

export const STAR_PROMPT_STORAGE_KEY = 'sparkseed.githubStarPrompt.v1';
export const SPARKSEED_GITHUB_URL = 'https://github.com/thewnz/sparkseed';

export function shouldShowStarPrompt() {
  try {
    return !safeGet(STAR_PROMPT_STORAGE_KEY);
  } catch {
    return false;
  }
}

export function dismissStarPrompt(reason = 'skipped') {
  safeSet(STAR_PROMPT_STORAGE_KEY, reason);
}

export function openSparkseedGitHub(openLink = window.recorder?.openSourceLink) {
  if (typeof openLink === 'function') {
    return Promise.resolve(openLink(SPARKSEED_GITHUB_URL)).catch(() => {
      if (typeof window !== 'undefined') {
        window.open(SPARKSEED_GITHUB_URL, '_blank', 'noopener,noreferrer');
      }
    });
  }
  if (typeof window !== 'undefined') {
    window.open(SPARKSEED_GITHUB_URL, '_blank', 'noopener,noreferrer');
  }
  return Promise.resolve();
}

export function FirstLaunchStarPrompt({ ready = true }) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!ready) return;
    if (shouldShowStarPrompt()) setOpen(true);
  }, [ready]);

  useEffect(() => {
    if (!open) return undefined;
    const el = dialogRef.current;
    if (el && typeof el.showModal === 'function' && !el.open) el.showModal();
    return () => { if (el?.open) el.close(); };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  function handleSkip() {
    dismissStarPrompt('skipped');
    setOpen(false);
  }

  function handleGoStar() {
    dismissStarPrompt('opened');
    setOpen(false);
    void openSparkseedGitHub();
    notify.success('正在前往 GitHub 主页，感谢支持！');
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      className="star-prompt-backdrop star-prompt-dialog"
      aria-labelledby="star-prompt-title"
      aria-describedby="star-prompt-desc"
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        handleSkip();
      }}
    >
      <div className="star-prompt-card">
        <div className="star-prompt-badge" aria-hidden="true">
          <img src={import.meta.env.BASE_URL + 'brand-mark.png'} alt="" />
        </div>
        <h2 id="star-prompt-title">欢迎使用 Sparkseed 火种</h2>
        <p id="star-prompt-desc">
          这是一个免费开源、本地优先的科研工作台。如果它对你有帮助，欢迎前往 GitHub 主页点一颗星（Star）支持持续更新。
        </p>
        <div className="star-prompt-repo">
          <Icon name="star" />
          <code>github.com/thewnz/sparkseed</code>
        </div>
        <div className="star-prompt-actions">
          <button type="button" className="quiet star-prompt-skip" onClick={handleSkip}>
            <Icon name="check" />
            <span>已点星，跳过</span>
          </button>
          <button type="button" className="primary star-prompt-cta" onClick={handleGoStar}>
            <Icon name="external" />
            <span>未点星，去点星</span>
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
