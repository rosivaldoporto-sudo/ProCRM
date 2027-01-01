import { describe, expect, it } from 'vitest';
import { hasVerifiedFactor, readAssuranceLevel, safeInternalPath } from './mfa';

function token(claims: object): string {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `header.${body}.signature`;
}

describe('hasVerifiedFactor', () => {
  it('ignora fatores que o usuário não terminou de ativar', () => {
    expect(hasVerifiedFactor({ factors: [{ status: 'unverified' }] })).toBe(false);
    expect(
      hasVerifiedFactor({
        factors: [{ status: 'unverified' }, { status: 'verified' }],
      })
    ).toBe(true);
  });

  it('trata usuário ausente ou sem fatores como não ativado', () => {
    expect(hasVerifiedFactor(null)).toBe(false);
    expect(hasVerifiedFactor({})).toBe(false);
  });
});

describe('readAssuranceLevel', () => {
  it('lê o nível do token', () => {
    expect(readAssuranceLevel(token({ aal: 'aal2' }))).toBe('aal2');
    expect(readAssuranceLevel(token({ aal: 'aal1' }))).toBe('aal1');
  });

  it('lê tokens com caracteres de base64url', () => {
    expect(readAssuranceLevel(token({ aal: 'aal2', n: '???>>>ção' }))).toBe('aal2');
  });

  it.each([null, undefined, '', 'sem-pontos', 'a.%%%.c', token({})])(
    'cai para aal1 com token inválido: %s',
    (value) => {
      expect(readAssuranceLevel(value)).toBe('aal1');
    }
  );
});

describe('safeInternalPath', () => {
  it('mantém caminhos internos com query', () => {
    expect(safeInternalPath('/conversas?id=1#fim')).toBe('/conversas?id=1#fim');
  });

  it.each([
    null,
    '',
    'painel',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    'javascript:alert(1)',
  ])('recusa destino externo: %s', (value) => {
    expect(safeInternalPath(value)).toBe('/painel');
  });
});
