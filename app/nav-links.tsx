'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

type NavLink = { href: string; label: string; icon: ReactNode };
export type NavGroup = { title: string; links: NavLink[] };
function active(path: string, href: string) {
  return path === href || path.startsWith(href + '/');
}
export function MenuLink({
  item,
  close,
}: {
  item: NavLink;
  close: () => void;
}) {
  const path = usePathname();
  return (
    <Link
      href={item.href}
      aria-current={active(path, item.href) ? 'page' : undefined}
      onClick={close}
    >
      {item.icon}
      {item.label}
    </Link>
  );
}
export function NavLinks({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const [open, setOpen] = useState('');
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!nav.current?.contains(event.target as Node)) setOpen('');
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <nav
      key={path}
      className="app-nav"
      ref={nav}
      aria-label="Main"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen('');
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          nav.current
            ?.querySelector<HTMLButtonElement>('button[aria-expanded=true]')
            ?.focus();
          setOpen('');
        }
      }}
    >
      {groups.map(({ title, links }) =>
        links.length === 1 ? (
          <MenuLink key={title} item={links[0]} close={() => setOpen('')} />
        ) : (
          <div key={title} className="app-group">
            <button
              aria-expanded={open === title}
              aria-controls={'nav-' + title}
              data-active={links.some((l) => active(path, l.href))}
              onClick={() => setOpen(open === title ? '' : title)}
            >
              {title}
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="m4 6 4 4 4-4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div
              id={'nav-' + title}
              className="app-popover"
              hidden={open !== title}
            >
              {links.map((item) => (
                <MenuLink
                  item={item}
                  key={item.href}
                  close={() => setOpen('')}
                />
              ))}
            </div>
          </div>
        ),
      )}
    </nav>
  );
}
