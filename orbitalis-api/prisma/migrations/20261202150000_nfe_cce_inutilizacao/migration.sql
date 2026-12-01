-- Carta de correção e inutilização de numeração da NF-e (aditivo)
ALTER TABLE "notas_fiscais_produto" ADD COLUMN "cartas_correcao" JSONB;

CREATE TABLE "inutilizacoes_nfe" (
  "id" UUID NOT NULL, "empresa_id" UUID, "modelo" VARCHAR(2) NOT NULL, "ambiente" VARCHAR(10) NOT NULL, "serie" INTEGER NOT NULL,
  "inicio" INTEGER NOT NULL, "fim" INTEGER NOT NULL, "justificativa" VARCHAR(255) NOT NULL, "protocolo" VARCHAR(20),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inutilizacoes_nfe_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "inutilizacoes_nfe_empresa_id_criado_em_idx" ON "inutilizacoes_nfe"("empresa_id", "criado_em");
