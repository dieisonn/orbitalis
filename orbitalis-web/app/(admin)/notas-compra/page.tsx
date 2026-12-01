import Link from 'next/link'
import { FileInput } from 'lucide-react'
import { api } from '@/lib/api'
import { ImportarXml } from './importar-xml'
import { AcoesNota } from './acoes-nota'
import { BuscarSefaz } from './buscar-sefaz'
import { Paginacao } from '@/components/ui/paginacao'
import { lerPaginacao } from '@/lib/paginacao'

type Nota = {
  id: string; chave: string; numero: string | null; serie: string | null; emitenteNome: string | null; emitenteCnpj: string | null
  dataEmissao: string | null; valorTotal: number; origem: string; situacao: 'sem_xml' | 'pendente' | 'compra_gerada' | 'ignorada' | 'cancelada'
  manifestacao: string | null; compraGeradaEm: string | null
}
type EstadoSefaz = { certificado: boolean; sincronizadoEm: string | null; bloqueadoAte: string | null }
type Lista = { notas: Nota[]; contagem: Record<string, number>; total: number }

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const cnpj = (d: string | null) => (d && d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : (d ?? ''))
const SITUACOES: Record<string, { rotulo: string; cor: string }> = {
  pendente: { rotulo: 'Aguardando compra', cor: 'bg-amber-50 text-amber-800' },
  sem_xml: { rotulo: 'Sem XML', cor: 'bg-gray-100 text-gray-700' },
  compra_gerada: { rotulo: 'Compra gerada', cor: 'bg-green-50 text-green-700' },
  ignorada: { rotulo: 'Ignorada', cor: 'bg-gray-100 text-gray-500' },
  cancelada: { rotulo: 'Cancelada', cor: 'bg-red-50 text-red-700' },
}
const MANIF: Record<string, string> = { ciencia: 'Ciência dada', confirmada: 'Confirmada', desconhecida: 'Desconhecida', nao_realizada: 'Não realizada' }

