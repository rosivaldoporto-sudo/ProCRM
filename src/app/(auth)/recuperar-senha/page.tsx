"use client";

import { useState } from "react";
import { Roseta } from "@/components/layout/roseta";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useCaptcha } from "@/components/auth/captcha";
import { authErrorMessage } from "@/lib/auth/auth-error-message";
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
import { MessageSquare, CheckCircle, ArrowLeft } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const captcha = useCaptcha();
  const supabase = createClient();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      ...captcha.options,
    });

    if (error) {
      setError(authErrorMessage(error));
      captcha.reset();
      setLoading(false);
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
              <CheckCircle className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl text-foreground">
              Verifique seu e-mail
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              Enviamos um link de redefinição de senha para{" "}
              <span className="text-foreground">{email}</span>. Confira sua caixa de
              entrada.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/entrar">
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
            <MessageSquare className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl text-foreground">Redefinir senha</CardTitle>
          <CardDescription className="text-muted-foreground">
            Informe seu e-mail e enviaremos um link de redefinição
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleReset} className="flex flex-col gap-4">
            {error && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            )}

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

            {captcha.field()}

            <Button
              type="submit"
              disabled={loading || !captcha.ready}
              className="mt-2 h-12 w-full rounded-[16px] bg-primary text-base text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {loading ? "Enviando..." : "Enviar link de redefinição"}
            </Button>
          </form>

          <Link
            href="/entrar"
            className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para o login
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
