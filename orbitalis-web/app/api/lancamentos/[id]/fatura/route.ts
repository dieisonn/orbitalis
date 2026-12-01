import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'

/** Abre a fatura (PDF com PIX) de uma conta a receber (o token do admin vem do cookie). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const token = (await cookies()).get('orbitalis_token')?.value
  const res = await fetch(`${BASE}/financeiro/lancamentos/${id}/fatura`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' })
  if (!res.ok) return NextResponse.json(await res.json().catch(() => ({})), { status: res.status })
  return new NextResponse(await res.arrayBuffer(), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': res.headers.get('content-disposition') ?? 'inline; filename="fatura.pdf"' } })
}
