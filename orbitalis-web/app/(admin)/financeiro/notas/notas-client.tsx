'use client'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Download, Printer, FileCode, XCircle, RotateCcw, Trash2, Plus, Settings } from 'lucide-react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { Paginacao } from '@/components/ui/paginacao'
import { brl, dataBr } from '@/lib/financeiro'
import { NOTA_STATUS_COR, NOTA_STATUS_LABEL, docBr, type NotaFiscal, type StatusEmissao } from '@/lib/nfse'
import { cancelarNota, excluirNota, reenviarNota } from './actions'
import { AvisoIbsCbs } from './aviso-ibs-cbs'
import { EmitirNotaModal } from './emitir-nota-modal'

const FILTROS: [string, string][] = [['todas', 'Todas'], ['autorizada', 'Autorizadas'], ['pendente', 'Não emitidas'], ['desconhecido', 'Aguardando'], ['rejeitada', 'Rejeitadas'], ['cancelada', 'Canceladas']]

export function NotasClient({ itens, total, pagina, limite, status, q, clientes, configurada, ambiente, ibsCbs }: {
  itens: NotaFiscal[]; total: number; pagina: number; limite: number; status: string; q: string
  clientes: { id: string; nome: string; documento: string | null; email?: string | null; telefone?: string | null }[]; configurada: boolean; ambiente: 'restrita' | 'producao'; ibsCbs: StatusEmissao['ibsCbs'] | null
}) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams()
  const [pendente, iniciar] = useTransition()
  const [busca, setBusca] = useState(q)
  const [nova, setNova] = useState(false)
  const [cancelando, setCancelando] = useState<NotaFiscal | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)

  function aplicar(p: Record<string, string>) {
    const n = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k) }
    n.delete('pagina')
    router.push(`${path}?${n}`)
  }
  const executar = (fn: () => Promise<{ ok: boolean; erro?: string }>, sucesso: string) => iniciar(async () => {
    const r = await fn(); setMsg(r.ok ? { ok: true, texto: sucesso } : { ok: false, texto: r.erro ?? 'Erro' }); router.refresh()
  })

  return (
    <div className="space-y-4">
      {ibsCbs && <AvisoIbsCbs info={ibsCbs} />}
      {ambiente === 'restrita' && (
        <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">
          Ambiente de testes (produção restrita): as notas emitidas <strong>não têm valor fiscal</strong>. Troque para produção em Configurações → Fiscal quando estiver tudo certo.
        </p>
      )}
      {!configurada && (
        <p className="text-sm bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-3 py-2">
          Para emitir, configure os dados fiscais e envie o certificado digital A1 em <a href="/configuracoes" className="underline font-medium">Configurações → Nota fiscal de serviço (NFS-e)</a>.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Situação">
          {FILTROS.map(([k, r]) => (
            <button key={k} type="button" onClick={() => aplicar({ status: k === 'todas' ? '' : k })} aria-pressed={(status || 'todas') === k}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${(status || 'todas') === k ? 'bg-primary text-white border-primary' : 'border-border text-gray-700 hover:bg-surface'}`}>{r}</button>
          ))}
        </div>
        <div className="flex items-center gap-2">
        <Link href="/financeiro/notas/inutilizacao" className="px-3 py-2 text-sm text-gray-600 hover:text-primary hover:bg-white rounded-lg border border-transparent hover:border-border">Inutilizar numeração</Link>
        <Link href="/financeiro/notas/configuracoes" title="Configurações de notas fiscais" aria-label="Configurações de notas fiscais" className="p-2 text-gray-500 hover:text-primary hover:bg-white rounded-lg border border-transparent hover:border-border"><Settings size={17} /></Link>
        <button type="button" onClick={() => setNova(true)} className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90">
          <Plus size={15} aria-hidden /> Nova NFS-e
        </button>
        </div>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); aplicar({ q: busca }) }} className="flex gap-2">
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Tomador, descrição, número…" className={`${inputCls} max-w-sm`} />
        <button className="px-4 py-2.5 text-sm font-semibold text-gray-700 border border-border rounded-lg hover:bg-surface">Buscar</button>
      </form>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.texto}</p>}

      <div className="bg-white border border-border rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-gray-500 border-b border-border">
            <th className="px-4 py-2.5 font-medium">Nota</th><th className="px-4 py-2.5 font-medium">Tomador</th><th className="px-4 py-2.5 font-medium">Serviço</th>
            <th className="px-4 py-2.5 font-medium text-right">Valor</th><th className="px-4 py-2.5 font-medium">Situação</th><th className="px-4 py-2.5" />
          </tr></thead>
          <tbody className="divide-y divide-border">
            {itens.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-500">Nenhuma nota por aqui.</td></tr>}
            {itens.map((n) => (
              <tr key={n.id} className="align-top">
                <td className="px-4 py-3 whitespace-nowrap">
                  <p className="font-medium text-gray-900">{n.numeroNfse ? `Nº ${n.numeroNfse}` : `DPS ${n.nDps}`}</p>
                  <p className="text-xs text-gray-500">{dataBr(n.emitidaEm ?? n.criadoEm)}{n.ambiente === 'restrita' ? ' · teste' : ''}</p>
                </td>
                <td className="px-4 py-3"><p className="text-gray-900">{n.tomadorNome}</p><p className="text-xs text-gray-500">{docBr(n.tomadorDoc)}</p></td>
                <td className="px-4 py-3 max-w-xs"><p className="line-clamp-2 text-gray-700">{n.descricao}</p><p className="text-xs text-gray-500">Cód. {n.codTribNac}</p></td>
                <td className="px-4 py-3 text-right whitespace-nowrap font-medium">{brl(n.valor)}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${NOTA_STATUS_COR[n.status]}`}>{NOTA_STATUS_LABEL[n.status]}</span>
                  {n.status === 'rejeitada' && n.erros?.map((e, i) => <p key={i} className="text-xs text-red-600 mt-1 max-w-xs">{e.codigo ? `${e.codigo}: ` : ''}{e.mensagem}{e.detalhe ? ` (${e.detalhe})` : ''}</p>)}
                  {n.errosCancelamento?.map((e, i) => <p key={i} className="text-xs text-red-600 mt-1 max-w-xs">Cancelamento: {e.mensagem}</p>)}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {(n.status === 'autorizada' || n.status === 'cancelada') && n.chaveAcesso && <>
                      <a href={`/api/notas-fiscais/${n.id}/pdf`} download={`nfse-${n.numeroNfse ?? n.nDps}.pdf`} title="Baixar PDF (DANFSE)" aria-label={`Baixar PDF da nota ${n.numeroNfse ?? n.nDps}`} className="p-1.5 text-gray-500 hover:text-primary hover:bg-surface rounded-md"><Download size={15} /></a>
                      <a href={`/api/notas-fiscais/${n.id}/pdf`} target="_blank" rel="noreferrer" title="Imprimir" aria-label={`Imprimir nota ${n.numeroNfse ?? n.nDps}`} className="p-1.5 text-gray-500 hover:text-primary hover:bg-surface rounded-md"><Printer size={15} /></a>
                    </>}
                    {n.temXml && <a href={`/api/notas-fiscais/${n.id}/xml`} title="Baixar XML" aria-label={`XML da nota ${n.numeroNfse ?? n.nDps}`} className="p-1.5 text-gray-500 hover:text-primary hover:bg-surface rounded-md"><FileCode size={15} /></a>}
                    {(n.status === 'pendente' || n.status === 'desconhecido' || n.status === 'rejeitada') && <button type="button" disabled={pendente} onClick={() => executar(async () => { const r = await reenviarNota(n.id); return r.ok ? { ok: true } : { ok: false, erro: r.erro } }, 'Nota reenviada ao governo.')} title="Reenviar esta nota ao governo (confere antes, sem duplicar)" aria-label={`Reemitir DPS ${n.nDps}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-action rounded-lg hover:bg-action/90 disabled:opacity-60"><RotateCcw size={13} />{n.status === 'rejeitada' ? 'Reemitir' : n.status === 'desconhecido' ? 'Conferir e reenviar' : 'Emitir'}</button>}
                    {n.status === 'autorizada' && <button type="button" onClick={() => setCancelando(n)} title="Cancelar nota" aria-label={`Cancelar nota ${n.numeroNfse ?? n.nDps}`} className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-md"><XCircle size={15} /></button>}
                    {(n.status === 'pendente' || n.status === 'rejeitada') && <button type="button" disabled={pendente} onClick={() => confirm('Excluir esta nota que não foi emitida?') && executar(() => excluirNota(n.id), 'Nota excluída.')} title="Excluir" aria-label={`Excluir DPS ${n.nDps}`} className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-md"><Trash2 size={15} /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Paginacao total={total} pagina={pagina} limite={limite} />
      </div>

      {nova && <EmitirNotaModal clientes={clientes} prefill={{ clienteId: '', clienteNome: '', clienteDocumento: null, descricao: '', valor: 0, codTribNac: '', nbs: '' }} onFechar={() => setNova(false)} onEmitida={() => { setMsg({ ok: true, texto: 'NFS-e emitida.' }); router.refresh() }} />}
      {cancelando && <CancelarModal nota={cancelando} onFechar={() => setCancelando(null)} onResultado={(m) => { setMsg(m); router.refresh() }} />}
    </div>
  )
}

function CancelarModal({ nota, onFechar, onResultado }: { nota: NotaFiscal; onFechar: () => void; onResultado: (m: { ok: boolean; texto: string }) => void }) {
  const [codigo, setCodigo] = useState<'1' | '2' | '9'>('2')
  const [motivo, setMotivo] = useState('')
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  return (
    <Modal titulo={`Cancelar NFS-e ${nota.numeroNfse ?? ''}`} onFechar={onFechar}>
      <div className="space-y-4">
        <p className="text-sm text-gray-600">O cancelamento é registrado no governo e não pode ser desfeito. Fora do prazo, o município pode exigir um processo próprio.</p>
        <Campo rotulo="Motivo"><select value={codigo} onChange={(e) => setCodigo(e.target.value as '1' | '2' | '9')} className={inputCls}>
          <option value="1">Erro na emissão</option><option value="2">Serviço não prestado</option><option value="9">Outros</option></select></Campo>
        <Campo rotulo="Justificativa (mínimo 15 caracteres)"><textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={255} className={`${inputCls} resize-none`} /></Campo>
        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onFechar} className="px-4 py-2 text-sm text-gray-600">Voltar</button>
          <button type="button" disabled={pendente || motivo.trim().length < 15} onClick={() => iniciar(async () => {
            const r = await cancelarNota(nota.id, motivo.trim(), codigo)
            if (r.ok) { onResultado({ ok: true, texto: 'Nota cancelada.' }); onFechar() } else setErro(r.erro)
          })} className="px-5 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700 disabled:opacity-50">{pendente ? 'Cancelando…' : 'Cancelar nota'}</button>
        </div>
      </div>
    </Modal>
  )
}
