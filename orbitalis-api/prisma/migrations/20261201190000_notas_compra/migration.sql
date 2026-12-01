CREATE TABLE IF NOT EXISTS "notas_compra" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "empresa_id" UUID,
  "chave" VARCHAR(44) NOT NULL,
  "numero" VARCHAR(12),
  "serie" VARCHAR(5),
  "emitente_cnpj" VARCHAR(14),
  "emitente_nome" VARCHAR(255),
  "data_emissao" TIMESTAMP(3),
  "valor_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "origem" VARCHAR(10) NOT NULL DEFAULT 'xml',
  "situacao" VARCHAR(15) NOT NULL DEFAULT 'pendente',
  "manifestacao" VARCHAR(15),
  "xml" TEXT,
  "fornecedor_id" UUID,
  "compra_gerada_em" TIMESTAMP(3),
  "nsu" VARCHAR(15),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notas_compra_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "notas_compra_empresa_id_chave_key" ON "notas_compra"("empresa_id", "chave");
CREATE INDEX IF NOT EXISTS "notas_compra_empresa_id_data_emissao_idx" ON "notas_compra"("empresa_id", "data_emissao");

CREATE TABLE IF NOT EXISTS "vinculos_produto_fornecedor" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "empresa_id" UUID,
  "cnpj" VARCHAR(14) NOT NULL,
  "codigo" VARCHAR(60) NOT NULL,
  "produto_id" UUID NOT NULL,
  "fator" DECIMAL(12,4) NOT NULL DEFAULT 1,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vinculos_produto_fornecedor_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "vinculos_produto_fornecedor_empresa_id_cnpj_codigo_key" ON "vinculos_produto_fornecedor"("empresa_id", "cnpj", "codigo");
DO $$ BEGIN
  ALTER TABLE "vinculos_produto_fornecedor" ADD CONSTRAINT "vinculos_produto_fornecedor_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "movimentos_estoque" ADD COLUMN IF NOT EXISTS "nota_compra_id" UUID;
ALTER TABLE "lancamentos_financeiros" ADD COLUMN IF NOT EXISTS "nota_compra_id" UUID;
