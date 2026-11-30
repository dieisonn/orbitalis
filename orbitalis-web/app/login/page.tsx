'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { login, login2fa } from '@/lib/auth'
import { Mail, Lock, ArrowRight, QrCode, ClipboardList, BarChart3, ShieldCheck } from 'lucide-react'
import { Logo } from '@/components/ui/logo'

const FEATURES = [
  { icon: QrCode,        text: 'Gestão de ativos com QR Code' },
  { icon: ClipboardList, text: 'Ordens de serviço e checklists PMOC' },
  { icon: BarChart3,     text: 'Relatórios e controle financeiro' },
]

export default function LoginPage() {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // quando o e-mail tem conta em mais de uma empresa, o usuário escolhe em qual entrar
  const [empresas, setEmpresas] = useState<{ id: string; nome: string }[] | null>(null)
  // segunda etapa (verificação em duas etapas): guarda o desafio recebido após a senha
  const [desafio, setDesafio] = useState<string | null>(null)

  function handleCodigo(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const codigo = (e.currentTarget.elements.namedItem('codigo') as HTMLInputElement).value
    setError(null)
    startTransition(async () => {
      try {
        const r = await login2fa(desafio as string, codigo)
        if (r?.error) { setError(r.error); if (r.expirou) setDesafio(null) }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erro ao verificar o código'
        if (!msg.includes('NEXT_REDIRECT')) setError(msg)
      }
    })
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const email    = (form.elements.namedItem('email')    as HTMLInputElement).value
    const password = (form.elements.namedItem('password') as HTMLInputElement).value

    const empresaId = (form.elements.namedItem('empresaId') as HTMLSelectElement | null)?.value || undefined

    setError(null)
    startTransition(async () => {
      try {
        const r = await login(email, password, empresaId)
        if (r && 'requer2fa' in r) { setDesafio(r.desafio); setError(null) }
        else if (r && 'empresas' in r && r.empresas) { setEmpresas(r.empresas); setError(null) }
        else if (r && 'error' in r && r.error) setError(r.error)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erro ao fazer login'
        if (!msg.includes('NEXT_REDIRECT')) setError(msg)
      }
    })
  }

  return (
    <main id="conteudo" className="min-h-screen flex">
      {/* ── Painel esquerdo — branding (desktop only) ──────────────── */}
      <div className="hidden lg:flex lg:w-[52%] relative overflow-hidden bg-primary flex-col justify-between p-12">
        {/* Logo */}
        <div className="relative z-10">
          <Logo variante="branco" className="h-14 w-auto" />
        </div>

        {/* Hero */}
        <div className="relative z-10 space-y-8">
          <div>
            <h1 className="text-3xl font-semibold text-white leading-snug">
              Dados em órbita.<br />Manutenção em dia.
            </h1>
            <p className="text-white/70 mt-3 text-base leading-relaxed">
              Plataforma completa para gestão de ativos,<br />ordens de serviço e planos preventivos PMOC.
            </p>
          </div>

          <div className="space-y-3">
            {FEATURES.map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-white/10 flex items-center justify-center shrink-0">
                  <Icon size={16} className="text-white/80" />
                </div>
                <span className="text-white/85 text-sm">{text}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Rodapé */}
        <p className="relative z-10 text-white/75 text-xs">
          © {new Date().getFullYear()} Orbitalis · Todos os direitos reservados
        </p>
      </div>

      {/* ── Painel direito — formulário ─────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-white">
        <div className="w-full max-w-sm">
          {/* Logo (mobile) */}
          <div className="lg:hidden text-center mb-8">
            <div className="inline-flex items-center justify-center mb-3">
              <Logo className="h-12 w-auto" />
            </div>
          </div>

          {/* Cabeçalho do formulário */}
          <div className="mb-8">
            <h2 className="text-2xl font-semibold text-gray-900">Bem-vindo de volta</h2>
            <p className="text-gray-500 text-sm mt-1">Entre com suas credenciais para continuar</p>
          </div>

          {desafio ? (
            <form onSubmit={handleCodigo} className="space-y-5">
              <div className="flex items-start gap-3 rounded-md bg-primary/5 px-3 py-3">
                <ShieldCheck size={18} className="text-primary shrink-0 mt-0.5" />
                <p className="text-sm text-gray-700">Digite o código de 6 dígitos do seu aplicativo autenticador. Sem o celular, use um código de recuperação.</p>
              </div>
              <div>
                <label htmlFor="codigo" className="block text-sm font-medium text-gray-700 mb-1.5">Código de verificação</label>
                <input
                  id="codigo" name="codigo" required autoFocus autoComplete="one-time-code" inputMode="text" maxLength={20}
                  placeholder="000000"
                  className="w-full px-4 py-3 border border-border rounded-md text-lg tracking-[0.3em] text-center font-mono focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                />
              </div>
              {error && <p role="alert" className="text-sm text-destructive bg-destructive/10 px-3 py-2.5 rounded-md">{error}</p>}
              <button type="submit" disabled={isPending} className="w-full flex items-center justify-center gap-2 py-3 bg-primary text-white font-semibold rounded-md text-sm hover:bg-primary/90 disabled:opacity-60 transition-colors">
                {isPending ? 'Verificando…' : <><span>Confirmar</span><ArrowRight size={15} /></>}
              </button>
              <button type="button" onClick={() => { setDesafio(null); setError(null) }} className="w-full text-xs text-gray-500 hover:underline">Voltar</button>
            </form>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1.5">
                E-mail
              </label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  id="email" name="email" type="email" autoComplete="email" required
                  placeholder="seu@email.com"
                  className="w-full pl-10 pr-4 py-3 border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                  Senha
                </label>
                <Link href="/esqueci-senha" className="text-xs font-medium text-primary hover:underline">Esqueci minha senha</Link>
              </div>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  id="password" name="password" type="password" autoComplete="current-password" required
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-3 border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                />
              </div>
            </div>

            {empresas && (
              <div>
                <label htmlFor="empresaId" className="block text-sm font-medium text-gray-700 mb-1.5">
                  Esse e-mail tem acesso a mais de uma empresa. Qual deseja acessar?
                </label>
                <select
                  id="empresaId" name="empresaId" required defaultValue=""
                  className="w-full px-3 py-3 border border-border rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                >
                  <option value="" disabled>Selecione a empresa</option>
                  {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select>
              </div>
            )}

            {error && (
              <p className="text-sm text-destructive bg-destructive/10 px-3 py-2.5 rounded-md">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="w-full flex items-center justify-center gap-2 py-3 bg-primary text-white font-semibold rounded-md text-sm hover:bg-primary/90 disabled:opacity-60 transition-colors"
            >
              {isPending ? 'Entrando…' : <><span>Entrar</span><ArrowRight size={15} /></>}
            </button>
          </form>
          )}

          <p className="text-center text-xs text-gray-600 mt-8">
            Ainda não tem conta?{' '}
            <Link href="/registro" className="text-primary font-medium hover:underline">
              Registrar minha empresa
            </Link>
          </p>
          <p className="text-center text-xs text-gray-600 mt-3">
            Acesso restrito a administradores e técnicos autorizados.
          </p>
          <p className="text-center text-xs text-gray-600 mt-3">
            <Link href="/privacidade" className="hover:underline">Política de Privacidade</Link>
            {' · '}
            <Link href="/termos" className="hover:underline">Termos de Uso</Link>
          </p>
        </div>
      </div>
    </main>
  )
}
