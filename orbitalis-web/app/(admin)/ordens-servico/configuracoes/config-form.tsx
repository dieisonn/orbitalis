'use client'
import { useState, useTransition } from 'react'
import { ClipboardList } from 'lucide-react'
import { ConfigSecao } from '@/components/ui/config-secao'
import { salvarConfigOs } from './actions'

const campo = 'w-full px-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40'

export function ConfigOsForm({ instrucoes, agrupamento }: { instrucoes: string; agrupamento: 'cliente' | 'ambiente' }) {
  const [instr, setInstr] = useState(instrucoes)
  const [agr, setAgr] = useState(agrupamento)
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)

  function salvar() {
    setMsg(null)
    iniciar(async () => {
      const r = await salvarConfigOs({ instrucoesOs: instr, agrupamentoOsPadrao: agr })
      setMsg(r.ok ? { ok: true, texto: 'Configurações salvas' } : { ok: false, texto: r.error })
    })
  }

  return (
    <ConfigSecao icone={<ClipboardList size={16} />} titulo="Impressão e geração" descricao="Como a O.S. sai no papel e como os planos preventivos geram as ordens.">
      <div className="space-y-4">
        <div>
          <label htmlFor="instr" className="block text-sm font-medium text-gray-900">Instruções impressas na O.S.</label>
          <p className="text-xs text-gray-500 mb-1.5">Aparece em todas as ordens de serviço impressas, para o técnico. Deixe em branco para não imprimir.</p>
          <textarea id="instr" value={instr} onChange={(e) => setInstr(e.target.value)} rows={5} maxLength={2000} className={`${campo} resize-y`}
            placeholder={'Ex.:\n• Preencha data e hora de chegada.\n• Pagamentos somente pelo setor comercial.'} />
        </div>
        <div>
          <label htmlFor="agr" className="block text-sm font-medium text-gray-900">O.S. geradas pelos planos preventivos</label>
          <p className="text-xs text-gray-500 mb-1.5">Padrão para todos os planos; cada plano pode escolher outro.</p>
          <select id="agr" value={agr} onChange={(e) => setAgr(e.target.value as 'cliente' | 'ambiente')} className={`${campo} bg-white`}>
            <option value="cliente">Uma O.S. por visita (todos os equipamentos do cliente juntos)</option>
            <option value="ambiente">Uma O.S. por ambiente</option>
          </select>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={salvar} disabled={pendente} className="px-5 py-2.5 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90 disabled:opacity-50">
            {pendente ? 'Salvando…' : 'Salvar'}
          </button>
          {msg && <span role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.texto}</span>}
        </div>
      </div>
    </ConfigSecao>
  )
}
