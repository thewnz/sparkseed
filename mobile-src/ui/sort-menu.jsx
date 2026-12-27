import { Select } from '@base-ui/react/select';
import { Icon } from '../icons.jsx';

export function SortMenu({ label, options, value, onChange }) {
  return <Select.Root items={options} value={value} onValueChange={v => { if (v != null) onChange(v); }}>
    <Select.Trigger className="sort-trigger" aria-label={label}>
      <Select.Value /><Select.Icon><Icon name="chevronDown" /></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Positioner className="sort-anchor" align="end" sideOffset={6} alignItemWithTrigger={false}>
        <Select.Popup className="sort-popup">
          {options.map(item => <Select.Item key={item.value} value={item.value} className="sort-option">
            <Select.ItemText>{item.label}</Select.ItemText>
            <Select.ItemIndicator><Icon name="check" /></Select.ItemIndicator>
          </Select.Item>)}
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>;
}
