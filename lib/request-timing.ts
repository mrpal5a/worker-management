// Time to response headers includes the network. Never log query parameters,
// credentials, payloads or the full URL, even on an error.
export function timedFetch(
  thresholdMs: number,
  send: typeof fetch,
): typeof fetch {
  return async (input, init) => {
    const start = performance.now();
    let response: Response | undefined;
    try {
      response = await send(input, init);
      return response;
    } finally {
      const ms = Math.round(performance.now() - start);
      if (ms >= thresholdMs || !response?.ok) {
        const url = new URL(
          input instanceof Request ? input.url : input.toString(),
        );
        const resource =
          url.pathname.match(/^\/rest\/v1\/((?:rpc\/)?[a-z_]+)$/)?.[1] ??
          'other';
        console.warn('Supabase request', {
          resource,
          ms,
          status: response?.status ?? 0,
          bytes: response?.headers.get('content-length') ?? undefined,
        });
      }
    }
  };
}
