-- Orçamento: observação por item, condição de pagamento (à vista/parcelado) e vencimento opcional nas parcelas — aditivo
ALTER TABLE "orcamento_itens" ADD COLUMN "observacao" VARCHAR(500);
ALTER TABLE "orcamentos" ADD COLUMN "condicao_pagamento" VARCHAR(10);
ALTER TABLE "orcamento_parcelas" ALTER COLUMN "vencimento" DROP NOT NULL;
