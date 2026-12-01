'use client'
import { useState, useTransition } from 'react'
import { Campo, inputCls } from '@/components/ui/modal'
import { inutilizar } from './actions'

export function InutilizacaoClient() {
  const [f, setF] = useState({ modelo: '55' as '55' | '65', serie: '1', inicio: '', fim: '', justificativa: '' })
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const [pend, iniciar] = useTransition()
  function enviar(e: React.FormEvent) {
    e.preventDefault(); setErro(null); setOk(false)
    const inicio = parseInt(f.inicio), fim = parseInt(f.fim || f.inicio)
    if (!confirm(`Inutilizar ${f.modelo === '65' ? 'NFC-e' : 'NF-e'} série ${f.serie}, números ${inicio} a ${fim}? Isso não pode ser desfeito.`)) return
    iniciar(async () => {
      const r = await inutilizar({ modelo: f.modelo, serie: parseInt(f.serie), inicio, fim, justificativa: f.justificativa })
      if (!r.ok) { setErro(r.erro); return }
      setOk(true); setF({ ...f, inicio: '', fim: '', justificativa: '' })
    })
  }
  return (
    <form onSubmit={enviar} className="bg-white border border-border rounded-xl p-5 space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Campo rotulo="Modelo"><select value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value as '55' | '65' })} className={inputCls}><option value="55">NF-e (55)</option><option value="65">NFC-e (65)</option></select></Campo>
        <Campo rotulo="Série"><input required inputMode="numeric" value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value.replace(/\D/g, '') })} className={inputCls} /></Campo>
        <Campo rotulo="Número inicial"><input required inputMode="numeric" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value.replace(/\D/g, '') })} className={inputCls} /></Campo>
        <Campo rotulo="Número final" dica="Vazio = só o inicial"><input inputMode="numeric" value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value.replace(/\D/g, '') })} className={inputCls} /></Campo>
      </div>
      <Campo rotulo="Justificativa (mín. 15 caracteres)"><input required minLength={15} maxLength={255} value={f.justificativa} onChange={(e) => setF({ ...f, justificativa: e.target.value })} className={inputCls} /></Campo>
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      {ok && <p role="status" className="text-sm text-green-800">Numeração inutilizada na SEFAZ.</p>}
      <div className="flex justify-end"><button disabled={pend} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pend ? 'Enviando à SEFAZ…' : 'Inutilizar numeração'}</button></div>
    </form>
  )
}
