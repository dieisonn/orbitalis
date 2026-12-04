'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

/** Duração da sessão (cookies): 30 dias. Precisa acompanhar o JWT da API (SESSAO_DURACAO). */
const SESSAO_SEGUNDOS = 60 * 60 * 24 * 30

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'

// Módulos liberados para o usuário do escritório: '*' = acesso total (a API é quem de fato barra)
type CookieStore = Awaited<ReturnType<typeof cookies>>
function gravarAcesso(store: CookieStore, permissoes: string[] | null | undefined) {
  store.set('orbitalis_perm', Array.isArray(permissoes) ? permissoes.join(',') || '-' : '*', {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSAO_SEGUNDOS,
    path: '/',
  })
}

type RespostaSessao = { access_token: string; role: string; permissoes?: string[] | null; senhaProvisoria?: boolean }

/** Grava os cookies da sessão e leva a pessoa à tela certa (não retorna: redireciona). */
async function abrirSessao({ access_token, role, permissoes, senhaProvisoria }: RespostaSessao): Promise<never> {
  const store = await cookies()

  store.set('orbitalis_token', access_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSAO_SEGUNDOS, // mesmo TTL do JWT (sem logout por tempo parado)
    path: '/',
  })

  store.set('orbitalis_role', role, {
    httpOnly: false, // lido no client para mostrar/ocultar elementos
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSAO_SEGUNDOS,
    path: '/',
  })
  gravarAcesso(store, permissoes)

  // Senha redefinida por um administrador: a pessoa precisa criar a própria antes de usar o sistema
  if (senhaProvisoria === true) redirect('/trocar-senha?obrigatoria=1')

  // Redireciona pela role diretamente no Server Action
  redirect(
    role === 'cliente' ? '/meu-painel' :
    role === 'tecnico' ? '/minhas-os' :
    '/dashboard',
  )
}

// Em produção o Next esconde o texto de erros lançados por server actions; por isso as falhas voltam como valor.
export async function login(
  email: string,
  password: string,
  empresaId?: string,
): Promise<{ error: string; empresas?: { id: string; nome: string }[] } | { requer2fa: true; desafio: string } | undefined> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, senha: password, ...(empresaId ? { empresaId } : {}) }),
    cache: 'no-store',
  })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const msg = Array.isArray(body.message) ? body.message[0] : (body.message ?? 'Credenciais inválidas')
    if (Array.isArray(body.empresas) && body.empresas.length > 0) return { error: msg, empresas: body.empresas }
    return { error: msg }
  }

  const corpo = await res.json()
  // Verificação em duas etapas: a senha sozinha não abre a sessão
  if (corpo.requer2fa === true && typeof corpo.desafio === 'string') return { requer2fa: true, desafio: corpo.desafio }
  return abrirSessao(corpo)
}

/** Segunda etapa do login: código do aplicativo autenticador (ou de recuperação). */
export async function login2fa(desafio: string, codigo: string): Promise<{ error: string; expirou?: boolean } | undefined> {
  const res = await fetch(`${BASE}/auth/login/2fa`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ desafio, codigo }),
    cache: 'no-store',
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const msg = Array.isArray(body.message) ? body.message[0] : (body.message ?? 'Código inválido')
    return { error: msg, expirou: /expirada|inválida/i.test(msg) && /Sessão/.test(msg) }
  }
  return abrirSessao(await res.json())
}

export async function registrar(
  nomeEmpresa: string,
  slug: string,
  nomeAdmin: string,
  email: string,
  password: string,
): Promise<{ error: string } | undefined> {
  const res = await fetch(`${BASE}/auth/registrar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nomeEmpresa, slug, nomeAdmin, email, senha: password }),
    cache: 'no-store',
  })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    return { error: Array.isArray(body.message) ? body.message[0] : (body.message ?? 'Erro ao criar conta') }
  }

  const { access_token, role, permissoes } = await res.json()
  const store = await cookies()

  store.set('orbitalis_token', access_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSAO_SEGUNDOS,
    path: '/',
  })

  store.set('orbitalis_role', role, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSAO_SEGUNDOS,
    path: '/',
  })
  gravarAcesso(store, permissoes)

  redirect('/dashboard')
}

function mensagemDeErro(body: { message?: string | string[] }, padrao: string) {
  return Array.isArray(body.message) ? body.message[0] : (body.message ?? padrao)
}

/** "Esqueci minha senha": a resposta é sempre a mesma, exista ou não a conta. */
export async function esqueciSenha(email: string): Promise<{ ok: true } | { error: string }> {
  try {
    const res = await fetch(`${BASE}/auth/esqueci-senha`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim() }), cache: 'no-store',
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      return { error: mensagemDeErro(body, 'Não foi possível enviar o link agora') }
    }
    return { ok: true }
  } catch {
    return { error: 'Não foi possível enviar o link agora. Tente de novo em instantes.' }
  }
}

export async function redefinirSenha(token: string, novaSenha: string): Promise<{ ok: true } | { error: string }> {
  try {
    const res = await fetch(`${BASE}/auth/redefinir-senha`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, novaSenha }), cache: 'no-store',
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      return { error: mensagemDeErro(body, 'Não foi possível redefinir a senha') }
    }
    return { ok: true }
  } catch {
    return { error: 'Não foi possível redefinir a senha agora. Tente de novo.' }
  }
}

/** Troca a senha de quem está logado (exige a senha atual). */
export async function trocarSenha(senhaAtual: string, novaSenha: string): Promise<{ ok: true } | { error: string }> {
  const token = (await cookies()).get('orbitalis_token')?.value
  if (!token) return { error: 'Sessão expirada. Entre de novo.' }
  try {
    const res = await fetch(`${BASE}/auth/trocar-senha`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ senhaAtual, novaSenha }), cache: 'no-store',
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      return { error: mensagemDeErro(body, 'Não foi possível trocar a senha') }
    }
    return { ok: true }
  } catch {
    return { error: 'Não foi possível trocar a senha agora. Tente de novo.' }
  }
}

export async function logout() {
  const store = await cookies()
  store.delete('orbitalis_token')
  store.delete('orbitalis_role')
  store.delete('orbitalis_perm')
  redirect('/login')
}

export async function getRole(): Promise<string | undefined> {
  const store = await cookies()
  return store.get('orbitalis_role')?.value
}

export async function getUserId(): Promise<string | undefined> {
  const store = await cookies()
  const token = store.get('orbitalis_token')?.value
  if (!token) return undefined
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    return payload.sub as string
  } catch {
    return undefined
  }
}

export async function getEmpresaId(): Promise<string | undefined> {
  const store = await cookies()
  const token = store.get('orbitalis_token')?.value
  if (!token) return undefined
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    return payload.empresaId as string | undefined
  } catch {
    return undefined
  }
}
