import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchDocuments } from './use-document-sync';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { setInterval, clearInterval }),
  );
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), { hidden: false }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('ignores late results after editing starts or the company/month changes', async () => {
  const apply = vi.fn();
  let finish!: (apply: () => void) => void;
  const check = vi.fn(
    () =>
      new Promise<() => void>((resolve) => {
        finish = resolve;
      }),
  );
  const stop = watchDocuments(check, vi.fn());
  await vi.advanceTimersByTimeAsync(15000);
  expect(check).toHaveBeenCalledOnce();
  stop();
  finish(apply);
  await vi.advanceTimersByTimeAsync(10000);
  expect(apply).not.toHaveBeenCalled();
  expect(check).toHaveBeenCalledOnce();
});

it('pauses hidden tabs, checks on return and recovers after connection errors', async () => {
  const apply = vi.fn(),
    offline = vi.fn();
  const check = vi
    .fn(async () => apply)
    .mockRejectedValueOnce(new Error('unavailable'));
  const stop = watchDocuments(check, offline);
  Object.assign(document, { hidden: true });
  await vi.advanceTimersByTimeAsync(10000);
  expect(check).not.toHaveBeenCalled();
  Object.assign(document, { hidden: false });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
  expect(offline).toHaveBeenCalledWith(true);
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(0);
  expect(apply).toHaveBeenCalledOnce();
  expect(offline).toHaveBeenLastCalledWith(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(apply).toHaveBeenCalledTimes(2);
  stop();
});
