'use client'

import { useEffect } from 'react'

/** Girar a roda do mouse sobre um campo numérico focado não altera mais o valor: o campo perde o foco e a página rola. */
export function SemScrollEmNumero() {
  useEffect(() => {
    const aoRolar = (e: WheelEvent) => {
      const el = document.activeElement
      if (el instanceof HTMLInputElement && el.type === 'number' && e.target === el) el.blur()
    }
    document.addEventListener('wheel', aoRolar, { passive: true })
    return () => document.removeEventListener('wheel', aoRolar)
  }, [])
  return null
}
