interface Props<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}

/** Big, thumb-friendly radio group styled as a segmented control. */
export function Segmented<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <fieldset class="segmented">
      <legend>{label}</legend>
      <div class={options.length > 3 ? 'seg-track many' : 'seg-track'}>
        {options.map((o) => (
          <label key={o.value} class={o.value === value ? 'seg on' : 'seg'}>
            <input type="radio" name={label} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
