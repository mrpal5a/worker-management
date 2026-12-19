export function DocumentModes({
  mode,
  onChange,
  canPreview = true,
}: {
  mode: string;
  onChange: (mode: string) => void;
  canPreview?: boolean;
}) {
  return (
    <div className="document-modes" role="group" aria-label="Document view">
      {['Edit', 'Preview', 'Settings'].map((label) => (
        <button
          key={label}
          type="button"
          disabled={label === 'Preview' && !canPreview}
          aria-pressed={mode === label}
          onClick={() => onChange(label)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
