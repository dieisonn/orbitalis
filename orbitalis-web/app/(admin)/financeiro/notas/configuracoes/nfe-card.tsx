'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { ConfigNfe } from '@/lib/nfe'
import { salvarConfigNfe } from './nfe-actions'

const campo = 'w-full px-2.5 py-1.5 text-sm bg-white border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30'
const CSOSN: [string, string][] = [['102', '102 · Sem crédito de ICMS'], ['101', '101 · Com crédito de ICMS'], ['103', '103 · Isento (faixa de receita)'], ['300', '300 · Imune'], ['400', '400 · Não tributada'], ['500', '500 · ICMS já cobrado por ST']]
const CST: [string, string][] = [['00', '00 · Tributada integralmente'], ['20', '20 · Com redução de base'], ['40', '40 · Isenta'], ['41', '41 · Não tributada'], ['50', '50 · Suspensa'], ['60', '60 · ICMS cobrado antes por ST']]

function Rotulo({ t, dica, children }: { t: string; dica?: string; children: React.ReactNode }) {
  return <label className="block text-xs text-gray-600">{t}<div className="mt-0.5">{children}</div>{dica && <span className="text-[11px] text-gray-400">{dica}</span>}</label>
}

export function NfeCard({ config }: { config: ConfigNfe }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [c, setC] = useState({
    inscricaoEstadual: config.inscricaoEstadual ?? '', endLogradouro: config.endLogradouro ?? '', endNumero: config.endNumero ?? '', endComplemento: config.endComplemento ?? '',
    endBairro: config.endBairro ?? '', endCep: config.endCep ?? '', endFone: config.endFone ?? '', serieNfe: String(config.serieNfe), serieNfce: String(config.serieNfce),
    cscId: config.cscId ?? '', cscToken: '', cfopPadrao: config.cfopPadrao, tribIcmsPadrao: config.tribIcmsPadrao, icmsAliquotaPadrao: String(config.icmsAliquotaPadrao),
    cstPisPadrao: config.cstPisPadrao, cstCofinsPadrao: config.cstCofinsPadrao, ultimoNumeroNfe: String(config.ultimoNumeroNfe), ultimoNumeroNfce: String(config.ultimoNumeroNfce),
  })
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [cfg, setCfg] = useState(config)
  const set = (k: keyof typeof c, v: string) => setC((x) => ({ ...x, [k]: v }))

  async function buscarCep(cep: string) {
    const d = cep.replace(/\D/g, '')
    if (d.length !== 8) return
    const r = await fetch(`/api/cep/${d}`).then((x) => (x.ok ? x.json() : null)).catch(() => null)
    if (r) setC((x) => ({ ...x, endLogradouro: x.endLogradouro || r.logradouro, endBairro: x.endBairro || r.bairro }))
  }

  function salvar() {
    setMsg(null)
    const n = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')))
    const corpo: Record<string, unknown> = {
      inscricaoEstadual: c.inscricaoEstadual.replace(/\D/g, ''), endLogradouro: c.endLogradouro, endNumero: c.endNumero, endComplemento: c.endComplemento, endBairro: c.endBairro,
      endCep: c.endCep.replace(/\D/g, ''), endFone: c.endFone.replace(/\D/g, ''), serieNfe: n(c.serieNfe), serieNfce: n(c.serieNfce), cscId: c.cscId.replace(/\D/g, ''),
      cfopPadrao: c.cfopPadrao, tribIcmsPadrao: c.tribIcmsPadrao, icmsAliquotaPadrao: n(c.icmsAliquotaPadrao) ?? 0, cstPisPadrao: c.cstPisPadrao, cstCofinsPadrao: c.cstCofinsPadrao,
      ultimoNumeroNfe: n(c.ultimoNumeroNfe), ultimoNumeroNfce: n(c.ultimoNumeroNfce),
    }
    if (c.cscToken.trim()) corpo.cscToken = c.cscToken.trim()
    iniciar(async () => {
      const r = await salvarConfigNfe(corpo)
      if (!r.ok) setMsg({ ok: false, t: r.erro })
      else { setCfg(r.config); set('cscToken', ''); setMsg({ ok: true, t: 'Configurações salvas.' }); router.refresh() }
    })
  }

  const trib = cfg.regimeNormal ? CST : CSOSN
  return (
    <section className="bg-white border border-border rounded-xl p-5 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-gray-900">NF-e e NFC-e (venda de mercadorias)</h2>
        <p className="text-sm text-gray-500">Emissão direto na SEFAZ da sua UF, com o mesmo certificado digital. Ambiente atual: <strong>{cfg.ambiente === 'producao' ? 'produção (valor fiscal)' : 'restrita/homologação (sem valor fiscal)'}</strong>.</p>
      </div>
      {!cfg.pronta && <div className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3">Falta preencher: {cfg.pendencias.join(', ')}. CNPJ, município e certificado ficam no bloco de NFS-e acima.</div>}
      {cfg.uf && !cfg.ufNfeSuportada && <div className="text-sm bg-red-50 border border-red-200 text-red-800 rounded-lg p-3">NF-e ainda não está disponível para a UF {cfg.uf} no Orbitalis (disponíveis: {cfg.ufsNfe.join(', ')}).</div>}
      {cfg.uf && cfg.ufNfeSuportada && !cfg.ufNfceSuportada && <div className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3">NFC-e ainda não está disponível para a UF {cfg.uf} (disponível: {cfg.ufsNfce.join(', ') || 'nenhuma'}). A NF-e funciona normalmente.</div>}

      <div className="grid sm:grid-cols-3 gap-3">
        <Rotulo t="Inscrição estadual (só números)"><input className={campo} value={c.inscricaoEstadual} onChange={(e) => set('inscricaoEstadual', e.target.value)} /></Rotulo>
        <Rotulo t="CEP"><input className={campo} value={c.endCep} onChange={(e) => set('endCep', e.target.value)} onBlur={(e) => buscarCep(e.target.value)} /></Rotulo>
        <Rotulo t="Telefone (com DDD)"><input className={campo} value={c.endFone} onChange={(e) => set('endFone', e.target.value)} /></Rotulo>
        <div className="sm:col-span-2"><Rotulo t="Logradouro"><input className={campo} value={c.endLogradouro} onChange={(e) => set('endLogradouro', e.target.value)} /></Rotulo></div>
        <Rotulo t="Número"><input className={campo} value={c.endNumero} onChange={(e) => set('endNumero', e.target.value)} /></Rotulo>
        <Rotulo t="Complemento"><input className={campo} value={c.endComplemento} onChange={(e) => set('endComplemento', e.target.value)} /></Rotulo>
        <div className="sm:col-span-2"><Rotulo t="Bairro"><input className={campo} value={c.endBairro} onChange={(e) => set('endBairro', e.target.value)} /></Rotulo></div>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <Rotulo t="CFOP padrão de venda" dica="5102 venda dentro do estado · 6102 fora"><input className={campo} value={c.cfopPadrao} onChange={(e) => set('cfopPadrao', e.target.value)} /></Rotulo>
        <Rotulo t={cfg.regimeNormal ? 'CST do ICMS padrão' : 'CSOSN padrão (Simples Nacional)'} dica="Cada produto pode ter o seu em Produtos.">
          <select className={campo} value={c.tribIcmsPadrao} onChange={(e) => set('tribIcmsPadrao', e.target.value)}>
            {!trib.some(([v]) => v === c.tribIcmsPadrao) && <option value={c.tribIcmsPadrao}>{c.tribIcmsPadrao}</option>}
            {trib.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
        </Rotulo>
        {cfg.regimeNormal && <Rotulo t="Alíquota de ICMS padrão (%)"><input className={campo} inputMode="decimal" value={c.icmsAliquotaPadrao} onChange={(e) => set('icmsAliquotaPadrao', e.target.value)} /></Rotulo>}
        <Rotulo t="CST do PIS padrão" dica="49 = outras operações de saída"><input className={campo} value={c.cstPisPadrao} onChange={(e) => set('cstPisPadrao', e.target.value)} /></Rotulo>
        <Rotulo t="CST da COFINS padrão"><input className={campo} value={c.cstCofinsPadrao} onChange={(e) => set('cstCofinsPadrao', e.target.value)} /></Rotulo>
      </div>

      <div className="grid sm:grid-cols-3 gap-3 border-t border-border pt-4">
        <Rotulo t="Série da NF-e"><input className={campo} inputMode="numeric" value={c.serieNfe} onChange={(e) => set('serieNfe', e.target.value)} /></Rotulo>
        <Rotulo t="Último nº de NF-e emitido" dica="Se veio de outro sistema, informe o último número usado: a próxima segue dele."><input className={campo} inputMode="numeric" value={c.ultimoNumeroNfe} onChange={(e) => set('ultimoNumeroNfe', e.target.value)} /></Rotulo>
        <div />
        <Rotulo t="Série da NFC-e"><input className={campo} inputMode="numeric" value={c.serieNfce} onChange={(e) => set('serieNfce', e.target.value)} /></Rotulo>
        <Rotulo t="Último nº de NFC-e emitido"><input className={campo} inputMode="numeric" value={c.ultimoNumeroNfce} onChange={(e) => set('ultimoNumeroNfce', e.target.value)} /></Rotulo>
        <div />
        <Rotulo t="ID do CSC (NFC-e)" dica="Gerado no portal da SEFAZ da sua UF."><input className={campo} inputMode="numeric" value={c.cscId} onChange={(e) => set('cscId', e.target.value)} /></Rotulo>
        <Rotulo t={cfg.cscConfigurado ? 'CSC (código) — já informado' : 'CSC (código de segurança)'} dica={cfg.cscConfigurado ? 'Deixe em branco para manter o atual.' : 'Fica guardado criptografado.'}><input type="password" autoComplete="off" className={campo} value={c.cscToken} onChange={(e) => set('cscToken', e.target.value)} /></Rotulo>
      </div>

      <div className="flex items-center gap-3">
        <button type="button" onClick={salvar} disabled={pendente} className="px-4 py-2 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90 disabled:opacity-60">{pendente ? 'Salvando…' : 'Salvar NF-e/NFC-e'}</button>
        {msg && <span role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.t}</span>}
      </div>
    </section>
  )
}
