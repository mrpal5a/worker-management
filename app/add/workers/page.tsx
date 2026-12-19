import Link from 'next/link';
import { listWorkers } from '@/lib/repo';
import { WorkerForm } from './worker-form';
import { WorkerRow } from './worker-row';
import { SubTabs } from '../sub-tabs';
import { PageHeader } from '@/components/ui/page-header';
import { HeroStat } from '@/components/ui/hero-stat';
import { TableWrap, Th } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/empty-state';
import { UsersIcon } from '@/components/ui/icons';
import { SearchScope } from '@/components/ui/search';

export const dynamic = 'force-dynamic';

export default async function WorkersPage() {
  const workers = await listWorkers(true);
  const activeCount = workers.filter((w) => w.active).length;

  return (
    <main className="workspace">
      <PageHeader
        title="Workers"
        subtitle="The day rate is what this worker is paid for one full day."
        icon={<UsersIcon />}
        action={<HeroStat value={String(activeCount)} label="active" />}
      />

      <SubTabs active="workers" />

      <p className="mb-4 text-sm">Fixed monthly staff can be added with a zero day rate. Set their effective month and monthly amount in the <Link className="underline" href="/salary">Salary register</Link>.</p>
      <WorkerForm />

      {workers.length === 0 ? (
        <EmptyState title="No workers yet" description="Add one above to get started." />
      ) : (
        <SearchScope
          haystacks={workers.map((w) => `${w.name} ${w.phone ?? ''}`)}
          placeholder="Search workers by name or phone…"
          noun="workers"
        >
          <TableWrap>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Phone</Th>
                <Th right>Day rate</Th>
                <Th right>Status</Th>
              </tr>
            </thead>
            <tbody>
              {workers.map((w) => (
                <WorkerRow
                  key={w.id}
                  id={w.id}
                  name={w.name}
                  phone={w.phone}
                  payRate={w.pay_rate}
                  active={w.active}
                />
              ))}
            </tbody>
          </TableWrap>
        </SearchScope>
      )}
    </main>
  );
}
