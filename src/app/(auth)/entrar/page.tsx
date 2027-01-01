"use client";

import { Suspense, useState } from "react";
import { Roseta } from "@/components/layout/roseta";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCaptcha } from "@/components/auth/captcha";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MessageSquare, UsersRound } from "lucide-react";

// `useSearchParams` opts the component out of static prerendering
// unless it sits under a Suspense boundary. We split the form into
// a child component so the outer page can prerender the chrome
// (background, card frame) while the form hydrates with the query
// string on the client.
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const searchParams = useSearchParams();
  // Forwarded from `/convite/<token>` when the visitor already has an
  // account. After a successful sign-in we send them to the join
  // page to accept rather than to /dashboard.
  const inviteToken = searchParams.get("invite");
  const t = useTranslations("LoginPage");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const captcha = useCaptcha();
  // Set by /auth/callback after an e-mail confirmation link.
  const notice = searchParams.get("aviso");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    let response: Response;
    try {
      response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password, ...captcha.options }),
      });
    } catch {
      setError(t('unavailableError'));
      setLoading(false);
      return;
    }

    if (!response.ok) {
      const { error: code } = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      setError(
        response.status === 429
          ? t('rateLimitError')
          : response.status >= 500
            ? t('unavailableError')
            : code === 'captcha_failed'
              ? t('captchaError')
              : code === 'email_not_confirmed'
                ? t('emailNotConfirmed')
                : t('invalidCredentials')
      );
      // The CAPTCHA token was spent on this attempt.
      captcha.reset();
      setLoading(false);
      return;
    }

    // Full-page navigation (not router.push) so the browser issues a
    // fresh top-level request that carries the just-written Supabase
    // auth cookies to the middleware gating /dashboard. A soft
    // client-side navigation can reach the protected route before the
    // server observes the new session, so the middleware bounces it
    // back to /entrar — which looks like the page "just refreshing"
    // instead of signing in (issue #365). Mirrors the deliberate full
    // reload the invite-accept flow already uses in join/[token].
    const destination = inviteToken
      ? `/convite/${encodeURIComponent(inviteToken)}`
      : "/painel";
    window.location.href = destination;
  };

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-stage px-4 py-10">
      <Roseta className="top-1/2 left-1/2 size-[min(140vw,900px)] -translate-x-1/2 -translate-y-1/2" />
      <Card className="w-full max-w-md rounded-3xl bg-card py-8 sm:px-3">
        <CardHeader className="justify-items-center text-center">
          <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-[18px] bg-primary text-primary-foreground">
            {inviteToken ? (
              <UsersRound className="h-6 w-6" />
            ) : (
              <MessageSquare className="h-6 w-6" />
            )}
          </div>
          <CardTitle className="text-xl text-foreground">
            {inviteToken ? t('titleAccept') : t('titleWelcome')}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {inviteToken
              ? t('descAccept')
              : t('descWelcome')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} className="flex flex-col gap-4">
            {!error && notice === 'email-confirmado' && (
              <div
                role="status"
                className="rounded-lg border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-foreground"
              >
                {t('emailConfirmed')}
              </div>
            )}
            {!error && notice === 'link-invalido' && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {t('confirmationLinkInvalid')}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="email" className="text-muted-foreground">
                {t('emailLabel')}
              </Label>
              <Input
                id="email"
                type="email"
                placeholder={t('emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-muted-foreground">
                  {t('passwordLabel')}
                </Label>
                <Link
                  href="/recuperar-senha"
                  className="text-sm text-primary hover:text-primary/80"
                >
                  {t('forgotPassword')}
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                placeholder={t('passwordPlaceholder')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="text-foreground placeholder:text-muted-foreground"
              />
            </div>

            {captcha.field()}

            <Button
              type="submit"
              disabled={loading || !captcha.ready}
              className="mt-2 h-12 w-full rounded-[16px] bg-primary text-base text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {loading ? t('signingIn') : t('signIn')}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {t('noAccount')}{" "}
            <Link
              href={
                inviteToken
                  ? `/cadastro?invite=${encodeURIComponent(inviteToken)}`
                  : "/cadastro"
              }
              className="text-primary hover:text-primary/80"
            >
              {t('createAccount')}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
