-- Extensão de O.S.: continuação de uma O.S. não concluída, ligada à O.S. primária, com a avaliação da programação original — aditivo
ALTER TABLE "ordem_servico_avisos" ALTER COLUMN "tipo" TYPE VARCHAR(20);
ALTER TABLE "ordens_servico" ADD COLUMN "os_origem_id" UUID, ADD COLUMN "extensao_avaliacao" VARCHAR(20), ADD COLUMN "extensao_motivo" TEXT;
CREATE INDEX "ordens_servico_os_origem_id_idx" ON "ordens_servico"("os_origem_id");
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_os_origem_id_fkey" FOREIGN KEY ("os_origem_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
