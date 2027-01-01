import { describe, expect, it } from 'vitest';
import { authErrorMessage } from './auth-error-message';

describe('authErrorMessage', () => {
  it('traduz pelo código', () => {
    expect(authErrorMessage({ code: 'weak_password' })).toContain('fraca');
  });

  it('reconhece limite de tentativas mesmo sem código', () => {
    expect(authErrorMessage({ status: 429 })).toContain('Muitas tentativas');
  });

  it('não repassa texto do provedor em erros desconhecidos', () => {
    const error = { code: 'toString', message: 'Internal detail', status: 500 };
    expect(authErrorMessage(error)).toBe(authErrorMessage(null));
  });
});
