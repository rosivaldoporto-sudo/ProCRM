import { beforeEach, describe, expect, it, vi } from 'vitest';

const exchangeCodeForSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession } }),
}));

import { GET } from './route';

async function visit(query: string): Promise<string> {
  const res = await GET(new Request(`https://app.test/auth/callback${query}`));
  return res.headers.get('location')!.replace('https://app.test', '');
}

describe('GET /auth/callback', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    exchangeCodeForSession.mockResolvedValue({ error: null });
  });

  it('segue para o destino depois de trocar o código', async () => {
    expect(await visit('?code=abc&next=/convite/tok-1_A')).toBe(
      '/convite/tok-1_A'
    );
  });

  it('não redireciona para fora do site', async () => {
    expect(await visit('?code=abc&next=//evil.example')).toBe('/painel');
    expect(await visit('?code=abc&next=/%5Cevil.example')).toBe('/painel');
  });

  it('leva ao login quando o e-mail foi confirmado em outro navegador', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: new Error('verifier') });
    expect(await visit('?code=abc&next=/convite/tok-1_A')).toBe(
      '/entrar?aviso=email-confirmado&invite=tok-1_A'
    );
  });

  it('avisa quando o link de confirmação venceu', async () => {
    expect(await visit('?error_code=otp_expired&next=/painel')).toBe(
      '/entrar?aviso=link-invalido'
    );
  });

  it('mantém o retorno da recuperação de senha', async () => {
    expect(await visit('?error_code=otp_expired&next=/reset-password')).toBe(
      '/recuperar-senha?erro=link-invalido'
    );
  });
});
