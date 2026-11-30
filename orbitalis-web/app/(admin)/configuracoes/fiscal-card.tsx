'use client'
import { CodigoSugestao } from '@/components/ui/codigo-sugestao'
import { useState, useTransition } from 'react'
import { FileBadge } from 'lucide-react'
import { dataBr } from '@/lib/financeiro'
import { soDigitos, type ConfigFiscal } from '@/lib/nfse'
import { enviarCertificadoFiscal, removerCertificadoFiscal, salvarFiscal } from './fiscal-actions'

const inputCls = 'w-full px-3 py-2 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 bg-white'
const Campo = ({ rotulo, dica, children }: { rotulo: string; dica?: string; children: React.ReactNode }) => (
  <label className="block"><span className="block text-xs font-medium text-gray-700 mb-1">{rotulo}</span>{children}{dica && <span className="block text-[11px] text-gray-500 mt-1">{dica}</span>}</label>
)

const dec = (v: string) => Number(v.replace(',', '.')) || 0

export function FiscalCard({ config }: { config: ConfigFiscal }) {
  const [f, setF] = useState({
    cnpj: config.cnpj ?? '', inscricaoMunicipal: config.inscricaoMunicipal ?? '', codigoIbge: config.codigoIbge ?? '',
    opcaoSimples: config.opcaoSimples, apuracaoSimples: config.apuracaoSimples, aliquotaSimples: String(config.aliquotaSimples).replace('.', ','),
    serie: String(config.serie), ambiente: config.ambiente, codTribNacPadrao: config.codTribNacPadrao ?? '', nbsPadrao: config.nbsPadrao ?? '',
    infoComplementar: config.infoComplementar ?? '', ibsCbsAntecipar: config.ibsCbsAntecipar, ultimoNumero: String(config.ultimoNumero),
    regimeEspecial: config.regimeEspecial ?? '0', issAliquota: config.issAliquota == null ? '' : String(config.issAliquota).replace('.', ','),
    pisAliquota: String(config.pisAliquota).replace('.', ','), cofinsAliquota: String(config.cofinsAliquota).replace('.', ','),
    irrfAliquota: String(config.irrfAliquota).replace('.', ','), csllAliquota: String(config.csllAliquota).replace('.', ','), inssAliquota: String(config.inssAliquota).replace('.', ','),
  })
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [senha, setSenha] = useState('')
  const cert = config.certificado

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const aviso = (ok: boolean, texto: string) => setMsg({ ok, texto })

  function salvar() {
    setMsg(null)
    iniciar(async () => {
      const r = await salvarFiscal({
        cnpj: soDigitos(f.cnpj), inscricaoMunicipal: f.inscricaoMunicipal.trim(), codigoIbge: soDigitos(f.codigoIbge), opcaoSimples: f.opcaoSimples,
        apuracaoSimples: f.apuracaoSimples, aliquotaSimples: Number(f.aliquotaSimples.replace(',', '.')) || 0, serie: Number(f.serie) || 1,
        ambiente: f.ambiente, codTribNacPadrao: f.codTribNacPadrao, nbsPadrao: f.nbsPadrao,
        infoComplementar: f.infoComplementar.trim(), ibsCbsAntecipar: f.ibsCbsAntecipar, ultimoNumero: Number(f.ultimoNumero) || 0,
        regimeEspecial: f.regimeEspecial, issAliquota: f.issAliquota.trim() === '' ? null : Number(f.issAliquota.replace(',', '.')),
        pisAliquota: dec(f.pisAliquota), cofinsAliquota: dec(f.cofinsAliquota), irrfAliquota: dec(f.irrfAliquota), csllAliquota: dec(f.csllAliquota), inssAliquota: dec(f.inssAliquota),
      })
      aviso(r.ok, r.ok ? 'Dados fiscais salvos.' : r.erro)
    })
  }

  function enviarCert() {
    if (!arquivo) return
    setMsg(null)
    iniciar(async () => {
      const b64 = await new Promise<string>((res, rej) => {
        const rd = new FileReader()
        rd.onload = () => res(String(rd.result).split(',')[1] ?? '')
        rd.onerror = () => rej(new Error('Não foi possível ler o arquivo'))
        rd.readAsDataURL(arquivo)
      }).catch(() => '')
      if (!b64) return aviso(false, 'Não foi possível ler o arquivo.')
      const r = await enviarCertificadoFiscal(b64, senha)
      if (r.ok) { setArquivo(null); setSenha('') }
      aviso(r.ok, r.ok ? 'Certificado enviado e guardado com segurança.' : r.erro)
    })
  }

  return (
    <div className="bg-white rounded-xl p-6 border border-border space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0"><FileBadge size={16} className="text-primary" /></div>
        <div>
          <p className="font-semibold text-gray-900 text-sm">Nota fiscal de serviço (NFS-e)</p>
          <p className="text-xs text-gray-500 mt-0.5">Emissão pelo Sistema Nacional NFS-e, direto do Orbitalis, sem custo por nota. Funciona para MEI, ME/EPP do Simples Nacional e empresas do Lucro Presumido/Real (regime normal, com ISS e retenções).</p>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <Campo rotulo="CNPJ do prestador"><input value={f.cnpj} onChange={(e) => set('cnpj', e.target.value)} className={inputCls} inputMode="numeric" placeholder="só números" /></Campo>
        <Campo rotulo="Código IBGE do município" dica="7 dígitos. Cuiabá: 5103403"><input value={f.codigoIbge} onChange={(e) => set('codigoIbge', e.target.value)} className={inputCls} inputMode="numeric" maxLength={7} /></Campo>
        <Campo rotulo="Regime" >
          <select value={f.opcaoSimples} onChange={(e) => set('opcaoSimples', e.target.value as typeof f.opcaoSimples)} className={inputCls}>
            <option value="3">Simples Nacional — ME/EPP</option><option value="2">Simples Nacional — MEI</option><option value="1">Lucro Presumido / Real (não optante do Simples)</option>
          </select>
        </Campo>
        {f.opcaoSimples === '3' && (
          <Campo rotulo="Alíquota nominal do Simples (%)" dica="Da faixa em que a empresa está (informe ao contador). Sai na nota como valor aproximado dos tributos.">
            <input value={f.aliquotaSimples} onChange={(e) => set('aliquotaSimples', e.target.value)} className={inputCls} inputMode="decimal" placeholder="6,00" />
          </Campo>
        )}
        {f.opcaoSimples === '1' && (
          <div className="sm:col-span-2 rounded-lg border border-border p-3 space-y-3 bg-surface/50">
            <p className="text-xs text-gray-600">
              <b>Regime normal.</b> Estes valores servem de padrão: em cada nota você escolhe se o tomador retém ISS, PIS/COFINS, IRRF, CSLL ou INSS.
              Confirme as alíquotas com o seu contador.
            </p>
            <div className="grid sm:grid-cols-3 gap-3">
              <Campo rotulo="Alíquota do ISS (%)" dica="Deixe vazio se o município já informa a alíquota no sistema nacional (recomendado)."><input value={f.issAliquota} onChange={(e) => set('issAliquota', e.target.value)} className={inputCls} inputMode="decimal" placeholder="ex.: 2,5" /></Campo>
              <Campo rotulo="Regime especial de tributação">
                <select value={f.regimeEspecial} onChange={(e) => set('regimeEspecial', e.target.value)} className={inputCls}>
                  <option value="0">Nenhum</option><option value="1">Ato cooperado (cooperativa)</option><option value="2">Estimativa</option>
                  <option value="3">Microempresa municipal</option><option value="4">Notário ou registrador</option><option value="5">Profissional autônomo</option>
                  <option value="6">Sociedade de profissionais</option><option value="9">Outros</option>
                </select>
              </Campo>
              <span />
              <Campo rotulo="PIS (%)" dica="Presumido: 0,65"><input value={f.pisAliquota} onChange={(e) => set('pisAliquota', e.target.value)} className={inputCls} inputMode="decimal" /></Campo>
              <Campo rotulo="COFINS (%)" dica="Presumido: 3,00"><input value={f.cofinsAliquota} onChange={(e) => set('cofinsAliquota', e.target.value)} className={inputCls} inputMode="decimal" /></Campo>
              <Campo rotulo="IRRF (%)" dica="Serviços em geral: 1,5"><input value={f.irrfAliquota} onChange={(e) => set('irrfAliquota', e.target.value)} className={inputCls} inputMode="decimal" /></Campo>
              <Campo rotulo="CSLL (%)" dica="Retenção: 1,00"><input value={f.csllAliquota} onChange={(e) => set('csllAliquota', e.target.value)} className={inputCls} inputMode="decimal" /></Campo>
              <Campo rotulo="INSS (%)" dica="Cessão de mão de obra: 11"><input value={f.inssAliquota} onChange={(e) => set('inssAliquota', e.target.value)} className={inputCls} inputMode="decimal" /></Campo>
            </div>
          </div>
        )}
        <Campo rotulo="Inscrição municipal" dica="Deixe vazio, a menos que o município tenha cadastrado a empresa no CNC."><input value={f.inscricaoMunicipal} onChange={(e) => set('inscricaoMunicipal', e.target.value)} className={inputCls} maxLength={20} /></Campo>
        <Campo rotulo="Série das notas" dica="Entre 1 e 49999 (a faixa da API). Quem vem de outro sistema pode manter a série que já usava."><input type="number" min={1} max={49999} value={f.serie} onChange={(e) => set('serie', e.target.value)} className={inputCls} /></Campo>
        <Campo rotulo="Último número emitido" dica="Vindo de outro sistema? Informe o último número já usado nesta série e ambiente: a próxima nota segue dele. Só avança."><input type="number" min={0} value={f.ultimoNumero} onChange={(e) => set('ultimoNumero', e.target.value)} className={inputCls} /></Campo>
        <Campo rotulo="Código de serviço padrão (6 dígitos)" dica="Usado quando o serviço do catálogo não tem código."><CodigoSugestao lista="servico" value={f.codTribNacPadrao} onChange={(v) => set('codTribNacPadrao', v)} /></Campo>
        <Campo rotulo="NBS padrão (9 dígitos, opcional)"><CodigoSugestao lista="nbs" value={f.nbsPadrao} onChange={(v) => set('nbsPadrao', v)} /></Campo>
        <div className="sm:col-span-2"><Campo rotulo="Informações complementares (saem em toda nota)" dica="Ex.: valor aproximado dos tributos (Lei 12.741/2012), descrição padrão do serviço.">
          <textarea value={f.infoComplementar} onChange={(e) => set('infoComplementar', e.target.value)} rows={3} maxLength={2000} className={`${inputCls} resize-none`} /></Campo>
        <label className="flex items-start gap-2 text-xs text-gray-700 sm:col-span-2">
          <input type="checkbox" className="mt-0.5" checked={f.ibsCbsAntecipar} onChange={(e) => set('ibsCbsAntecipar', e.target.checked)} />
          <span>Informar IBS/CBS já agora, para testar na produção restrita. A partir de 01/01/2027 vai automaticamente em todas as notas (exige o NBS do serviço).</span>
        </label></div>
        <Campo rotulo="Ambiente" dica={f.ambiente === 'restrita' ? 'Testes: as notas não têm valor fiscal.' : 'Produção: as notas são de verdade.'}>
          <select value={f.ambiente} onChange={(e) => set('ambiente', e.target.value as typeof f.ambiente)} className={inputCls}>
            <option value="restrita">Testes (produção restrita)</option><option value="producao">Produção (notas reais)</option>
          </select>
        </Campo>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={salvar} disabled={pendente} className="px-4 py-2 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90 disabled:opacity-50">{pendente ? 'Salvando…' : 'Salvar dados fiscais'}</button>
        {msg && <span role={msg.ok ? 'status' : 'alert'} className={`text-xs ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.texto}</span>}
      </div>

      <div className="border-t border-border pt-4 space-y-3">
        <p className="text-sm font-medium text-gray-900">Certificado digital A1 (e-CNPJ)</p>
        {cert.presente ? (
          <p className={`text-sm ${cert.vencido ? 'text-red-600' : 'text-green-700'}`}>
            {cert.vencido ? 'Certificado vencido' : 'Certificado instalado'}{cert.titular ? ` — ${cert.titular}` : ''}{cert.validade ? ` · válido até ${dataBr(cert.validade)}` : ''}
          </p>
        ) : <p className="text-sm text-gray-500">Nenhum certificado enviado.</p>}
        <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <Campo rotulo="Arquivo (.pfx ou .p12)"><input type="file" accept=".pfx,.p12" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} className="block w-full text-xs file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border file:border-border file:bg-surface" /></Campo>
          <Campo rotulo="Senha do certificado"><input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} className={inputCls} /></Campo>
          <button type="button" onClick={enviarCert} disabled={pendente || !arquivo || !senha} className="px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg disabled:opacity-40">{cert.presente ? 'Trocar' : 'Enviar'}</button>
        </div>
        <p className="text-[11px] text-gray-500">O arquivo e a senha são guardados criptografados e nunca aparecem na tela. Só o Orbitalis os usa, para assinar as notas.</p>
        {cert.presente && <button type="button" disabled={pendente} onClick={() => confirm('Remover o certificado? Não será possível emitir notas até enviar outro.') && iniciar(async () => { const r = await removerCertificadoFiscal(); aviso(r.ok, r.ok ? 'Certificado removido.' : r.erro) })} className="text-xs text-red-600 underline">Remover certificado</button>}
      </div>
    </div>
  )
}
