import { NextRequest, NextResponse } from 'next/server'

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const res = await fetch(`${BASE}/orcamentos/publico/${encodeURIComponent(token)}/arquivo`, { cache: 'no-store' })
  if (!res.ok) return NextResponse.json({ message: 'Não foi possível gerar o PDF' }, { status: res.status })
  return new NextResponse(res.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': res.headers.get('content-disposition') ?? 'attachment; filename="proposta.pdf"',
      'Cache-Control': 'private, no-store',
    },
  })
}
