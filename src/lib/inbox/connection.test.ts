import { afterEach, describe, expect, it, vi } from 'vitest';
import { noNumberConnected, readChannelState } from './connection';

afterEach(() => vi.unstubAllGlobals());

describe('noNumberConnected', () => {
  it('avisa só quando os dois canais estão desligados', () => {
    expect(noNumberConnected(false, false)).toBe(true);
    expect(noNumberConnected(true, false)).toBe(false);
    expect(noNumberConnected(false, true)).toBe(false);
    expect(noNumberConnected(true, true)).toBe(false);
  });
  it('não avisa enquanto algum canal é desconhecido', () => {
    expect(noNumberConnected(null, false)).toBe(false);
    expect(noNumberConnected(false, null)).toBe(false);
  });
});

describe('readChannelState', () => {
  const answer = (body: unknown, status = 200) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(body), { status }))
    );
  it('devolve o que a rota respondeu', async () => {
    answer({ connected: true });
    expect(await readChannelState('/x')).toBe(true);
    answer({ connected: false });
    expect(await readChannelState('/x')).toBe(false);
  });
  it('trata erro do servidor e queda de rede como desconhecido', async () => {
    answer({ connected: false }, 502);
    expect(await readChannelState('/x')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('x'))));
    expect(await readChannelState('/x')).toBeNull();
  });
});
