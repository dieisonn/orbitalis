ALTER TABLE "configuracao_fiscal"
  ADD COLUMN IF NOT EXISTS "inscricao_estadual" VARCHAR(14),
  ADD COLUMN IF NOT EXISTS "end_logradouro" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "end_numero" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "end_complemento" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "end_bairro" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "end_cep" VARCHAR(8),
  ADD COLUMN IF NOT EXISTS "end_fone" VARCHAR(14),
  ADD COLUMN IF NOT EXISTS "serie_nfe" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "serie_nfce" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "csc_id" VARCHAR(6),
  ADD COLUMN IF NOT EXISTS "csc_token" TEXT,
  ADD COLUMN IF NOT EXISTS "cfop_padrao" VARCHAR(4) NOT NULL DEFAULT '5102',
  ADD COLUMN IF NOT EXISTS "trib_icms_padrao" VARCHAR(3) NOT NULL DEFAULT '102',
  ADD COLUMN IF NOT EXISTS "icms_aliquota_padrao" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "cst_pis_padrao" VARCHAR(2) NOT NULL DEFAULT '49',
  ADD COLUMN IF NOT EXISTS "cst_cofins_padrao" VARCHAR(2) NOT NULL DEFAULT '49';

ALTER TABLE "produtos"
  ADD COLUMN IF NOT EXISTS "cfop" VARCHAR(4),
  ADD COLUMN IF NOT EXISTS "trib_icms" VARCHAR(3),
  ADD COLUMN IF NOT EXISTS "icms_aliquota" DECIMAL(5,2);

CREATE TABLE IF NOT EXISTS "notas_fiscais_produto" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "empresa_id" UUID,
  "numero" SERIAL NOT NULL,
  "modelo" VARCHAR(2) NOT NULL,
  "status" VARCHAR(12) NOT NULL DEFAULT 'pendente',
  "ambiente" VARCHAR(10) NOT NULL,
  "serie" INTEGER NOT NULL,
  "n_nf" INTEGER NOT NULL,
  "chave" VARCHAR(44) NOT NULL DEFAULT '',
  "protocolo" VARCHAR(20),
  "c_stat" VARCHAR(5),
  "motivo" VARCHAR(500),
  "cliente_id" UUID,
  "venda_id" UUID,
  "valor_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "emitida_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dados" JSONB NOT NULL,
  "qr_code" TEXT,
  "xml_assinado" TEXT,
  "xml_autorizado" TEXT,
  "cancelada_em" TIMESTAMP(3),
  "protocolo_cancelamento" VARCHAR(20),
  "criado_por_id" UUID,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notas_fiscais_produto_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "notas_fiscais_produto_empresa_id_numero_key" ON "notas_fiscais_produto"("empresa_id", "numero");
CREATE UNIQUE INDEX IF NOT EXISTS "notas_fiscais_produto_empresa_id_ambiente_modelo_serie_n_nf_key" ON "notas_fiscais_produto"("empresa_id", "ambiente", "modelo", "serie", "n_nf");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_empresa_id_criado_em_idx" ON "notas_fiscais_produto"("empresa_id", "criado_em");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_venda_id_idx" ON "notas_fiscais_produto"("venda_id");
