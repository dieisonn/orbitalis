-- Fase 2 (vendas/compras): somente tabelas e colunas novas.
ALTER TABLE "orcamento_itens" ADD COLUMN "estoque_devolvido" DECIMAL(14,3) NOT NULL DEFAULT 0;

CREATE TABLE "transportadoras" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "empresa_id" UUID, "nome" VARCHAR(255) NOT NULL, "cpf_cnpj" VARCHAR(18),
  "inscricao_estadual" VARCHAR(30), "telefone" VARCHAR(30), "email" VARCHAR(255), "placa" VARCHAR(10), "uf_placa" VARCHAR(2),
  "observacoes" TEXT, "ativo" BOOLEAN NOT NULL DEFAULT true, "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "transportadoras_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "transportadoras_empresa_id_idx" ON "transportadoras"("empresa_id");

CREATE TABLE "devolucoes_venda" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "empresa_id" UUID, "numero" SERIAL NOT NULL, "venda_id" UUID NOT NULL, "data" DATE NOT NULL,
  "motivo" VARCHAR(255), "total" DECIMAL(14,2) NOT NULL, "acao_financeira" VARCHAR(20) NOT NULL DEFAULT 'nenhuma', "lancamento_id" UUID,
  "criado_por_id" UUID, "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "devolucoes_venda_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "devolucoes_venda_empresa_id_numero_key" ON "devolucoes_venda"("empresa_id", "numero");
CREATE INDEX "devolucoes_venda_venda_id_idx" ON "devolucoes_venda"("venda_id");
ALTER TABLE "devolucoes_venda" ADD CONSTRAINT "devolucoes_venda_venda_id_fkey" FOREIGN KEY ("venda_id") REFERENCES "vendas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "devolucao_itens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "devolucao_id" UUID NOT NULL, "orcamento_item_id" UUID, "produto_id" UUID,
  "descricao" VARCHAR(255) NOT NULL, "unidade" VARCHAR(20) NOT NULL DEFAULT 'un', "quantidade" DECIMAL(10,3) NOT NULL,
  "valor_unitario" DECIMAL(12,2) NOT NULL, "volta_estoque" BOOLEAN NOT NULL DEFAULT false, CONSTRAINT "devolucao_itens_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "devolucao_itens_devolucao_id_idx" ON "devolucao_itens"("devolucao_id");
CREATE INDEX "devolucao_itens_orcamento_item_id_idx" ON "devolucao_itens"("orcamento_item_id");
ALTER TABLE "devolucao_itens" ADD CONSTRAINT "devolucao_itens_devolucao_id_fkey" FOREIGN KEY ("devolucao_id") REFERENCES "devolucoes_venda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "pedidos_compra" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "empresa_id" UUID, "numero" SERIAL NOT NULL, "fornecedor_id" UUID,
  "status" VARCHAR(12) NOT NULL DEFAULT 'cotacao', "previsao_entrega" DATE, "frete" DECIMAL(12,2) NOT NULL DEFAULT 0, "observacoes" TEXT,
  "recebido_em" TIMESTAMP(3), "criado_por_id" UUID, "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "pedidos_compra_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pedidos_compra_empresa_id_numero_key" ON "pedidos_compra"("empresa_id", "numero");
CREATE INDEX "pedidos_compra_empresa_id_status_idx" ON "pedidos_compra"("empresa_id", "status");
ALTER TABLE "pedidos_compra" ADD CONSTRAINT "pedidos_compra_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "pedido_compra_itens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "pedido_id" UUID NOT NULL, "produto_id" UUID, "descricao" VARCHAR(255) NOT NULL,
  "unidade" VARCHAR(20) NOT NULL DEFAULT 'un', "quantidade" DECIMAL(14,3) NOT NULL, "custo_unitario" DECIMAL(12,2) NOT NULL,
  "quantidade_recebida" DECIMAL(14,3) NOT NULL DEFAULT 0, "ordem" INTEGER NOT NULL DEFAULT 0, CONSTRAINT "pedido_compra_itens_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pedido_compra_itens_pedido_id_idx" ON "pedido_compra_itens"("pedido_id");
ALTER TABLE "pedido_compra_itens" ADD CONSTRAINT "pedido_compra_itens_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos_compra"("id") ON DELETE CASCADE ON UPDATE CASCADE;
