import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Destino do link enviado no e-mail de recuperação de senha
// (supabase.auth.resetPasswordForEmail → redirectTo). O Supabase devolve
// ?code=... que é trocado por uma sessão e, em seguida, o usuário é levado
// para `next` (por padrão /reset-password).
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
  const next = searchParams.get('next') ?? '/painel'
  // Aceita apenas caminhos internos, evitando redirecionamento aberto.
  const safeNext =
    next.startsWith('/') && !next.startsWith('//') ? next : '/painel'

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`)
    }
  }

  return NextResponse.redirect(
    `${origin}/recuperar-senha?erro=link-invalido`
  )
}
