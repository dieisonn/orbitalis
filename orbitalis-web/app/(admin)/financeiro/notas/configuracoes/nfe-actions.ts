'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { ConfigNfe } from '@/lib/nfe'

export async function salvarConfigNfe(dados: Record<string, unknown>): Promise<{ ok: true; config: ConfigNfe } | { ok: false; erro: string }> {
  try {
    const config = await api.put<ConfigNfe>('/fiscal/nfe-config', dados)
    revalidatePath('/financeiro/notas/configuracoes')
    return { ok: true, config }
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível salvar' } }
}
