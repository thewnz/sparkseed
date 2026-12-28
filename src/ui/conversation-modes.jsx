import { Suspense } from 'react';
import { preloadable } from '../page-cache.mjs';
import { prefetchProps } from '../route-loaders.mjs';
const MotionSwitch = preloadable(() => import('./motion-switch.jsx').then(module => ({ default: module.MotionSwitch })));
import { Icon } from '../icons.jsx';

const modes = [
  ['think', '思辨', 'socratic', '追问、查证与整理灵感'],
  ['chat', '聊天', 'discussion', '自由问答与内容讨论'],
  ['work', '工作', 'agent', '在工作目录中规划任务并调用工具'],
];

export function ConversationModes({ value, onChange, busy }) {
  const buttons = modes.map(([id, label, icon, description]) =>
      <button key={id} type="button" aria-pressed={value === id}
        disabled={busy && value !== id}
        title={busy && value !== id ? '请先停止当前任务或等待完成' : description}
        {...(id === 'think' ? null : prefetchProps('agent'))}
        onClick={() => { if (id !== value && !busy) onChange(id); }}>
        <Icon name={icon} />{label}
      </button>);
  const props = { className: 'conversation-modes', role: 'group', 'aria-label': '对话模式' };
  return <Suspense fallback={<div {...props}>{buttons}</div>}>
    <MotionSwitch {...props}>{buttons}</MotionSwitch>
  </Suspense>;
}
