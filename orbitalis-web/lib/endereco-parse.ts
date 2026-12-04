// Separa o endereço digitado no cadastro do cliente ("Rua X, 555A, Bairro, Cidade, MG") em campos, para preencher a NFS-e.
const UFS = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '))
export type EnderecoAnalisado = { logradouro: string; numero: string; bairro: string; cidade: string; uf: string; cep: string }

export const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const NUMERO = /^(?:n[º°o]?\.?\s*)?(\d+\s?[a-z]?(?![a-z])|s\/?n\b|km\s*\d+(?:[.,]\d+)?)\s*(.*)$/i

export function analisarEndereco(texto: string, cadastro?: { cidade?: string | null; uf?: string | null; cep?: string | null }): EnderecoAnalisado {
  let t = ` ${(texto ?? '').replace(/\s+/g, ' ')} `
  let cep = (cadastro?.cep ?? '').replace(/\D/g, '')
  const m = t.match(/(?<!\d)(\d{5})-?(\d{3})(?!\d)/)
  if (m) { cep = cep.length === 8 ? cep : m[1] + m[2]; t = t.replace(m[0], ' ') }
  const partes = t.split(/\s*[,;]\s*|\s+[-–]\s+/).map((p) => p.trim()).filter(Boolean)

  let uf = (cadastro?.uf ?? '').toUpperCase()
  let cidade = (cadastro?.cidade ?? '').trim()
  const ult = partes[partes.length - 1]?.toUpperCase()
  if (partes.length > 1 && ult && UFS.has(ult)) { uf = uf || ult; partes.pop() }
  if (cidade) {
    const i = partes.findLastIndex((p) => semAcento(p) === semAcento(cidade))
    if (i > 0) partes.splice(i, 1)
  } else if (uf && partes.length > 2) cidade = partes.pop() ?? ''

  const logradouro = partes.shift() ?? ''
  let numero = ''
  let bairro = ''
  if (partes[0]) {
    const n = partes[0].match(NUMERO)
    if (n) {
      numero = n[1].replace(/\s+/g, '').toUpperCase().replace(/^KM(\d)/, 'KM $1')
      partes.shift()
      if (n[2]) partes.unshift(n[2])
    }
  }
  bairro = (partes[0] ?? '').replace(/^bairro\s+/i, '').trim()
  return { logradouro: logradouro.trim(), numero, bairro, cidade, uf, cep }
}
