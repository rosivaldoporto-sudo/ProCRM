/**
 * Tamanho mínimo de senha em todas as telas (cadastro, redefinição e troca).
 * O mesmo valor precisa estar no painel do Supabase (Authentication →
 * Providers → Email), que é quem de fato recusa a senha curta: a checagem
 * aqui só dá a resposta antes de ir ao servidor.
 */
export const MIN_PASSWORD_LENGTH = 8;
