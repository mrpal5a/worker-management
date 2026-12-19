'use client';

import { useRef, useState } from 'react';
import { Input } from './input';
import { SearchIcon } from './icons';

export function QueryField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (query: string) => void;
  placeholder: string;
}) {
  const field = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState('');
  function clear() {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setLeaving(value.slice(0, 100));
    }
    onChange('');
    field.current?.querySelector('input')?.focus();
  }
  return (
    <div ref={field} className="register-search">
      <SearchIcon
        width={16}
        height={16}
        className="shrink-0 text-text-muted"
        aria-hidden="true"
      />
      <div className="query-body">
        <Input
          type="search"
          value={value}
          onChange={(e) => {
            setLeaving('');
            onChange(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && value) {
              e.preventDefault();
              clear();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full"
        />
        {leaving && (
          <div
            aria-hidden="true"
            className="query-exit"
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) setLeaving('');
            }}
          >
            {leaving.split(/\s+/).map((word, i) => (
              <i key={i} style={{ animationDelay: Math.min(i, 5) * 18 + 'ms' }}>
                {word}{' '}
              </i>
            ))}
          </div>
        )}
      </div>
      {value && (
        <button
          type="button"
          className="query-clear"
          aria-label="Clear search"
          onClick={clear}
        >
          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="9" fill="currentColor" />
            <path
              d="m7 7 6 6m0-6-6 6"
              stroke="var(--surface)"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
    </div>
  );
}
