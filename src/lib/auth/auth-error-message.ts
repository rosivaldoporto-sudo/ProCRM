/**
 * Traduz os erros do Supabase Auth para o usuário. O provedor devolve texto
 * em inglês; aqui decidimos pelo `code`, que é estável, e caímos numa frase
 * genérica quando o código é desconhecido, em vez de mostrar o original.
 */
const MESSAGES: Record<string, string> = {
  captcha_failed:
    'Não foi possível confirmar que você não é um robô. Tente novamente.',
  email_address_invalid: 'Informe um endereço de e-mail válido.',
  email_address_not_authorized:
    'Não foi possível enviar o e-mail para este endereço. Fale com o suporte.',
  email_exists: 'Já existe uma conta com este e-mail.',
  insufficient_aal:
    'Confirme o código da verificação em duas etapas antes de continuar.',
  mfa_challenge_expired: 'O código expirou. Digite o código atual do aplicativo.',
  mfa_verification_failed:
    'Código incorreto. Confira o aplicativo autenticador e tente de novo.',
  over_email_send_rate_limit:
    'Muitos e-mails enviados em pouco tempo. Aguarde alguns minutos.',
  over_request_rate_limit:
    'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  same_password: 'A nova senha precisa ser diferente da atual.',
  signup_disabled: 'A criação de novas contas está desativada.',
  user_already_exists: 'Já existe uma conta com este e-mail.',
  weak_password:
    'Esta senha é fraca ou já apareceu em vazamentos. Escolha outra, mais longa.',
};

const FALLBACK = 'Não foi possível concluir agora. Tente novamente em instantes.';

export function authErrorMessage(
  error: { code?: string; status?: number } | null | undefined
): string {
  if (error?.code && Object.hasOwn(MESSAGES, error.code)) {
    return MESSAGES[error.code];
  }
  if (error?.status === 429) return MESSAGES.over_request_rate_limit;
  return FALLBACK;
}
