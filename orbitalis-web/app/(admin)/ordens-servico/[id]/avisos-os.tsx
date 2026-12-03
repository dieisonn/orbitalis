'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Ban, CalendarPlus } from 'lucide-react'
import { criarExtensaoOs, resolverAviso } from '../actions'

export type AvisoOs = {
  id: string; tipo: 'recusa' | 'alerta' | 'continuacao'; categoria: string | null; mensagem: string
  usuarioNome: string | null; criadoEm: string; resolvidoEm: string | null; resolvidoPorNome: string | null
}
const CATEGORIA: Record<string, string> = { endereco: 'Endereço', cliente: 'Nome do cliente', horario: 'Horário', outro: 'Outro' }
const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })

/** Recusas (vermelho) e alertas (amarelo) registrados pelo técnico responsável. Só a equipe interna vê. */
const AVALIACOES = [
  ['tempo_correto', 'Programada com o tempo correto', 'Houve imprevisto: o tempo previsto era adequado.'],
  ['tempo_insuficiente', 'Tempo programado insuficiente', 'A O.S. foi programada com menos tempo do que precisava.'],
  ['escopo_maior', 'Escopo maior que o previsto', 'O serviço se mostrou maior/diferente do que foi informado.'],
] as const

/** Extensão: nova O.S. que continua a primária, registrando se a programação original estava certa e por quê. */
function FormExtensao({ osId, tecnicoId, tecnicos, sugestao }: { osId: string; tecnicoId: string | null; tecnicos: { id: string; email: string; nome: string | null }[]; sugestao: string }) {
  const router = useRouter()
  const [data, setData] = useState('')
  const [ini, setIni] = useState('')
  const [fim, setFim] = useState('')
  const [tec, setTec] = useState(tecnicoId ?? '')
  const [aval, setAval] = useState('')
  const [motivo, setMotivo] = useState(sugestao)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, start] = useTransition()
  const campo = 'rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900'
  function criar() {
    setErro(null)
    if (!data) return setErro('Informe a data da extensão.')
    if (!aval) return setErro('Avalie a programação da O.S. original.')
    start(async () => {
      const r = await criarExtensaoOs(osId, { dataAgendamento: data, horaInicio: ini || undefined, horaFim: fim || undefined, tecnicoId: tec || undefined, avaliacao: aval, motivo })
      if (!r.ok) setErro(r.error); else router.push(`/ordens-servico/${r.id}`)
    })
  }
  return (
    <div className="mt-3 rounded-lg border border-orange-200 bg-white p-3 space-y-3 text-gray-800">
      <p className="text-sm font-semibold">Criar extensão da O.S.</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <label className="text-xs col-span-2 sm:col-span-1">Data<input type="date" value={data} onChange={(e) => setData(e.target.value)} className={`${campo} w-full mt-1`} /></label>
        <label className="text-xs">Início<input type="time" value={ini} onChange={(e) => setIni(e.target.value)} className={`${campo} w-full mt-1`} /></label>
        <label className="text-xs">Fim<input type="time" value={fim} onChange={(e) => setFim(e.target.value)} className={`${campo} w-full mt-1`} /></label>
        <label className="text-xs col-span-2 sm:col-span-1">Técnico responsável
          <select value={tec} onChange={(e) => setTec(e.target.value)} className={`${campo} w-full mt-1`}>
            <option value="">Sem técnico</option>
            {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome ?? t.email}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-xs font-semibold mb-1">A O.S. original foi programada com o tempo correto?</legend>
        {AVALIACOES.map(([v, t, d]) => (
          <label key={v} className="flex items-start gap-2 text-sm cursor-pointer">
            <input type="radio" name={`aval-${osId}`} checked={aval === v} onChange={() => setAval(v)} className="mt-1" />
            <span>{t}<span className="block text-xs text-gray-500">{d}</span></span>
          </label>
        ))}
      </fieldset>
      <label className="block text-xs font-semibold">Por que foi necessária uma nova O.S.?
        <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={2000} className={`${campo} w-full mt-1 font-normal`} />
      </label>
      {erro && <p className="text-xs text-red-600">{erro}</p>}
      <button type="button" disabled={pendente} onClick={criar} className="rounded-lg bg-orange-600 hover:bg-orange-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{pendente ? 'Criando…' : 'Criar extensão'}</button>
    </div>
  )
}

export function AvisosOs({ osId, avisos, tecnicoId = null, tecnicos = [] }: { osId: string; avisos: AvisoOs[]; tecnicoId?: string | null; tecnicos?: { id: string; email: string; nome: string | null }[] }) {
  const [abrirExt, setAbrirExt] = useState(false)
  const router = useRouter()
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  if (!avisos.length) return null
  const mudar = (a: AvisoOs) => start(async () => {
    setErro(null)
    const r = await resolverAviso(osId, a.id, !a.resolvidoEm)
    if (!r.ok) setErro(r.error); else router.refresh()
  })
  return (
    <div className="space-y-2">
      {avisos.map((a) => {
        const recusa = a.tipo === 'recusa'
        const cont = a.tipo === 'continuacao'
        const cor = a.resolvidoEm ? 'bg-gray-50 border-border text-gray-600' : recusa ? 'bg-red-50 border-red-300 text-red-900' : cont ? 'bg-orange-50 border-orange-300 text-orange-900' : 'bg-yellow-50 border-yellow-300 text-yellow-900'
        const Icone = recusa ? Ban : cont ? CalendarPlus : AlertTriangle
        return (
          <div key={a.id} className={`rounded-xl border px-4 py-3 text-sm ${cor}`}>
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold flex items-center gap-1.5">
                <Icone size={14} />
                {recusa ? 'Recusa do responsável' : cont ? 'Serviço não concluído — requer extensão da O.S.' : `Alerta do responsável${a.categoria ? ` · ${CATEGORIA[a.categoria] ?? a.categoria}` : ''}`}
                {a.resolvidoEm && <span className="text-xs font-medium opacity-70">· resolvido</span>}
              </p>
              <button type="button" disabled={pendente} onClick={() => mudar(a)} className="shrink-0 text-xs underline disabled:opacity-50">
                {a.resolvidoEm ? 'Reabrir' : 'Marcar como resolvido'}
              </button>
            </div>
            <p className="mt-1 whitespace-pre-wrap">{a.mensagem}</p>
            {cont && !a.resolvidoEm && (
              <>
                <button type="button" onClick={() => setAbrirExt((v) => !v)} className="mt-2 rounded-lg bg-orange-600 hover:bg-orange-700 px-3 py-1.5 text-xs font-semibold text-white">{abrirExt ? 'Fechar' : 'Criar extensão da O.S.'}</button>
                {abrirExt && <FormExtensao osId={osId} tecnicoId={tecnicoId} tecnicos={tecnicos} sugestao={a.mensagem} />}
              </>
            )}
            <p className="mt-1 text-xs opacity-70">
              {a.usuarioNome ?? 'Responsável'} em {quando(a.criadoEm)}
              {a.resolvidoEm ? ` · resolvido por ${a.resolvidoPorNome ?? '—'} em ${quando(a.resolvidoEm)}` : ''}
            </p>
          </div>
        )
      })}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  )
}
