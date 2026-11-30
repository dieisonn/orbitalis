ALTER TABLE "empresas"
  ADD COLUMN "assinatura_status" VARCHAR(20) NOT NULL DEFAULT 'isenta',
  ADD COLUMN "acesso_ate" TIMESTAMP(3),
  ADD COLUMN "gateway_cliente_id" VARCHAR(80),
  ADD COLUMN "gateway_assinatura_id" VARCHAR(80);

CREATE TABLE "pagamentos" (
  "id" UUID NOT NULL,
  "empresa_id" UUID NOT NULL,
  "gateway_id" VARCHAR(80) NOT NULL,
  "valor" DECIMAL(12,2) NOT NULL,
  "vencimento" DATE NOT NULL,
  "status" VARCHAR(20) NOT NULL,
  "pago_em" TIMESTAMP(3),
  "url_fatura" VARCHAR(500),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pagamentos_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pagamentos_gateway_id_key" ON "pagamentos"("gateway_id");
CREATE INDEX "pagamentos_empresa_id_vencimento_idx" ON "pagamentos"("empresa_id", "vencimento");

CREATE TABLE "webhook_eventos" (
  "id" VARCHAR(120) NOT NULL,
  "tipo" VARCHAR(60) NOT NULL,
  "recebido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_eventos_pkey" PRIMARY KEY ("id")
);
