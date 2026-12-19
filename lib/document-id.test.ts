import { expect, it, vi } from 'vitest';
import { documentId } from './document-id';

it('creates unique v4 document IDs on local HTTP without randomUUID', () => {
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
  try {
    const id = documentId();
    expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(documentId()).not.toBe(id);
  } finally {
    vi.unstubAllGlobals();
  }
});
