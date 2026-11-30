'use client'
import { useState, useTransition } from 'react'
import { assinar, cancelarAssinatura } from './actions'

export function AcoesAssinatura({ temAssinatura, status, configurada }: { temAssinatura: boolean; status: string; configurada: boolean }) {
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState('')
  const [precisaDados, setPrecisaDados] = useState(false)
  const [cpfCnpj, setCpfCnpj] = useState('')
  const [email, setEmail] = useState('')

  function criar() {
    setErro('')
    iniciar(async () => {
      const r = await assinar({ cpfCnpj: cpfCnpj || undefined, email: email || undefined })
      if (!r.ok) {
        setErro(r.erro)
        if (/CNPJ|e-mail/i.test(r.erro)) setPrecisaDados(true)
        return
      }
      if (r.urlFatura) window.location.href = r.urlFatura
    })
  }

  function cancelar() {
    if (!window.confirm('Cancelar a renovação? O acesso continua até o fim do período já pago.')) return
    setErro('')
    iniciar(async () => {
      const r = await cancelarAssinatura()
      if (!r.ok) setErro(r.erro)
    })
  }

  if (!configurada) {
    return <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">A cobrança ainda não está disponível. Fale com o suporte do Orbitalis.</p>
  }

  return (
    <div className="space-y-3">
      {precisaDados && (
        <div className="grid sm:grid-cols-2 gap-3">
          <input value={cpfCnpj} onChange={(e) => setCpfCnpj(e.target.value)} placeholder="CNPJ ou CPF da empresa" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail para receber as faturas" type="email" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {(!temAssinatura || status === 'cancelada') && (
          <button onClick={criar} disabled={pendente} className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50">
            {pendente ? 'Aguarde…' : status === 'cancelada' ? 'Reativar assinatura' : 'Assinar agora'}
          </button>
        )}
        {temAssinatura && status !== 'cancelada' && (
          <button onClick={cancelar} disabled={pendente} className="px-4 py-2.5 rounded-xl border border-gray-300 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50">
            Cancelar renovação
          </button>
        )}
      </div>
      {erro && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}
    </div>
  )
}
