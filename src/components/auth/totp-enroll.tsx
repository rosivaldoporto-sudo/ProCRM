'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { authErrorMessage } from '@/lib/auth/auth-error-message';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OtpInput } from './otp-input';

interface PendingFactor {
  id: string;
  qrCode: string;
  secret: string;
}

/**
 * Cadastro de um aplicativo autenticador: nome do aparelho, QR Code e código
 * de confirmação. Ao confirmar, o Supabase promove a sessão atual para aal2
 * e encerra as outras sessões do usuário que não passaram pela verificação.
 */
export function TotpEnroll({
  onEnrolled,
  onCancel,
}: {
  onEnrolled: () => void;
  onCancel?: () => void;
}) {
  const t = useTranslations('TwoFactor');
  const [deviceName, setDeviceName] = useState('');
  const [pending, setPending] = useState<PendingFactor | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { mfa } = createClient().auth;

    // Tentativas abandonadas no QR Code ficam gravadas como "unverified" e
    // ocupam o nome do aparelho; limpá-las permite recomeçar.
    const { data: existing } = await mfa.listFactors();
    for (const factor of existing?.all ?? []) {
      if (factor.status === 'unverified') {
        await mfa.unenroll({ factorId: factor.id });
      }
    }

    const { data, error: enrollError } = await mfa.enroll({
      factorType: 'totp',
      friendlyName: deviceName.trim(),
      issuer: 'ProCRM',
    });
    setBusy(false);
    if (enrollError) {
      setError(
        enrollError.code === 'mfa_factor_name_conflict'
          ? t('deviceNameTaken')
          : authErrorMessage(enrollError)
      );
      return;
    }
    setPending({
      id: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
    });
  };

  const confirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pending) return;
    setBusy(true);
    setError(null);
    const { error: verifyError } =
      await createClient().auth.mfa.challengeAndVerify({
        factorId: pending.id,
        code,
      });
    setBusy(false);
    if (verifyError) {
      setError(authErrorMessage(verifyError));
      setCode('');
      return;
    }
    onEnrolled();
  };

  const errorMessage = error && (
    <p role="alert" className="text-destructive text-sm">
      {error}
    </p>
  );
  const cancelButton = onCancel && (
    <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
      {t('cancel')}
    </Button>
  );

  if (!pending) {
    return (
      <form onSubmit={start} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="device-name" className="text-foreground">
            {t('deviceName')}
          </Label>
          <Input
            id="device-name"
            value={deviceName}
            onChange={(event) => setDeviceName(event.target.value)}
            placeholder={t('devicePlaceholder')}
            maxLength={60}
            autoComplete="off"
            disabled={busy}
            required
          />
        </div>
        {errorMessage}
        <div className="flex flex-wrap justify-end gap-2">
          {cancelButton}
          <Button type="submit" disabled={busy || !deviceName.trim()}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {t('continue')}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={confirm} className="space-y-4">
      <p className="text-muted-foreground text-sm">{t('scan')}</p>
      {/* Fundo branco fixo: no tema escuro, a câmera não lê o QR Code. */}
      <div className="mx-auto w-fit rounded-xl bg-white p-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG em data URI */}
        <img src={pending.qrCode} alt={t('qrAlt')} className="size-44" />
      </div>
      <div className="space-y-1 text-sm">
        <p className="text-muted-foreground">{t('manual')}</p>
        <code className="bg-muted text-foreground block rounded-md px-3 py-2 break-all select-all">
          {pending.secret}
        </code>
      </div>
      <OtpInput value={code} onChange={setCode} disabled={busy} />
      {errorMessage}
      <div className="flex flex-wrap justify-end gap-2">
        {cancelButton}
        <Button type="submit" disabled={busy || code.length !== 6}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {t('confirm')}
        </Button>
      </div>
    </form>
  );
}
