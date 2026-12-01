// PIX copia-e-cola (BR Code estático, padrão EMV do Banco Central). Sem dependência de banco ou gateway.
const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 .\-]/g, '').replace(/\s+/g, ' ').trim();
const tlv = (id: string, v: string) => `${id}${String(v.length).padStart(2, '0')}${v}`;

export function crc16(txt: string): string {
  let crc = 0xffff;
  for (let i = 0; i < txt.length; i++) {
    crc ^= txt.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Normaliza a chave: telefone vira +55..., CPF/CNPJ só dígitos, e-mail e aleatória ficam como estão. */
export function normalizarChavePix(chave: string): string {
  const c = chave.trim();
  if (c.includes('@')) return c.toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return c.toLowerCase();
  if (c.startsWith('+')) return `+${c.replace(/\D/g, '')}`;
  const d = c.replace(/\D/g, '');
  if (d.length === 11 || d.length === 14) return d; // CPF/CNPJ (celular sem +55 é ambíguo: peça com +55)
  throw new Error('Chave PIX inválida. Use CPF/CNPJ, e-mail, telefone com +55 ou chave aleatória.');
}

export function brCodePix(a: { chave: string; beneficiario: string; cidade: string; valor?: number; txid?: string; descricao?: string }): string {
  const chave = normalizarChavePix(a.chave);
  const conta = tlv('00', 'br.gov.bcb.pix') + tlv('01', chave) + (a.descricao ? tlv('02', sem(a.descricao).slice(0, 40)) : '');
  const txid = (a.txid ?? '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const corpo =
    tlv('00', '01') + tlv('26', conta) + tlv('52', '0000') + tlv('53', '986') +
    (a.valor && a.valor > 0 ? tlv('54', a.valor.toFixed(2)) : '') +
    tlv('58', 'BR') + tlv('59', (sem(a.beneficiario) || 'RECEBEDOR').slice(0, 25)) + tlv('60', (sem(a.cidade) || 'BRASIL').slice(0, 15)) +
    tlv('62', tlv('05', txid));
  const semCrc = `${corpo}6304`;
  return semCrc + crc16(semCrc);
}
