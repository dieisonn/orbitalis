import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'

/** Baixa o PDF do orçamento (nome do arquivo vem da API: Empresa - Cliente - ORC-0000.pdf). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const token = (await cookies()).get('orbitalis_token')?.value
  const inline = req.nextUrl.searchParams.get('inline') === '1' ? '?inline=1' : ''
  const res = await fetch(`${BASE}/orcamentos/${id}/arquivo${inline}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  })
  if (!res.ok) return NextResponse.json({ message: 'Não foi possível gerar o PDF' }, { status: res.status })
  return new NextResponse(res.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': res.headers.get('content-disposition') ?? 'attachment; filename="orcamento.pdf"',
      'Cache-Control': 'private, no-store',
    },
  })
}
