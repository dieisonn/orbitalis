'use client'

import { contem } from '@/lib/busca'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { Building2, Cpu, ChevronDown, Plus, Search, X } from 'lucide-react'
import { DeleteButton } from '@/components/ui/delete-button'
import { ThOrdenavel, useOrdemUrl } from '@/components/ui/th-ordenavel'
import { ordenarLista, type Ordem } from '@/lib/ordenacao'
import { deletarAmbiente } from './actions'

type Equipamento = {
  id: string
  nome: string
  tipoEquipamento: string
}

type Ambiente = {
  id: string
  nome: string
  metrosQuadrados: number
  capacidadeTermica: string
  localizacaoInterna: string
  enderecoRotulo?: string | null
  equipamentos: Equipamento[]
}

type Grupo = {
  cliente: { id: string; razaoSocial: string; nomeFantasia: string | null }
  ambientes: Ambiente[]
}

const PADRAO_ORDEM: Ordem = { ordem: '', dir: 'asc' }
const CAMPOS_AMB = {
  ambiente: (a: Ambiente) => a.nome,
  localizacao: (a: Ambiente) => a.localizacaoInterna,
  area: (a: Ambiente) => Number(a.metrosQuadrados),
  capacidade: (a: Ambiente) => a.capacidadeTermica,
  equipamentos: (a: Ambiente) => a.equipamentos?.length ?? 0,
}
const CAMPOS_ORDEM = Object.keys(CAMPOS_AMB)

