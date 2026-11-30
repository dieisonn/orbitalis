'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { brl, dataBr } from '@/lib/financeiro'
import { NOTA_STATUS_COR, NOTA_STATUS_LABEL, type NotaFiscal, type SugestaoNota } from '@/lib/nfse'
import { EmitirNotaModal } from '../../financeiro/notas/emitir-nota-modal'

export function NfsePanel({ orcamentoId, clienteNome, sugestao, notas }: { orcamentoId: string; clienteNome: string; sugestao: SugestaoNota; notas: NotaFiscal[] }) {
  const [aberto, setAberto] = useState(false)
  const router = useRouter()
  const saldo = Math.max(0, Math.round((sugestao.valor - sugestao.jaEmitido) * 100) / 100)
  return (
    <div className="bg-white border border-border rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-sm">Nota fiscal de serviço (NFS-e)</h2>
        <button onClick={() => setAberto(true)} className="text-sm px-3 py-1.5 rounded-lg bg-primary text-white">Emitir NFS-e</button>
      </div>
      {notas.length === 0 ? <p className="text-sm text-gray-500">Nenhuma nota emitida para este orçamento.</p> : (
        <ul className="divide-y divide-border text-sm">
          {notas.map((n) => (
            <li key={n.id} className="py-2 flex items-center justify-between gap-3">
              <span>{n.numeroNfse ? `Nº ${n.numeroNfse}` : `DPS ${n.nDps}`} · {dataBr(n.emitidaEm ?? n.criadoEm)}{n.ambiente === 'restrita' ? ' · teste' : ''}</span>
              <span className="flex items-center gap-2"><strong>{brl(n.valor)}</strong>
                <span className={`px-2 py-0.5 rounded-full text-[11px] ${NOTA_STATUS_COR[n.status]}`}>{NOTA_STATUS_LABEL[n.status]}</span></span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/financeiro/notas" className="text-xs text-primary hover:underline">Abrir notas fiscais</Link>
      {aberto && (
        <EmitirNotaModal
          prefill={{ clienteId: sugestao.clienteId, clienteNome, clienteDocumento: sugestao.tomador.documento, orcamentoId, descricao: sugestao.descricao, valor: saldo || sugestao.valor, codTribNac: sugestao.codTribNac ?? '', nbs: sugestao.nbs ?? '', aviso: sugestao.aviso }}
          onFechar={() => setAberto(false)} onEmitida={() => router.refresh()}
        />
      )}
    </div>
  )
}
