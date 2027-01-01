"use client";

import { useEffect, useState } from "react";
import { Roseta } from "@/components/layout/roseta";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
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
import { MessageSquare, CheckCircle } from "lucide-react";

type Status = "checking" | "ready" | "invalid" | "done";

export default function ResetPasswordPage() {
  const router = useRouter();
  const supabase = createClient();
  const [status, setStatus] = useState<Status>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setStatus(data.session ? "ready" : "invalid");
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (password !== confirm) {
      setError("As senhas não conferem.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (error) {
      setError(authErrorMessage(error));
      return;
    }

    setStatus("done");
    setTimeout(() => {
      router.replace("/painel");
      router.refresh();
    }, 1500);
  };

  const shell = (children: React.ReactNode) => (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-stage px-4 py-10">
      <Roseta className="top-1/2 left-1/2 size-[min(140vw,900px)] -translate-x-1/2 -translate-y-1/2" />
      <Card className="w-full max-w-md rounded-3xl bg-card py-8 sm:px-3">
        <CardHeader className="justify-items-center text-center">
          <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-[18px] bg-primary text-primary-foreground">
            {status === "done" ? (
              <CheckCircle className="h-6 w-6" />
            ) : (
              <MessageSquare className="h-6 w-6" />
            )}
          </div>
          {children}
        </CardHeader>
      </Card>
    </div>
  );

  if (status === "checking") {
    return shell(
      <CardDescription className="text-muted-foreground">
        Validando seu link...
      </CardDescription>
    );
  }

  if (status === "invalid") {
    return shell(
      <>
        <CardTitle className="text-xl text-foreground">
          Link inválido ou expirado
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Solicite um novo link de redefinição de senha.
        </CardDescription>
        <CardContent className="w-full pt-4">
          <Link href="/recuperar-senha">
            <Button className="w-full bg-primary text-primary-foreground hover:bg-primary/90">
              Solicitar novo link
            </Button>
          </Link>
        </CardContent>
      </>
    );
  }

  if (status === "done") {
    return shell(
      <>
        <CardTitle className="text-xl text-foreground">Senha atualizada</CardTitle>
        <CardDescription className="text-muted-foreground">
          Redirecionando para o painel...
        </CardDescription>
      </>
    );
  }

  return shell(
    <>
      <CardTitle className="text-xl text-foreground">Nova senha</CardTitle>
      <CardDescription className="text-muted-foreground">
        Defina a nova senha da sua conta
      </CardDescription>
      <CardContent className="w-full pt-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {error && (
            <div className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="password" className="text-muted-foreground">
              Nova senha
            </Label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              className="text-foreground"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="confirm" className="text-muted-foreground">
              Confirmar nova senha
            </Label>
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              className="text-foreground"
            />
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="mt-2 h-12 w-full rounded-[16px] bg-primary text-base text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {loading ? "Salvando..." : "Salvar nova senha"}
          </Button>
        </form>
      </CardContent>
    </>
  );
}
