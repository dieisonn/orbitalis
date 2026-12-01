'use client'
import { useState, useTransition } from 'react'
import { AlignLeft, Eye, Type } from 'lucide-react'
import { ConfigSecao, Interruptor } from '@/components/ui/config-secao'
import { GRUPOS_IMPRESSAO, type OpcoesImpressao } from '@/lib/config-orcamento'
import { salvarConfigOrcamento } from './actions'

const areaCls = 'w-full px-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y'

export function ConfigOrcamentoForm({ introducao, observacoes, impressao }: { introducao: string; observacoes: string; impressao: OpcoesImpressao }) {
  const [intro, setIntro] = useState(introducao)
  const [obs, setObs] = useState(observacoes)
  const [op, setOp] = useState<OpcoesImpressao>(impressao)
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)

  function salvar() {
    setMsg(null)
    iniciar(async () => {
      const r = await salvarConfigOrcamento({ orcamentoIntroducao: intro, observacoesOrcamento: obs, orcamentoImpressao: op })
      setMsg(r.ok ? { ok: true, texto: 'Configurações salvas' } : { ok: false, texto: r.error })
    })
  }

  return (
    <div className="space-y-6">
      <ConfigSecao icone={<AlignLeft size={16} />} titulo="Textos padrão" descricao="Entram sozinhos em cada orçamento novo; dá para mudar no próprio orçamento. Orçamentos já criados não mudam.">
        <div className="space-y-4">
          <div>
            <label htmlFor="intro" className="block text-sm font-medium text-gray-900">Introdução</label>
            <p className="text-xs text-gray-500 mb-1.5">Abertura de todo orçamento novo.</p>
            <textarea id="intro" value={intro} onChange={(e) => setIntro(e.target.value)} rows={4} maxLength={4000} className={areaCls}
              placeholder="Ex.: Segue proposta da nossa empresa, elaborada com base em sua solicitação. Trabalhamos com excelência, segurança e dentro das normas." />
          </div>
          <div>
            <label htmlFor="obs" className="block text-sm font-medium text-gray-900">Observações</label>
            <p className="text-xs text-gray-500 mb-1.5">Fechamento de todo orçamento novo: diferenciais, garantias, avisos.</p>
            <textarea id="obs" value={obs} onChange={(e) => setObs(e.target.value)} rows={7} maxLength={4000} className={areaCls}
              placeholder={'Ex.:\n1. Diferenciais\n• Equipe capacitada pelos principais fabricantes.\n\n2. Informações importantes\n• Pagamentos somente pelo setor comercial.'} />
          </div>
        </div>
      </ConfigSecao>

      <ConfigSecao icone={<Type size={16} />} titulo="Formato da impressão" descricao="Vale para o PDF do orçamento (A4).">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-gray-900">Tamanho do texto</p>
            <p className="text-xs text-gray-500 mt-0.5">Texto dos itens e totais na folha.</p>
          </div>
          <select value={op.fonte} onChange={(e) => setOp({ ...op, fonte: e.target.value as OpcoesImpressao['fonte'] })} aria-label="Tamanho do texto"
            className="px-3 py-2 border border-border rounded-lg text-sm bg-white">
            <option value="pequena">Pequeno</option>
            <option value="normal">Normal</option>
            <option value="grande">Grande</option>
          </select>
        </div>
      </ConfigSecao>

      <ConfigSecao icone={<Eye size={16} />} titulo="O que aparece no documento" descricao="Escolha o que sai impresso no PDF do orçamento.">
        {GRUPOS_IMPRESSAO.map((g) => (
          <div key={g.titulo} className="mb-2 last:mb-0">
            <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400 mt-2 mb-1">{g.titulo}</p>
            {g.itens.map((i) => (
              <Interruptor key={i.chave} rotulo={i.rotulo} ajuda={i.ajuda} valor={op[i.chave]} onChange={(v) => setOp({ ...op, [i.chave]: v })} />
            ))}
          </div>
        ))}
      </ConfigSecao>

      <div className="flex items-center gap-3">
        <button type="button" onClick={salvar} disabled={pendente}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90 disabled:opacity-50">
          {pendente ? 'Salvando…' : 'Salvar configurações'}
        </button>
        {msg && <span role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.texto}</span>}
      </div>
    </div>
  )
}
