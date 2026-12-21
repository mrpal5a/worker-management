'use server';
import { assertAdmin } from '@/lib/auth';
import { currentSession } from '@/lib/current-user';
import { getSupabase } from '@/lib/supabase';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { methods, today } from './model';
const amount = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,2})?$/)
  .refine((x) => Number(x) > 0);
const optional = amount.or(z.literal('')).optional();
const text = z.string().trim().max(250);
const base = { id: z.uuid(), day: z.iso.date().refine((d) => d <= today()) };
const schema = z.discriminatedUnion('kind', [
  z.object({
    ...base,
    kind: z.literal('Party'),
    name: text.min(1),
    company: z.union([z.uuid(), z.literal('')]),
    phone: text,
    address: text,
    gstin: text,
    role: z.enum(['Customer', 'Supplier', 'Both']),
    Sales: optional,
    Purchases: optional,
    SalesAdvance: z.literal('on').optional(),
    PurchasesAdvance: z.literal('on').optional(),
  }),
  z.object({
    ...base,
    kind: z.enum(['Charge', 'Payment']),
    party: z.uuid(),
    book: z.enum(['Sales', 'Purchases']),
    amount,
    ref: text,
    note: text,
    method: z.enum(methods).optional(),
    paid: optional,
    paymentRef: text.optional(),
  }),
]);
export async function save(form: FormData) {
  const created_by = assertAdmin(await currentSession()).userId;
  const db = getSupabase();
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return 'Check required fields, dates and amounts. Use up to two decimal places.';
  const d = parsed.data;
  if (d.kind === 'Party') {
    const { error } = await db.from('parties').insert({
      id: d.id,
      name: d.name,
      phone: d.phone,
      address: d.address,
      gstin: d.gstin,
      company_id: d.company || null,
      role: d.role,
      opening_date: d.day,
      sales_open: d.Sales ? (d.SalesAdvance ? '-' : '') + d.Sales : 0,
      purchases_open: d.Purchases
        ? (d.PurchasesAdvance ? '-' : '') + d.Purchases
        : 0,
      created_by,
    });
    if (error)
      return error.code === '23505'
        ? 'This party or company is already registered.'
        : 'Could not create party. Check opening balances.';
  } else {
    if (d.kind === 'Charge' && !d.ref) return 'Enter the document number.';
    if ((d.kind === 'Payment' || d.paid) && !d.method)
      return 'Choose a payment method.';
    const entry = {
      id: d.id,
      party: d.party,
      book: d.book,
      day: d.day,
      kind: d.kind,
      ref: d.ref,
      note: d.note,
      amount: d.amount,
      method: d.kind === 'Payment' ? d.method : '',
      created_by,
    };
    const entries = [entry];
    if (d.kind === 'Charge' && d.paid)
      entries.push({
        ...entry,
        id: crypto.randomUUID(),
        kind: 'Payment',
        ref: d.paymentRef || '',
        amount: d.paid,
        method: d.method,
      });
    const { error } = await db.from('ledger_entries').insert(entries);
    if (error)
      return error.code === '23505'
        ? 'Already recorded or duplicate document number this financial year.'
        : error.code === '23514'
          ? 'Check the account and enter a date after the opening balance.'
          : 'Unable to post entry. Check the ledger before retrying.';
  }
  revalidatePath('/accounts');
  return '';
}

export async function changeBin(input: unknown) {
  const actor = assertAdmin(await currentSession()).userId;
  const result = z
    .object({
      item: z.uuid(),
      target: z.enum(['Party', 'Entry', 'Sales', 'Purchases']),
      restore: z.boolean(),
      confirmation: z.string(),
    })
    .safeParse(input);
  if (!result.success) return 'Invalid selection.';
  const { item, target, restore, confirmation } = result.data;
  if (!restore && confirmation !== 'DELETE') return 'Type DELETE to confirm.';
  const { error } = await getSupabase().rpc('change_account_bin', {
    actor,
    item,
    target,
    restore,
  });
  if (error)
    return 'Unable to change this item. Refresh to check its status and your admin access.';
  revalidatePath('/accounts');
  return '';
}
