/** O que sai no PDF do orçamento (mesmas chaves da API: orcamento-impressao.ts). */
export type OpcoesImpressao = {
  itemNumero: boolean; codigo: boolean; unidade: boolean; descricaoProduto: boolean; ncm: boolean; valorUnitario: boolean; subtotal: boolean
  descricaoServico: boolean; anexos: boolean; imagemAnexo: boolean; vendedor: boolean
  fonte: 'pequena' | 'normal' | 'grande'
}

export const GRUPOS_IMPRESSAO: { titulo: string; itens: { chave: Exclude<keyof OpcoesImpressao, 'fonte'>; rotulo: string; ajuda: string }[] }[] = [
  {
    titulo: 'Cabeçalho',
    itens: [{ chave: 'vendedor', rotulo: 'Nome do vendedor', ajuda: 'Quem criou o orçamento aparece no topo, ao lado dos contatos da empresa.' }],
  },
  {
    titulo: 'Produtos',
    itens: [
      { chave: 'itemNumero', rotulo: 'Número do item', ajuda: 'Numera as linhas das tabelas (1, 2, 3…).' },
      { chave: 'codigo', rotulo: 'Código', ajuda: 'Código do produto ou serviço no cadastro.' },
      { chave: 'unidade', rotulo: 'Unidade', ajuda: 'Un., m, kg… ao lado da quantidade.' },
      { chave: 'descricaoProduto', rotulo: 'Descrição do produto', ajuda: 'A descrição do cadastro aparece abaixo do nome, em letra menor.' },
      { chave: 'ncm', rotulo: 'NCM', ajuda: 'Código fiscal do produto.' },
      { chave: 'valorUnitario', rotulo: 'Valor unitário', ajuda: 'Preço de uma unidade.' },
      { chave: 'subtotal', rotulo: 'Subtotal', ajuda: 'Quantidade × valor de cada linha.' },
    ],
  },
  {
    titulo: 'Serviços',
    itens: [{ chave: 'descricaoServico', rotulo: 'Descrição do serviço', ajuda: 'A descrição do cadastro aparece abaixo do nome do serviço.' }],
  },
  {
    titulo: 'Anexos',
    itens: [
      { chave: 'anexos', rotulo: 'Anexos do orçamento', ajuda: 'Lista os arquivos anexados ao orçamento.' },
      { chave: 'imagemAnexo', rotulo: 'Imagem do anexo', ajuda: 'Anexos JPG e PNG saem como imagem (até 8 por PDF), não só o nome.' },
    ],
  },
]
