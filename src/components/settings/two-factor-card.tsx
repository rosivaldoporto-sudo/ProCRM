'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Loader2, ShieldCheck, Smartphone } from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { authErrorMessage } from '@/lib/auth/auth-error-message';
import { TotpEnroll } from '@/components/auth/totp-enroll';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

interface Device {
  id: string;
  name: string;
  createdAt: string;
}

async function fetchDevices(): Promise<Device[] | null> {
  const { data, error } = await createClient().auth.mfa.listFactors();
  if (error) return null;
  // `totp` traz só os fatores verificados.
  return data.totp.map((factor) => ({
    id: factor.id,
    name: factor.friendly_name ?? '—',
    createdAt: factor.created_at,
  }));
}

export function TwoFactorCard() {
  const t = useTranslations('TwoFactor');
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [removing, setRemoving] = useState<Device | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((result: Device[] | null) => {
    setDevices(result);
    setFailed(result === null);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchDevices().then((result) => {
      if (active) apply(result);
    });
    return () => {
      active = false;
    };
  }, [apply]);

  const onEnrolled = async () => {
    // O banco já recusa o token antigo, mas a conexão em tempo real só troca
    // de token quando a sessão é renovada. Sem isto, o inbox ficaria sem
    // receber mensagens novas até a próxima renovação automática.
    await createClient().auth.refreshSession();
    setEnrolling(false);
    toast.success(t('enabled'));
    apply(await fetchDevices());
  };

  const onRemove = async () => {
    if (!removing) return;
    setBusy(true);
    const { auth } = createClient();
    const { error } = await auth.mfa.unenroll({ factorId: removing.id });
    if (error) {
      toast.error(authErrorMessage(error));
    } else {
      // O token atual ainda diz aal2; renova para refletir a remoção.
      await auth.refreshSession();
      toast.success(t('removed'));
      apply(await fetchDevices());
    }
    setBusy(false);
    setRemoving(null);
  };

  const active = Boolean(devices?.length);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-foreground flex items-center gap-2">
          <ShieldCheck className="text-primary size-4" />
          {t('title')}
          {devices && (
            <Badge variant={active ? 'default' : 'outline'}>
              {active ? t('statusOn') : t('statusOff')}
            </Badge>
          )}
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          {t('description')}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {failed ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="alert" className="text-destructive text-sm">
              {t('loadFailed')}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={async () => apply(await fetchDevices())}
            >
              {t('retry')}
            </Button>
          </div>
        ) : !devices ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" />
            {t('loading')}
          </p>
        ) : (
          <>
            {active && (
              <ul className="divide-border border-border divide-y rounded-lg border">
                {devices.map((device) => (
                  <li key={device.id} className="flex items-center gap-3 p-3">
                    <Smartphone className="text-muted-foreground size-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-foreground truncate text-sm">
                        {device.name}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {t('addedOn', {
                          date: new Date(device.createdAt).toLocaleDateString(
                            'pt-BR'
                          ),
                        })}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setRemoving(device)}
                    >
                      {t('remove')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {enrolling ? (
              <TotpEnroll
                onEnrolled={onEnrolled}
                onCancel={() => setEnrolling(false)}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-muted-foreground max-w-sm text-sm">
                  {devices.length === 1 ? t('singleDeviceHint') : null}
                </p>
                <Button
                  type="button"
                  variant={active ? 'outline' : 'default'}
                  onClick={() => setEnrolling(true)}
                >
                  {active ? t('addDevice') : t('enable')}
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t('removeTitle')}
        description={
          devices?.length === 1 ? t('removeLastDesc') : t('removeDesc')
        }
        confirmLabel={t('remove')}
        cancelLabel={t('cancel')}
        destructive
        loading={busy}
        onConfirm={onRemove}
      />
    </Card>
  );
}
