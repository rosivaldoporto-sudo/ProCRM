'use client';

import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Campo do código de 6 dígitos do aplicativo autenticador. */
export function OtpInput({
  value,
  onChange,
  disabled,
  autoFocus,
}: {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const t = useTranslations('TwoFactor');
  return (
    <div className="space-y-2">
      <Label htmlFor="otp-code" className="text-foreground">
        {t('code')}
      </Label>
      <Input
        id="otp-code"
        // Aplicativos costumam mostrar "123 456"; aceita o código colado assim.
        value={value}
        onChange={(event) =>
          onChange(event.target.value.replace(/\D/g, '').slice(0, 6))
        }
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        disabled={disabled}
        required
        className="text-foreground text-center text-lg tracking-[0.4em]"
      />
    </div>
  );
}
