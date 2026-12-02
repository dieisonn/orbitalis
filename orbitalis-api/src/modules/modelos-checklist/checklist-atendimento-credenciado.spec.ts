import { ATENDIMENTO_CREDENCIADO_ITENS as ITENS } from './checklist-atendimento-credenciado';

describe('checklist padrão do Atendimento Credenciado', () => {
  it('ids únicos, descrição até 300 caracteres e tipos válidos', () => {
    expect(new Set(ITENS.map((i) => i.id)).size).toBe(ITENS.length);
    for (const i of ITENS) {
      expect(i.descricao.length).toBeLessThanOrEqual(300);
      expect(['texto', 'numero', 'escolha_unica', 'multipla_escolha']).toContain(i.tipo);
    }
  });
  it('itens de escolha têm opções; numéricos têm unidade', () => {
    for (const i of ITENS as { tipo: string; opcoes?: string[]; unidade?: string }[]) {
      if (i.tipo.startsWith('escolha') || i.tipo.startsWith('multipla')) expect((i.opcoes ?? []).length).toBeGreaterThanOrEqual(2);
      if (i.tipo === 'numero') expect(i.unidade).toBeTruthy();
    }
  });
  it('não traz itens exclusivos de instalação', () => {
    const txt = ITENS.map((i) => i.descricao.toLowerCase()).join(' | ');
    for (const t of ['borneira', 'bitola', 'lupin', 'pistão', 'metros de tubulação']) expect(txt).not.toContain(t);
  });
});
