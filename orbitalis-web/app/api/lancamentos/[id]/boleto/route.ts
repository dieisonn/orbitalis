import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

/** Gera/reimprime o boleto registrado (PDF) de uma conta a receber. Erros de cadastro aparecem numa página legível. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const token = (await cookies()).get('orbitalis_token')?.value
  const res = await fetch(`${BASE}/financeiro/lancamentos/${id}/boleto`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: '{}', cache: 'no-store' })
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { message?: string | string[] }
    const m = Array.isArray(j.message) ? j.message.join(' ') : j.message ?? 'Não foi possível gerar o boleto.'
    return new NextResponse(`<!doctype html><meta charset="utf-8"><title>Boleto</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1 style="font-size:1.1rem">Não foi possível gerar o boleto</h1><p>${esc(m)}</p><p><a href="/financeiro/cobranca">Abrir Cobrança</a></p></body>`, { status: res.status, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  }
  return new NextResponse(await res.arrayBuffer(), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': res.headers.get('content-disposition') ?? 'inline; filename="boleto.pdf"' } })
}
