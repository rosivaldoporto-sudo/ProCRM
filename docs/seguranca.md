# Segurança do acesso

O que protege o login do ProCRM, o que ainda precisa ser ligado e em que ordem.

## O que já funciona com o código publicado

- **Senha de 8 caracteres** no cadastro, na redefinição e na troca.
- **Verificação em duas etapas (MFA)** em Configurações → Login e segurança.
  Quem ativa só usa o sistema depois do código. A regra vale também no banco
  (migration `072`), então a senha sozinha não dá acesso nem pela API do
  Supabase.
- **Visitante sem login não acessa nenhuma tabela** (migration `072`). Antes, só
  o RLS impedia.
- **Limite de tentativas por IP** não aceita mais um IP informado pelo visitante
  no cabeçalho `CF-Connecting-IP`.

## O que ligar depois de publicar, nesta ordem

O código novo precisa estar no ar antes dos passos 2 e 3. Com o código antigo, o
CAPTCHA ativado no Supabase recusa todos os logins.

### 1. Envio de e-mail próprio (SMTP)

Supabase → Authentication → Emails → SMTP Settings. Sem SMTP próprio, o Supabase
só envia e-mail para membros da organização: cliente nenhum receberia a
confirmação nem a recuperação de senha.

Confira também, em Authentication → URL Configuration, se
`https://SEU-DOMINIO/auth/callback` está nas Redirect URLs (com `**` no final,
para aceitar o parâmetro `next`).

### 2. Confirmação de e-mail

Supabase → Authentication → Providers → Email → **Confirm email**. Faça um
cadastro de teste com um e-mail de fora da equipe logo depois de ligar.

### 3. CAPTCHA

1. No Cloudflare, crie um widget Turnstile para o domínio do sistema.
2. Na hospedagem, defina `NEXT_PUBLIC_TURNSTILE_SITE_KEY` com a chave pública e
   publique de novo (o valor entra na compilação).
3. Abra `/entrar` e confirme que o CAPTCHA aparece.
4. Só então ative em Supabase → Authentication → Attack Protection, com a chave
   secreta.

Para desfazer, desligue primeiro no Supabase e depois remova a variável.

### 4. MFA obrigatório para proprietários e administradores

Defina `REQUIRE_ADMIN_MFA=true` na hospedagem e reinicie. No próximo acesso, cada
um cadastra um aplicativo autenticador. Avise a equipe antes.

Essa exigência é só nas telas. Quem cadastra passa a ter a proteção completa, no
banco também.

### 5. Ajustes no painel do Supabase

- Authentication → Providers → Email: senha mínima **8** e **Require current
  password when updating**.
- Authentication → Emails: avisos de senha alterada, e-mail alterado e MFA
  adicionado ou removido.
- No plano Pro: **Prevent use of leaked passwords**.

## Alguém perdeu o aparelho do autenticador

Confirme a identidade da pessoa por outro canal antes. É assim que um golpista
tentaria entrar.

Supabase → Authentication → Users → usuário → remover os fatores de MFA. Ou, no
SQL Editor:

```sql
DELETE FROM auth.mfa_factors
WHERE user_id = (SELECT id FROM auth.users WHERE email = 'pessoa@exemplo.com');
```

A pessoa volta a entrar só com a senha e pode cadastrar outro aparelho.

## Ao criar tabelas novas

Tabelas novas em `public` nascem sem acesso para `anon`. Na migration, além do RLS
e das policies da tabela, inclua:

```sql
CREATE POLICY mfa_required ON public.minha_tabela
  AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT private.mfa_satisfied()))
  WITH CHECK ((SELECT private.mfa_satisfied()));
```

Sem ela, a tabela fica legível para quem tem só a senha de uma conta com MFA.

## Por que o login não repassa o IP do usuário ao Supabase

O Supabase permite isso (`Sb-Forwarded-For`), mas só com a chave secreta, e ele
dispensa o CAPTCHA em chamadas feitas com ela. O CAPTCHA protege mais. O limite por
IP e por conta já é feito pelo próprio ProCRM em `/api/auth/login`.
