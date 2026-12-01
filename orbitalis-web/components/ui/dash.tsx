import Link from 'next/link'
import { Info } from 'lucide-react'
import type { ReactNode } from 'react'

export type Tom = 'neutro' | 'azul' | 'verde' | 'vermelho' | 'ambar'

// Paleta única dos dashboards: cada tom tem cor de destaque, fundo suave e texto legível
export const TONS: Record<Tom, { barra: string; fundo: string; texto: string; chip: string }> = {
  neutro: { barra: '#64748b', fundo: 'bg-slate-100', texto: 'text-slate-700', chip: 'bg-slate-100 text-slate-600' },
  azul: { barra: '#3b5bdb', fundo: 'bg-blue-50', texto: 'text-blue-800', chip: 'bg-blue-50 text-blue-700' },
  verde: { barra: '#2f9e6b', fundo: 'bg-emerald-50', texto: 'text-emerald-800', chip: 'bg-emerald-50 text-emerald-700' },
  vermelho: { barra: '#d64545', fundo: 'bg-red-50', texto: 'text-red-800', chip: 'bg-red-50 text-red-700' },
  ambar: { barra: '#d98a1c', fundo: 'bg-amber-50', texto: 'text-amber-900', chip: 'bg-amber-50 text-amber-700' },
}

/** Dica de "o que é isso" ao passar o mouse ou focar (acessível por teclado). */
export function Dica({ texto }: { texto: string }) {
  return (
    <span className="relative inline-flex group align-middle" tabIndex={0} aria-label={texto}>
      <Info size={13} className="text-gray-400 group-hover:text-gray-600 group-focus:text-gray-600" aria-hidden />
      <span role="tooltip" className="pointer-events-none absolute z-20 left-1/2 -translate-x-1/2 top-full mt-1.5 w-56 rounded-lg bg-gray-900 text-white text-[11px] leading-snug font-normal normal-case tracking-normal p-2.5 opacity-0 group-hover:opacity-100 group-focus:opacity-100 shadow-lg">
        {texto}
      </span>
    </span>
  )
}

/** Cartão de indicador: ícone, número grande, explicação curta e (opcional) barra de progresso. */
export function Kpi({ icone: Icone, rotulo, valor, detalhe, tom = 'neutro', href, dica, progresso }: {
  icone?: React.ComponentType<{ size?: number; className?: string }>
  rotulo: string; valor: string; detalhe?: ReactNode; tom?: Tom; href?: string; dica?: string
  progresso?: { pct: number | null; legenda?: string }
}) {
  const c = TONS[tom]
  const pct = progresso?.pct == null ? null : Math.max(0, Math.min(100, progresso.pct))
  const corpo = (
    <div className={`relative bg-white rounded-2xl border border-border p-4 h-full overflow-hidden ${href ? 'hover:border-gray-400 hover:shadow-sm transition' : ''}`}>
      <span aria-hidden className="absolute left-0 top-0 bottom-0 w-1" style={{ background: c.barra }} />
      <div className="flex items-center gap-2.5">
        {Icone && <span className={`grid place-items-center w-8 h-8 rounded-lg ${c.chip}`}><Icone size={16} /></span>}
        <p className="text-[13px] font-medium text-gray-600 flex items-center gap-1.5">{rotulo}{dica && <Dica texto={dica} />}</p>
      </div>
      <p className="mt-3 text-[28px] leading-none font-bold tabular-nums text-gray-900">{valor}</p>
      {pct !== null && (
        <div className="mt-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={progresso?.legenda ?? rotulo}>
          <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: c.barra }} /></div>
        </div>
      )}
      {detalhe && <p className="text-xs text-gray-500 mt-2 leading-snug">{detalhe}</p>}
    </div>
  )
  return href ? <Link href={href} className="block h-full">{corpo}</Link> : corpo
}

/** Bloco com título e uma frase de "como ler" logo abaixo. */
export function Secao({ titulo, comoLer, acoes, children, id }: { titulo: string; comoLer?: ReactNode; acoes?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id} className="bg-white rounded-2xl border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="max-w-2xl">
          <h2 id={id} className="text-[15px] font-semibold text-gray-900">{titulo}</h2>
          {comoLer && <p className="text-xs text-gray-500 mt-1 leading-relaxed">{comoLer}</p>}
        </div>
        {acoes}
      </div>
      {children}
    </section>
  )
}

/** Leitura em linguagem simples: o que os números estão dizendo. */
export function Insight({ tom = 'azul', titulo, children }: { tom?: Tom; titulo?: string; children: ReactNode }) {
  const c = TONS[tom]
  return (
    <div role="note" className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${c.fundo} ${c.texto}`}>
      {titulo && <p className="font-semibold mb-0.5">{titulo}</p>}
      {children}
    </div>
  )
}

/** Barra horizontal simples com rótulo e valor (usada em rankings e etapas). */
export function BarraH({ rotulo, valor, texto, pct, tom = 'azul', href }: { rotulo: string; valor?: string; texto?: string; pct: number; tom?: Tom; href?: string }) {
  const c = TONS[tom]
  const linha = (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-gray-700 truncate">{rotulo}</span>
        <span className="tabular-nums text-gray-900 font-semibold shrink-0">{valor}{texto && <span className="ml-1.5 text-xs font-normal text-gray-500">{texto}</span>}</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-gray-100 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, pct))}%`, background: c.barra }} /></div>
    </div>
  )
  return href ? <Link href={href} className="block hover:bg-gray-50 rounded-md -mx-1 px-1">{linha}</Link> : linha
}

export function Seletor({ itens, atual, rotulo }: { itens: { chave: string; rotulo: string; href: string }[]; atual: string; rotulo: string }) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex rounded-xl bg-gray-100 p-1 gap-0.5">
      {itens.map((i) => (
        <Link key={i.chave} href={i.href} aria-current={i.chave === atual ? 'true' : undefined}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition ${i.chave === atual ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>{i.rotulo}</Link>
      ))}
    </div>
  )
}