export function AmbientesList({ grupos }: { grupos: Grupo[] }) {
  const ordem = useOrdemUrl(CAMPOS_ORDEM, PADRAO_ORDEM)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(grupos.map((g) => g.cliente.id)),
  )

  function toggle(clienteId: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(clienteId)) next.delete(clienteId)
      else next.add(clienteId)
      return next
    })
  }

  const filtered = useMemo(() => {
    if (!query.trim()) return grupos
    const q = query.trim()
    return grupos.flatMap((g) => {
      const clienteMatch = contem(g.cliente.nomeFantasia, q) || contem(g.cliente.razaoSocial, q)
      const ambsFiltrados = clienteMatch
        ? g.ambientes
        : g.ambientes.filter(
            (a) =>
              contem(a.nome, q) || contem(a.localizacaoInterna, q),
          )
      if (ambsFiltrados.length === 0) return []
      return [{ ...g, ambientes: ambsFiltrados }]
    })
  }, [grupos, query])

  const totalFiltrado = filtered.reduce((s, g) => s + g.ambientes.length, 0)

  return (
    <div>
      {/* Barra de pesquisa */}
      <div className="relative mb-5">
        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Pesquisar por cliente, ambiente ou localização…"
          className="w-full pl-9 pr-9 py-2.5 text-sm border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            aria-label="Limpar pesquisa"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center border border-border">
          <Building2 size={40} className="mx-auto text-primary/20 mb-3" />
          <p className="text-gray-400 text-sm">
            {query ? `Nenhum resultado para "${query}"` : 'Nenhum ambiente cadastrado.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {query && (
            <p className="text-xs text-gray-400 px-1">
              {totalFiltrado} ambiente(s) em {filtered.length} cliente(s)
            </p>
          )}

          {filtered.map(({ cliente, ambientes: ambs }) => {
            const isCollapsed = collapsed.has(cliente.id)
            const totalEqs = ambs.reduce((s, a) => s + (a.equipamentos?.length ?? 0), 0)

            return (
              <div key={cliente.id} className="bg-white rounded-xl border border-border overflow-hidden">
                {/* Cabeçalho: recolher/expandir + novo ambiente direto neste cliente */}
                <div className="flex items-center bg-primary/5 border-b border-border hover:bg-primary/10 transition-colors">
                  <button
                    type="button"
                    onClick={() => toggle(cliente.id)}
                    aria-expanded={!isCollapsed}
                    className="flex-1 min-w-0 flex items-center justify-between px-4 py-3 text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ChevronDown
                        size={14}
                        aria-hidden="true"
                        className={`text-primary/60 transition-transform duration-200 shrink-0 ${isCollapsed ? '-rotate-90' : ''}`}
                      />
                      <span className="font-bold text-primary text-sm truncate">
                        {cliente.nomeFantasia ?? cliente.razaoSocial}
                      </span>
                      {cliente.nomeFantasia && (
                        <span className="hidden sm:inline text-xs text-gray-500 truncate">{cliente.razaoSocial}</span>
                      )}
                    </div>
                    <span className="text-xs text-gray-500 font-medium shrink-0 ml-2">
                      {ambs.length} amb. · {totalEqs} eq.
                    </span>
                  </button>
                  <Link
                    href={`/ambientes/novo?clienteId=${cliente.id}`}
                    aria-label={`Novo ambiente em ${cliente.nomeFantasia ?? cliente.razaoSocial}`}
                    className="shrink-0 mr-3 ml-1 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-action border border-action/40 rounded-lg hover:bg-action/10"
                  >
                    <Plus size={12} aria-hidden="true" /> Ambiente
                  </Link>
                </div>

                {/* Tabela (ocultável) */}
                {!isCollapsed && ambs.length === 0 && (
                  <p className="px-4 py-3 text-sm text-gray-500">Nenhum ambiente neste cliente ainda.</p>
                )}
                {!isCollapsed && ambs.length > 0 && (
                  <table className="w-full text-sm table-fixed">
                    <thead>
                      <tr className="border-b border-border bg-surface">
                        <ThOrdenavel campo="ambiente" atual={ordem} padrao={PADRAO_ORDEM} className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Ambiente</ThOrdenavel>
                        <ThOrdenavel campo="localizacao" atual={ordem} padrao={PADRAO_ORDEM} className="hidden sm:table-cell text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-28">Localização</ThOrdenavel>
                        <ThOrdenavel campo="area" atual={ordem} padrao={PADRAO_ORDEM} className="hidden sm:table-cell text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">Área</ThOrdenavel>
                        <ThOrdenavel campo="capacidade" atual={ordem} padrao={PADRAO_ORDEM} className="hidden sm:table-cell text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-24">Cap. Térmica</ThOrdenavel>
                        <ThOrdenavel campo="equipamentos" atual={ordem} padrao={PADRAO_ORDEM} className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">Equip.</ThOrdenavel>
                        <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide w-44"><span className="sr-only">Ações</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {ordenarLista(ambs, ordem, CAMPOS_AMB).map((a) => (
                        <tr key={a.id} className="hover:bg-surface/50 transition-colors">
                          <td className="px-4 py-3 overflow-hidden">
                            <div className="font-semibold text-gray-900 truncate">{a.nome}{a.enderecoRotulo && <span className="ml-2 align-middle text-[11px] font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded">{a.enderecoRotulo}</span>}</div>
                            {a.localizacaoInterna && (
                              <div className="sm:hidden text-xs text-gray-500 mt-0.5 truncate">{a.localizacaoInterna}</div>
                            )}
                          </td>
                          <td className="hidden sm:table-cell px-4 py-3 text-gray-500 text-xs truncate">{a.localizacaoInterna}</td>
                          <td className="hidden sm:table-cell px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                            {Number(a.metrosQuadrados).toFixed(0)} m²
                          </td>
                          <td className="hidden sm:table-cell px-4 py-3 text-gray-500 text-xs truncate">{a.capacidadeTermica}</td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary text-xs font-semibold rounded-lg">
                              <Cpu size={10} />
                              {a.equipamentos?.length ?? 0}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Link
                                href={`/equipamentos/novo?ambienteId=${a.id}`}
                                aria-label={`Novo equipamento em ${a.nome}`}
                                className="inline-flex items-center gap-0.5 text-xs font-semibold text-action hover:underline whitespace-nowrap"
                              >
                                <Plus size={11} aria-hidden="true" /> Equip.
                              </Link>
                              <a
                                href={`/ambientes/${a.id}/editar`}
                                className="text-xs font-semibold text-primary hover:underline"
                              >
                                Editar
                              </a>
                              <DeleteButton action={deletarAmbiente.bind(null, a.id)} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
