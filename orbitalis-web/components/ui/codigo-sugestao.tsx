'use client'
import { useMemo, useRef, useState } from 'react'
import dados from '@/lib/data/nfse-codigos.json'
import { inputCls } from '@/components/ui/modal'

type Lista = 'servico' | 'nbs'
const LISTAS: Record<Lista, { itens: [string, string][]; tam: number }> = {
  servico: { itens: dados.servicos as [string, string][], tam: 6 },
  nbs: { itens: dados.nbs as [string, string][], tam: 9 },
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const INDICE: Record<Lista, string[]> = {
  servico: LISTAS.servico.itens.map(([c, d]) => `${c} ${norm(d)}`),
  nbs: LISTAS.nbs.itens.map(([c, d]) => `${c} ${norm(d)}`),
}

export function descricaoCodigo(lista: Lista, codigo: string) {
  return LISTAS[lista].itens.find(([c]) => c === codigo)?.[1] ?? null
}

/** Campo de código com lista de sugestões: aceita número (prefixo) ou palavras da descrição. Também permite digitar livremente. */
export function CodigoSugestao({ lista, value, onChange, disabled, placeholder }: {
  lista: Lista; value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string
}) {
  const { itens, tam } = LISTAS[lista]
  const [busca, setBusca] = useState<string | null>(null) // null = mostrando o valor
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const texto = busca ?? value

  const resultados = useMemo(() => {
    const q = norm((busca ?? value).trim())
    if (!q) return itens.slice(0, 30)
    const palavras = q.split(/\s+/)
    const idx = INDICE[lista]
    const out: [string, string][] = []
    for (let i = 0; i < itens.length && out.length < 40; i++) {
      if (/^\d+$/.test(q) ? itens[i][0].startsWith(q) : palavras.every((p) => idx[i].includes(p))) out.push(itens[i])
    }
    return out
  }, [busca, value, itens, lista])

  function escolher(c: string) { onChange(c); setBusca(null); setAberto(false) }
  function digitar(v: string) {
    setAberto(true); setAtivo(0)
    if (/^[\d\s.]*$/.test(v)) { const d = v.replace(/\D/g, '').slice(0, tam); setBusca(null); onChange(d) }
    else setBusca(v)
  }
  const desc = descricaoCodigo(lista, value)

  return (
    <div ref={ref} className="relative" onClick={(e) => e.preventDefault()}
      onBlur={(e) => { if (!ref.current?.contains(e.relatedTarget as Node)) { setAberto(false); setBusca(null) } }}>
      <input value={texto} disabled={disabled} placeholder={placeholder ?? 'número ou palavra (ex.: manutenção)'} className={inputCls}
        autoComplete="off" role="combobox" aria-expanded={aberto} aria-autocomplete="list"
        onFocus={() => setAberto(true)} onChange={(e) => digitar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAberto(true); setAtivo((a) => Math.min(a + 1, resultados.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((a) => Math.max(a - 1, 0)) }
          else if (e.key === 'Enter' && aberto && resultados[ativo]) { e.preventDefault(); escolher(resultados[ativo][0]) }
          else if (e.key === 'Escape') { setAberto(false); setBusca(null) }
        }} />
      {aberto && !disabled && (
        <ul role="listbox" className="absolute z-50 mt-1 max-h-60 w-full min-w-[min(26rem,85vw)] overflow-auto rounded-lg border border-gray-200 bg-white text-sm shadow-lg">
          {resultados.length === 0 && <li className="px-3 py-2 text-gray-500">Nada encontrado. Você ainda pode digitar o código.</li>}
          {resultados.map(([c, d], i) => (
            <li key={c} role="option" aria-selected={i === ativo} tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(c)} onMouseEnter={() => setAtivo(i)}
              className={`cursor-pointer px-3 py-1.5 ${i === ativo ? 'bg-blue-50' : ''}`}>
              <span className="font-mono font-medium">{c}</span> <span className="text-gray-600">— {d}</span>
            </li>
          ))}
        </ul>
      )}
      {desc && <p className="mt-1 text-xs text-gray-500">{desc}</p>}
      {!desc && value.length === tam && <p className="mt-1 text-xs text-amber-600">Código fora da lista de sugestões — confirme com seu contador.</p>}
    </div>
  )
}
