// ============================================================
// Verificação em duas etapas (MFA) — regras puras, sem I/O.
//
// O Supabase marca cada sessão com um nível de garantia (AAL):
//   aal1 = entrou só com a senha
//   aal2 = também confirmou o código do aplicativo autenticador
//
// Quem ativou a verificação só pode usar o sistema em aal2. Isso vale em
// dois lugares: no proxy (telas e APIs) e no banco, pela policy
// `mfa_required` da migration 072. O banco é a barreira que conta — com a
// senha em mãos, dá para chamar a API do Supabase sem passar pelo app.
// ============================================================

export type AssuranceLevel = 'aal1' | 'aal2';

interface FactorHolder {
  factors?: Array<{ status: string }> | null;
}

export function hasVerifiedFactor(user: FactorHolder | null): boolean {
  return Boolean(user?.factors?.some((factor) => factor.status === 'verified'));
}

/**
 * Lê o nível de garantia do access token, sem conferir a assinatura. Só use
 * com um token que o Supabase acabou de validar (após `getUser()`). Token
 * ausente ou malformado conta como aal1, o nível mais baixo.
 */
export function readAssuranceLevel(
  accessToken: string | null | undefined
): AssuranceLevel {
  const payload = accessToken?.split('.')[1];
  if (!payload) return 'aal1';
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(base64)) as { aal?: unknown };
    return claims.aal === 'aal2' ? 'aal2' : 'aal1';
  } catch {
    return 'aal1';
  }
}

/**
 * Aceita só caminhos deste site como destino de redirecionamento. Comparar
 * prefixos não basta: navegadores tratam `/\evil.com` e `/<tab>/evil.com`
 * como `//evil.com`, então quem decide é o próprio parser de URL.
 */
export function safeInternalPath(
  value: string | null | undefined,
  fallback = '/painel'
): string {
  if (!value?.startsWith('/')) return fallback;
  const base = 'http://interno.invalid';
  try {
    const url = new URL(value, base);
    if (url.origin !== base) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
