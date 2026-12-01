'use client'
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Loader2 } from 'lucide-react'
import { equipamentosDisponiveis, adicionarEquipamentos } from './actions'

type Opcao = { id: string; nome: string; tipoEquipamento: string; ambiente: string }

/** O técnico identifica na execução quais equipamentos do cliente atendeu; cada um entra com o checklist da O.S. */
export function IdentificarEquipamento({ osId, vazio }: { osId: string; vazio: boolean }) {
  const router = useRouter()
  const [aberto, setAberto] = useState(vazio)
  const [lista, setLista] = useState<Opcao[] | null>(null)
  const [sel, setSel] = useState<string[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, start] = useTransition()

  function abrir() {
    setAberto(true)
    if (lista === null) start(async () => {
      try { setLista(await equipamentosDisponiveis(osId)) } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível carregar os equipamentos'); setLista([]) }
    })
  }
  // quando a O.S. ainda não tem equipamento, a lista já abre carregada
  useEffect(() => { if (vazio) abrir() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  function adicionar() {
    if (!sel.length) return
    setErro(null)
    start(async () => {
      try { await adicionarEquipamentos(osId, sel); setSel([]); setLista(null); router.refresh() }
      catch (e) { setErro(e instanceof Error ? e.message : 'Erro ao adicionar') }
    })
  }

  if (!aberto) {
    return (
      <button type="button" onClick={abrir} className="w-full flex items-center justify-center gap-1.5 py-2.5 text-sm font-semibold text-primary border border-dashed border-primary/40 rounded-xl hover:bg-primary/5">
        <Plus size={15} /> Adicionar outro equipamento
      </button>
    )
  }

  return (
    <div className="bg-white rounded-2xl border border-border p-4 space-y-3">
      <div>
        <p className="text-sm font-semibold text-gray-800">{vazio ? 'Qual equipamento você atendeu?' : 'Adicionar equipamento'}</p>
        <p className="text-xs text-gray-500">Marque os equipamentos do cliente que fazem parte desta O.S.; o checklist já escolhido entra em cada um.</p>
      </div>
      {lista === null || (pendente && lista.length === 0) ? (
        <p className="text-sm text-gray-400 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Carregando…</p>
      ) : lista.length === 0 ? (
        <p className="text-sm text-gray-500">Este cliente não tem equipamento cadastrado disponível. Avise o escritório para cadastrar.</p>
      ) : (
        <div className="max-h-64 overflow-y-auto divide-y divide-border border border-border rounded-lg">
          {lista.map((e) => (
            <label key={e.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-surface">
              <input type="checkbox" checked={sel.includes(e.id)} onChange={() => setSel((s) => s.includes(e.id) ? s.filter((x) => x !== e.id) : [...s, e.id])} className="h-4 w-4" />
              <span className="flex-1 min-w-0"><span className="font-medium text-gray-800">{e.nome}</span> <span className="text-xs text-gray-400">· {e.ambiente}</span></span>
            </label>
          ))}
        </div>
      )}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
      <div className="flex gap-2">
        {!vazio && <button type="button" onClick={() => setAberto(false)} className="px-3 py-2 text-sm text-gray-600 border border-border rounded-lg">Cancelar</button>}
        <button type="button" onClick={adicionar} disabled={!sel.length || pendente} className="flex-1 py-2 text-sm font-semibold text-white bg-action rounded-lg disabled:opacity-50">
          {pendente ? 'Adicionando…' : `Adicionar${sel.length ? ` (${sel.length})` : ''}`}
        </button>
      </div>
    </div>
  )
}
