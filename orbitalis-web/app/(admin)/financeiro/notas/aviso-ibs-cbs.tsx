'use client'
import { useState } from 'react'
import { CalendarClock, Check, AlertTriangle, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { StatusEmissao } from '@/lib/nfse'

type Info = NonNullable<StatusEmissao['ibsCbs']>
const CHAVE = 'orbitalis_aviso_ibscbs_oculto'

/** Aviso da reforma tributária: a partir de 01/01/2027 a NFS-e do Simples informa IBS e CBS. */
export function AvisoIbsCbs({ info }: { info: Info }) {
  const [oculto, setOculto] = useState(() => { try { return typeof window !== 'undefined' && localStorage.getItem(CHAVE) === '1' } catch { return false } })
  const [aberto, setAberto] = useState(false)
  const pendentes = info.semNbs.length + info.semTabela.length
  const dispensar = () => { setOculto(true); try { localStorage.setItem(CHAVE, '1') } catch { /* sem armazenamento: some só nesta visita */ } }
  if (oculto && !aberto) return null
  return (
    <>
      <div className="flex items-center gap-3 rounded-xl border border-border bg-white px-4 py-3">
        <CalendarClock size={18} className="text-gray-500 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-900">{info.ativo && info.antecipar ? 'IBS e CBS ligados para teste nesta empresa' : 'Sua NFS-e passa a informar IBS e CBS em 01/01/2027'}</p>
          <p className="text-[11px] text-gray-500">Vale para empresas do Simples Nacional (Ato Conjunto RFB/CGIBS nº 7/2026). {pendentes ? `${pendentes} ${pendentes === 1 ? 'ponto' : 'pontos'} para conferir antes da data.` : 'Tudo certo nos serviços cadastrados.'}</p>
        </div>
        <button type="button" onClick={() => setAberto(true)} className="text-xs border border-border rounded-lg px-3 py-1.5 hover:bg-surface whitespace-nowrap">Ver o que falta</button>
        <button type="button" onClick={dispensar} aria-label="Dispensar aviso" className="p-1 text-gray-400 hover:text-gray-700"><X size={16} /></button>
      </div>
      {aberto && (
        <Modal titulo="IBS/CBS na NFS-e a partir de 01/01/2027" onFechar={() => setAberto(false)} largura="max-w-lg">
          <ul className="divide-y divide-border text-sm">
            <Item ok titulo="O Orbitalis emite pelo padrão nacional" sub="O grupo IBS/CBS vai na nota automaticamente a partir da data (ou já, se você marcar em Configurações → Fiscal para testar)." />
            <Item ok={info.semNbs.length === 0} titulo={info.semNbs.length ? `${info.semNbs.length} serviço(s) sem NBS` : 'Serviços com NBS informado'}
              sub={info.semNbs.length ? `Sem o NBS a nota não sai com IBS/CBS: ${info.semNbs.join(', ')}. Cadastre o NBS no serviço ou o padrão em Configurações → Fiscal.` : 'O NBS define o indicador de operação do IBS/CBS.'} />
            <Item ok={info.semTabela.length === 0} titulo={info.semTabela.length ? `${info.semTabela.length} serviço(s) com NBS sem indicador de operação` : 'NBS reconhecidos na tabela oficial'}
              sub={info.semTabela.length ? `Para o código de tributação desses serviços o NBS não consta na tabela da Receita: ${info.semTabela.join(', ')}. Confirme o NBS com o contador.` : 'Combinação serviço × NBS encontrada na tabela da calculadora oficial.'} />
            <Item ok={false} titulo="Classificação usada" sub="O Orbitalis usa CST 000 / classificação 000001 (tributação integral) e o indicador de operação 'local da prestação' quando houver. Confirme com o contador se algum serviço precisa de outra classificação." />
            <Item ok={false} titulo="Valor para o Simples pelo DAS" sub="A apuração do IBS/CBS no DAS depende das resoluções do CGSN ainda a confirmar; a nota informa o grupo, o recolhimento segue as orientações do contador." />
          </ul>
          <div className="pt-3 text-right"><button type="button" onClick={() => setAberto(false)} className="px-4 py-2 text-sm border border-border rounded-lg">Fechar</button></div>
        </Modal>
      )}
    </>
  )
}

function Item({ ok, titulo, sub }: { ok: boolean; titulo: string; sub: string }) {
  return (
    <li className="flex gap-3 py-3">
      <span className={`mt-0.5 h-6 w-6 shrink-0 rounded-full flex items-center justify-center ${ok ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{ok ? <Check size={14} /> : <AlertTriangle size={13} />}</span>
      <span><span className="block font-medium text-gray-900">{titulo}</span><span className="block text-xs text-gray-500">{sub}</span></span>
    </li>
  )
}
