CREATE TABLE IF NOT EXISTS "vendas" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "numero" SERIAL NOT NULL,
  "status" VARCHAR(10) NOT NULL DEFAULT 'ativa',
  "cliente_id" UUID NOT NULL,
  "orcamento_id" UUID,
  "titulo" VARCHAR(255) NOT NULL,
  "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "empresa_id" UUID,
  CONSTRAINT "vendas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "vendas_orcamento_id_key" ON "vendas"("orcamento_id");
CREATE UNIQUE INDEX IF NOT EXISTS "vendas_empresa_id_numero_key" ON "vendas"("empresa_id", "numero");
CREATE INDEX IF NOT EXISTS "vendas_empresa_id_idx" ON "vendas"("empresa_id");
DO $$ BEGIN
  ALTER TABLE "vendas" ADD CONSTRAINT "vendas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendas" ADD CONSTRAINT "vendas_orcamento_id_fkey" FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Orçamentos já aprovados viram vendas (numeradas por empresa, na ordem da aprovação)
INSERT INTO "vendas" ("numero", "status", "cliente_id", "orcamento_id", "titulo", "total", "criado_em", "empresa_id")
SELECT row_number() OVER (PARTITION BY o.empresa_id ORDER BY o.aprovado_em NULLS LAST, o.criado_em),
       'ativa', o.cliente_id, o.id, o.titulo,
       GREATEST(0, COALESCE((SELECT SUM(i.quantidade * i.preco_unitario) FROM orcamento_itens i WHERE i.orcamento_id = o.id), 0)
         - CASE WHEN o.desconto_tipo = 'percentual' THEN COALESCE((SELECT SUM(i.quantidade * i.preco_unitario) FROM orcamento_itens i WHERE i.orcamento_id = o.id), 0) * LEAST(o.desconto, 100) / 100 ELSE o.desconto END
         + o.frete),
       COALESCE(o.aprovado_em, o.criado_em), o.empresa_id
FROM "orcamentos" o
WHERE o.status = 'aprovado' AND NOT EXISTS (SELECT 1 FROM "vendas" v WHERE v.orcamento_id = o.id);

INSERT INTO "contadores_empresa" ("empresa_id", "nome", "valor")
SELECT empresa_id, 'venda', MAX(numero) FROM "vendas" WHERE empresa_id IS NOT NULL GROUP BY empresa_id
ON CONFLICT ("empresa_id", "nome") DO UPDATE SET "valor" = GREATEST("contadores_empresa"."valor", EXCLUDED."valor");
