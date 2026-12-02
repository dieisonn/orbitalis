'use client'
import { useState, useTransition } from 'react'
import { Campo, inputCls } from '@/components/ui/modal'
import { brl, dataBr } from '@/lib/financeiro'
import { gerarRemessa, salvarContaCobranca, validarContaCobranca, type ContaCobranca, type DadosConta, type PendenteRemessa } from './actions'

const BANCOS = [
  { codigo: '237', nome: 'Bradesco' },
  { codigo: '341', nome: 'Itaú' },
  { codigo: '033', nome: 'Santander' },
  { codigo: '001', nome: 'Banco do Brasil' },
]
// O que cada banco pede (rótulos e dicas seguem o termo usado pelo próprio banco)
const CAMPOS: Record<string, { agenciaDv?: boolean; contaDv?: boolean; carteira: string; dicaCarteira: string; convenio?: [string, string]; variacao?: boolean; beneficiario?: boolean; dicaConta: string }> = {
  '237': { contaDv: true, carteira: 'Carteira', dicaCarteira: '2 dígitos, ex.: 09', convenio: ['Código da empresa', 'Fornecido pelo Bradesco (até 20 dígitos)'], dicaConta: 'Até 7 dígitos, sem o dígito' },
  '341': { carteira: 'Carteira', dicaCarteira: '3 dígitos, ex.: 109', dicaConta: 'Agência com 4 e conta com 5 dígitos, sem o dígito' },
  '033': { carteira: 'Modalidade', dicaCarteira: '101 (Cobrança Rápida) ou 104 (Eletrônica)', convenio: ['Código de transmissão', '20 dígitos, fornecido pelo Santander'], beneficiario: true, dicaConta: 'Conta com o dígito, como no cadastro do banco' },
  '001': { agenciaDv: true, contaDv: true, carteira: 'Carteira', dicaCarteira: '2 dígitos, ex.: 17', convenio: ['Convênio de cobrança', '7 dígitos'], variacao: true, dicaConta: 'Conta e agência com seus dígitos separados' },
}
const vazio = (banco: string): DadosConta => ({ banco, agencia: '', agenciaDv: '', conta: '', contaDv: '', carteira: '', variacaoCarteira: '', convenio: '', codigoBeneficiario: '' })
const deConta = (c: ContaCobranca): DadosConta => ({ banco: c.banco, agencia: c.agencia, agenciaDv: c.agenciaDv ?? '', conta: c.conta, contaDv: c.contaDv ?? '', carteira: c.carteira, variacaoCarteira: c.variacaoCarteira ?? '', convenio: c.convenio ?? '', codigoBeneficiario: c.codigoBeneficiario ?? '' })

