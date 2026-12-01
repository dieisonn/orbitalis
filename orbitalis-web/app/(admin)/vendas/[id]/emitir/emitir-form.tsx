'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FORMAS_PAGAMENTO, type ItemRascunho, type Rascunho } from '@/lib/nfe'
import { emitirNota } from './actions'

const campo = 'w-full px-2 py-1.5 text-sm bg-white border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30'
const soNum = (s: string) => s.replace(/\D/g, '')
const num = (s: string | number) => Number(String(s).replace(',', '.')) || 0

export function EmitirForm({ rascunho, vendaId, regimeNormal }: { rascunho: Rascunho; vendaId: string; regimeNormal: boolean }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const nfe = rascunho.modelo === '55'
  const [itens, setItens] = useState<ItemRascunho[]>(rascunho.itens)
  const [dest, setDest] = useState({ doc: rascunho.destinatario.doc ?? '', nome: rascunho.destinatario.nome, indIE: rascunho.destinatario.indIE, ie: '', email: rascunho.destinatario.email ?? '' })
  const [end, setEnd] = useState({ cep: '', logradouro: '', numero: '', complemento: '', bairro: '', ibge: '', cidade: rascunho.destinatario.cidade ?? '', uf: rascunho.destinatario.uf ?? '' })
  const [pags, setPags] = useState(rascunho.pagamentos.map((p) => ({ tPag: p.tPag, valor: String(p.valor), descricao: p.descricao })))
  const [natureza, setNatureza] = useState(rascunho.naturezaOperacao)
  const [info, setInfo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)

  const total = itens.reduce((s, i) => s + Math.round(i.quantidade * i.valorUnitario * 100) / 100 - (i.desconto ?? 0), 0)
  const setItem = (n: number, p: Partial<ItemRascunho>) => setItens((l) => l.map((x, i) => (i === n ? { ...x, ...p } : x)))

  async function cep(v: string) {
    const d = soNum(v)
    if (d.length !== 8) return
    const r = await fetch(`/api/cep/${d}`).then((x) => (x.ok ? x.json() : null)).catch(() => null)
    if (r) setEnd((e) => ({ ...e, logradouro: e.logradouro || r.logradouro, bairro: e.bairro || r.bairro, cidade: r.cidade, uf: r.uf, ibge: r.ibge }))
  }

  function emitir() {
    setErro(null); setOk(null)
    const doc = soNum(dest.doc)
    const destinatario: Record<string, unknown> = { doc: doc || undefined, nome: dest.nome || undefined, indIE: dest.indIE, ie: dest.ie ? soNum(dest.ie) : undefined, email: dest.email || undefined }
    if (nfe) destinatario.endereco = { logradouro: end.logradouro, numero: end.numero, complemento: end.complemento || undefined, bairro: end.bairro, ibge: end.ibge, cidade: end.cidade, uf: end.uf.toUpperCase(), cep: soNum(end.cep) }
    const corpo = {
      modelo: rascunho.modelo, vendaId, clienteId: rascunho.clienteId, naturezaOperacao: natureza, destinatario, infoComplementar: info || undefined,
      itens: itens.map((i) => ({ ...i, ean: i.ean || undefined, cest: i.cest || undefined, desconto: i.desconto || undefined, csosn: regimeNormal ? undefined : i.csosn, cst: regimeNormal ? i.cst : undefined })),
      pagamentos: pags.map((p) => ({ tPag: p.tPag, valor: num(p.valor), descricao: p.tPag === '99' ? p.descricao || 'Outros' : undefined })),
    }
    iniciar(async () => {
      const r = await emitirNota(corpo, vendaId)
      if (!r.ok) setErro(r.erro)
      else if (r.nota.status === 'autorizada') { setOk('Nota autorizada.'); router.push(`/vendas/${vendaId}`) }
      else { setErro(`${r.nota.cStat ?? ''} ${r.nota.motivo ?? 'Nota não autorizada'}`.trim()); }
    })
  }

  return (
    <div className="space-y-5">
      {rascunho.avisos.length > 0 && <ul className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3 list-disc pl-6">{rascunho.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}

      <section className="bg-white border border-border rounded-lg p-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">{nfe ? 'Destinatário' : 'Consumidor (opcional)'}</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="text-xs text-gray-600">CPF/CNPJ<input className={campo} value={dest.doc} onChange={(e) => setDest({ ...dest, doc: e.target.value })} /></label>
          <label className="text-xs text-gray-600 sm:col-span-2">Nome / razão social<input className={campo} value={dest.nome} onChange={(e) => setDest({ ...dest, nome: e.target.value })} /></label>
          {nfe && <>
            <label className="text-xs text-gray-600">Contribuinte ICMS
              <select className={campo} value={dest.indIE} onChange={(e) => setDest({ ...dest, indIE: e.target.value as '1' | '2' | '9' })}>
                <option value="9">Não contribuinte</option><option value="1">Contribuinte (com IE)</option><option value="2">Isento de IE</option>
              </select></label>
            {dest.indIE === '1' && <label className="text-xs text-gray-600">Inscrição estadual<input className={campo} value={dest.ie} onChange={(e) => setDest({ ...dest, ie: e.target.value })} /></label>}
            <label className="text-xs text-gray-600">E-mail<input className={campo} value={dest.email} onChange={(e) => setDest({ ...dest, email: e.target.value })} /></label>
            <label className="text-xs text-gray-600">CEP<input className={campo} value={end.cep} onChange={(e) => setEnd({ ...end, cep: e.target.value })} onBlur={(e) => cep(e.target.value)} /></label>
            <label className="text-xs text-gray-600 sm:col-span-2">Logradouro<input className={campo} value={end.logradouro} onChange={(e) => setEnd({ ...end, logradouro: e.target.value })} /></label>
            <label className="text-xs text-gray-600">Número<input className={campo} value={end.numero} onChange={(e) => setEnd({ ...end, numero: e.target.value })} /></label>
            <label className="text-xs text-gray-600">Complemento<input className={campo} value={end.complemento} onChange={(e) => setEnd({ ...end, complemento: e.target.value })} /></label>
            <label className="text-xs text-gray-600">Bairro<input className={campo} value={end.bairro} onChange={(e) => setEnd({ ...end, bairro: e.target.value })} /></label>
            <label className="text-xs text-gray-600">Cidade<input className={campo} value={end.cidade} onChange={(e) => setEnd({ ...end, cidade: e.target.value })} /></label>
            <label className="text-xs text-gray-600">UF<input maxLength={2} className={campo} value={end.uf} onChange={(e) => setEnd({ ...end, uf: e.target.value.toUpperCase() })} /></label>
            <label className="text-xs text-gray-600">Código IBGE do município<input inputMode="numeric" className={campo} value={end.ibge} onChange={(e) => setEnd({ ...end, ibge: soNum(e.target.value) })} /></label>
          </>}
        </div>
      </section>

      <section className="bg-white border border-border rounded-lg overflow-x-auto">
        <div className="px-4 py-3 border-b border-border"><h2 className="text-sm font-semibold text-gray-900">Itens</h2></div>
        <table className="w-full text-xs min-w-[760px]">
          <thead><tr className="text-left text-gray-500"><th className="px-3 py-2">Descrição</th><th>NCM</th><th>CFOP</th><th>{regimeNormal ? 'CST' : 'CSOSN'}</th><th>Qtd</th><th>Unit.</th><th className="pr-3 text-right">Total</th></tr></thead>
          <tbody className="divide-y divide-border">
            {itens.map((i, n) => (
              <tr key={n}>
                <td className="px-3 py-2"><input className={campo} value={i.descricao} onChange={(e) => setItem(n, { descricao: e.target.value })} /></td>
                <td className="px-1"><input className={`${campo} w-24`} value={i.ncm} onChange={(e) => setItem(n, { ncm: soNum(e.target.value) })} /></td>
                <td className="px-1"><input className={`${campo} w-16`} value={i.cfop} onChange={(e) => setItem(n, { cfop: soNum(e.target.value) })} /></td>
                <td className="px-1"><input className={`${campo} w-16`} value={(regimeNormal ? i.cst : i.csosn) ?? ''} onChange={(e) => setItem(n, regimeNormal ? { cst: e.target.value } : { csosn: e.target.value })} /></td>
                <td className="px-1"><input className={`${campo} w-16`} inputMode="decimal" value={i.quantidade} onChange={(e) => setItem(n, { quantidade: num(e.target.value) })} /></td>
                <td className="px-1"><input className={`${campo} w-24`} inputMode="decimal" value={i.valorUnitario} onChange={(e) => setItem(n, { valorUnitario: num(e.target.value) })} /></td>
                <td className="pr-3 text-right whitespace-nowrap">{(i.quantidade * i.valorUnitario - (i.desconto ?? 0)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {itens.some((i) => i.ncm.length !== 8) && <p className="px-4 py-2 text-xs text-amber-700">Preencha o NCM (8 dígitos) de todos os itens. Ele pode ficar salvo no cadastro do produto.</p>}
      </section>

      <section className="bg-white border border-border rounded-lg p-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">Pagamento</h2>
        {pags.map((p, n) => (
          <div key={n} className="flex gap-2 items-center">
            <select className={campo} value={p.tPag} onChange={(e) => setPags((l) => l.map((x, i) => (i === n ? { ...x, tPag: e.target.value } : x)))}>
              {FORMAS_PAGAMENTO.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
            <input className={`${campo} w-32`} inputMode="decimal" value={p.valor} onChange={(e) => setPags((l) => l.map((x, i) => (i === n ? { ...x, valor: e.target.value } : x)))} />
            {pags.length > 1 && <button type="button" className="text-xs text-red-600" onClick={() => setPags((l) => l.filter((_, i) => i !== n))}>remover</button>}
          </div>
        ))}
        <button type="button" className="text-xs text-primary hover:underline" onClick={() => setPags((l) => [...l, { tPag: '01', valor: '0', descricao: undefined as string | undefined }])}>+ forma de pagamento</button>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-xs text-gray-600">Natureza da operação<input className={campo} value={natureza} onChange={(e) => setNatureza(e.target.value)} /></label>
          <label className="text-xs text-gray-600">Informações complementares<input className={campo} value={info} onChange={(e) => setInfo(e.target.value)} /></label>
        </div>
      </section>

      <div className="flex items-center gap-4">
        <button type="button" onClick={emitir} disabled={pendente} className="px-5 py-2.5 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90 disabled:opacity-60">{pendente ? 'Enviando à SEFAZ…' : 'Emitir nota'}</button>
        <span className="text-sm text-gray-600">Total: <strong>{total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></span>
        {erro && <span role="alert" className="text-sm text-red-600">{erro}</span>}
        {ok && <span role="status" className="text-sm text-green-700">{ok}</span>}
      </div>
    </div>
  )
}
