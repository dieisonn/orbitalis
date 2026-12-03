'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Ban } from 'lucide-react'
import { registrarAviso } from './actions'

type Aviso = { id: string; tipo: 'recusa' | 'alerta'; categoria: string | null; mensagem: string; criadoEm: string; resolvidoEm: string | null }
const CATEGORIAS = [['endereco', 'Endereço'], ['cliente', 'Nome do cliente'], ['horario', 'Horário'], ['outro', 'Outro']] as const

/** O técnico responsável da O.S. avisa a equipe: Recusa (impossível realizar) ou Alerta (algo pode estar incorreto). */
export function AvisosResponsavel({ osId, avisos }: { osId: string; avisos: Aviso[] }) {
  const router = useRouter()
  const [tipo, setTipo] = useState<'recusa' | 'alerta' | null>(null)
  const [texto, setTexto] = useState('')
  const [categoria, setCategoria] = useState('endereco')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, start] = useTransition()

  function enviar() {
    if (!tipo) return
    setErro(null)
    start(async () => {
      const r = await registrarAviso(osId, tipo, texto, tipo === 'alerta' ? categoria : undefined)
      if (!r.ok) { setErro(r.error); return }
      setTipo(null); setTexto(''); router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => { setTipo('recusa'); setErro(null) }} className="flex items-center justify-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100">
          <Ban size={15} /> Recusar O.S.
        </button>
        <button type="button" onClick={() => { setTipo('alerta'); setErro(null) }} className="flex items-center justify-center gap-1.5 rounded-xl border border-yellow-300 bg-yellow-50 px-3 py-2.5 text-sm font-semibold text-yellow-800 hover:bg-yellow-100">
          <AlertTriangle size={15} /> Enviar alerta
        </button>
      </div>

      {tipo && (
        <div className={`rounded-xl border p-3 space-y-2 ${tipo === 'recusa' ? 'border-red-300 bg-red-50' : 'border-yellow-300 bg-yellow-50'}`}>
          <p className={`text-sm font-semibold ${tipo === 'recusa' ? 'text-red-800' : 'text-yellow-900'}`}>{tipo === 'recusa' ? 'Recusar esta O.S.' : 'Enviar alerta'}</p>
          <p className="text-xs text-gray-600">
            {tipo === 'recusa' ? 'Use só quando algo tornou IMPOSSÍVEL realizar o serviço. Informe o motivo.' : 'Avise se algo pode estar incorreto: endereço, nome do cliente, horário etc.'}
          </p>
          {tipo === 'alerta' && (
            <select aria-label="Sobre o quê" value={categoria} onChange={(e) => setCategoria(e.target.value)} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
              {CATEGORIAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          )}
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={2000} placeholder={tipo === 'recusa' ? 'Motivo da recusa' : 'Descreva o que parece incorreto'} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
          {erro && <p className="text-xs text-red-600">{erro}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={pendente} onClick={enviar} className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${tipo === 'recusa' ? 'bg-red-600 hover:bg-red-700' : 'bg-yellow-600 hover:bg-yellow-700'}`}>{pendente ? 'Enviando…' : 'Enviar'}</button>
            <button type="button" onClick={() => setTipo(null)} className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-600">Cancelar</button>
          </div>
        </div>
      )}

      {avisos.map((a) => (
        <div key={a.id} className={`rounded-xl border px-3 py-2 text-xs ${a.resolvidoEm ? 'border-border bg-gray-50 text-gray-500' : a.tipo === 'recusa' ? 'border-red-300 bg-red-50 text-red-900' : 'border-yellow-300 bg-yellow-50 text-yellow-900'}`}>
          <p className="font-semibold">{a.tipo === 'recusa' ? 'Recusa enviada' : 'Alerta enviado'}{a.resolvidoEm ? ' · resolvido' : ''}</p>
          <p className="whitespace-pre-wrap">{a.mensagem}</p>
        </div>
      ))}
    </div>
  )
}
