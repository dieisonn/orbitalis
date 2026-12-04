import { redirect } from 'next/navigation'
import { api } from '@/lib/api'
import Sidebar from '@/components/layout/sidebar'
import { SearchPalette } from '@/components/ui/search-palette'
import { AvisosAgendaNotificador } from '@/components/layout/avisos-agenda'
import { DicasApp } from '@/components/ui/dicas-app'

type Config = { nomeEmpresa: string; nomeFantasia: string | null; logoUrl: string | null; corPrimaria: string | null }
type Situacao = { status: string; diasRestantes: number | null; bloqueada: boolean }
type UserInfo = { nome: string | null; email: string; acesso?: string[] | null }

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [config, alertasCount, user, assinatura, pendenciasCount] = await Promise.all([
    api.get<Config>('/configuracao').catch(() => null),
    api.get<{ total: number }>('/alertas/count').then((r) => r.total).catch(() => 0),
    api.get<UserInfo>('/perfil').catch(() => null),
    api.get<Situacao>('/cobranca/situacao').catch(() => null),
    api.get<{ total: number }>('/pendencias/count').then((r) => r.total).catch(() => 0),
  ])
  // Assinatura vencida: as chamadas acima falham em silêncio (.catch), então decidimos aqui
  if (assinatura?.bloqueada) redirect('/assinatura')
  // Aviso discreto: teste grátis acabando ou assinatura perto de vencer
  const aviso = assinatura && assinatura.status !== 'isenta' && assinatura.diasRestantes !== null && assinatura.diasRestantes <= (assinatura.status === 'trial' ? 7 : 3) && !assinatura.bloqueada
    ? (assinatura.status === 'trial' ? `Seu teste grátis termina em ${assinatura.diasRestantes} dia(s).` : `Seu acesso vence em ${assinatura.diasRestantes} dia(s). Confira o pagamento.`)
    : null

  return (
    <div className="flex h-screen overflow-hidden print:block print:h-auto print:overflow-visible">
      <Sidebar config={config} alertasCount={alertasCount} pendenciasCount={pendenciasCount} user={user} />
      <main id="conteudo" className="flex-1 min-w-0 px-4 sm:px-6 pt-16 pb-6 lg:p-8 overflow-y-auto print:p-0 print:w-full print:overflow-visible">
        {aviso && (
          <a href="/assinatura" className="mb-4 block rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 hover:bg-amber-100">
            {aviso} <b className="underline">Ver assinatura</b>
          </a>
        )}
        {children}
      </main>
      <SearchPalette />
      <DicasApp />
      <AvisosAgendaNotificador />
    </div>
  )
}
