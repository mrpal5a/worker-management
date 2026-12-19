import type { Entry } from '@/lib/salary';

export type Draft = { entry: Entry; amount: string; error?: string };
export function changeCell(
  previous: Draft | undefined,
  entry: Entry,
  column: 'deduction' | 'remark',
  value: string,
): Draft {
  const base = previous?.entry ?? entry;
  const amount =
    column === 'deduction'
      ? value
      : (previous?.amount ?? String(base.deduction ?? ''));
  const valid = /^(?:\d{1,12}(?:\.\d{0,2})?)?$/.test(amount);
  return {
    amount,
    entry: {
      ...base,
      remark: column === 'remark' ? value : base.remark,
      deduction: valid
        ? amount === ''
          ? null
          : Number(amount)
        : base.deduction,
    },
    error: valid
      ? undefined
      : 'Use a non-negative deduction with up to two decimals.',
  };
}

// Serialize saves per worker. New edits made during a request use its returned revision.
export class SalaryQueue {
  private pending = new Map<string, Draft>();
  private running = new Set<string>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(
    private save: (entry: Entry) => Promise<string | null>,
    private publish: (drafts: Record<string, Draft>, saved?: Entry) => void,
  ) {}
  edit(entry: Entry, column: 'deduction' | 'remark', value: string) {
    const id = entry.worker_id;
    const draft = changeCell(this.pending.get(id), entry, column, value);
    this.pending.set(id, draft);
    this.publish(Object.fromEntries(this.pending));
    clearTimeout(this.timers.get(id));
    if (!draft.error)
      this.timers.set(
        id,
        setTimeout(() => this.flush(id), 650),
      );
  }
  async flush(id: string) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    if (this.running.has(id)) return;
    this.running.add(id);
    try {
      while (this.pending.has(id)) {
        const sent = this.pending.get(id)!;
        if (sent.error) break;
        let error;
        try {
          error = await this.save(sent.entry);
        } catch {
          error = 'Connection interrupted. Retry the save.';
        }
        const latest = this.pending.get(id)!;
        if (error) {
          this.pending.set(id, { ...latest, error });
          this.publish(Object.fromEntries(this.pending));
          break;
        }
        const saved = { ...sent.entry, revision: sent.entry.revision + 1 };
        if (latest === sent) this.pending.delete(id);
        else
          this.pending.set(id, {
            ...latest,
            entry: { ...latest.entry, revision: saved.revision },
          });
        this.publish(Object.fromEntries(this.pending), saved);
      }
    } finally {
      this.running.delete(id);
    }
  }
  retry(id: string) {
    const d = this.pending.get(id);
    if (d) {
      this.edit(d.entry, 'deduction', d.amount);
      void this.flush(id);
    }
  }
}
