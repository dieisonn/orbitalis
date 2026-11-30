import { NextRequest, NextResponse } from 'next/server'

// Chamado quando a API recusa o token (venceu, usuário excluído, empresa suspensa): apaga a sessão e volta ao login.
export function GET(request: NextRequest) {
  const res = NextResponse.redirect(new URL('/login', request.url))
  for (const nome of ['orbitalis_token', 'orbitalis_role', 'orbitalis_perm']) res.cookies.delete(nome)
  return res
}
