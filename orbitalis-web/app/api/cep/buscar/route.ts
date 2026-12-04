import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// Endereço → CEPs possíveis (ViaCEP). Usado para completar o tomador da NFS-e quando o cadastro não tem CEP.
export async function GET(req: Request) {
  if (!(await cookies()).get('orbitalis_token')?.value) return NextResponse.json({ message: 'Não autenticado' }, { status: 401 })
  const q = new URL(req.url).searchParams
  const uf = (q.get('uf') ?? '').toUpperCase().slice(0, 2)
  const cidade = (q.get('cidade') ?? '').trim()
  const logradouro = (q.get('logradouro') ?? '').trim()
  if (uf.length !== 2 || cidade.length < 3 || logradouro.length < 3) return NextResponse.json({ message: 'Dados insuficientes' }, { status: 400 })
  try {
    const r = await fetch(`https://viacep.com.br/ws/${uf}/${encodeURIComponent(cidade)}/${encodeURIComponent(logradouro)}/json/`, { next: { revalidate: 60 * 60 * 24 * 30 }, signal: AbortSignal.timeout(6000) })
    const d = (await r.json()) as { cep?: string; logradouro?: string; bairro?: string; localidade?: string; uf?: string; ibge?: string }[]
    if (!r.ok || !Array.isArray(d)) return NextResponse.json([])
    return NextResponse.json(d.slice(0, 30).map((x) => ({ cep: (x.cep ?? '').replace(/\D/g, ''), logradouro: x.logradouro ?? '', bairro: x.bairro ?? '', cidade: x.localidade ?? '', uf: x.uf ?? '', ibge: x.ibge ?? '' })))
  } catch {
    return NextResponse.json({ message: 'Não foi possível consultar agora' }, { status: 502 })
  }
}
