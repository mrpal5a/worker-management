import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchDocuments } from './use-document-sync';

class Stream {
  static all: Stream[] = [];
  constructor() {
    Stream.all.push(this);
  }
  onmessage?: (message: { data: string }) => void;
  close = vi.fn();
  send(data: string) {
    this.onmessage?.({ data });
  }
}
beforeEach(() => {
  vi.useFakeTimers();
  Stream.all = [];
  vi.stubGlobal('EventSource', Stream);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), { hidden: false }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const tick = (ms = 200) => vi.advanceTimersByTimeAsync(ms);
const known = (token: string) => token === 'mine:2';
it('does one catch-up, stays idle and coalesces bursts without polling', async () => {
  const check = vi.fn(async () => undefined);
  const watch = watchDocuments('editor=quotes', vi.fn());
  watch.update({ check, enabled: true, known });
  const stream = Stream.all[0];
  stream.send('ready');
  await tick(3600000);
  expect(check).toHaveBeenCalledOnce();
  stream.send('mine:2');
  await tick();
  expect(check).toHaveBeenCalledOnce();
  stream.send('other:1');
  stream.send('other:2');
  await tick();
  expect(check).toHaveBeenCalledTimes(2);
  watch.stop();
  expect(stream.close).toHaveBeenCalledOnce();
});
it('ignores stale results during edits, queues changes, and disconnects on unmount', async () => {
  const apply = vi.fn();
  let finish!: (apply: () => void) => void;
  const check = vi.fn(
    () =>
      new Promise<() => void>((resolve) => {
        finish = resolve;
      }),
  );
  const watch = watchDocuments('editor=quotes', vi.fn());
  watch.update({ check, enabled: true, known });
  const stream = Stream.all[0];
  stream.send('ready');
  await tick();
  watch.update({ check, enabled: false, known });
  stream.send('other:2');
  finish(apply);
  await tick(15000);
  expect(apply).not.toHaveBeenCalled();
  expect(check).toHaveBeenCalledOnce();
  watch.update({ check, enabled: true, known });
  await tick();
  expect(check).toHaveBeenCalledTimes(2);
  expect(Stream.all).toHaveLength(1);
  watch.stop();
  finish(apply);
  await tick();
  expect(apply).not.toHaveBeenCalled();
});
it('pauses hidden tabs, retries failed checks and catches up on return', async () => {
  const apply = vi.fn(),
    offline = vi.fn();
  const check = vi
    .fn(async () => apply)
    .mockRejectedValueOnce(Error('unavailable'));
  const watch = watchDocuments('editor=quotes', offline);
  watch.update({ check, enabled: true, known });
  Stream.all[0].send('ready');
  await tick();
  expect(offline).toHaveBeenLastCalledWith(true);
  await tick(2000);
  expect(apply).toHaveBeenCalledOnce();
  expect(offline).toHaveBeenLastCalledWith(false);
  Object.assign(document, { hidden: true });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(Stream.all[0].close).toHaveBeenCalledOnce();
  Stream.all[0].send('other:3');
  await tick(10000);
  expect(apply).toHaveBeenCalledOnce();
  Object.assign(document, { hidden: false });
  document.dispatchEvent(new Event('visibilitychange'));
  Stream.all[1].send('ready');
  await tick();
  expect(apply).toHaveBeenCalledTimes(2);
  watch.stop();
});
