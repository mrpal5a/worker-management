'use client';
import { useRef } from 'react';
import Link from 'next/link';
import { MenuLink, type NavGroup } from './nav-links';
import { LogOutIcon } from '@/components/ui/icons';

export function NavDrawer({
  groups,
  name,
  logout,
}: {
  groups: NavGroup[];
  name: string;
  logout: () => Promise<void>;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const close = () => drawer.current?.close();
  return (
    <>
      <button
        className="app-menu"
        aria-label="Open navigation"
        aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
      </button>
      <dialog
        ref={drawer}
        className="app-drawer"
        aria-label="Main navigation"
        onClick={(e) => {
          if (
            e.target === e.currentTarget &&
            e.clientX > e.currentTarget.getBoundingClientRect().right
          )
            close();
        }}
      >
        <div className="drawer-top">
          <Link href="/" onClick={close}>
            Dashboard
          </Link>
          <button onClick={close} aria-label="Close navigation">
            ×
          </button>
        </div>
        <nav aria-label="Mobile">
          {groups.map(({ title, links }) => (
            <div key={title}>
              {links.length > 1 && <h2>{title}</h2>}
              {links.map((item) => (
                <MenuLink key={item.href} item={item} close={close} />
              ))}
            </div>
          ))}
        </nav>
        <form action={logout}>
          <span>{name}</span>
          <button>
            <LogOutIcon width={16} height={16} />
            Log out
          </button>
        </form>
      </dialog>
    </>
  );
}
