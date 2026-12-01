import type { AmbienteFiscal, ModeloNfe } from './nfe-tipos';

type Servico = 'autorizacao' | 'consulta' | 'evento' | 'inutilizacao';
type Urls = Record<AmbienteFiscal, Record<Servico, string>>;

const svrsNfe: Urls = {
  producao: {
    autorizacao: 'https://nfe.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx',
    consulta: 'https://nfe.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx',
    evento: 'https://nfe.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx', inutilizacao: 'https://nfe.svrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx',
  },
  restrita: {
    autorizacao: 'https://nfe-homologacao.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx',
    consulta: 'https://nfe-homologacao.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx',
    evento: 'https://nfe-homologacao.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx', inutilizacao: 'https://nfe-homologacao.svrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx',
  },
};

const NFE: Record<string, Urls> = {
  MG: {
    producao: { autorizacao: 'https://nfe.fazenda.mg.gov.br/nfe2/services/NFeAutorizacao4', consulta: 'https://nfe.fazenda.mg.gov.br/nfe2/services/NFeConsultaProtocolo4', evento: 'https://nfe.fazenda.mg.gov.br/nfe2/services/NFeRecepcaoEvento4', inutilizacao: 'https://nfe.fazenda.mg.gov.br/nfe2/services/NFeInutilizacao4' },
    restrita: { autorizacao: 'https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeAutorizacao4', consulta: 'https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeConsultaProtocolo4', evento: 'https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeRecepcaoEvento4', inutilizacao: 'https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeInutilizacao4' },
  },
  SP: {
    producao: { autorizacao: 'https://nfe.fazenda.sp.gov.br/ws/nfeautorizacao4.asmx', consulta: 'https://nfe.fazenda.sp.gov.br/ws/nfeconsultaprotocolo4.asmx', evento: 'https://nfe.fazenda.sp.gov.br/ws/nferecepcaoevento4.asmx', inutilizacao: 'https://nfe.fazenda.sp.gov.br/ws/nfeinutilizacao4.asmx' },
    restrita: { autorizacao: 'https://homologacao.nfe.fazenda.sp.gov.br/ws/nfeautorizacao4.asmx', consulta: 'https://homologacao.nfe.fazenda.sp.gov.br/ws/nfeconsultaprotocolo4.asmx', evento: 'https://homologacao.nfe.fazenda.sp.gov.br/ws/nferecepcaoevento4.asmx', inutilizacao: 'https://homologacao.nfe.fazenda.sp.gov.br/ws/nfeinutilizacao4.asmx' },
  },
  ...Object.fromEntries(['AC', 'AL', 'AP', 'DF', 'ES', 'PB', 'PI', 'RJ', 'RN', 'RO', 'RR', 'SC', 'SE', 'TO'].map((uf) => [uf, svrsNfe])),
};

const NFCE: Record<string, Urls> = {
  MG: {
    producao: { autorizacao: 'https://nfce.fazenda.mg.gov.br/nfce/services/NFeAutorizacao4', consulta: 'https://nfce.fazenda.mg.gov.br/nfce/services/NFeConsultaProtocolo4', evento: 'https://nfce.fazenda.mg.gov.br/nfce/services/NFeRecepcaoEvento4', inutilizacao: 'https://nfce.fazenda.mg.gov.br/nfce/services/NFeInutilizacao4' },
    restrita: { autorizacao: 'https://hnfce.fazenda.mg.gov.br/nfce/services/NFeAutorizacao4', consulta: 'https://hnfce.fazenda.mg.gov.br/nfce/services/NFeConsultaProtocolo4', evento: 'https://hnfce.fazenda.mg.gov.br/nfce/services/NFeRecepcaoEvento4', inutilizacao: 'https://hnfce.fazenda.mg.gov.br/nfce/services/NFeInutilizacao4' },
  },
};

/** URL do web service da UF; devolve null se a UF ainda não foi mapeada no Orbitalis. */
export function urlSefaz(uf: string, modelo: ModeloNfe, ambiente: AmbienteFiscal, servico: Servico): string | null {
  return (modelo === '65' ? NFCE : NFE)[uf]?.[ambiente][servico] ?? null;
}

export const ufsSuportadas = (modelo: ModeloNfe) => Object.keys(modelo === '65' ? NFCE : NFE).sort();
