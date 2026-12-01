import { CODIGO_UF } from './nfe-chave';
import { cnpjValido, cpfValido } from '../../common/documento';
import type { DadosNfe, ItemNfe } from './nfe-tipos';

const SIMPLES_CSOSN = ['101', '102', '103', '300', '400', '500'];
const NORMAL_CST = ['00', '20', '40', '41', '50', '60'];
const LIMITE_NFCE = 5000; // padrão nacional sem identificação do consumidor (ajuste por UF fica a cargo da SEFAZ)

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const totalItem = (i: ItemNfe) => r2(i.quantidade * i.valorUnitario);
export const totalNota = (itens: ItemNfe[]) => r2(itens.reduce((s, i) => s + totalItem(i) - (i.desconto ?? 0) + (i.frete ?? 0) + (i.outras ?? 0), 0));

/** Confere os dados antes de montar o XML e devolve mensagens que o usuário entende (vazio = pode emitir). */
export function validarDados(d: DadosNfe): string[] {
  const e: string[] = [];
  const em = d.emitente;
  if (!cnpjValido(em.cnpj)) e.push('CNPJ do emitente inválido (Configurações → Fiscal).');
  if (!em.ie || !/^\d{2,14}$/.test(em.ie) && em.ie !== 'ISENTO') e.push('Informe a inscrição estadual da empresa (Configurações → Fiscal).');
  if (!em.razao) e.push('Informe a razão social da empresa.');
  const en = em.endereco;
  if (!en.logradouro || !en.numero || !en.bairro || !/^\d{7}$/.test(en.ibge) || !en.cidade || !CODIGO_UF[en.uf] || !/^\d{8}$/.test(en.cep)) e.push('Complete o endereço da empresa: logradouro, número, bairro, CEP, município (IBGE) e UF.');
  if (!['1', '2', '3', '4'].includes(em.crt)) e.push('Regime tributário da empresa inválido.');
  if (!d.itens.length) e.push('A nota precisa de ao menos um item.');
  if (d.itens.length > 990) e.push('Máximo de 990 itens por nota.');
  d.itens.forEach((i, k) => {
    const n = `Item ${k + 1} (${i.descricao.slice(0, 30)})`;
    if (!/^\d{8}$/.test(i.ncm)) e.push(`${n}: NCM deve ter 8 dígitos.`);
    if (!/^[1-7]\d{3}$/.test(i.cfop)) e.push(`${n}: CFOP inválido.`);
    if (!(i.quantidade > 0) || !(i.valorUnitario >= 0)) e.push(`${n}: quantidade e valor devem ser positivos.`);
    if ((i.desconto ?? 0) > totalItem(i)) e.push(`${n}: desconto maior que o valor do item.`);
    const t = i.tributacao;
    if (em.crt === '3') {
      if (!t.cst || !NORMAL_CST.includes(t.cst)) e.push(`${n}: informe o CST do ICMS (00, 20, 40, 41, 50 ou 60).`);
      if ((t.cst === '00' || t.cst === '20') && !(t.icmsAliquota! > 0)) e.push(`${n}: informe a alíquota de ICMS.`);
    } else if (!t.csosn || !SIMPLES_CSOSN.includes(t.csosn)) e.push(`${n}: informe o CSOSN (101, 102, 103, 300, 400 ou 500).`);
    if (t.csosn === '101' && !(t.credSnAliquota! > 0)) e.push(`${n}: CSOSN 101 pede a alíquota de crédito do Simples.`);
    if (['01', '02'].includes(t.cstPis) && !(t.pisAliquota! > 0)) e.push(`${n}: informe a alíquota de PIS.`);
    if (['01', '02'].includes(t.cstCofins) && !(t.cofinsAliquota! > 0)) e.push(`${n}: informe a alíquota de COFINS.`);
  });
  const total = totalNota(d.itens);
  if (!(total > 0)) e.push('O valor total da nota deve ser maior que zero.');
  const pago = r2(d.pagamentos.reduce((s, p) => s + p.valor, 0));
  if (!d.pagamentos.length) e.push('Informe a forma de pagamento.');
  else if (d.modelo === '55' && Math.abs(pago - total) > 0.005) e.push(`A soma dos pagamentos (${pago.toFixed(2)}) deve ser igual ao total da nota (${total.toFixed(2)}).`);
  else if (d.modelo === '65' && pago + 0.005 < total) e.push('Pagamento menor que o total da nota.');
  if (d.pagamentos.some((p) => p.tPag === '99' && !p.descricao)) e.push('Pagamento "outros" exige descrição.');

  const dest = d.destinatario;
  if (d.modelo === '55') {
    if (!dest?.doc || !(dest.doc.length === 14 ? cnpjValido(dest.doc) : dest.doc.length === 11 && cpfValido(dest.doc))) e.push('Informe o CPF/CNPJ do destinatário.');
    if (!dest?.nome) e.push('Informe o nome do destinatário.');
    const de = dest?.endereco;
    if (!de || !de.logradouro || !de.numero || !de.bairro || !/^\d{7}$/.test(de.ibge) || !de.cidade || !CODIGO_UF[de.uf] || !/^\d{8}$/.test(de.cep)) e.push('Complete o endereço do destinatário (logradouro, número, bairro, CEP, município IBGE e UF).');
    if (dest?.indIE === '1' && !dest.ie) e.push('Destinatário contribuinte do ICMS precisa de inscrição estadual.');
  } else {
    if (dest?.doc && !(dest.doc.length === 14 ? cnpjValido(dest.doc) : dest.doc.length === 11 && cpfValido(dest.doc))) e.push('CPF/CNPJ do consumidor inválido.');
    if (!dest?.doc && total > LIMITE_NFCE) e.push(`NFC-e acima de R$ ${LIMITE_NFCE} exige identificar o consumidor.`);
    if (!d.csc?.id || !d.csc?.token) e.push('NFC-e exige o CSC (código de segurança do contribuinte) cadastrado na SEFAZ: informe em Configurações → Fiscal.');
  }
  if (!/^\d{8}$/.test(d.cNF) || Number(d.cNF) === d.numero) e.push('Código numérico da nota inválido.');
  return e;
}
