-- Fase 1 (financeiro): somente colunas/tabelas novas e opcionais — nada existente muda.
ALTER TABLE "categorias_financeiras" ADD COLUMN "parent_id" UUID, ADD COLUMN "grupo_dre" VARCHAR(30);
ALTER TABLE "categorias_financeiras" ADD CONSTRAINT "categorias_financeiras_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categorias_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "lancamentos_financeiros" ADD COLUMN "forma_pagamento" VARCHAR(20), ADD COLUMN "centro_custo_id" UUID;

CREATE TABLE "centros_custo" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "empresa_id" UUID,
  "nome" VARCHAR(80) NOT NULL,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "centros_custo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "centros_custo_empresa_id_nome_key" ON "centros_custo"("empresa_id", "nome");
ALTER TABLE "lancamentos_financeiros" ADD CONSTRAINT "lancamentos_financeiros_centro_custo_id_fkey" FOREIGN KEY ("centro_custo_id") REFERENCES "centros_custo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "lancamentos_financeiros_centro_custo_id_idx" ON "lancamentos_financeiros"("centro_custo_id");

CREATE TABLE "transferencias_conta" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "empresa_id" UUID,
  "conta_origem_id" UUID NOT NULL,
  "conta_destino_id" UUID NOT NULL,
  "valor" DECIMAL(14,2) NOT NULL,
  "data" DATE NOT NULL,
  "descricao" VARCHAR(255),
  "criado_por_id" UUID,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "transferencias_conta_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "transferencias_conta_diferentes" CHECK ("conta_origem_id" <> "conta_destino_id" AND "valor" > 0)
);
CREATE INDEX "transferencias_conta_empresa_id_data_idx" ON "transferencias_conta"("empresa_id", "data");
ALTER TABLE "transferencias_conta" ADD CONSTRAINT "transferencias_conta_conta_origem_id_fkey" FOREIGN KEY ("conta_origem_id") REFERENCES "contas_financeiras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transferencias_conta" ADD CONSTRAINT "transferencias_conta_conta_destino_id_fkey" FOREIGN KEY ("conta_destino_id") REFERENCES "contas_financeiras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Grupo do DRE para as categorias padrão que as empresas já têm (as demais ficam sem grupo = receita/despesa operacional)
UPDATE "categorias_financeiras" SET "grupo_dre" = CASE
  WHEN "tipo" = 'receita' AND "nome" = 'Outras receitas' THEN 'outras_receitas'
  WHEN "tipo" = 'receita' THEN 'receita_bruta'
  WHEN "nome" = 'Impostos' THEN 'deducoes'
  WHEN "nome" IN ('Compra de materiais', 'Terceirizados') THEN 'custo'
  ELSE 'despesa_operacional' END
WHERE "grupo_dre" IS NULL AND "nome" IN ('Serviços','Peças e produtos','Contratos e manutenção preventiva','Outras receitas','Compra de materiais','Combustível','Salários e encargos','Impostos','Aluguel e contas fixas','Ferramentas e equipamentos','Terceirizados','Outras despesas');
