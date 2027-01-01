import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeInternalPath } from '@/lib/auth/mfa'

// Destino dos links enviados por e-mail: recuperação de senha e confirmação
// de cadastro. O Supabase devolve ?code=... que é trocado por uma sessão e,
// em seguida, o usuário é levado para `next` (por padrão /painel).
//
// Origem pública do app. Atrás do proxy da Hostinger, `request.url` traz o
// endereço interno do servidor (ex.: 0.0.0.0:3000), então usamos a URL
// configurada em NEXT_PUBLIC_SITE_URL e só caímos para request.url se ela
// não existir.
function publicOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // Configuração inválida: segue para o fallback.
    }
  }
  return new URL(request.url).origin
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const origin = publicOrigin(request)
  const code = searchParams.get('code')
  const safeNext = safeInternalPath(searchParams.get('next'))

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`)
    }
  }

  if (safeNext.startsWith('/reset-password')) {
    return NextResponse.redirect(
      `${origin}/recuperar-senha?erro=link-invalido`
    )
  }

  // Confirmação de cadastro. A troca do código só funciona no navegador em
  // que a conta foi criada; quem abre o e-mail no celular chega aqui com um
  // código válido e o e-mail já confirmado, e só precisa entrar. Sem código,
  // o próprio Supabase recusou o link (vencido ou já usado).
  const login = new URL('/entrar', origin)
  login.searchParams.set('aviso', code ? 'email-confirmado' : 'link-invalido')
  const invite = safeNext.match(/^\/convite\/([\w-]+)/)?.[1]
  if (invite) login.searchParams.set('invite', invite)
  return NextResponse.redirect(login)
}
