import { api } from '@/lib/api'
import type { Filial } from '@/lib/financeiro'
import { FiliaisClient } from './client'

export default async function FiliaisPage() {
  const filiais = await api.get<Filial[]>('/filiais').catch(() => [] as Filial[])
  return <FiliaisClient filiais={filiais} />
}
