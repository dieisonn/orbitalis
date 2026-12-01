-- Filiais e locações (aditivo)
ALTER TABLE "lancamentos_financeiros" ADD COLUMN "filial_id" UUID;
ALTER TABLE "lancamentos_financeiros" ADD COLUMN "locacao_id" UUID;
CREATE INDEX "lancamentos_financeiros_filial_id_idx" ON "lancamentos_financeiros"("filial_id");

CREATE TABLE "filiais" (
  "id" UUID NOT NULL, "empresa_id" UUID, "nome" VARCHAR(120) NOT NULL, "cnpj" VARCHAR(14), "cidade" VARCHAR(80), "uf" VARCHAR(2),
  "ativo" BOOLEAN NOT NULL DEFAULT true, "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "filiais_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "filiais_empresa_id_idx" ON "filiais"("empresa_id");

CREATE TABLE "locacoes" (
  "id" UUID NOT NULL, "empresa_id" UUID, "numero" SERIAL NOT NULL, "cliente_id" UUID NOT NULL, "descricao" VARCHAR(255) NOT NULL,
  "status" VARCHAR(10) NOT NULL DEFAULT 'ativa', "data_inicio" DATE NOT NULL, "data_prevista_fim" DATE, "data_devolucao" DATE,
  "valor" DECIMAL(14,2) NOT NULL, "observacoes" TEXT, "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "locacoes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "locacoes_cliente_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "locacoes_valor_positivo" CHECK ("valor" >= 0)
);
CREATE UNIQUE INDEX "locacoes_empresa_id_numero_key" ON "locacoes"("empresa_id", "numero");
CREATE INDEX "locacoes_empresa_id_status_idx" ON "locacoes"("empresa_id", "status");
