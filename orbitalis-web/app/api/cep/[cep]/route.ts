import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CEP → endereço com código IBGE do município (ViaCEP, gratuito). Só para quem está logado.
export async function GET(_: Request, { params }: { params: Promise<{ cep: string }> }) {
  if (!(await cookies()).get('orbitalis_token')?.value) return NextResponse.json({ message: 'Não autenticado' }, { status: 401 })
  const cep = (await params).cep.replace(/\D/g, '')
  if (cep.length !== 8) return NextResponse.json({ message: 'CEP inválido' }, { status: 400 })
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { next: { revalidate: 60 * 60 * 24 * 30 }, signal: AbortSignal.timeout(6000) })
    const d = (await r.json()) as { erro?: boolean | string; logradouro?: string; bairro?: string; localidade?: string; uf?: string; ibge?: string }
    if (!r.ok || d.erro || !d.ibge) return NextResponse.json({ message: 'CEP não encontrado' }, { status: 404 })
    return NextResponse.json({ cep, logradouro: d.logradouro ?? '', bairro: d.bairro ?? '', cidade: d.localidade ?? '', uf: d.uf ?? '', ibge: d.ibge })
  } catch {
    return NextResponse.json({ message: 'Não foi possível consultar o CEP agora' }, { status: 502 })
  }
}
