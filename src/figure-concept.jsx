import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { overviewDetailExample, overviewDetailLayout } from '../desktop/figure-workflow.mjs';

const conceptTemplates = [
  {
    label: '方法总览 + 详图',
    layout: overviewDetailLayout,
    text: overviewDetailExample,
  },
  {
    label: '双路线对比',
    layout: '',
    text: '左右对比两种方法路线：左侧展示传统基线流程（输入 -> 单尺度特征 -> 线性分类）；右侧展示本文方法（输入 -> 多尺度对齐 -> 自适应门控融合 -> 输出），中间用虚线标出核心差异点。',
  },
  {
    label: '系统数据流',
    layout: '',
    text: '从左到右呈现三阶段处理管线：1）多源原始数据输入与清洗；2）核心表征编码与约束校验；3）结果输出与反馈回流闭环。标明各阶段张量/数据流向。',
  },
];

export function FigureConcept({ draft, change, generate, openSettings, enabled, active, locked, cancel, useSteps,
  engine, providerLabel, layout, setLayout }) {
  const [confirmTpl, setConfirmTpl] = useState('');
  useEffect(() => { setConfirmTpl(''); }, [draft]);
  useEffect(() => {
    if (!confirmTpl) return undefined;
    function cancel(event) {
      if (event.key === 'Escape') setConfirmTpl('');
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [confirmTpl]);
  return <form className="figure-concept" onSubmit={event => {
    event.preventDefault();
    if (enabled && !locked && draft.trim()) generate();
  }}>
    <div className="concept-header-row">
      <label><span>版式</span><select value={layout || ''} onChange={event => setLayout(event.target.value)} disabled={locked}>
        <option value="">自动</option>
        <option value={overviewDetailLayout}>总览＋分阶段详图</option>
      </select></label>
      <div className="concept-scaffolds" role="group" aria-label="构图模板">
        {conceptTemplates.map(tpl => <button key={tpl.label} type="button" className="filter-pill" disabled={locked}
          onClick={() => {
            if (draft.trim() && draft.trim() !== tpl.text.trim() && confirmTpl !== tpl.label) {
              setConfirmTpl(tpl.label);
              return;
            }
            setConfirmTpl('');
            setLayout(tpl.layout || '');
            change(tpl.text);
          }}>
          {confirmTpl === tpl.label ? '确认替换' : tpl.label}
        </button>)}
      </div>
    </div>
    <label><span>画面内容</span><textarea value={draft} onChange={event => change(event.target.value)} disabled={locked}
      rows={5} maxLength={3000} placeholder="画面内容" /></label>
    <div className="inline-actions studio-composer-footer">
      {enabled ? <button className="primary icon-label" disabled={locked || !draft.trim()}><Icon name="layers" />
        {active ? '正在生成…' : '生成示意图'}</button> :
        <button className="quiet" type="button" onClick={openSettings}>{engine === 'gpt' ? '图片服务' : 'Agent 绘图'}</button>}
      {active && <button type="button" className="quiet" onClick={cancel}>停止</button>}
      {useSteps && !draft.trim() && <button type="button" className="quiet" disabled={locked} onClick={useSteps}>流程步骤</button>}
    </div>
  </form>;
}
