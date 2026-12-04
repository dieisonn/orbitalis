-- Pendências de envio: cobrança enviada ao cliente e dispensa de faturamento da O.S. — aditivo
ALTER TABLE "lancamentos_financeiros" ADD COLUMN "cobranca_enviada_em" TIMESTAMP(3);
ALTER TABLE "ordens_servico" ADD COLUMN "faturamento_dispensado_em" TIMESTAMP(3), ADD COLUMN "faturamento_dispensado_motivo" VARCHAR(200);
