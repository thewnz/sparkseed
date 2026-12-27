import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { notify } from './ui/toast.jsx';
import { overviewDetailExample, overviewDetailLayout } from '../desktop/figure-workflow.mjs';

const conceptTemplates = [
  {
    id: 'overview-detail',
    icon: 'layers',
    label: '方法总览 + 详图',
    subtitle: '全局管线配关键模块放大详图',
    layout: overviewDetailLayout,
    text: overviewDetailExample,
  },
  {
    id: 'dual-compare',
    icon: 'split',
    label: '双路线对比',
    subtitle: '基线流程与本文方法左右对照',
    layout: '',
    text: '左右对比两种方法路线：左侧展示传统基线流程（输入 -> 单尺度特征 -> 线性分类）；右侧展示本文方法（输入 -> 多尺度对齐 -> 自适应门控融合 -> 输出），中间用虚线标出核心差异点。',
  },
  {
    id: 'data-pipeline',
    icon: 'flow',
    label: '系统数据流',
    subtitle: '三阶段输入、编码与闭环回流',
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
    function onKeyDown(event) {
      if (event.key === 'Escape') setConfirmTpl('');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmTpl]);

  return <form className="figure-concept ds-stack" onSubmit={event => {
    event.preventDefault();
    if (enabled && !locked && draft.trim()) generate();
  }}>
    <section className="studio-section-card ds-stack" aria-label="版式与构图模板">
      <div className="concept-header-row">
        <span className="studio-section-label"><Icon name="template" />构图模板</span>
        <label className="concept-layout-picker">
          <span>版式</span>
          <select value={layout || ''} onChange={event => setLayout(event.target.value)} disabled={locked}>
            <option value="">自动</option>
            <option value={overviewDetailLayout}>总览＋分阶段详图</option>
          </select>
        </label>
      </div>
      <div className="concept-template-grid ant-grid-24" role="group" aria-label="构图模板">
        {conceptTemplates.map(tpl => {
          const isSelected = draft.trim() === tpl.text.trim();
          const isConfirm = confirmTpl === tpl.id;
          return <button key={tpl.id} type="button"
            className="concept-template-card col-span-8"
            disabled={locked}
            aria-pressed={isSelected}
            data-active={isSelected || undefined}
            data-confirm={isConfirm || undefined}
            onClick={() => {
              if (draft.trim() && !isSelected && !isConfirm) {
                setConfirmTpl(tpl.id);
                return;
              }
              setConfirmTpl('');
              setLayout(tpl.layout || '');
              change(tpl.text);
              notify.info(`已应用「${tpl.label}」构图模板`);
            }}>
            <span className="concept-template-icon"><Icon name={tpl.icon} /></span>
            <span className="concept-template-copy">
              <strong>{isConfirm ? '再次点击确认替换' : tpl.label}</strong>
              <small>{isConfirm ? '将覆盖当前画面描述，Esc 取消' : tpl.subtitle}</small>
            </span>
          </button>;
        })}
      </div>
    </section>

    <section className="studio-section-card ds-stack" aria-label="画面内容">
      <label className="ds-stack">
        <span className="studio-section-label"><Icon name="compose" />画面内容</span>
        <textarea value={draft} onChange={event => change(event.target.value)} disabled={locked}
          rows={5} maxLength={3000} placeholder="描述画面结构、模块关系、关键标注与视觉重点" />
      </label>
      <div className="inline-actions studio-composer-footer">
        {enabled ? <button className="primary icon-label" disabled={locked || !draft.trim()}><Icon name="layers" />
          {active ? '正在生成…' : '生成示意图'}</button> :
          <button className="quiet" type="button" onClick={openSettings}>{engine === 'gpt' ? '图片服务' : (providerLabel || 'Agent 绘图')}</button>}
        {active && <button type="button" className="quiet" onClick={cancel}>停止</button>}
        {useSteps && !draft.trim() && <button type="button" className="quiet" disabled={locked} onClick={useSteps}>流程步骤</button>}
      </div>
    </section>
  </form>;
}
