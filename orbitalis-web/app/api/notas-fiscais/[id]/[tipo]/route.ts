import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'

/** Repassa o PDF (DANFSE) ou o XML da nota, com o login do usuário. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; tipo: string }> }) {
  const { id, tipo } = await params
  if (tipo !== 'pdf' && tipo !== 'xml') return NextResponse.json({ message: 'Tipo inválido' }, { status: 404 })
  const token = (await cookies()).get('orbitalis_token')?.value
  const res = await fetch(`${BASE}/notas-fiscais/${id}/${tipo}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' })
  if (!res.ok) {
    const corpo = await res.json().catch(() => ({}))
    return new NextResponse(`<p style="font-family:sans-serif;padding:24px">${String(corpo.message ?? 'Não foi possível abrir o arquivo').replace(/</g, '&lt;')}</p>`, { status: res.status, headers: { 'content-type': 'text/html; charset=utf-8' } })
  }
  return new NextResponse(await res.arrayBuffer(), {
    headers: {
      'content-type': res.headers.get('content-type') ?? 'application/octet-stream',
      'content-disposition': res.headers.get('content-disposition') ?? '',
    },
  })
}
