-- Contas de cobrança bancária (boleto registrado e remessa CNAB 400) — aditivo
CREATE TABLE "contas_cobranca" (
  "id" UUID NOT NULL, "empresa_id" UUID, "banco" VARCHAR(3) NOT NULL,
  "agencia" VARCHAR(5) NOT NULL, "agencia_dv" VARCHAR(1), "conta" VARCHAR(10) NOT NULL, "conta_dv" VARCHAR(2),
  "carteira" VARCHAR(3) NOT NULL, "variacao_carteira" VARCHAR(3), "convenio" VARCHAR(20), "codigo_beneficiario" VARCHAR(10),
  "proximo_nosso_numero" INTEGER NOT NULL DEFAULT 1, "proxima_remessa" INTEGER NOT NULL DEFAULT 1,
  "validado_em" TIMESTAMP(3), "ativo" BOOLEAN NOT NULL DEFAULT true,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "contas_cobranca_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "contas_cobranca_empresa_id_banco_key" ON "contas_cobranca"("empresa_id", "banco");
ALTER TABLE "lancamentos_financeiros" ADD COLUMN "nosso_numero" VARCHAR(20), ADD COLUMN "conta_cobranca_id" UUID, ADD COLUMN "boleto_remessa_em" TIMESTAMP(3);
CREATE INDEX "lancamentos_financeiros_nosso_numero_idx" ON "lancamentos_financeiros"("nosso_numero");
