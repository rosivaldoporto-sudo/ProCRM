import { createClient, type AuthError } from '@supabase/supabase-js';

/**
 * Confere a senha de um usuário sem mexer na sessão aberta no navegador.
 *
 * O Supabase não tem uma chamada só para conferir senha: é preciso entrar.
 * Entrar pelo cliente principal trocaria a sessão atual por uma sem a
 * verificação em duas etapas, e a troca de senha seguinte seria recusada.
 * Este cliente descartável não grava nada e encerra a sessão que criou.
 */
export async function verifyPassword(
  email: string,
  password: string,
  options: { captchaToken?: string } = {}
): Promise<AuthError | null> {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'password-check',
      },
    }
  );
  const { error } = await client.auth.signInWithPassword({
    email,
    password,
    options,
  });
  if (!error) await client.auth.signOut({ scope: 'local' });
  return error;
}
