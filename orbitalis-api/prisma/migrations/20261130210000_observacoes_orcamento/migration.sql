-- Texto padrão de observações impresso em todo orçamento (diferenciais, avisos)
ALTER TABLE "configuracao_empresa" ADD COLUMN IF NOT EXISTS "observacoes_orcamento" TEXT;
