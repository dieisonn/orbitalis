'use client'

import { AjudantesSelect } from '@/components/ui/ajudantes-select'
import { EnderecoInput } from '@/components/ui/endereco-input'
import { ClienteRapidoModal } from '@/components/ui/cliente-rapido-modal'
import { useEffect, useState } from 'react'
import { X, MapPin, Loader2, User, Clock, Building2, Repeat, AlignLeft, Palette, Wrench, Bell, Users } from 'lucide-react'
import {
  type EventoAgenda, type Dia, relogio, instante, hoje,
  duracaoLegivel, COR_PADRAO,
  gerarOcorrencias, MAX_REPETICOES, DIAS_SEMANA, dataBR, diaDaSemana, type Regra, type Unidade,
} from '@/lib/agenda'
import { textoSobre } from '@/lib/cor'
import { PaletaCor } from './paleta-cor'
import { ClienteSelect } from '@/components/ui/cliente-select'

export type TipoOpcao = { id: string; sigla: string; nome: string; corHex: string; duracaoMinutos: number; ativo: boolean }
export type ClienteOpcao = { id: string; razaoSocial: string; nomeFantasia: string | null; endereco: string; telefone: string | null; enderecosExtras?: { id: string; rotulo: string; endereco: string }[] }
export type TecnicoOpcao = { id: string; email: string; nome: string | null }

type Props = {
  evento: EventoAgenda | null          // null = novo
  modelo?: EventoAgenda | null         // ao duplicar: evento de onde copiar os campos
  inicioSugerido?: string              // ISO — usado no novo
  fimSugerido?: string                 // ISO — fim do intervalo arrastado na grade (novo)
  tipos: TipoOpcao[]
  clientes: ClienteOpcao[]
  tecnicos: TecnicoOpcao[]
  onFechar: () => void
  onMudou: () => void                  // recarrega a agenda
  cidade?: string | null; uf?: string | null
  onClienteCriado?: (c: ClienteOpcao) => void   // cliente cadastrado dentro do modal: a agenda guarda para os próximos eventos
}

import { EscopoSerieDialog, type Escopo } from './escopo-serie-dialog'

