-- Contas fixas recorrentes (aditivo: tabela nova + coluna opcional)
ALTER TABLE "lancamentos_financeiros" ADD COLUMN "recorrencia_id" UUID;
CREATE INDEX "lancamentos_financeiros_recorrencia_id_idx" ON "lancamentos_financeiros"("recorrencia_id");

CREATE TABLE "recorrencias" (
  "id" UUID NOT NULL,
  "empresa_id" UUID,
  "tipo" VARCHAR(10) NOT NULL,
  "descricao" VARCHAR(255) NOT NULL,
  "valor" DECIMAL(14,2) NOT NULL,
  "frequencia" VARCHAR(10) NOT NULL,
  "inicio" DATE NOT NULL,
  "fim" DATE,
  "categoria_id" UUID,
  "conta_id" UUID,
  "centro_custo_id" UUID,
  "cliente_id" UUID,
  "fornecedor_id" UUID,
  "forma_pagamento" VARCHAR(20),
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "recorrencias_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recorrencias_valor_positivo" CHECK ("valor" > 0)
);
CREATE INDEX "recorrencias_empresa_id_idx" ON "recorrencias"("empresa_id");
