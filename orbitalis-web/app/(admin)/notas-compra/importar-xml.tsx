'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FileUp } from 'lucide-react'
import { importarXmls, type ResultadoImportacao } from './actions'

export function ImportarXml() {
  const input = useRef<HTMLInputElement>(null)
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)
  const [erro, setErro] = useState('')

  async function escolher(files: FileList | null) {
    if (!files?.length) return
    setErro(''); setResultado(null)
    const arquivos = await Promise.all(Array.from(files).slice(0, 50).map(async (f) => ({ nome: f.name, xml: await f.text() })))
    iniciar(async () => {
      const r = await importarXmls(arquivos)
      if (!r.ok) setErro(r.erro)
      else { setResultado(r.dados); router.refresh() }
      if (input.current) input.current.value = ''
    })
  }

  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept=".xml,text/xml,application/xml" multiple className="hidden" onChange={(e) => escolher(e.target.files)} aria-label="Escolher arquivos XML de NF-e" />
      <button type="button" disabled={pendente} onClick={() => input.current?.click()} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90 disabled:opacity-60">
        <FileUp size={16} aria-hidden /> {pendente ? 'Importando…' : 'Importar XML'}
      </button>
      {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
      {resultado && (
        <div role="status" className="text-sm bg-white border border-border rounded-lg p-3 space-y-1 max-w-xl">
          <p className="font-medium text-gray-900">{resultado.importadas} nota{resultado.importadas === 1 ? '' : 's'} importada{resultado.importadas === 1 ? '' : 's'}{resultado.falhas ? ` · ${resultado.falhas} com problema` : ''}</p>
          {resultado.resultados.filter((r) => !r.ok || r.aviso).map((r, i) => (
            <p key={i} className={r.ok ? 'text-amber-700' : 'text-red-600'}>{r.nome}: {r.erro ?? r.aviso}</p>
          ))}
        </div>
      )}
    </div>
  )
}
