'use client'
import { useEffect, useState, useTransition } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { ShieldCheck, ShieldOff, Copy, Check } from 'lucide-react'
import { ativarDoisFatores, desativarDoisFatores, iniciarDoisFatores, statusDoisFatores } from './dois-fatores-actions'

type Etapa = 'carregando' | 'desligado' | 'configurando' | 'codigos' | 'ligado' | 'desligando'

export function DoisFatores() {
  const [etapa, setEtapa] = useState<Etapa>('carregando')
  const [restantes, setRestantes] = useState(0)
  const [segredo, setSegredo] = useState('')
  const [uri, setUri] = useState('')
  const [codigos, setCodigos] = useState<string[]>([])
  const [erro, setErro] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [pendente, iniciar] = useTransition()

  useEffect(() => {
    statusDoisFatores().then((s) => { setRestantes(s.codigosRestantes); setEtapa(s.ativo ? 'ligado' : 'desligado') })
  }, [])

  const campo = 'w-full px-3 py-2 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/30'

  function comecar() {
    setErro('')
    iniciar(async () => {
      const r = await iniciarDoisFatores()
      if (!r.ok) return setErro(r.erro)
      setSegredo(r.segredo); setUri(r.uri); setEtapa('configurando')
    })
  }
  function confirmar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const codigo = (e.currentTarget.elements.namedItem('codigo') as HTMLInputElement).value
    setErro('')
    iniciar(async () => {
      const r = await ativarDoisFatores(codigo)
      if (!r.ok) return setErro(r.erro)
      setCodigos(r.codigos); setRestantes(r.codigos.length); setEtapa('codigos')
    })
  }
  function desligar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = e.currentTarget.elements
    const senha = (f.namedItem('senha') as HTMLInputElement).value
    const codigo = (f.namedItem('codigo') as HTMLInputElement).value
    setErro('')
    iniciar(async () => {
      const r = await desativarDoisFatores(senha, codigo)
      if (!r.ok) return setErro(r.erro)
      setEtapa('desligado')
    })
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(codigos.join('\n')); setCopiado(true) } catch { /* copie à mão */ }
  }

  if (etapa === 'carregando') return <p className="text-xs text-gray-400">Carregando…</p>

  return (
    <div className="space-y-3">
      {etapa === 'desligado' && (
        <>
          <p className="text-sm text-gray-600">Além da senha, o login passa a pedir um código de 6 dígitos gerado no seu celular (Google Authenticator, Microsoft Authenticator, Authy…). Recomendado para administradores.</p>
          <button onClick={comecar} disabled={pendente} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg hover:bg-primary/90 disabled:opacity-60">
            <ShieldCheck size={15} /> {pendente ? 'Preparando…' : 'Ativar verificação em duas etapas'}
          </button>
        </>
      )}

      {etapa === 'configurando' && (
        <form onSubmit={confirmar} className="space-y-3">
          <ol className="text-sm text-gray-700 list-decimal pl-5 space-y-1">
            <li>No aplicativo autenticador, adicione uma conta e escaneie o QR Code abaixo.</li>
            <li>Digite o código de 6 dígitos que o aplicativo mostrar.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-4">
            <div className="bg-white p-2 border border-border rounded-lg"><QRCodeSVG value={uri} size={148} /></div>
            <div className="text-xs text-gray-500 max-w-[16rem]">
              Sem câmera? Digite esta chave no aplicativo:
              <code className="block mt-1 break-all text-sm text-gray-800 select-all">{segredo.match(/.{1,4}/g)?.join(' ')}</code>
            </div>
          </div>
          <input name="codigo" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000000" aria-label="Código de 6 dígitos" className={`${campo} max-w-[10rem] text-center font-mono tracking-widest`} />
          <div className="flex gap-2">
            <button disabled={pendente} className="px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg hover:bg-primary/90 disabled:opacity-60">{pendente ? 'Confirmando…' : 'Confirmar e ativar'}</button>
            <button type="button" onClick={() => { setEtapa('desligado'); setErro('') }} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900">Cancelar</button>
          </div>
        </form>
      )}

      {etapa === 'codigos' && (
        <div className="space-y-3">
          <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 flex items-center gap-2"><ShieldCheck size={15} /> Verificação em duas etapas ativada.</p>
          <p className="text-sm text-gray-700"><strong>Guarde estes códigos de recuperação</strong> num lugar seguro. Cada um vale uma vez e só aparecem agora. Se perder o celular, são a sua saída.</p>
          <div className="grid grid-cols-2 gap-2 max-w-xs">
            {codigos.map((c) => <code key={c} className="text-center font-mono text-sm bg-gray-100 rounded px-2 py-1.5 select-all">{c}</code>)}
          </div>
          <div className="flex gap-2">
            <button onClick={copiar} className="px-3 py-2 text-xs font-semibold border border-border rounded-lg hover:bg-surface inline-flex items-center gap-1">{copiado ? <><Check size={14} /> Copiados</> : <><Copy size={14} /> Copiar todos</>}</button>
            <button onClick={() => { setCodigos([]); setEtapa('ligado') }} className="px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg hover:bg-primary/90">Já guardei</button>
          </div>
        </div>
      )}

      {etapa === 'ligado' && (
        <>
          <p className="text-sm text-green-700 flex items-center gap-2"><ShieldCheck size={15} /> Ativada. Códigos de recuperação restantes: <strong>{restantes}</strong>.</p>
          <button onClick={() => { setEtapa('desligando'); setErro('') }} className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border border-border rounded-lg hover:bg-surface text-gray-700"><ShieldOff size={14} /> Desativar</button>
        </>
      )}

      {etapa === 'desligando' && (
        <form onSubmit={desligar} className="space-y-3 max-w-xs">
          <p className="text-sm text-gray-700">Para desativar, confirme a sua senha e um código do aplicativo (ou de recuperação).</p>
          <input name="senha" type="password" required autoComplete="current-password" placeholder="Sua senha" aria-label="Senha" className={campo} />
          <input name="codigo" required autoComplete="one-time-code" maxLength={20} placeholder="Código" aria-label="Código" className={`${campo} font-mono`} />
          <div className="flex gap-2">
            <button disabled={pendente} className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60">{pendente ? 'Desativando…' : 'Desativar'}</button>
            <button type="button" onClick={() => setEtapa('ligado')} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900">Cancelar</button>
          </div>
        </form>
      )}

      {erro && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}
    </div>
  )
}
