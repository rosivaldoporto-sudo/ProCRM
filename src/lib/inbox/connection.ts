/** `null` = não deu para saber (rede, servidor fora). */
export type ChannelState = boolean | null;

/** Lê `{ connected }` de uma rota de status; falha vira `null`, não `false`. */
export async function readChannelState(url: string): Promise<ChannelState> {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body?.connected === 'boolean' ? body.connected : null;
  } catch {
    return null;
  }
}

/**
 * O aviso só vale quando temos certeza de que nenhum número está ligado,
 * seja pela API oficial ou por QR Code. Um canal basta para trabalhar.
 */
export function noNumberConnected(api: ChannelState, qr: ChannelState) {
  return api === false && qr === false;
}
