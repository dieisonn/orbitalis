ALTER TABLE "configuracao_fiscal" ADD COLUMN IF NOT EXISTS "nfe_ult_nsu" VARCHAR(15) NOT NULL DEFAULT '000000000000000';
ALTER TABLE "configuracao_fiscal" ADD COLUMN IF NOT EXISTS "nfe_bloqueado_ate" TIMESTAMP(3);
ALTER TABLE "configuracao_fiscal" ADD COLUMN IF NOT EXISTS "nfe_sincronizado_em" TIMESTAMP(3);