export default async function NotasCompraPage({ searchParams }: { searchParams: Promise<{ q?: string; situacao?: string; de?: string; ate?: string; pagina?: string; limite?: string }> }) {
  const sp = await searchParams
  const q = (sp.q ?? '').trim()
  const situacao = ['pendente', 'sem_xml', 'compra_gerada', 'ignorada'].includes(sp.situacao ?? '') ? sp.situacao! : ''
  const data = (v?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v! : '')
  const de = data(sp.de), ate = data(sp.ate)
  const { pagina, limite } = lerPaginacao(sp.pagina, sp.limite)
  const qs = new URLSearchParams()
  qs.set('pagina', String(pagina)); qs.set('limite', String(limite))
  if (de) qs.set('de', de)
  if (ate) qs.set('ate', ate)
  if (q) qs.set('q', q)
  if (situacao) qs.set('situacao', situacao)
  const [{ notas, contagem, total }, estado] = await Promise.all([
    api.get<Lista>(`/notas-compra?${qs}`).catch(() => ({ notas: [], contagem: {}, total: 0 }) as Lista),
    api.get<EstadoSefaz>('/notas-compra/sefaz/estado').catch(() => ({ certificado: false, sincronizadoEm: null, bloqueadoAte: null }) as EstadoSefaz),
  ])
  const aba = (v: string, rotulo: string) => (
    <Link href={`/notas-compra?situacao=${v}${q ? `&q=${encodeURIComponent(q)}` : ''}${de ? `&de=${de}` : ''}${ate ? `&ate=${ate}` : ''}`} className={`px-3 py-1.5 text-sm rounded-lg border ${situacao === v ? 'bg-primary text-white border-primary' : 'border-border text-gray-600 hover:bg-white'}`}>
      {rotulo}{v && contagem[v] ? ` (${contagem[v]})` : ''}
    </Link>
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Notas de compras</h1>
          <p className="text-sm text-gray-500 mt-0.5 max-w-2xl">NF-e que seus fornecedores emitiram para a sua empresa. Importe o XML, confira os itens e gere a compra: o estoque é abastecido e as contas a pagar nascem juntas.</p>
        </div>
        <div className="flex flex-wrap items-start gap-4">
          <BuscarSefaz estado={estado} />
          <ImportarXml />
        </div>
      </div>

      <form className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar por fornecedor, número, CNPJ ou chave…" className="flex-1 min-w-56 px-3 py-2 text-sm bg-white border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30" />
        {situacao && <input type="hidden" name="situacao" value={situacao} />}
        <label className="text-xs text-gray-500 flex items-center gap-1">Emissão de <input type="date" name="de" defaultValue={de} className="px-2 py-1.5 text-sm bg-white border border-border rounded-lg" /></label>
        <label className="text-xs text-gray-500 flex items-center gap-1">até <input type="date" name="ate" defaultValue={ate} className="px-2 py-1.5 text-sm bg-white border border-border rounded-lg" /></label>
        <button className="px-4 py-2 text-sm font-medium border border-border rounded-lg bg-white hover:bg-surface">Buscar</button>
        {(q || de || ate || situacao) && <Link href="/notas-compra" className="text-sm text-primary hover:underline">Limpar filtros</Link>}
        <div className="flex flex-wrap gap-1.5 w-full">{aba('', 'Todas')}{aba('pendente', 'Aguardando compra')}{aba('compra_gerada', 'Compra gerada')}{aba('sem_xml', 'Sem XML')}{aba('ignorada', 'Ignoradas')}{aba('cancelada', 'Canceladas')}</div>
      </form>

      {notas.length === 0 ? (
        <div className="bg-white border border-dashed border-border rounded-xl py-14 text-center text-sm text-gray-500">
          <FileInput size={28} className="mx-auto text-gray-300 mb-2" aria-hidden />
          {q || situacao || de || ate ? 'Nenhuma nota encontrada com esses filtros.' : 'Nenhuma nota importada ainda. Use “Importar da SEFAZ” (traz as notas recentes) ou “Importar XML” para notas antigas.'}
        </div>
      ) : (
        <div className="bg-white border border-border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/20 text-xs text-gray-500">
                <th className="px-4 py-2.5 text-left font-medium">Emissão</th>
                <th className="px-4 py-2.5 text-left font-medium">Nota</th>
                <th className="px-4 py-2.5 text-left font-medium">Fornecedor</th>
                <th className="px-4 py-2.5 text-right font-medium">Valor</th>
                <th className="px-4 py-2.5 text-left font-medium">Situação</th>
                <th className="px-4 py-2.5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {notas.map((n) => {
                const s = SITUACOES[n.situacao]
                return (
                  <tr key={n.id} className="hover:bg-surface/60 align-top">
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{n.dataEmissao ? new Date(n.dataEmissao).toLocaleDateString('pt-BR') : '—'}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">NF {n.numero ?? '—'}{n.serie ? ` · série ${n.serie}` : ''}</p>
                      <p className="text-[11px] text-gray-400 font-mono break-all max-w-[16rem]">{n.chave}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-gray-900">{n.emitenteNome ?? '—'}</p>
                      <p className="text-xs text-gray-500">{cnpj(n.emitenteCnpj)}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-gray-900 whitespace-nowrap">{brl(n.valorTotal)}</td>
                    <td className="px-4 py-3 space-y-1"><span className={`text-[11px] px-2 py-0.5 rounded-full ${s.cor}`}>{s.rotulo}</span>{n.manifestacao && <p className="text-[11px] text-gray-500">{MANIF[n.manifestacao]}</p>}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-end gap-1.5">
                        {n.situacao === 'pendente' && <Link href={`/notas-compra/${n.id}`} className="px-3 py-1.5 text-xs font-semibold text-white bg-action rounded-md hover:bg-action/90">Gerar compra</Link>}
                        <AcoesNota id={n.id} situacao={n.situacao} temXml={n.situacao !== 'sem_xml'} manifestacao={n.manifestacao} />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {total > 0 && <Paginacao total={total} pagina={pagina} limite={limite} />}
    </div>
  )
}
