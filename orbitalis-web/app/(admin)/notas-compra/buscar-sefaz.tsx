'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CloudDownload } from 'lucide-react'
import { sincronizarSefaz, type ResultadoSefaz } from './actions'

type Estado = { certificado: boolean; sincronizadoEm: string | null; bloqueadoAte: string | null }
const hora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function BuscarSefaz({ estado }: { estado: Estado }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState('')
  const [res, setRes] = useState<ResultadoSefaz | null>(null)
  const bloqueado = estado.bloqueadoAte && new Date(estado.bloqueadoAte) > new Date()

  function buscar() {
    setErro(''); setRes(null)
    iniciar(async () => {
      const r = await sincronizarSefaz()
      if (!r.ok) setErro(r.erro)
      else { setRes(r.dados); router.refresh() }
    })
  }

  return (
    <div className="space-y-2">
      <button type="button" disabled={pendente || !estado.certificado} onClick={buscar} title={estado.certificado ? undefined : 'Envie o certificado digital A1 em Notas fiscais → Configurações'} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold border border-border rounded-lg bg-white hover:bg-surface disabled:opacity-60">
        <CloudDownload size={16} aria-hidden /> {pendente ? 'Buscando na SEFAZ…' : 'Importar da SEFAZ'}
      </button>
      <p className="text-xs text-gray-500 max-w-xs">
        {!estado.certificado ? 'Precisa do certificado digital A1 (Notas fiscais → Configurações).'
          : bloqueado ? `Próxima busca liberada após ${hora(estado.bloqueadoAte!)}.`
          : estado.sincronizadoEm ? `Última busca: ${hora(estado.sincronizadoEm)}.` : 'Busca as notas emitidas contra o CNPJ da empresa.'}
      </p>
      {erro && <p role="alert" className="text-sm text-red-600 max-w-xs">{erro}</p>}
      {res && (
        <p role="status" className="text-sm text-gray-700 max-w-xs">
          {res.novas} nova{res.novas === 1 ? '' : 's'}{res.atualizadas ? `, ${res.atualizadas} atualizada${res.atualizadas === 1 ? '' : 's'}` : ''}{res.canceladas ? `, ${res.canceladas} cancelada${res.canceladas === 1 ? '' : 's'}` : ''}. {res.mensagem}
        </p>
      )}
    </div>
  )
}
