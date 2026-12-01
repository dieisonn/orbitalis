-- Prioridade da O.S. (aditivo: coluna com padrão, O.S. antigas ficam 'normal')
ALTER TABLE "ordens_servico" ADD COLUMN "prioridade" VARCHAR(10) NOT NULL DEFAULT 'normal';
