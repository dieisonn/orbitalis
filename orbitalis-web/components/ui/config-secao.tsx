'use client'
import type { ReactNode } from 'react'

/** Cartão de uma seção de configurações: faixa de título com ícone + conteúdo. Usado nas telas "Configurações" de cada módulo. */
export function ConfigSecao({ icone, titulo, descricao, children }: { icone: ReactNode; titulo: string; descricao?: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-border overflow-hidden">
      <header className="flex items-start gap-3 px-5 py-4 bg-surface/60 border-b border-border">
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-primary">{icone}</div>
        <div>
          <h2 className="font-semibold text-gray-900 text-sm">{titulo}</h2>
          {descricao && <p className="text-xs text-gray-500 mt-0.5">{descricao}</p>}
        </div>
      </header>
      <div className="px-5 py-4">{children}</div>
    </section>
  )
}

/** Linha com interruptor liga/desliga (acessível: role="switch"). */
export function Interruptor({ rotulo, ajuda, valor, onChange }: { rotulo: string; ajuda?: string; valor: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-border last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-gray-900">{rotulo}</p>
        {ajuda && <p className="text-xs text-gray-500 mt-0.5">{ajuda}</p>}
      </div>
      <button type="button" role="switch" aria-checked={valor} aria-label={rotulo} onClick={() => onChange(!valor)}
        className={`relative shrink-0 w-11 h-6 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40 ${valor ? 'bg-primary' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${valor ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  )
}
