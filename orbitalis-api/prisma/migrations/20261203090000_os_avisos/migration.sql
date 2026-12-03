-- Avisos do técnico responsável sobre a O.S.: recusa (impossível realizar) e alerta (dado possivelmente incorreto) — aditivo
CREATE TABLE "ordem_servico_avisos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "ordem_servico_id" UUID NOT NULL,
  "empresa_id" UUID,
  "tipo" VARCHAR(10) NOT NULL,
  "categoria" VARCHAR(20),
  "mensagem" TEXT NOT NULL,
  "usuario_id" UUID,
  "usuario_nome" VARCHAR(150),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvido_em" TIMESTAMP(3),
  "resolvido_por_nome" VARCHAR(150),
  CONSTRAINT "ordem_servico_avisos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ordem_servico_avisos_ordem_servico_id_idx" ON "ordem_servico_avisos"("ordem_servico_id");
CREATE INDEX "ordem_servico_avisos_empresa_id_idx" ON "ordem_servico_avisos"("empresa_id");
ALTER TABLE "ordem_servico_avisos" ADD CONSTRAINT "ordem_servico_avisos_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
