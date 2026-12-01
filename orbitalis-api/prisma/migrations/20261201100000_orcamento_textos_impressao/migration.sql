-- Textos padrão (introdução/observações) copiados para cada orçamento novo e escolha do que sai no PDF
ALTER TABLE "configuracao_empresa" ADD COLUMN IF NOT EXISTS "orcamento_introducao" TEXT;
ALTER TABLE "configuracao_empresa" ADD COLUMN IF NOT EXISTS "orcamento_impressao" JSONB;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "introducao" TEXT;
