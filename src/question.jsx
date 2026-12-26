import { Checkbox } from '@base-ui/react/checkbox';
import { Icon } from './icons.jsx';

export function Question({ round, roundIndex, selected, onSelect, custom, onCustom, hint, children }) {
  const hintText = hint || '可多选';
  return <div className="question socratic-card">
    <div className="question-eyebrow">
      <span className="question-tag"><Icon name="socratic" />{roundIndex ? `第 ${roundIndex} 轮追问` : '追问焦点'}</span>
      <span className="question-hint">
        {selected.length > 0 ? `已选 ${selected.length} 项 · ` : ''}{hintText}
      </span>
    </div>
    <h3>{round.question}</h3>
    <fieldset className="choice-grid">
      <legend className="visually-hidden">回答项</legend>
      {(round.options || []).map((option, index) => {
        const active = selected.includes(index);
        return <Checkbox.Root className="choice" key={option + ':' + index} checked={active} aria-label={option}
          onCheckedChange={checked => onSelect(checked ? [...selected, index] : selected.filter(item => item !== index))}>
          <span className="choice-key" aria-hidden="true">{index + 1}</span>
          <span className="choice-label">{option}</span>
          <span className="choice-mark" aria-hidden="true">
            <Checkbox.Indicator><Icon name="check" /></Checkbox.Indicator>
          </span>
        </Checkbox.Root>;
      })}
      <label className="choice choice-custom-toggle" data-checked={custom || undefined}>
        <input type="checkbox" className="visually-hidden" checked={custom}
          onChange={event => onCustom(event.target.checked)} />
        <span className="choice-key" aria-hidden="true">{custom ? <Icon name="check" /> : '+'}</span>
        <span className="choice-label">补充</span>
      </label>
      {custom && children}
    </fieldset>
  </div>;
}
