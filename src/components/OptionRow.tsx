interface Props {
  label: string;
  choices: number[];
  value: number;
  disabled?: boolean;
  onPick: (n: number) => void;
}

/** A setting with a few fixed choices: label on top, equal-width buttons underneath. */
export default function OptionRow({ label, choices, value, disabled, onPick }: Props) {
  return (
    <div className="option">
      <span>{label}</span>
      <div className="choice-row" role="group" aria-label={label}>
        {choices.map((n) => (
          <button
            key={n}
            className={`chip${value === n ? ' on' : ''}`}
            aria-pressed={value === n}
            disabled={disabled}
            onClick={() => onPick(n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
