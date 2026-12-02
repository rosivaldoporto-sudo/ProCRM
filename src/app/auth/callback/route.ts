import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Destino do link enviado no e-mail de recuperação de senha
// (supabase.auth.resetPasswordForEmail → redirectTo). O Supabase devolve
// ?code=... que é trocado por uma sessão e, em seguida, o usuário é levado
// para `next` (por padrão /reset-password).
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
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
