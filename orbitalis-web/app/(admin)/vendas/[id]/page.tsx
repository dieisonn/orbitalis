import Link from 'next/link'
import { notFound } from 'next/navigation'
import { api } from '@/lib/api'
import { NfsePanel } from '@/app/(admin)/orcamentos/[id]/nfse-panel'
import { ReceberPanel } from '@/app/(admin)/orcamentos/[id]/receber-panel'
import { NotasProdutoPanel } from './notas-produto-panel'
import { NumeroVenda } from './numero-venda'
import type { ConfigNfe, NotaProduto } from '@/lib/nfe'
import type { NotaFiscal, SugestaoNota } from '@/lib/nfse'
import type { OrcamentoCompleto } from '@/lib/orcamento'
import type { Devolucao } from '@/lib/compras'

type Venda = {
  id: string; numero: number; status: 'ativa' | 'cancelada'; titulo: string; total: number; criadoEm: string
  cliente: { id: string; razaoSocial: string; nomeFantasia: string | null }
  orcamento: { id: string; numero: number } | null
}

const brl = (v: number | string) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default async function VendaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let venda: Venda
  try { venda = await api.get<Venda>(`/vendas/${id}`) } catch { notFound() }
  const orcId = venda.orcamento?.id
  const orc = orcId ? await api.get<OrcamentoCompleto>(`/orcamentos/${orcId}`).catch(() => null) : null
  const ativa = venda.status === 'ativa'

  // Notas e recebimentos (ocultos se o usuário não tem o módulo financeiro)
  const nfse = ativa && orcId
    ? await Promise.all([
        api.get<SugestaoNota>(`/notas-fiscais/sugestao/orcamento/${orcId}`),
        api.get<{ itens: NotaFiscal[] }>(`/notas-fiscais?orcamentoId=${orcId}&limite=50`),
      ]).then(([sugestao, r]) => ({ sugestao, notas: r.itens })).catch(() => null)
    : null
  const receber = ativa && orcId
    ? await api.get<{ itens: any[] }>(`/financeiro/lancamentos?orcamentoId=${orcId}&status=todos&limite=100`).catch(() => null)
    : null

  const prod = ativa
    ? await Promise.all([
        api.get<NotaProduto[]>(`/notas-produto?vendaId=${id}`),
        api.get<ConfigNfe>('/fiscal/nfe-config'),
      ]).then(([r, cfg]) => ({ notas: r, cfg })).catch(() => null)
    : null

  const devolucoes = await api.get<Devolucao[]>(`/devolucoes?vendaId=${id}`).catch(() => [] as Devolucao[])

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <Link href="/vendas" className="text-sm text-gray-500 hover:text-primary">← Vendas</Link>
        <div className="flex items-center gap-2 mt-2">
          <NumeroVenda id={venda.id} numero={venda.numero} />
          <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${ativa ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{ativa ? 'Ativa' : 'Cancelada'}</span>
        </div>
        <h1 className="text-xl font-bold text-gray-900 mt-1">{venda.titulo}</h1>
        <p className="text-sm text-gray-500">
          {venda.cliente.nomeFantasia ?? venda.cliente.razaoSocial} · {new Date(venda.criadoEm).toLocaleDateString('pt-BR')} · <span className="font-medium text-gray-900">{brl(venda.total)}</span>
          {venda.orcamento && <> · origem: <Link href={`/orcamentos/${venda.orcamento.id}`} className="text-primary hover:underline">Orçamento #{String(venda.orcamento.numero).padStart(4, '0')}</Link></>}
        </p>
      </div>

      {!ativa && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
          Esta venda foi cancelada porque o orçamento deixou de estar aprovado. Se o orçamento voltar a ser aprovado, a venda volta a ficar ativa.
        </div>
      )}

      {ativa && (
        <div className="bg-white border border-border rounded-lg px-5 py-4">
          <p className="text-sm font-semibold text-gray-900">Nota fiscal</p>
          <div className="flex flex-wrap gap-2 mt-2" role="list" aria-label="Tipo de nota">
            <a role="listitem" href="#nfse" className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary text-white hover:bg-primary/90">Emitir NFS-e · serviços</a>
            <Link role="listitem" href={`/vendas/${id}/emitir?modelo=55`} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-gray-700 hover:bg-gray-50">Emitir NF-e · produtos</Link>
            <Link role="listitem" href={`/vendas/${id}/emitir?modelo=65`} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-gray-700 hover:bg-gray-50">Emitir NFC-e · consumidor</Link>
          </div>
        </div>
      )}

      {nfse && orcId && <div id="nfse" className="scroll-mt-4"><NfsePanel orcamentoId={orcId} clienteNome={nfse.sugestao.tomador.nome} sugestao={nfse.sugestao} notas={nfse.notas} /></div>}
      {prod && <NotasProdutoPanel vendaId={id} notas={prod.notas} pronta={prod.cfg.pronta} pendencias={prod.cfg.pendencias} />}
      {receber && orcId && <ReceberPanel orcamentoId={orcId} lancamentos={receber.itens} />}

      {orc && (
        <div className="bg-white border border-border rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-border flex items-center justify-between"><h2 className="text-sm font-semibold text-gray-900">Itens</h2>
            {ativa && <Link href={`/vendas/${id}/devolver`} className="text-xs font-medium text-primary hover:underline">Registrar devolução</Link>}</div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-border">
              {orc.itens.map((i) => (
                <tr key={i.id}>
                  <td className="px-5 py-2.5 text-gray-900">{i.descricao} <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">{i.categoria === 'peca' ? 'Material' : 'Serviço'}</span></td>
                  <td className="px-3 py-2.5 text-right text-gray-500">{i.quantidade} {i.unidade}</td>
                  <td className="px-5 py-2.5 text-right font-medium text-gray-900">{brl(Number(i.quantidade) * Number(i.precoUnitario))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {devolucoes.length > 0 && (
        <div className="bg-white border border-border rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-border"><h2 className="text-sm font-semibold text-gray-900">Devoluções</h2></div>
          <ul className="divide-y divide-border">
            {devolucoes.map((d) => (
              <li key={d.id} className="px-5 py-3 text-sm">
                <div className="flex justify-between gap-3"><span className="font-medium text-gray-900">Devolução #{String(d.numero).padStart(4, '0')} · {new Date(d.data).toLocaleDateString('pt-BR')}</span><span className="font-semibold text-gray-900">{brl(d.total)}</span></div>
                <p className="text-gray-600 mt-0.5">{d.itens.map((i) => `${i.quantidade} ${i.unidade} ${i.descricao}${i.voltaEstoque ? ' (voltou ao estoque)' : ''}`).join(' · ')}</p>
                {d.motivo && <p className="text-xs text-gray-500 mt-0.5">Motivo: {d.motivo}</p>}
                {d.acaoFinanceira === 'reembolso' && <p className="text-xs text-amber-700 mt-0.5">Reembolso lançado em contas a pagar.</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
