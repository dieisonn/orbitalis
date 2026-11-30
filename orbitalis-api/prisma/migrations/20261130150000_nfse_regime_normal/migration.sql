ALTER TABLE "configuracao_fiscal"
  ADD COLUMN "regime_especial" VARCHAR(1) NOT NULL DEFAULT '0',
  ADD COLUMN "iss_aliquota" DECIMAL(4,2),
  ADD COLUMN "pis_aliquota" DECIMAL(5,2) NOT NULL DEFAULT 0.65,
  ADD COLUMN "cofins_aliquota" DECIMAL(5,2) NOT NULL DEFAULT 3,
  ADD COLUMN "irrf_aliquota" DECIMAL(5,2) NOT NULL DEFAULT 1.5,
  ADD COLUMN "csll_aliquota" DECIMAL(5,2) NOT NULL DEFAULT 1,
  ADD COLUMN "inss_aliquota" DECIMAL(5,2) NOT NULL DEFAULT 11;

ALTER TABLE "notas_fiscais_servico" ADD COLUMN "tributos" JSONB;
