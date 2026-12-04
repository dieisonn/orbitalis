'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { logout } from '@/lib/auth'
import {
  LayoutDashboard,
  Users,
  UserCog,
  Building2,
  Cpu,
  ClipboardList,
  CalendarClock,
  ClipboardCheck,
  LogOut,
  KeyRound,
  Menu,
  X,
  Settings,
  Bell,
  FileText,
  FileSpreadsheet,
  CalendarDays,
  Briefcase,
  ShieldCheck,
  ReceiptText,
  TrendingUp,
  UsersRound,
  History,
  Filter,
  Gauge,
  Package,
  Boxes,
  Truck,
  ListChecks,
  Receipt,
  ChevronDown,
  ShoppingBag,
  FileInput,
} from 'lucide-react'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { SearchButton } from '@/components/ui/search-palette'
import { rotaPermitida } from '@/lib/modulos'

// `config`: página de configurações deste módulo, mostrada logo abaixo dele (cada área configura o que é dela)
type NavItem = { href: string; label: string; icon: typeof Bell; config?: string }
// Grupos na ordem do fluxo de trabalho: orçar → executar → faturar → acompanhar.
// `aberto`: já vem expandido; os demais ficam recolhidos até a pessoa abrir (a escolha fica salva).
const NAV_GROUPS: { id: string; label: string | null; aberto?: boolean; items: NavItem[] }[] = [
  {
    id: 'inicio', label: null,
    items: [
      { href: '/dashboard', label: 'Painel',  icon: LayoutDashboard },
      { href: '/agenda',    label: 'Agenda',  icon: CalendarDays },
      { href: '/pendencias', label: 'Pendências', icon: ClipboardList },
      { href: '/alertas',   label: 'Alertas', icon: Bell },
    ],
  },
  {
    id: 'comercial', label: 'Comercial', aberto: true,
    items: [
      { href: '/clientes',      label: 'Clientes',         icon: Users },
      { href: '/orcamentos',    label: 'Orçamentos',       icon: ReceiptText, config: '/orcamentos/configuracoes' },
      { href: '/locacoes', label: 'Locações', icon: Truck },
      { href: '/vendas',        label: 'Vendas',           icon: ShoppingBag },
      { href: '/contratos',     label: 'Contratos',        icon: FileText },
      { href: '/funil-visitas', label: 'Funil de visitas', icon: Filter },
    ],
  },
  {
    id: 'operacao', label: 'Operação', aberto: true,
    items: [
      { href: '/ordens-servico',    label: 'Ordens de serviço',  icon: ClipboardList, config: '/ordens-servico/configuracoes' },
      { href: '/planos-manutencao', label: 'Planos preventivos', icon: CalendarClock },
      { href: '/ambientes',         label: 'Ambientes',          icon: Building2 },
      { href: '/equipamentos',      label: 'Equipamentos',       icon: Cpu },
    ],
  },
  {
    id: 'financeiro', label: 'Financeiro', aberto: true,
    items: [
      { href: '/financeiro',       label: 'Contas e fluxo', icon: TrendingUp },
      { href: '/financeiro/notas', label: 'Notas fiscais',  icon: Receipt, config: '/financeiro/notas/configuracoes' },
    ],
  },
  {
    id: 'cadastros', label: 'Produtos e estoque',
    items: [
      { href: '/produtos',          label: 'Produtos',     icon: Package },
      { href: '/catalogo-servicos', label: 'Serviços',     icon: ListChecks },
      { href: '/estoque',           label: 'Estoque',      icon: Boxes },
      { href: '/notas-compra',      label: 'Notas de compras', icon: FileInput },
      { href: '/pedidos-compra',    label: 'Pedidos de compra', icon: FileInput },
      { href: '/fornecedores',      label: 'Fornecedores', icon: Truck },
      { href: '/transportadoras',   label: 'Transportadoras', icon: Truck },
    ],
  },
  {
    id: 'analises', label: 'Análises',
    items: [
      { href: '/relatorios',                  label: 'Relatórios',          icon: FileSpreadsheet },
      { href: '/equipamentos/confiabilidade', label: 'Confiabilidade',      icon: ShieldCheck },
      { href: '/capacidade',                  label: 'Capacidade de horas', icon: Gauge },
    ],
  },
  {
    id: 'admin', label: 'Administração',
    items: [
      { href: '/usuarios',      label: 'Técnicos',               icon: UserCog },
      { href: '/equipe',        label: 'Usuários e acessos',     icon: UsersRound },
      { href: '/configuracoes', label: 'Empresa e marca',        icon: Settings },
      { href: '/servicos',      label: 'Tipos de O.S.',          icon: Briefcase },
      { href: '/checklists',    label: 'Modelos de checklist',   icon: ClipboardCheck },
      { href: '/auditoria',     label: 'Registro de atividades', icon: History },
    ],
  },
]

