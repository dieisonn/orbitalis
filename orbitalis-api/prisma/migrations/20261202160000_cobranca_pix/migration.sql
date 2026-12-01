-- Configuração de cobrança (PIX, instruções, multa e juros) — aditivo
CREATE TABLE "config_cobranca" (
  "id" UUID NOT NULL, "empresa_id" UUID, "pix_chave" VARCHAR(77), "pix_beneficiario" VARCHAR(25), "pix_cidade" VARCHAR(15), "instrucoes" TEXT,
  "multa_percentual" DECIMAL(5,2) NOT NULL DEFAULT 0, "juros_mensal_percentual" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "config_cobranca_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "config_cobranca_empresa_id_key" ON "config_cobranca"("empresa_id");
