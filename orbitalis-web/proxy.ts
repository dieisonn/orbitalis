import { NextRequest, NextResponse } from 'next/server'
import { rotaPermitida } from '@/lib/modulos'

// Rotas públicas que não precisam de token
// /o/ = orçamento público (link enviado ao cliente), /convite/ e /registro = cadastro por convite,
// /privacidade e /termos = documentos legais, abertos a qualquer visitante
const PUBLIC = ['/login', '/esqueci-senha', '/redefinir-senha', '/e/', '/o/', '/convite/', '/registro', '/privacidade', '/termos', '/api/orcamentos/publico/']

// Rotas exclusivas de admin
const ADMIN_ONLY = [
  '/dashboard', '/clientes', '/ambientes', '/equipamentos', '/ordens-servico', '/planos-manutencao',
  '/usuarios', '/checklists', '/alertas', '/orcamentos', '/contratos', '/equipe', '/financeiro',
  '/relatorios', '/funil-visitas', '/capacidade', '/servicos', '/tecnicos', '/configuracoes', '/agenda', '/auditoria',
  '/vendas', '/notas-compra', '/produtos', '/estoque', '/fornecedores', '/catalogo-servicos', '/pedidos-compra', '/transportadoras', '/locacoes',
]
const CLIENT_ONLY = ['/meus-ambientes', '/abrir-chamado', '/historico', '/meu-painel', '/meus-orcamentos']
const TECNICO_ONLY = ['/minhas-os', '/minha-agenda', '/avisos']

export function proxy(request: NextRequest) {
  const token = request.cookies.get('orbitalis_token')?.value
  const role  = request.cookies.get('orbitalis_role')?.value
  const { pathname } = request.nextUrl

  // Raiz → landing pública sem token; com token redireciona pela role
  if (pathname === '/') {
    if (!token) return NextResponse.next()
    if (role === 'cliente') return NextResponse.redirect(new URL('/meus-ambientes', request.url))
    if (role === 'tecnico') return NextResponse.redirect(new URL('/minhas-os', request.url))
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  // Rota pública sem token → OK
  if (PUBLIC.some((p) => pathname.startsWith(p))) {
    if (token && pathname === '/login') {
      if (role === 'cliente') return NextResponse.redirect(new URL('/meus-ambientes', request.url))
      if (role === 'tecnico') return NextResponse.redirect(new URL('/minhas-os', request.url))
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }
    return NextResponse.next()
  }

  // Sem token → login
  if (!token) return NextResponse.redirect(new URL('/login', request.url))

  // Assinatura vencida: todo perfil precisa conseguir chegar à tela de cobrança
  if (pathname.startsWith('/assinatura')) return NextResponse.next()

  // Cliente tentando acessar rotas de admin ou técnico → seu portal
  if (role === 'cliente' && (
    ADMIN_ONLY.some((p) => pathname.startsWith(p)) ||
    TECNICO_ONLY.some((p) => pathname.startsWith(p))
  )) {
    return NextResponse.redirect(new URL('/meus-ambientes', request.url))
  }

  // Técnico tentando acessar rotas de admin ou cliente → suas O.S.
  if (role === 'tecnico' && (
    ADMIN_ONLY.some((p) => pathname.startsWith(p)) ||
    CLIENT_ONLY.some((p) => pathname.startsWith(p))
  )) {
    return NextResponse.redirect(new URL('/minhas-os', request.url))
  }

  // Admin tentando acessar rotas de cliente ou técnico → dashboard
  if (role === 'admin' && (
    CLIENT_ONLY.some((p) => pathname.startsWith(p)) ||
    TECNICO_ONLY.some((p) => pathname.startsWith(p))
  )) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  // Equipe do escritório com acesso restrito: só os módulos liberados (a API também barra)
  if (role === 'admin') {
    const perm = request.cookies.get('orbitalis_perm')?.value
    if (perm && perm !== '*') {
      const acesso = perm === '-' ? [] : perm.split(',')
      if (!rotaPermitida(pathname, acesso)) return NextResponse.redirect(new URL('/dashboard?sem-acesso=1', request.url))
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|manifest\\.json|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|woff2?|ttf|otf|mp4|pdf|css|js)$).*)',
  ],
}
