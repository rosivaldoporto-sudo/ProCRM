'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2, ShieldCheck } from 'lucide-react';

import { Roseta } from '@/components/layout/roseta';
import { createClient } from '@/lib/supabase/client';
import { authErrorMessage } from '@/lib/auth/auth-error-message';
import { safeInternalPath } from '@/lib/auth/mfa';
import { OtpInput } from '@/components/auth/otp-input';
import { TotpEnroll } from '@/components/auth/totp-enroll';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

// O proxy manda para cá quem entrou só com a senha e ainda precisa digitar o
// código do autenticador, ou cadastrar um, no caso de administradores quando
// a verificação é obrigatória (REQUIRE_ADMIN_MFA).
export default function VerificationPage() {
  return (
    <Suspense fallback={null}>
      <VerificationPageInner />
    </Suspense>
  );
}

function VerificationPageInner() {
  const t = useTranslations('TwoFactor');
  const destination = safeInternalPath(useSearchParams().get('next'));
  // null = carregando; vazio = ainda não tem autenticador.
  const [factorIds, setFactorIds] = useState<string[] | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void createClient()
      .auth.mfa.listFactors()
      .then(({ data, error: listError }) => {
        if (!active) return;
        if (listError) setError(authErrorMessage(listError));
        else setFactorIds(data.totp.map((factor) => factor.id));
      });
    return () => {
      active = false;
    };
  }, []);

  // Navegação completa, como no login: o proxy precisa receber os cookies da
  // sessão que acabou de ser promovida.
  const proceed = () => {
    window.location.href = destination;
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!factorIds) return;
    setBusy(true);
    setError(null);
    const { mfa } = createClient().auth;
    let failure: { code?: string; status?: number } | null = null;
    // Quem tem mais de um aparelho pode usar o código de qualquer um deles.
    for (const factorId of factorIds) {
      const { error: verifyError } = await mfa.challengeAndVerify({
        factorId,
        code,
      });
      if (!verifyError) return proceed();
      failure = verifyError;
      if (verifyError.code !== 'mfa_verification_failed') break;
    }
    setError(authErrorMessage(failure));
    setCode('');
    setBusy(false);
  };

  const signOut = async () => {
    setBusy(true);
    await createClient().auth.signOut({ scope: 'local' });
    window.location.href = '/entrar';
  };

  const needsSetup = factorIds?.length === 0;

  return (
    <div className="bg-stage relative isolate flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <Roseta className="top-1/2 left-1/2 size-[min(140vw,900px)] -translate-x-1/2 -translate-y-1/2" />
      <Card className="bg-card w-full max-w-md rounded-3xl py-8 sm:px-3">
        <CardHeader className="justify-items-center text-center">
          <div className="bg-primary text-primary-foreground mb-2 flex h-14 w-14 items-center justify-center rounded-[18px]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <CardTitle className="text-foreground text-xl">
            {needsSetup ? t('setupTitle') : t('challengeTitle')}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {needsSetup ? t('setupDesc') : t('challengeDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {needsSetup ? (
            <TotpEnroll onEnrolled={proceed} />
          ) : (
            <form onSubmit={verify} className="space-y-4">
              <OtpInput
                value={code}
                onChange={setCode}
                disabled={busy || !factorIds}
                autoFocus
              />
              {error && (
                <p role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              )}
              <Button
                type="submit"
                disabled={busy || !factorIds || code.length !== 6}
                className="h-12 w-full rounded-[16px] text-base"
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                {busy ? t('verifying') : t('confirm')}
              </Button>
              <p className="text-muted-foreground text-center text-sm">
                {t('lostDevice')}
              </p>
            </form>
          )}
          <button
            type="button"
            onClick={signOut}
            disabled={busy}
            className="text-muted-foreground hover:text-foreground block w-full text-center text-sm"
          >
            {t('signOut')}
          </button>
        </CardContent>
      </Card>
    </div>
  );
}