export function BancoCobranca({ contas, pendentes }: { contas: ContaCobranca[]; pendentes: PendenteRemessa[] }) {
  const [f, setF] = useState<DadosConta>(contas[0] ? deConta(contas[0]) : vazio('237'))
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [pend, iniciar] = useTransition()
  const [contaRem, setContaRem] = useState(contas[0]?.id ?? '')
  const [marcados, setMarcados] = useState<Set<string> | null>(null)
  const c = CAMPOS[f.banco]

  function trocarBanco(banco: string) {
    const ex = contas.find((x) => x.banco === banco)
    setF(ex ? deConta(ex) : vazio(banco)); setErro(null); setOk(null)
  }
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null); setOk(null)
    iniciar(async () => { const r = await salvarContaCobranca(f); if (!r.ok) setErro(r.erro); else setOk('Conta salva. Ela fica como "não testada" até você confirmar o primeiro envio.') })
  }

  const doConta = pendentes.filter((p) => !contaRem || p.contaCobrancaId === contaRem)
  const sel = marcados ?? new Set(doConta.map((p) => p.id))
  function alternar(id: string) { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setMarcados(n) }
  function remessa() {
    setErro(null); setOk(null)
    iniciar(async () => {
      const ids = doConta.filter((p) => sel.has(p.id)).map((p) => p.id)
      const r = await gerarRemessa(contaRem, ids)
      if (!r.ok) { setErro(r.erro); return }
      const url = URL.createObjectURL(new Blob([r.conteudo], { type: 'text/plain;charset=iso-8859-1' }))
      const a = document.createElement('a'); a.href = url; a.download = r.nome; a.click(); URL.revokeObjectURL(url)
      setMarcados(null); setOk(`Remessa ${r.nome} gerada com ${r.titulos} título(s). Envie o arquivo pelo internet banking ou gerenciador financeiro do banco.`)
    })
  }

  return (
    <div className="max-w-2xl space-y-5">
      <section className="bg-white border border-border rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">Boleto registrado e remessa (CNAB 400)</h2>
          <p className="text-sm text-gray-500 mt-1">Para Bradesco, Itaú, Santander e Banco do Brasil. Os dados vêm do contrato de cobrança da sua empresa com o banco. Em <strong>A receber</strong>, o botão <strong>Boleto</strong> reserva o nosso número e gera o PDF; depois você envia a <strong>remessa</strong> ao banco para registrar.</p>
        </div>
        <form onSubmit={salvar} className="space-y-4">
          <Campo rotulo="Banco"><select value={f.banco} onChange={(e) => trocarBanco(e.target.value)} className={inputCls}>{BANCOS.map((b) => <option key={b.codigo} value={b.codigo}>{b.nome} ({b.codigo})</option>)}</select></Campo>
          <div className="grid grid-cols-4 gap-4">
            <Campo rotulo="Agência"><input inputMode="numeric" value={f.agencia} onChange={(e) => setF({ ...f, agencia: e.target.value })} className={inputCls} /></Campo>
            {c.agenciaDv ? <Campo rotulo="Dígito"><input maxLength={1} value={f.agenciaDv} onChange={(e) => setF({ ...f, agenciaDv: e.target.value })} className={inputCls} /></Campo> : <div />}
            <Campo rotulo="Conta" dica={c.dicaConta}><input inputMode="numeric" value={f.conta} onChange={(e) => setF({ ...f, conta: e.target.value })} className={inputCls} /></Campo>
            {c.contaDv ? <Campo rotulo="Dígito"><input maxLength={2} value={f.contaDv} onChange={(e) => setF({ ...f, contaDv: e.target.value })} className={inputCls} /></Campo> : <div />}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Campo rotulo={c.carteira} dica={c.dicaCarteira}><input inputMode="numeric" value={f.carteira} onChange={(e) => setF({ ...f, carteira: e.target.value })} className={inputCls} /></Campo>
            {c.variacao && <Campo rotulo="Variação da carteira" dica="3 dígitos, ex.: 019"><input inputMode="numeric" maxLength={3} value={f.variacaoCarteira} onChange={(e) => setF({ ...f, variacaoCarteira: e.target.value })} className={inputCls} /></Campo>}
          </div>
          {c.convenio && <Campo rotulo={c.convenio[0]} dica={c.convenio[1]}><input inputMode="numeric" value={f.convenio} onChange={(e) => setF({ ...f, convenio: e.target.value })} className={inputCls} /></Campo>}
          {c.beneficiario && <Campo rotulo="Código do beneficiário" dica="7 dígitos, usado no código de barras"><input inputMode="numeric" maxLength={7} value={f.codigoBeneficiario} onChange={(e) => setF({ ...f, codigoBeneficiario: e.target.value })} className={inputCls} /></Campo>}
          <div className="flex justify-end"><button disabled={pend} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pend ? 'Salvando…' : 'Salvar conta'}</button></div>
        </form>
        {contas.length > 0 && (
          <ul className="divide-y divide-border border border-border rounded-lg">
            {contas.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span><strong>{x.nomeBanco}</strong> · ag {x.agencia} · conta {x.conta}{x.contaDv ? `-${x.contaDv}` : ''} · cart. {x.carteira}</span>
                <span className="flex items-center gap-2">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${x.validadoEm ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>{x.validadoEm ? 'Testada com o banco' : 'Ainda não testada'}</span>
                  <button type="button" disabled={pend} onClick={() => iniciar(async () => { await validarContaCobranca(x.id, !x.validadoEm) })} className="text-xs text-primary hover:underline">{x.validadoEm ? 'Desmarcar' : 'Marcar como testada'}</button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {contas.some((x) => !x.validadoEm) && <p className="text-xs text-gray-500">Antes de usar de verdade, envie uma remessa com um único título e confirme com o gerente que o banco registrou. Só então marque a conta como testada.</p>}
      </section>

      {contas.length > 0 && (
        <section className="bg-white border border-border rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-gray-900">Remessa para o banco</h2>
          {contas.length > 1 && <Campo rotulo="Conta de cobrança"><select value={contaRem} onChange={(e) => { setContaRem(e.target.value); setMarcados(null) }} className={inputCls}>{contas.map((x) => <option key={x.id} value={x.id}>{x.nomeBanco}</option>)}</select></Campo>}
          {doConta.length === 0 ? <p className="text-sm text-gray-500">Nenhum boleto aguardando envio. Gere o boleto em A receber e ele aparece aqui.</p> : (
            <>
              <ul className="divide-y divide-border border border-border rounded-lg">
                {doConta.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <input type="checkbox" checked={sel.has(p.id)} onChange={() => alternar(p.id)} aria-label={`Incluir ${p.descricao}`} />
                    <span className="flex-1 truncate">{p.cliente ? `${p.cliente} · ` : ''}{p.descricao}</span>
                    <span className="text-gray-500 whitespace-nowrap">{dataBr(p.vencimento)}</span>
                    <span className="font-medium whitespace-nowrap">{brl(p.valor)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end"><button type="button" disabled={pend || !sel.size} onClick={remessa} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pend ? 'Gerando…' : `Gerar remessa (${doConta.filter((p) => sel.has(p.id)).length})`}</button></div>
            </>
          )}
        </section>
      )}
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      {ok && <p role="status" className="text-sm text-green-800">{ok}</p>}
    </div>
  )
}