export async function chamar(method: string, path: string, body?: object) {
  const res = await fetch(`/api/agenda-proxy?path=${encodeURIComponent(path)}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message[0] : data?.message
    throw new Error(msg ?? `Erro ${res.status}`)
  }
  return data
}

const nomeCliente = (c: ClienteOpcao) => c.nomeFantasia?.trim() || c.razaoSocial
const dataInput = (d: Dia) => `${d.y}-${String(d.m + 1).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`

export function EventoModal({ evento, modelo, inicioSugerido, fimSugerido, tipos, clientes, tecnicos, cidade, uf, onFechar, onMudou, onClienteCriado }: Props) {
  // Esc fecha, como no Google Agenda
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onFechar])

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/45 flex items-center justify-center p-3 sm:p-4" onClick={onFechar}>
      <div
        role="dialog" aria-modal="true" aria-label={evento ? 'Editar evento' : 'Novo evento'}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[94vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <Formulario {...{ evento, modelo, inicioSugerido, fimSugerido, tipos, clientes, tecnicos, cidade, uf, onFechar, onMudou, onClienteCriado }} onCancelar={onFechar} />
      </div>
    </div>
  )
}

function Linha({ icone, children }: { icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-2.5 w-4 shrink-0 text-gray-500">{icone}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}

function Formulario({ evento, modelo = null, inicioSugerido, fimSugerido, tipos, clientes: clientesIniciais, tecnicos, cidade, uf, onFechar, onMudou, onClienteCriado, onCancelar }: Props & { onCancelar: () => void }) {
  const ehOs = !!evento?.ordemServico
  const origem = evento ?? modelo   // de onde vêm os valores iniciais (editar ou duplicar)
  const h0 = hoje()
  const base = origem ? origem.inicio : (inicioSugerido ?? instante(h0.y, h0.m, h0.d, 8, 0))
  const rIni = relogio(base)
  const rFim = relogio(origem ? origem.fim : base)

  // Tipos de serviço do evento: o primeiro é o principal (cor/relatórios); dá para somar outros (ex.: VT + MC)
  const [tipoIds, setTipoIds] = useState<string[]>(() => (origem?.tiposServico?.length ? origem.tiposServico.map((t) => t.id) : origem?.tipoServico ? [origem.tipoServico.id] : []))
  const [clienteId, setClienteId] = useState(origem?.cliente?.id ?? '')
  const [enderecoId, setEnderecoId] = useState('')   // vazio = endereço principal do cliente
  const [titulo, setTitulo] = useState(origem?.titulo ?? '')
  const [local, setLocal] = useState(origem?.local ?? '')
  const [descricao, setDescricao] = useState(origem?.descricao ?? '')
  const [tecnicoId, setTecnicoId] = useState(origem?.tecnico?.id ?? '')
  const [ajudantes, setAjudantes] = useState<string[]>([])
  const [ajudantesIniciais, setAjudantesIniciais] = useState<string[] | null>(null)
  // cor própria do evento; null = padrão (a do tipo de serviço)
  const [corPropria, setCorPropria] = useState<string | null>(
    origem && origem.corHex.toLowerCase() !== (origem.tipoServico?.corHex ?? COR_PADRAO).toLowerCase() ? origem.corHex : null,
  )
  const [diaInteiro, setDiaInteiro] = useState(origem?.diaInteiro ?? false)
  // avisos do evento: ligado/desligado e antecedências próprias (vazio = avisos padrão de cada pessoa)
  const [avisar, setAvisar] = useState(origem?.avisar ?? true)
  const [avisosMin, setAvisosMin] = useState<number[]>(origem?.avisosMinutos ?? [])
  const [avisoCustom, setAvisoCustom] = useState('')
  const [avisoUnid, setAvisoUnid] = useState<'min' | 'h'>('min')
  const [data, setData] = useState(dataInput(rIni))
  const [horaIni, setHoraIni] = useState(`${String(rIni.hh).padStart(2, '0')}:${String(rIni.mm).padStart(2, '0')}`)
  const rFimSug = !evento && fimSugerido ? relogio(fimSugerido) : null
  const [horaFim, setHoraFim] = useState(
    origem ? `${String(rFim.hh).padStart(2, '0')}:${String(rFim.mm).padStart(2, '0')}`
      : rFimSug ? `${String(rFimSug.hh).padStart(2, '0')}:${String(rFimSug.mm).padStart(2, '0')}` : '',
  )
  // fim vindo do arrasto vale como "já escolhido": o tipo de serviço não o sobrescreve
  const [tocou, setTocou] = useState({ titulo: !!origem, local: !!origem, fim: !!origem || !!rFimSug })
  const [salvando, setSalvando] = useState(false)
  const [perguntando, setPerguntando] = useState(false)
  // Repetição (só em evento novo ou duplicado)
  const [repete, setRepete] = useState<'nao' | 'dia' | 'util' | 'semana' | 'mes' | 'ano' | 'custom'>('nao')
  const [intervalo, setIntervalo] = useState(1)
  const [unidade, setUnidade] = useState<Unidade>('semana')
  const [diasSem, setDiasSem] = useState<number[]>([])
  const [termino, setTermino] = useState<'vezes' | 'ate'>('vezes')
  const [vezes, setVezes] = useState(10)
  const [ate, setAte] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  // Evento novo: também cria a O.S. (a O.S. gera o evento na agenda)
  const [criarOs, setCriarOs] = useState(false)
  const [tipoOs, setTipoOs] = useState<'corretiva' | 'preventiva' | 'nao_se_aplica'>('corretiva')

  const tiposSel = tipoIds.map((id) => tipos.find((t) => t.id === id)).filter((t): t is TipoOpcao => !!t)
  const tipo = tiposSel[0]
  const duracaoTipos = tiposSel.length ? Math.max(...tiposSel.map((t) => t.duracaoMinutos)) : 60
  const corPadrao = tipo?.corHex ?? COR_PADRAO
  const corEfetiva = corPropria ?? corPadrao
  const [novos, setNovos] = useState<ClienteOpcao[]>([])       // cadastrados aqui mesmo, ainda fora da lista da página
  const [cadastrando, setCadastrando] = useState<string | null>(null)
  const clientes = [...clientesIniciais, ...novos.filter((n) => !clientesIniciais.some((c) => c.id === n.id))]
  const cliente = clientes.find((c) => c.id === clienteId)

  function minutosDe(h: string) { const [a, b] = h.split(':').map(Number); return a * 60 + b }
  function somar(h: string, min: number) {
    const t = (minutosDe(h) + min) % 1440
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
  }

  // Preenchimento automático: tipo → duração; tipo + cliente → título; cliente → endereço.
  // Só preenche o que a pessoa ainda não mexeu.
  const siglasDe = (ts: TipoOpcao[]) => ts.map((t) => t.sigla).join('+')
  const tituloAuto = (ts: TipoOpcao[], c?: ClienteOpcao) => [siglasDe(ts) || null, c ? nomeCliente(c) : null].filter(Boolean).join(' - ')
  function aplicar(novosTipos: TipoOpcao[], novoCliente: ClienteOpcao | undefined, hIni = horaIni) {
    // O título acompanha as trocas: se ainda é o automático, é refeito; se a pessoa o editou mas ele
    // começa com a sigla antiga ("VT - ..."), só a sigla é trocada.
    const antes = siglasDe(tiposSel)
    if (!tocou.titulo || titulo.trim() === tituloAuto(tiposSel, cliente)) {
      setTitulo(tituloAuto(novosTipos, novoCliente))
    } else if (antes && titulo.startsWith(`${antes} - `)) {
      const depois = siglasDe(novosTipos)
      setTitulo(depois ? `${depois} - ${titulo.slice(antes.length + 3)}` : titulo.slice(antes.length + 3))
    }
    if (!tocou.local && novoCliente) setLocal(novoCliente.endereco)
    const dur = novosTipos.length ? Math.max(...novosTipos.map((t) => t.duracaoMinutos)) : 60
    if (!tocou.fim && !diaInteiro) setHoraFim(somar(hIni, dur))
  }

  const diaBase: Dia | null = (() => { const [y, m, d] = data.split('-').map(Number); return y ? { y, m: m - 1, d } : null })()
  const regra: Regra | null = (() => {
    if (repete === 'nao' || !diaBase) return null
    const fim: Regra['fim'] = termino === 'vezes'
      ? { tipo: 'vezes', vezes }
      : { tipo: 'ate', ate: (() => { const [y, m, d] = ate.split('-').map(Number); return { y, m: m - 1, d } })() }
    if (repete === 'dia') return { intervalo: 1, unidade: 'dia', diasSemana: [], fim }
    if (repete === 'util') return { intervalo: 1, unidade: 'semana', diasSemana: [1, 2, 3, 4, 5], fim }
    if (repete === 'semana') return { intervalo: 1, unidade: 'semana', diasSemana: [diaDaSemana(diaBase)], fim }
    if (repete === 'mes') return { intervalo: 1, unidade: 'mes', diasSemana: [], fim }
    if (repete === 'ano') return { intervalo: 1, unidade: 'ano', diasSemana: [], fim }
    return { intervalo, unidade, diasSemana: unidade === 'semana' ? (diasSem.length ? diasSem : [diaDaSemana(diaBase)]) : [], fim }
  })()
  const ocorrencias: Dia[] = regra && (termino === 'vezes' || ate) ? gerarOcorrencias(diaBase!, regra) : (diaBase ? [diaBase] : [])

  // Sem fim preenchido (novo evento), mostra a duração padrão
  const fimEfetivo = horaFim || somar(horaIni, duracaoTipos)

  function alternarAviso(m: number) {
    setAvisosMin((l) => l.includes(m) ? l.filter((x) => x !== m) : l.length >= 5 ? l : [...l, m].sort((a, b) => a - b))
  }
  function adicionarAvisoCustom() {
    const n = Math.round(Number(avisoCustom.replace(',', '.')) * (avisoUnid === 'h' ? 60 : 1))
    if (!Number.isFinite(n) || n < 1 || n > 1440) { setErro('Aviso personalizado: de 1 minuto até 24 horas'); return }
    if (avisosMin.length >= 5 && !avisosMin.includes(n)) { setErro('No máximo 5 avisos por evento'); return }
    setErro(null)
    setAvisosMin((l) => l.includes(n) ? l : [...l, n].sort((a, b) => a - b))
    setAvisoCustom('')
  }
  const rotuloAviso = (m: number) => m % 60 === 0 ? `${m / 60} h` : `${m} min`
  const corpoAvisos = { avisar, avisosMinutos: avisar ? avisosMin : [] }
  const avisosPadrao = avisar && avisosMin.length === 0
  // "Criar também a O.S." gera o evento sozinha: aplica os avisos escolhidos a esse evento depois
  // Evento de O.S.: carrega os ajudantes atuais da O.S.
  const osDoEventoId = evento?.ordemServico?.id
  useEffect(() => {
    if (!osDoEventoId) return
    let vivo = true
    chamar('GET', `/ordens-servico/${osDoEventoId}`)
      .then((os) => {
        if (!vivo) return
        const ids: string[] = (os?.auxiliares ?? []).map((a: { tecnicoId: string }) => a.tecnicoId)
        setAjudantes(ids); setAjudantesIniciais(ids)
      })
      .catch(() => { if (vivo) setAjudantesIniciais(null) })
    return () => { vivo = false }
  }, [osDoEventoId])

  async function avisosNoEventoDaOs(osId: string, y0: number, m0: number, d0: number) {
    if (avisosPadrao) return
    try {
      const lista: { id: string; ordemServico?: { id: string } | null }[] = await chamar('GET', `/agenda?inicio=${encodeURIComponent(instante(y0, m0, d0, 0, 0))}&fim=${encodeURIComponent(instante(y0, m0, d0 + 1, 0, 0))}`)
      const ev = lista.find((x) => x.ordemServico?.id === osId)
      if (ev) await chamar('PATCH', `/agenda/${ev.id}`, corpoAvisos)
    } catch { /* a O.S. já foi criada; os avisos podem ser ajustados editando o evento */ }
  }

  async function salvar(escopo?: Escopo) {
    setErro(null)
    const [y, mo, d] = data.split('-').map(Number)
    if (!y) return setErro('Informe a data')
    const inicio = diaInteiro ? instante(y, mo - 1, d, 0, 0) : instante(y, mo - 1, d, ...(horaIni.split(':').map(Number) as [number, number]))
    const fim = diaInteiro
      ? instante(y, mo - 1, d + 1, 0, 0)
      : instante(y, mo - 1, d, ...(fimEfetivo.split(':').map(Number) as [number, number]))
    if (new Date(fim) <= new Date(inicio)) return setErro('O fim deve ser depois do início')

    // Evento de uma série: pergunta o alcance antes de salvar
    if (evento?.serieId && !escopo) { setPerguntando(true); return }

    // Evento de O.S.: a mudança vale também para a O.S., em tempo real — avisa antes
    if (evento && ehOs) {
      const mudou: string[] = []
      if (new Date(inicio).getTime() !== new Date(evento.inicio).getTime() || new Date(fim).getTime() !== new Date(evento.fim).getTime()) mudou.push('data/horário')
      if ((tecnicoId || null) !== (evento.tecnico?.id ?? null)) mudou.push('técnico')
      if (mudou.length && !confirm(`Este evento pertence à O.S. ${evento.ordemServico!.numero}.\nAlterar ${mudou.join(' e ')} aqui também altera a O.S., em tempo real (e notifica quem for o caso).\n\nContinuar?`)) return
    }

    setSalvando(true)
    try {
      if (evento && !ehOs && criarOs && !diaInteiro) {
        // Evento avulso que agora ganha O.S.: cria a O.S. (que gera o próprio evento) e tira o evento avulso, para não duplicar
        if (!clienteId) { setSalvando(false); return setErro('Escolha o cliente para gerar a O.S.') }
        const osNova = await chamar('POST', '/ordens-servico', {
          clienteId,
          tecnicoId: tecnicoId || undefined,
          ...(ajudantes.length ? { auxiliaresIds: ajudantes.filter((a) => a !== tecnicoId) } : {}),
          origem: 'manual_admin',
          ...(enderecoId ? { enderecoId } : {}),
          tipo: tipoOs,
          tipoServicoId: tipoIds[0] || undefined,
          ...(tipoIds.length > 1 ? { tiposServicoExtras: tipoIds.slice(1) } : {}),
          dataAgendamento: data,
          horaInicio: horaIni,
          horaFim: fimEfetivo,
          observacoesGerais: [titulo.trim() && `Evento: ${titulo.trim()}`, descricao.trim()].filter(Boolean).join('\n') || undefined,
        })
        if (osNova?.id) await avisosNoEventoDaOs(osNova.id, y, mo - 1, d)
        try {
          await chamar('DELETE', `/agenda/${evento.id}`)
        } catch {
          setErro('A O.S. foi criada, mas não consegui remover o evento avulso antigo. Exclua-o na agenda para não ficar repetido.')
          setSalvando(false)
          onMudou()
          return
        }
      } else if (evento) {
        await chamar('PATCH', `/agenda/${evento.id}${evento.serieId && escopo ? `?escopo=${escopo}` : ''}`, {
          titulo: titulo.trim() || undefined,
          descricao: descricao.trim() || null,
          local: local.trim() || null,
          inicio, fim,
          tecnicoId: tecnicoId || null,
          ...(ehOs ? {} : { diaInteiro, tipoServicoId: tipoIds[0] || null, tiposExtrasIds: tipoIds.slice(1), clienteId: clienteId || null }),
          cor: corPropria,
          ...corpoAvisos,
        })
        if (ehOs && ajudantesIniciais !== null && osDoEventoId) {
          const novos = ajudantes.filter((a) => a !== tecnicoId)
          const antes = ajudantesIniciais
          if (novos.length !== antes.length || novos.some((a) => !antes.includes(a))) {
            await chamar('PATCH', `/ordens-servico/${osDoEventoId}/auxiliares`, { tecnicoIds: novos })
          }
        }
      } else {
        if (regra && termino === 'ate' && !ate) { setSalvando(false); return setErro('Informe até quando repetir') }
        if (ocorrencias.length > MAX_REPETICOES) { setSalvando(false); return setErro(`No máximo ${MAX_REPETICOES} repetições por vez`) }
        const [hi, mi] = horaIni.split(':').map(Number)
        const [hf, mf] = fimEfetivo.split(':').map(Number)
        const lista = ocorrencias.length ? ocorrencias : [{ y, m: mo - 1, d }]
        const janela = (o: { y: number; m: number; d: number }) => ({
          inicio: diaInteiro ? instante(o.y, o.m, o.d, 0, 0) : instante(o.y, o.m, o.d, hi, mi),
          fim: diaInteiro ? instante(o.y, o.m, o.d + 1, 0, 0) : instante(o.y, o.m, o.d, hf, mf),
        })
        const corpo = {
          titulo: titulo.trim() || undefined,
          descricao: descricao.trim() || null,
          local: local.trim() || null,
          diaInteiro,
          tecnicoId: tecnicoId || null,
          tipoServicoId: tipoIds[0] || null,
          tiposExtrasIds: tipoIds.slice(1),
          clienteId: clienteId || null,
          ...(corPropria ? { cor: corPropria } : {}),
          ...corpoAvisos,
        }
        try {
          // Repetição: a API cria todas as ocorrências de uma vez, ligadas na mesma série (tudo ou nada)
          if (criarOs && lista.length === 1 && !diaInteiro) {
            if (!clienteId) throw new Error('Escolha o cliente para criar a O.S.')
            // A O.S. cria o evento da agenda sozinha: um só registro, sempre em sincronia
            const osNova = await chamar('POST', '/ordens-servico', {
              clienteId,
              tecnicoId: tecnicoId || undefined,
              ...(ajudantes.length ? { auxiliaresIds: ajudantes.filter((a) => a !== tecnicoId) } : {}),
              origem: 'manual_admin',
              ...(enderecoId ? { enderecoId } : {}),
              tipo: tipoOs,
              tipoServicoId: tipoIds[0] || undefined,
              ...(tipoIds.length > 1 ? { tiposServicoExtras: tipoIds.slice(1) } : {}),
              dataAgendamento: data,
              horaInicio: horaIni,
              horaFim: fimEfetivo,
              observacoesGerais: descricao.trim() || undefined,
            })
            if (osNova?.id) await avisosNoEventoDaOs(osNova.id, y, mo - 1, d)
          } else if (lista.length > 1) await chamar('POST', '/agenda/serie', { ...corpo, ...janela(lista[0]), ocorrencias: lista.map(janela) })
          else await chamar('POST', '/agenda', { ...corpo, ...janela(lista[0]) })
        } catch (err) {
          setErro(err instanceof Error ? err.message : 'Erro ao salvar')
          setSalvando(false)
          return
        }
      }
      onMudou(); onFechar()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar')
      setSalvando(false)
    }
  }

  const campo = 'w-full px-3 py-2 bg-white border border-border rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action disabled:bg-surface disabled:text-gray-500'
  const rot = 'block text-xs font-medium text-gray-600 mb-1'
  return (
    <>
      {perguntando && evento && (
        <EscopoSerieDialog acao="alterar" onCancelar={() => setPerguntando(false)}
          onEscolher={(e) => { setPerguntando(false); salvar(e) }} />
      )}
      {/* Cabeçalho com a cor do evento: muda ao escolher o tipo ou uma cor */}
      <div className="px-5 pt-3 pb-4 border-t-[6px] transition-colors" style={{ borderTopColor: corEfetiva, backgroundColor: `${corEfetiva}1F` }}>
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-xs font-semibold text-gray-600">{evento ? 'Editar evento' : modelo ? 'Duplicar evento' : 'Novo evento'}</h2>
          <button onClick={onFechar} aria-label="Fechar" className="p-1 -mr-1 text-gray-500 hover:text-gray-800 rounded-full hover:bg-black/5"><X size={18} /></button>
        </div>
        <input value={titulo} aria-label="Título do evento" placeholder="Adicionar título"
          onChange={(e) => { setTitulo(e.target.value); setTocou((t) => ({ ...t, titulo: true })) }}
          className="w-full bg-transparent text-[22px] font-semibold text-gray-900 placeholder:text-gray-500 border-0 border-b-2 border-transparent focus:border-action focus:outline-none px-0 py-1" />
        {!origem && <p className="text-[11px] text-gray-600 mt-1">Em branco, usa “SIGLA - Cliente” automaticamente.</p>}
        {ehOs && (
          <p className="text-xs text-gray-700 bg-white/70 border border-border rounded-lg px-3 py-2 mt-2">
            Evento da O.S. {evento!.ordemServico!.numero}: ao salvar, data, horário e técnico também são alterados na O.S., em tempo real.
          </p>
        )}
      </div>

      <div className="px-5 py-4 space-y-4">
        <Linha icone={<Wrench size={16} />}>
          <div className="flex flex-wrap gap-1.5 pt-0.5" role="group" aria-label="Tipo de serviço">
            {[{ id: '', sigla: '', nome: 'Sem tipo', corHex: '#6b7280', duracaoMinutos: 60, ativo: true } as TipoOpcao, ...tipos.filter((t) => t.ativo || tipoIds.includes(t.id))].map((t) => {
              const sel = t.id ? tipoIds.includes(t.id) : tipoIds.length === 0
              return (
                <button key={t.id || 'nenhum'} type="button" disabled={ehOs} aria-pressed={sel} title={t.nome}
                  onClick={() => {
                    // clicar soma ou tira o tipo (até 4); "Sem tipo" limpa tudo
                    const novos = !t.id ? [] : tipoIds.includes(t.id) ? tipoIds.filter((i) => i !== t.id) : tipoIds.length >= 4 ? tipoIds : [...tipoIds, t.id]
                    setTipoIds(novos)
                    aplicar(novos.map((i) => tipos.find((x) => x.id === i)).filter((x): x is TipoOpcao => !!x), cliente)
                  }}
                  style={sel && t.id ? { backgroundColor: t.corHex, borderColor: t.corHex, color: textoSobre(t.corHex) } : undefined}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-sm font-medium transition-colors disabled:opacity-60 ${
                    sel ? (t.id ? '' : 'bg-gray-800 border-gray-800 text-white') : 'bg-white border-border text-gray-700 hover:bg-surface'}`}>
                  {t.id && !sel && <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.corHex }} />}
                  {t.id ? t.sigla : 'Sem tipo'}
                  {t.id && <span className={`hidden sm:inline font-normal ${sel ? '' : 'text-gray-600'}`}>{t.nome}</span>}
                </button>
              )
            })}
          </div>
          {tiposSel.length > 1 && <p className="text-[11px] text-gray-600 mt-1.5">Vários tipos: o primeiro ({tipo?.sigla}) define a cor; os demais entram no título.</p>}
          {tipo && !diaInteiro && (
            <p className="text-[11px] text-gray-600 mt-1.5">Duração padrão de {tiposSel.map((t) => t.nome).join(' + ')}: {duracaoLegivel(duracaoTipos)} (ajustável em Tipos de Serviço).</p>
          )}
        </Linha>

        <Linha icone={<Building2 size={16} />}>
          <ClienteSelect ariaLabel="Cliente" value={clienteId} disabled={ehOs} clientes={clientes} vazio="Cliente (opcional)" onCriar={(busca) => setCadastrando(busca)}
            onChange={(id) => { const c = clientes.find((x) => x.id === id); setClienteId(id); setEnderecoId(''); aplicar(tiposSel, c) }} />
          {cadastrando !== null && (
            <ClienteRapidoModal nomeInicial={cadastrando} onFechar={() => setCadastrando(null)}
              onCriado={({ cliente: novo }) => {
                setNovos((l) => [...l, novo]); onClienteCriado?.(novo); setClienteId(novo.id); aplicar(tiposSel, novo); setCadastrando(null)
              }} />
          )}
        </Linha>

        <Linha icone={<Clock size={16} />}>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-3 sm:col-span-1">
              <label className={rot} htmlFor="ev-data">Data</label>
              <input id="ev-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className={campo} />
            </div>
            <div>
              <label className={rot} htmlFor="ev-ini">Início</label>
              <input id="ev-ini" type="time" value={horaIni} disabled={diaInteiro} className={campo}
                onChange={(e) => { setHoraIni(e.target.value); if (!tocou.fim) setHoraFim(somar(e.target.value, duracaoTipos)) }} />
            </div>
            <div>
              <label className={rot} htmlFor="ev-fim">Fim</label>
              <input id="ev-fim" type="time" value={diaInteiro ? '' : (horaFim || fimEfetivo)} disabled={diaInteiro} className={campo}
                onChange={(e) => { setHoraFim(e.target.value); setTocou((t) => ({ ...t, fim: true })) }} />
            </div>
          </div>
          {!ehOs && (
            <label className="flex items-center gap-2 text-sm text-gray-700 mt-2.5">
              <input type="checkbox" checked={diaInteiro} onChange={(e) => setDiaInteiro(e.target.checked)} className="accent-action w-4 h-4" /> Dia inteiro
            </label>
          )}
        </Linha>

        {!ehOs && !evento?.serieId && (
          <Linha icone={<Wrench size={16} />}>
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" className="accent-action w-4 h-4 mt-0.5" checked={criarOs && repete === 'nao' && !diaInteiro}
                disabled={repete !== 'nao' || diaInteiro || !clienteId} onChange={(e) => setCriarOs(e.target.checked)} />
              <span>
                {evento ? 'Gerar a O.S. deste evento' : 'Criar também a O.S. deste evento'}
                <span className="block text-xs text-gray-500">
                  {!clienteId ? 'Escolha o cliente primeiro. ' : repete !== 'nao' || diaInteiro ? 'Não vale para evento recorrente ou de dia inteiro. ' : ''}
                  A O.S. e o evento ficam ligados: mudar um muda o outro.
                </span>
              </span>
            </label>
            {criarOs && repete === 'nao' && !diaInteiro && (
              <select value={tipoOs} onChange={(e) => setTipoOs(e.target.value as typeof tipoOs)} className={`${campo} mt-2`} aria-label="Tipo da O.S.">
                <option value="corretiva">O.S. corretiva</option>
                <option value="preventiva">O.S. preventiva</option>
                <option value="nao_se_aplica">O.S. de visita/outro (sem manutenção)</option>
              </select>
            )}
          </Linha>
        )}

        {/* Avisos do evento */}
        <Linha icone={<Bell size={16} />}>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-gray-800 mt-2">
              <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} className="accent-action w-4 h-4" />
              Avisar sobre este evento
            </label>
            {avisar && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Avisar antes do evento">
                  {[5, 10, 15, 30, 60].map((m) => {
                    const on = avisosMin.includes(m)
                    return (
                      <button key={m} type="button" onClick={() => alternarAviso(m)} aria-pressed={on}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${on ? 'bg-action text-white border-action' : 'bg-white text-gray-700 border-border hover:bg-surface'}`}>
                        {rotuloAviso(m)}
                      </button>
                    )
                  })}
                  {avisosMin.filter((m) => ![5, 10, 15, 30, 60].includes(m)).map((m) => (
                    <button key={m} type="button" onClick={() => alternarAviso(m)} aria-pressed title="Tirar este aviso"
                      className="px-2.5 py-1 rounded-full text-xs font-semibold border bg-action text-white border-action">
                      {rotuloAviso(m)} ×
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input type="number" min={1} max={avisoUnid === 'h' ? 24 : 1440} value={avisoCustom} aria-label="Aviso personalizado"
                    placeholder="Outro tempo" onChange={(e) => setAvisoCustom(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarAvisoCustom() } }}
                    className={`${campo} !w-28`} />
                  <select value={avisoUnid} onChange={(e) => setAvisoUnid(e.target.value as 'min' | 'h')} aria-label="Unidade do aviso" className={`${campo} !w-auto`}>
                    <option value="min">minutos</option>
                    <option value="h">horas</option>
                  </select>
                  <button type="button" onClick={adicionarAvisoCustom} className="px-3 py-2 text-xs font-semibold text-action border border-action/40 rounded-lg hover:bg-action/5">Adicionar</button>
                </div>
                <p className="text-[11px] text-gray-600">
                  {avisosPadrao ? 'Nenhum tempo escolhido: usa os avisos padrão de cada pessoa (ícone de sino da agenda).' : `Aviso ${avisosMin.map(rotuloAviso).join(', ')} antes do início.`}
                </p>
              </div>
            )}
            {!avisar && <p className="text-[11px] text-gray-600">Este evento não vai gerar avisos.</p>}
          </div>
        </Linha>

        {!evento && (
          <Linha icone={<Repeat size={16} />}>
          <div className="space-y-2">
            <span className="sr-only"><label htmlFor="repete">Repetir</label></span>
            <select id="repete" value={repete} onChange={(e) => setRepete(e.target.value as typeof repete)} className={campo}>
              <option value="nao">Não repete</option>
              <option value="dia">Todos os dias</option>
              <option value="util">Todos os dias úteis (seg a sex)</option>
              <option value="semana">Toda semana{diaBase ? ` (${DIAS_SEMANA[diaDaSemana(diaBase)]})` : ''}</option>
              <option value="mes">Todo mês{diaBase ? ` (dia ${diaBase.d})` : ''}</option>
              <option value="ano">Todo ano{diaBase ? ` (${String(diaBase.d).padStart(2, '0')}/${String(diaBase.m + 1).padStart(2, '0')})` : ''}</option>
              <option value="custom">Personalizado…</option>
            </select>

            {repete === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
                <span>A cada</span>
                <input type="number" min={1} max={99} value={intervalo} aria-label="Intervalo de repetição"
                  onChange={(e) => setIntervalo(Math.max(1, Number(e.target.value) || 1))} className={`${campo} !w-16`} />
                <select value={unidade} aria-label="Unidade de repetição" onChange={(e) => setUnidade(e.target.value as Unidade)} className={`${campo} !w-auto`}>
                  <option value="dia">dia(s)</option>
                  <option value="semana">semana(s)</option>
                  <option value="mes">mês(es)</option>
                  <option value="ano">ano(s)</option>
                </select>
              </div>
            )}
            {repete === 'custom' && unidade === 'semana' && (
              <div className="flex gap-1.5" role="group" aria-label="Dias da semana">
                {DIAS_SEMANA.map((nome, i) => {
                  const on = diasSem.includes(i) || (!diasSem.length && diaBase && diaDaSemana(diaBase) === i)
                  return (
                    <button key={i} type="button" aria-pressed={!!on}
                      onClick={() => setDiasSem((v) => { const base = v.length ? v : (diaBase ? [diaDaSemana(diaBase)] : []); return base.includes(i) ? base.filter((x) => x !== i) : [...base, i] })}
                      className={`w-9 h-8 text-xs font-semibold rounded-md border ${on ? 'bg-action text-white border-action' : 'bg-white text-gray-700 border-border hover:bg-surface'}`}>
                      {nome.slice(0, 3)}
                    </button>
                  )
                })}
              </div>
            )}

            {repete !== 'nao' && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
                <span>Termina</span>
                <select value={termino} aria-label="Quando termina" onChange={(e) => setTermino(e.target.value as 'vezes' | 'ate')} className={`${campo} !w-auto`}>
                  <option value="vezes">após</option>
                  <option value="ate">em</option>
                </select>
                {termino === 'vezes' ? (
                  <>
                    <input type="number" min={1} max={MAX_REPETICOES} value={vezes} aria-label="Número de ocorrências"
                      onChange={(e) => setVezes(Math.max(1, Math.min(MAX_REPETICOES, Number(e.target.value) || 1)))} className={`${campo} !w-20`} />
                    <span>ocorrência(s)</span>
                  </>
                ) : (
                  <input type="date" value={ate} min={data} aria-label="Repetir até" onChange={(e) => setAte(e.target.value)} className={`${campo} !w-auto`} />
                )}
              </div>
            )}
            {regra && (
              <p className="text-[11px] text-gray-500">
                {ocorrencias.length > MAX_REPETICOES
                  ? `Passa do limite de ${MAX_REPETICOES} eventos por vez. Reduza o período.`
                  : ocorrencias.length > 1
                    ? `Serão criados ${ocorrencias.length} eventos, de ${dataBR(ocorrencias[0])} a ${dataBR(ocorrencias[ocorrencias.length - 1])}. Cada um é independente: depois pode ser editado ou excluído sozinho.`
                    : 'Nenhuma repetição no período escolhido.'}
              </p>
            )}
          </div>
          </Linha>
        )}

        <Linha icone={<MapPin size={16} />}>
          {!!cliente?.enderecosExtras?.length && (
            <select aria-label="Endereço do cliente" value={enderecoId} className={`${campo} mb-2`}
              onChange={(e) => {
                const id = e.target.value
                const extra = cliente.enderecosExtras!.find((x) => x.id === id)
                setEnderecoId(id)
                setLocal(extra ? extra.endereco : cliente.endereco)
                setTocou((t) => ({ ...t, local: false }))
              }}>
              <option value="">Principal — {cliente.endereco}</option>
              {cliente.enderecosExtras.map((x) => <option key={x.id} value={x.id}>{x.rotulo} — {x.endereco}</option>)}
            </select>
          )}
          <EnderecoInput value={local} className={campo} cidade={cidade} uf={uf}
            onChange={(v) => { setLocal(v); setTocou((t) => ({ ...t, local: true })) }} />
        </Linha>

        <Linha icone={<User size={16} />}>
          <select aria-label="Técnico" value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} className={campo}>
            <option value="">Sem técnico</option>
            {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome ?? t.email}</option>)}
          </select>
        </Linha>

        {((ehOs && ajudantesIniciais !== null) || (!ehOs && criarOs && repete === 'nao' && !diaInteiro)) && (
          <Linha icone={<Users size={16} />}>
            <AjudantesSelect tecnicos={tecnicos} responsavelId={tecnicoId} value={ajudantes} onChange={setAjudantes} />
          </Linha>
        )}

        <Linha icone={<AlignLeft size={16} />}>
          <textarea aria-label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={4} className={campo}
            placeholder="Detalhes do atendimento, observações, o que levar…" />
        </Linha>

        <Linha icone={<Palette size={16} />}>
          <PaletaCor atual={corPropria} padrao={corPadrao} onEscolher={setCorPropria} />
        </Linha>

        {erro && <p className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-lg" role="alert">{erro}</p>}
      </div>

      <div className="sticky bottom-0 flex justify-end gap-2 px-5 py-3 bg-white border-t border-border">
        <button onClick={onCancelar} disabled={salvando}
          className="px-5 py-2 text-gray-700 font-semibold rounded-lg text-sm hover:bg-surface">
          Cancelar
        </button>
        <button onClick={() => salvar()} disabled={salvando}
          className="px-6 py-2 bg-action text-white font-semibold rounded-lg text-sm hover:bg-action/90 disabled:opacity-60 min-w-[7rem]">
          {salvando ? <Loader2 size={14} className="animate-spin inline" /> : (ocorrencias.length > 1 && !evento ? `Criar ${ocorrencias.length} eventos` : 'Salvar')}
        </button>
      </div>
    </>
  )
}
