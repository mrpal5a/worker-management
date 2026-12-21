import { currentSession } from '@/lib/current-user';
import { documentAccess } from '@/lib/document-access';
import { listen, notice } from '@/lib/document-events';
import { z } from 'zod';

const scopeSchema = z.discriminatedUnion('editor', [
  z.object({ editor: z.literal('quotes') }),
  z.object({
    editor: z.literal('estimates'),
    company: z.uuid(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  }),
]);
export async function GET(request: Request) {
  const params = scopeSchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!params.success) return new Response(null, { status: 400 });
  const session = await currentSession();
  const access = session && (await documentAccess(session.userId));
  if (!session || !access) return new Response(null, { status: 403 });
  const scope = { ...params.data, user: access.userId, shared: access.shared };
  const encoder = new TextEncoder();
  let close = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let ended = false;
      const send = (text: string) => {
        if (!ended) controller.enqueue(encoder.encode(text + '\n\n'));
      };
      send('retry: 5000');
      const stop = listen((event) => {
        const token = typeof event === 'string' ? event : notice(scope, event);
        if (token) send('data: ' + token);
      });
      // Keep proxies from timing out an idle stream. No database traffic.
      const keepAlive = setInterval(() => send(': keep-alive'), 25000);
      const expiry = setTimeout(
        () => close(),
        Math.max(0, session.expiresAt - Date.now()),
      );
      close = () => {
        if (ended) return;
        ended = true;
        request.signal.removeEventListener('abort', close);
        clearInterval(keepAlive);
        clearTimeout(expiry);
        stop();
        try {
          controller.close();
        } catch {
          /* reader cancelled */
        }
      };
      if (request.signal.aborted) close();
      else request.signal.addEventListener('abort', close, { once: true });
    },
    cancel() {
      close();
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
