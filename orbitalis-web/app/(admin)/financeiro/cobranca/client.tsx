'use client'
import { useState, useTransition } from 'react'
import { Campo, inputCls } from '@/components/ui/modal'
import { salvarCobranca } from './actions'

export type ConfigCobranca = { pixChave: string | null; pixBeneficiario: string | null; pixCidade: string | null; instrucoes: string | null; multaPercentual: number; jurosMensalPercentual: number }

export function CobrancaClient({ cfg }: { cfg: ConfigCobranca }) {
  const [f, setF] = useState({ pixChave: cfg.pixChave ?? '', pixBeneficiario: cfg.pixBeneficiario ?? '', pixCidade: cfg.pixCidade ?? '', instrucoes: cfg.instrucoes ?? '', multa: String(cfg.multaPercentual), juros: String(cfg.jurosMensalPercentual) })
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const [pend, iniciar] = useTransition()
  const n = (s: string) => parseFloat(s.replace(',', '.')) || 0
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null); setOk(false)
    iniciar(async () => {
      const r = await salvarCobranca({ pixChave: f.pixChave, pixBeneficiario: f.pixBeneficiario, pixCidade: f.pixCidade, instrucoes: f.instrucoes, multaPercentual: n(f.multa), jurosMensalPercentual: n(f.juros) })
      if (!r.ok) setErro(r.erro); else setOk(true)
    })
  }
  return (
    <form onSubmit={salvar} className="max-w-2xl space-y-5">
      <p className="text-sm text-gray-500">Defina como seus clientes pagam. Em <strong>A receber</strong>, o botão <strong>Fatura</strong> gera um PDF com o valor (atualizado se estiver vencida), QR Code e PIX copia e cola — sem precisar de convênio com banco.</p>
      <section className="bg-white border border-border rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-gray-900">PIX</h2>
        <Campo rotulo="Chave PIX" dica="CPF/CNPJ, e-mail, telefone com +55 ou chave aleatória"><input value={f.pixChave} onChange={(e) => setF({ ...f, pixChave: e.target.value })} className={inputCls} /></Campo>
        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Nome do recebedor" dica="Até 25 caracteres, como no banco"><input maxLength={25} value={f.pixBeneficiario} onChange={(e) => setF({ ...f, pixBeneficiario: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="Cidade" dica="Até 15 caracteres"><input maxLength={15} value={f.pixCidade} onChange={(e) => setF({ ...f, pixCidade: e.target.value })} className={inputCls} /></Campo>
        </div>
      </section>
      <section className="bg-white border border-border rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-gray-900">Atraso e instruções</h2>
        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Multa por atraso (%)" dica="Cobrada uma vez"><input inputMode="decimal" value={f.multa} onChange={(e) => setF({ ...f, multa: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="Juros ao mês (%)" dica="Proporcional aos dias de atraso"><input inputMode="decimal" value={f.juros} onChange={(e) => setF({ ...f, juros: e.target.value })} className={inputCls} /></Campo>
        </div>
        <Campo rotulo="Instruções na fatura" dica="Dados bancários alternativos, condições, contato"><textarea rows={4} maxLength={2000} value={f.instrucoes} onChange={(e) => setF({ ...f, instrucoes: e.target.value })} className={`${inputCls} resize-none`} /></Campo>
      </section>
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      {ok && <p role="status" className="text-sm text-green-800">Salvo.</p>}
      <div className="flex justify-end"><button disabled={pend} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pend ? 'Salvando…' : 'Salvar'}</button></div>
    </form>
  )
}
