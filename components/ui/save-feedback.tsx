import { SpinnerIcon } from './icons';

export function SaveFeedback({
  text,
  saved = false,
  busy = false,
}: {
  text: string;
  saved?: boolean;
  busy?: boolean;
}) {
  return (
    <span key={text} className="save-feedback" data-saved={saved}>
      {busy && (
        <SpinnerIcon
          className="animate-spin"
          width={15}
          height={15}
          aria-hidden="true"
        />
      )}
      {saved && (
        <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="10" fill="currentColor" />
          <path
            d="m5.5 10 3 3 6-6"
            fill="none"
            stroke="var(--surface)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
          />
        </svg>
      )}
      {text}
    </span>
  );
}