const ALL_HREFS = NAV_GROUPS.flatMap((g) => g.items.flatMap((i) => (i.config ? [i.href, i.config] : [i.href])))

const EXACT_ROUTES = new Set([
  '/dashboard',
  '/agenda',
  '/equipamentos/confiabilidade',
])

function isActive(href: string, path: string): boolean {
  if (path === href) return true
  if (EXACT_ROUTES.has(href)) return false
  if (!path.startsWith(href + '/')) return false
  const moreSpecific = ALL_HREFS.find((h) => h !== href && h.startsWith(href + '/') && path.startsWith(h))
  return !moreSpecific
}

type Config = { nomeEmpresa: string; nomeFantasia: string | null; logoUrl: string | null; corPrimaria: string | null } | null
type UserInfo = { nome: string | null; email: string; acesso?: string[] | null } | null

export default function Sidebar({ config, alertasCount = 0, pendenciasCount = 0, user }: { config?: Config; alertasCount?: number; pendenciasCount?: number; user?: UserInfo }) {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  // grupos expandidos: padrão do grupo + o que a pessoa abriu/fechou antes (salvo neste navegador)
  const [salvos, setSalvos] = useState<Record<string, boolean>>({})
  useEffect(() => {
    try { setSalvos(JSON.parse(localStorage.getItem('orbitalis_menu') ?? '{}')) } catch { /* sem armazenamento: usa o padrão */ }
  }, [])
  function alternar(id: string, aberto: boolean) {
    const novo = { ...salvos, [id]: !aberto }
    setSalvos(novo)
    try { localStorage.setItem('orbitalis_menu', JSON.stringify(novo)) } catch { /* ignora */ }
  }

  // Equipe com acesso restrito só vê os módulos liberados (acesso null = tudo)
  const acesso = user?.acesso ?? null
  const grupos = NAV_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((i) => rotaPermitida(i.href, acesso)) }))
    .filter((g) => g.items.length > 0)

  const logoSrc = config?.logoUrl || '/brand/logo.svg'
  const nomeExibido = config?.nomeFantasia || config?.nomeEmpresa || 'Orbitalis'

  return (
    <>
      {/* Barra superior — celular e tablet (menu recolhido abaixo de 1024px) */}
      <header className="fixed top-0 inset-x-0 z-40 h-14 lg:hidden flex items-center gap-3 px-3 bg-[var(--nav-bg)] border-b border-[var(--nav-border)] print:hidden">
        <button
          className="p-2 -ml-1 text-gray-700 rounded-md hover:bg-white/70"
          onClick={() => setOpen(true)}
          aria-label="Abrir menu"
        >
          <Menu size={20} />
        </button>
        <img src={logoSrc} alt={nomeExibido} className="h-8 w-auto object-contain" />
        {alertasCount > 0 && (
          <Link href="/alertas" className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-destructive">
            <Bell size={14} /> {alertasCount > 99 ? '99+' : alertasCount}
          </Link>
        )}
      </header>

      {open && <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}

      <aside
        className={[
          'flex flex-col shrink-0 print:hidden h-full',
          'bg-[var(--nav-bg)] border-r border-[var(--nav-border)] text-gray-800',
          'fixed inset-y-0 left-0 z-50 w-64 lg:static lg:w-60 lg:translate-x-0',
          'transition-transform duration-200',
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        ].join(' ')}
      >
        <div className="px-3 pt-2.5 pb-2 flex items-start gap-2 shrink-0">
          <Link href="/dashboard" onClick={() => setOpen(false)}
            className="flex-1 bg-white rounded-md h-12 px-3 flex items-center justify-center border border-[var(--nav-border)]">
            <img src={logoSrc} alt={nomeExibido} className="max-h-10 w-auto max-w-full object-contain" />
          </Link>
          <button
            className="lg:hidden p-1.5 text-gray-500 hover:text-gray-900 rounded-md"
            onClick={() => setOpen(false)}
            aria-label="Fechar menu"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-3 pb-2 shrink-0">
          <SearchButton />
        </div>

        {/* A navegação rola sozinha; o rodapé nunca some */}
        <nav className="flex-1 min-h-0 px-3 pb-3 overflow-y-auto" aria-label="Principal">
          {grupos.map((group, gi) => {
            const temAtivo = group.items.some((i) => isActive(i.href, path))
            // o grupo da página atual nunca fica escondido
            const aberto = !group.label || temAtivo || (salvos[group.id] ?? group.aberto ?? false)
            return (
              <div key={group.id} className={gi > 0 ? 'mt-1.5' : ''}>
                {group.label && (
                  <button
                    type="button"
                    onClick={() => alternar(group.id, aberto)}
                    aria-expanded={aberto}
                    className="w-full flex items-center justify-between px-2 py-1 text-xs font-semibold text-gray-500 hover:text-gray-800 select-none rounded"
                  >
                    {group.label}
                    <ChevronDown size={13} className={`transition-transform ${aberto ? '' : '-rotate-90'}`} aria-hidden />
                  </button>
                )}
                {aberto && (
                  <ul className="space-y-px">
                    {group.items.map(({ href, label, icon: Icon, config }) => {
                      const ativo = isActive(href, path)
                      const ehAlertas = href === '/alertas'
                      return (
                        <li key={href}>
                          <Link
                            href={href}
                            onClick={() => setOpen(false)}
                            aria-current={ativo ? 'page' : undefined}
                            className={[
                              'relative flex items-center gap-2.5 pl-3 pr-2 py-1 rounded-md text-[13.5px] transition-colors',
                              ativo
                                ? 'bg-white text-primary font-semibold shadow-[0_0_0_1px_var(--nav-border)]'
                                : 'text-gray-700 hover:bg-white/60 hover:text-gray-900',
                            ].join(' ')}
                          >
                            {ativo && <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r bg-action" />}
                            <Icon size={15} className="shrink-0" />
                            <span className="flex-1 truncate">{label}</span>
                            {href === '/pendencias' && pendenciasCount > 0 && (
                              <span className="min-w-[20px] h-5 flex items-center justify-center rounded-full bg-amber-500 text-white text-xs font-semibold px-1.5">
                                {pendenciasCount > 99 ? '99+' : pendenciasCount}
                              </span>
                            )}
                            {ehAlertas && alertasCount > 0 && (
                              <span className="min-w-[20px] h-5 flex items-center justify-center rounded-full bg-destructive text-white text-xs font-semibold px-1.5">
                                {alertasCount > 99 ? '99+' : alertasCount}
                              </span>
                            )}
                          </Link>
                          {config && rotaPermitida(config, acesso) && (
                            <Link
                              href={config}
                              onClick={() => setOpen(false)}
                              aria-current={isActive(config, path) ? 'page' : undefined}
                              className={[
                                'flex items-center gap-2 ml-[22px] pl-3 pr-2 py-0.5 rounded-md text-[12.5px] transition-colors border-l border-[var(--nav-border)]',
                                isActive(config, path) ? 'text-primary font-semibold bg-white' : 'text-gray-500 hover:text-gray-900 hover:bg-white/60',
                              ].join(' ')}
                            >
                              <Settings size={12} className="shrink-0" />
                              Configurações
                            </Link>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )
          })}
        </nav>

        <div className="px-3 py-2 border-t border-[var(--nav-border)] shrink-0">
          {user && (
            <Link
              href="/perfil"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-white/70 transition-colors"
            >
              <span className="w-8 h-8 rounded-md bg-primary text-white flex items-center justify-center text-sm font-semibold shrink-0">
                {(user.nome ?? user.email).charAt(0).toUpperCase()}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] font-semibold text-gray-900 truncate leading-tight">{user.nome ?? user.email}</span>
                {user.nome && <span className="block text-xs text-gray-500 truncate leading-tight">{user.email}</span>}
              </span>
            </Link>
          )}
          <Link href="/trocar-senha" className="mt-1 flex items-center gap-2.5 w-full px-2.5 py-1.5 text-[13px] text-gray-600 hover:text-gray-900 hover:bg-white/70 transition-colors rounded-md">
            <KeyRound size={14} />
            Trocar senha
          </Link>
          <div className="mt-1 grid grid-cols-2 gap-1">
            <ThemeToggle />
            <form action={logout}>
              <button
                type="submit"
                className="flex items-center gap-2.5 w-full px-2.5 py-1.5 text-[13px] text-gray-600 hover:text-gray-900 hover:bg-white/70 transition-colors rounded-md"
              >
                <LogOut size={14} />
                Sair
              </button>
            </form>
          </div>
        </div>
      </aside>
    </>
  )
}
