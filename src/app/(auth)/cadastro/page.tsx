"use client";

import { Suspense, useState } from "react";
import { Roseta } from "@/components/layout/roseta";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useCaptcha } from "@/components/auth/captcha";
import { authErrorMessage } from "@/lib/auth/auth-error-message";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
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
import { MessageSquare, MailCheck, UsersRound } from "lucide-react";

// `useSearchParams` opts the component out of static prerendering
// unless wrapped in Suspense — same pattern as /login.
export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupPageInner />
    </Suspense>
  );
}

function SignupPageInner() {
  const searchParams = useSearchParams();
  // When the user lands here from `/convite/<token>` we carry the
  // invite token in the query so it survives the signup → email
  // verification → redirect round-trip. `emailRedirectTo` below
  // leads back to `/convite/<token>` so the user lands on the redeem
  // step after verifying instead of being dropped on /painel.
  const inviteToken = searchParams.get("invite");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const captcha = useCaptcha();
  const supabase = createClient();

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("As senhas não coincidem");
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`A senha deve ter no mínimo ${MIN_PASSWORD_LENGTH} caracteres`);
      return;
    }

    setLoading(true);

    const destination = inviteToken
      ? `/convite/${encodeURIComponent(inviteToken)}`
      : "/painel";

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
        // The confirmation link carries a one-time code that only
        // /auth/callback exchanges for a session; it then forwards the
        // user to `next` (the join page when there's an invite).
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination)}`,
        ...captcha.options,
      },
    });

    if (error) {
      setError(authErrorMessage(error));
      captcha.reset();
      setLoading(false);
      return;
    }

    // Supabase only returns a session here while "Confirm email" is off.
    // Full-page navigation for the same reason as /entrar: the proxy has
    // to see the cookies that were just written.
    if (data.session) {
      window.location.href = destination;
      return;
    }

    setSuccess(true);
    setLoading(false);
  };

  if (success) {
    return (
      <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-stage px-4 py-10">
        <Roseta className="top-1/2 left-1/2 size-[min(140vw,900px)] -translate-x-1/2 -translate-y-1/2" />
        <Card className="w-full max-w-md rounded-3xl bg-card py-8 sm:px-3">
          <CardHeader className="justify-items-center text-center">
            <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-[18px] bg-primary text-primary-foreground">
              <MailCheck className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl text-foreground">
              Confirme seu e-mail
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              Enviamos um link de confirmação para{" "}
              <span className="text-foreground">{email}</span>. Abra o link para
              ativar sua conta. Se não encontrar, confira a caixa de spam.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href={"/entrar"}>
              <Button
                variant="outline"
                className="w-full border-border text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Voltar para o login
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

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
            {inviteToken ? "Criar conta & entrar" : "Criar conta"}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {inviteToken
              ? "Verifique seu e-mail, depois aceite o convite para entrar no time."
              : "Comece com o modelo CRM para WhatsApp"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSignup} className="flex flex-col gap-4">
            {error && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="fullName" className="text-muted-foreground">
                Nome completo
              </Label>
              <Input
                id="fullName"
                type="text"
                placeholder="João da Silva"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="email" className="text-muted-foreground">
                E-mail
              </Label>
              <Input
                id="email"
                type="email"
               placeholder="voce@exemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="password" className="text-muted-foreground">
                Senha
              </Label>
              <Input
                id="password"
                type="password"
                placeholder={`No mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="confirmPassword" className="text-muted-foreground">
                Confirmar senha
              </Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="Repita sua senha"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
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
              {loading ? "Criando conta..." : "Criar conta"}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Já tem uma conta?{" "}
            <Link
              href={
                inviteToken
                  ? `/entrar?invite=${encodeURIComponent(inviteToken)}`
                  : "/entrar"
              }
              className="text-primary hover:text-primary/80"
            >
              Entrar
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}