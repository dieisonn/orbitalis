// Checklist padrão do Atendimento Credenciado (AC): visita técnica em aparelhos de marcas com posto credenciado
// (Elgin, Gree, Agratto). Baseado no "Checklist de Visita Técnica" usado pela ACCO.
// Só entram os itens de atendimento: os exigidos em "Todos", "Atendimento", "Fixo" (split, piso-teto e cassete),
// "Portátil" e "Marca Elgin". Itens exclusivos de instalação ficam no checklist de Instalação.
// Item em desacordo com o padrão de fábrica: registrar na O.S. e anexar foto ou vídeo — sem isso a visita não é validada.

export const ATENDIMENTO_CREDENCIADO_NOME = 'Atendimento credenciado — Visita técnica (padrão)';

const SN = ['Sim', 'Não'];
const SN_NA = ['Sim', 'Não', 'Não se aplica'];

export const ATENDIMENTO_CREDENCIADO_ITENS = [
  // A. Identificação do aparelho (data, O.S., técnico e cliente já vêm da própria O.S.)
  { id: 'ac-01', descricao: 'Marca do aparelho', obrigatorio: true, tipo: 'escolha_unica', opcoes: ['Elgin', 'Gree', 'Agratto'] },
  { id: 'ac-02', descricao: 'Tipo de aparelho', obrigatorio: true, tipo: 'escolha_unica', opcoes: ['Split', 'Piso-teto', 'Cassete', 'Portátil'] },
  { id: 'ac-03', descricao: 'Modelo', obrigatorio: true, tipo: 'texto' },
  { id: 'ac-04', descricao: 'Nº de série', obrigatorio: true, tipo: 'texto' },
  { id: 'ac-05', descricao: 'Data da compra (conforme a nota fiscal)', obrigatorio: false, tipo: 'texto' },
  { id: 'ac-06', descricao: 'Em garantia?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  // B. Contato inicial e relato
  { id: 'ac-07', descricao: 'Relato do cliente / sintoma', obrigatorio: true, tipo: 'texto' },
  { id: 'ac-08', descricao: 'Código de erro (se houver)', obrigatorio: false, tipo: 'texto' },
  { id: 'ac-09', descricao: 'A instalação foi feita por (somente marca Elgin)', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['Posto credenciado', 'Parceiro da credenciada', 'Terceiros'] },
  // C. Elétrica
  { id: 'ac-10', descricao: 'Tensão medida (V)', obrigatorio: true, tipo: 'numero', unidade: 'V' },
  { id: 'ac-11', descricao: 'Tensão medida está adequada?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  { id: 'ac-12', descricao: 'Plugue/cabo de alimentação em bom estado?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  { id: 'ac-13', descricao: 'Uso de extensões ou adaptadores?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  { id: 'ac-14', descricao: 'Aterramento elétrico adequado?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  { id: 'ac-15', descricao: 'Quantos aparelhos estão ligados no mesmo disjuntor? (1 = disjuntor individual)', obrigatorio: true, tipo: 'numero', unidade: 'aparelho(s)' },
  // D. Local e posicionamento
  { id: 'ac-16', descricao: 'Há obstáculo ou obstrução (muro, barreira, total ou parcial) à frente das unidades ou à exaustão de ar?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  { id: 'ac-17', descricao: 'Aparelho em superfície nivelada? (portátil)', obrigatorio: false, tipo: 'escolha_unica', opcoes: SN_NA },
  { id: 'ac-18', descricao: 'Foto da etiqueta cinza lateral da evaporadora (split, piso-teto e cassete)', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['Foto anexada', 'Não se aplica'] },
  { id: 'ac-19', descricao: 'Foto da etiqueta cinza lateral da condensadora (split, piso-teto e cassete)', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['Foto anexada', 'Não se aplica'] },
  // F. Dreno e exaustão
  { id: 'ac-20', descricao: 'Dreno instalado (mangueira ou encanamento), conectado e sem obstrução?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN_NA },
  { id: 'ac-21', descricao: 'Mangueira de exaustão conectada, sem dobras ou obstruções? (portátil)', obrigatorio: false, tipo: 'escolha_unica', opcoes: SN_NA },
  // G. Vazamento (split, piso-teto e cassete)
  { id: 'ac-22', descricao: 'Há vestígios de óleo ou vazamento de fluido refrigerante nas flanges, porcas e válvulas de serviço (evaporadora e condensadora)?', obrigatorio: false, tipo: 'escolha_unica', opcoes: SN_NA },
  { id: 'ac-23', descricao: 'Flanges de conexão danificadas, com vazamento?', obrigatorio: false, tipo: 'escolha_unica', opcoes: SN_NA },
  { id: 'ac-24', descricao: 'Vídeo das porcas, válvulas de serviço e flanges (obrigatório se houver vestígio de óleo/vazamento ou flange danificada)', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['Vídeo anexado', 'Não se aplica'] },
  // H. Condição do aparelho
  { id: 'ac-25', descricao: 'Filtros de ar', obrigatorio: true, tipo: 'escolha_unica', opcoes: ['Limpos', 'Obstruídos'] },
  { id: 'ac-26', descricao: 'Serpentinas internas e externas', obrigatorio: true, tipo: 'escolha_unica', opcoes: ['Limpas', 'Sujas'] },
  { id: 'ac-27', descricao: 'Ventilador gira livremente?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  { id: 'ac-28', descricao: 'Display e controles funcionando?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  { id: 'ac-29', descricao: 'Controle remoto funciona (pilhas)?', obrigatorio: true, tipo: 'escolha_unica', opcoes: SN },
  // M. Fechamento
  { id: 'ac-30', descricao: 'Observações do técnico (item em desacordo com o padrão de fábrica: registrar aqui e anexar foto ou vídeo na O.S.)', obrigatorio: false, tipo: 'texto' },
];
