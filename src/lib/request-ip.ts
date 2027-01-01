import { isIP } from 'node:net';

/**
 * Resolve a client address without trusting the attacker-controlled
 * left-most X-Forwarded-For value. Hostinger/reverse proxies normally set
 * X-Real-IP; otherwise we take the right-most valid forwarded address,
 * which is the hop appended by the trusted edge. Every candidate is
 * validated with `isIP` — garbage headers fall through to 'unknown'
 * instead of poisoning rate-limit buckets and audit columns.
 *
 * CF-Connecting-IP only means something when Cloudflare sits in front and
 * overwrites it. Anywhere else the visitor can send the header and pick a
 * new "IP" per request, which would void every per-IP limit (login
 * included). So it is ignored unless TRUST_CF_CONNECTING_IP=true.
 */
export function getClientIp(request: Request): string {
  if (process.env.TRUST_CF_CONNECTING_IP === 'true') {
    const connecting = request.headers.get('cf-connecting-ip')?.trim();
    if (connecting && isIP(connecting)) return connecting;
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp && isIP(realIp)) return realIp;

  const forwarded = request.headers
    .get('x-forwarded-for')
    ?.split(',')
    .map((value) => value.trim())
    .filter((value) => isIP(value));
  return forwarded?.at(-1) ?? 'unknown';
}
