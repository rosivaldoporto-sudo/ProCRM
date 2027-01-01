'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * CAPTCHA (Cloudflare Turnstile) das telas de acesso.
 *
 * Quem valida o token é o Supabase, com a chave secreta cadastrada no painel
 * (Authentication → Attack Protection). Aqui só obtemos o token e o enviamos
 * junto com o login, o cadastro ou a recuperação de senha.
 *
 * Sem NEXT_PUBLIC_TURNSTILE_SITE_KEY o campo não aparece e nada muda. A ordem
 * para ligar é: publicar com a chave pública e só depois ativar no painel do
 * Supabase. Ao contrário, todo login passa a ser recusado.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
const SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      language: string;
      size: 'flexible';
      appearance: 'always' | 'interaction-only';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    }
  ): string | undefined;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    // Criado por um script já confiável, este herda a permissão do CSP via
    // 'strict-dynamic'; só o iframe do desafio precisa de frame-src (proxy.ts).
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.turnstile
        ? resolve(window.turnstile)
        : reject(new Error('Turnstile indisponível'));
    script.onerror = () => reject(new Error('Falha ao carregar o Turnstile'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    // Permite tentar de novo depois de uma falha de rede.
    scriptPromise = null;
    throw error;
  });
  return scriptPromise;
}

interface CaptchaFieldProps {
  onToken: (token: string | null) => void;
  /** `interaction-only` esconde o campo enquanto não houver desafio. */
  appearance?: 'always' | 'interaction-only';
}

function CaptchaWidget({ onToken, appearance = 'always' }: CaptchaFieldProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let widgetId: string | undefined;

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;
        widgetId = turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          language: 'pt-br',
          size: 'flexible',
          appearance,
          callback: (token) => {
            setFailed(false);
            onToken(token);
          },
          'expired-callback': () => onToken(null),
          'error-callback': () => {
            onToken(null);
            setFailed(true);
          },
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [onToken, appearance]);

  return (
    <div>
      <div ref={containerRef} />
      {failed && (
        <p role="alert" className="text-destructive text-sm">
          A verificação de segurança não carregou. Desative bloqueadores de
          anúncio e recarregue a página.
        </p>
      )}
    </div>
  );
}

/**
 * Cada token vale para uma única tentativa: chame `reset()` depois de toda
 * resposta com erro para gerar outro.
 */
export function useCaptcha() {
  const [token, setToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const reset = useCallback(() => {
    setToken(null);
    setAttempt((value) => value + 1);
  }, []);

  return {
    /** Falso enquanto o CAPTCHA está ligado e ainda não há token. */
    ready: !SITE_KEY || token !== null,
    /** Pronto para espalhar em `options` do Supabase Auth. */
    options: token ? { captchaToken: token } : {},
    reset,
    field: (appearance?: CaptchaFieldProps['appearance']) =>
      SITE_KEY ? (
        <CaptchaWidget
          key={attempt}
          onToken={setToken}
          appearance={appearance}
        />
      ) : null,
  };
}
