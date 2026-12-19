import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentSession } from '@/lib/current-user';
import { getProfile } from '@/lib/users';
import { listWorkers, listCompanies, entriesForDate, loadMonth } from '@/lib/repo';
import { aggregate } from '@/lib/reports';
import { toDateKey, lastNMonths } from '@/lib/date';
import { buildAttendanceHeatmap } from '@/lib/attendance';
import { money, currentMonth, monthLabel } from '@/lib/format';
import { StatCard } from '@/components/ui/stat-card';
import { Card } from '@/components/ui/card';
import { AttendanceHeatmap } from '@/components/ui/attendance-heatmap';
import {
  CalendarIcon,
  PlusIcon,
  FileTextIcon,
  BarChartIcon,
  PieChartIcon,
  AwardIcon,
  ShieldIcon,
  ClockIcon,
  CreditCardIcon,
  TrendingUpIcon,
  ArrowRightIcon,
} from '@/components/ui/icons';

export const dynamic = 'force-dynamic';

const HEATMAP_MONTHS = 12;

function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default async function Home() {
  const session = await currentSession();
  if (!session) redirect('/login');

  const profile = await getProfile(session.userId);
  const firstName = (profile?.name || profile?.email || 'there').split(' ')[0];

  const todayKey = toDateKey(new Date());
  const todayLabel = new Date(`${todayKey}T00:00:00.000Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });

  const { year, month } = currentMonth();
  const months = lastNMonths(year, month, HEATMAP_MONTHS);

  const [workers, companies, entries, monthRowsList] = await Promise.all([
    listWorkers(),
    listCompanies(),
    entriesForDate(todayKey),
    Promise.all(months.map((m) => loadMonth(m.year, m.month))),
  ]);

  const monthRows = monthRowsList[monthRowsList.length - 1];
  const agg = aggregate(monthRows);
  const totalWorkers = workers.filter((w) => w.active).length;
  const heatmap = buildAttendanceHeatmap(monthRowsList.flat(), months, totalWorkers, new Date());

  const sections: { href: string; label: string; description: string; icon: React.ReactNode }[] = [
    { href: '/attendance', label: 'Attendance', description: 'Mark today’s attendance and OT', icon: <CalendarIcon /> },
    { href: '/add', label: 'Directory', description: 'Manage workers and companies', icon: <PlusIcon /> },
    { href: '/salary', label: 'Salary register', description: 'Review monthly pay and deductions', icon: <CreditCardIcon /> },
    { href: '/advances', label: 'Advances', description: 'Track balances and repayments', icon: <CreditCardIcon /> },
    { href: '/estimates', label: 'Estimates', description: 'Record work by area', icon: <FileTextIcon /> },
    { href: '/quotations', label: 'Quotations', description: 'Prepare rates and quotes', icon: <FileTextIcon /> },
    { href: '/reports/worker', label: 'Worker Report', description: 'One worker, one month', icon: <FileTextIcon /> },
    { href: '/reports/company', label: 'Company Report', description: 'One company, one month', icon: <BarChartIcon /> },
    { href: '/reports/summary', label: 'Summary', description: 'Every payout and receivable', icon: <PieChartIcon /> },
    { href: '/insights', label: 'Insights', description: 'Top performers and trends', icon: <AwardIcon /> },
  ];
  if (session.role === 'admin') {
    sections.push({ href: '/users', label: 'Users', description: 'Manage accounts', icon: <ShieldIcon /> });
  }

  return (
    <main className="workspace">
      <div className="mb-6 border-b border-border-base pb-5">
        <p className="text-sm font-medium text-accent">{todayLabel}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          {greeting(new Date().getUTCHours())}, {firstName}.
        </h1>
        <p className="mt-1 text-sm text-text-muted">Here&rsquo;s where things stand today.</p>
      </div>

      <Card className="mb-8">
        <h2 className="font-semibold">Daily attendance</h2>
        <p className="mb-4 text-sm text-text-muted">
          Workers present out of {totalWorkers} total, past {HEATMAP_MONTHS} months · avg {heatmap.avgAttendance}/{totalWorkers} on days worked
        </p>
        <AttendanceHeatmap cells={heatmap.cells} monthMarkers={heatmap.monthMarkers} weeksCount={heatmap.weeksCount} />
      </Card>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<ClockIcon width={16} height={16} />}
          label="Present today"
          value={`${entries.length} / ${workers.length}`}
          hint={companies.length === 0 ? 'No companies yet' : undefined}
        />
        <StatCard
          icon={<CreditCardIcon width={16} height={16} />}
          label="To pay this month"
          value={money(agg.totals.pay)}
          hint={monthLabel(year, month)}
        />
        <StatCard
          icon={<BarChartIcon width={16} height={16} />}
          label="To collect this month"
          value={money(agg.totals.pay)}
          hint={monthLabel(year, month)}
        />
        <StatCard
          icon={<TrendingUpIcon width={16} height={16} />}
          label="Man-days this month"
          value={String(agg.totals.days)}
          hint={monthLabel(year, month)}
        />
      </div>

      <h2 className="mb-3 text-sm font-medium text-text-muted">Go to</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((s) => (
          <Link key={s.href} href={s.href}>
            <Card interactive className="flex h-full items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-soft-text">
                {s.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{s.label}</div>
                <div className="text-sm text-text-muted">{s.description}</div>
              </div>
              <ArrowRightIcon width={16} height={16} className="shrink-0 text-text-muted" />
            </Card>
          </Link>
        ))}
      </div>
    </main>
  );
}
