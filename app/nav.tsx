import { BrandMark } from '@/components/ui/brand-mark';
import Link from 'next/link';
import { currentSession } from '@/lib/current-user';
import { displayProfile } from '@/lib/users';
import { logout } from '@/app/actions/auth';
import { ThemeToggle } from './theme-toggle';
import { NavDrawer } from './nav-drawer';
import { NavLinks, type NavGroup } from './nav-links';
import {
  CalendarIcon,
  UsersIcon,
  BriefcaseIcon,
  FileTextIcon,
  BarChartIcon,
  PieChartIcon,
  WalletIcon,
  CreditCardIcon,
  ShieldIcon,
  LogOutIcon,
} from '@/components/ui/icons';
import type { Theme } from '@/lib/theme';
import './navigation.css';

export async function Nav({ theme }: { theme: Theme }) {
  const session = await currentSession();
  if (!session) return null;
  const profile = await displayProfile(session.userId);
  const name = profile?.name || profile?.email || 'Signed in';
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');
  const groups: NavGroup[] = [
    {
      title: 'Attendance',
      links: [
        { href: '/attendance', label: 'Attendance', icon: <CalendarIcon /> },
      ],
    },
    {
      title: 'Directory',
      links: [
        { href: '/add/workers', label: 'Workers', icon: <UsersIcon /> },
        { href: '/add/companies', label: 'Companies', icon: <BriefcaseIcon /> },
        ...(session.role === 'admin'
          ? [{ href: '/users', label: 'User accounts', icon: <ShieldIcon /> }]
          : []),
      ],
    },
    {
      title: 'Payroll',
      links: [
        { href: '/salary', label: 'Salary register', icon: <WalletIcon /> },
        { href: '/advances', label: 'Advances', icon: <CreditCardIcon /> },
      ],
    },
    {
      title: 'Documents',
      links: [
        ...(session.role === 'admin'
          ? [{ href: '/accounts', label: 'Accounts', icon: <WalletIcon /> }]
          : []),
        { href: '/estimates', label: 'Estimates', icon: <FileTextIcon /> },
        { href: '/quotations', label: 'Quotations', icon: <FileTextIcon /> },
      ],
    },
    {
      title: 'Reports',
      links: [
        {
          href: '/reports/worker',
          label: 'Worker report',
          icon: <UsersIcon />,
        },
        {
          href: '/reports/company',
          label: 'Company report',
          icon: <BriefcaseIcon />,
        },
        {
          href: '/reports/summary',
          label: 'Monthly summary',
          icon: <PieChartIcon />,
        },
        { href: '/insights', label: 'Insights', icon: <BarChartIcon /> },
      ],
    },
  ];
  return (
    <header className="app-header">
      <div className="app-bar">
        <NavDrawer groups={groups} name={name} logout={logout} />
        <Link
          href="/"
          className="app-home"
          aria-label="Worker Management dashboard"
        >
          <span className="brand-gradient">
            <BrandMark />
          </span>
          Worker Mgmt
        </Link>
        <NavLinks groups={groups} />
        <div className="app-account">
          <ThemeToggle theme={theme} />
          <span className="app-initials" title={name}>
            {initials}
          </span>
          <span className="app-user" title={name}>
            {name}
          </span>
          <form action={logout}>
            <button title="Log out" aria-label="Log out">
              <LogOutIcon width={18} height={18} />
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
