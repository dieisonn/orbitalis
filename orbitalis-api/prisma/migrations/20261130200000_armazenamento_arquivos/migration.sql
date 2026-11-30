-- Arquivos passam a poder viver em bucket (S3/R2); o banco guarda só a chave. Linhas antigas continuam com os bytes.
ALTER TABLE "ordem_servico_fotos" ADD COLUMN "storage_key" VARCHAR(300);
ALTER TABLE "ordem_servico_fotos" ALTER COLUMN "dados" DROP NOT NULL;
ALTER TABLE "orcamento_anexos" ADD COLUMN "storage_key" VARCHAR(300);
ALTER TABLE "orcamento_anexos" ALTER COLUMN "conteudo" DROP NOT NULL;

-- Objetos que ficaram sem linha (exclusão direta ou em cascata) entram nesta fila e a rotina de limpeza os apaga do bucket
CREATE TABLE "arquivos_orfaos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "chave" VARCHAR(300) NOT NULL,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "arquivos_orfaos_pkey" PRIMARY KEY ("id")
);

CREATE FUNCTION registrar_arquivo_orfao() RETURNS trigger AS $$
BEGIN
  IF OLD.storage_key IS NOT NULL THEN
    INSERT INTO arquivos_orfaos (chave) VALUES (OLD.storage_key);
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fotos_orfas AFTER DELETE ON "ordem_servico_fotos" FOR EACH ROW EXECUTE FUNCTION registrar_arquivo_orfao();
CREATE TRIGGER trg_anexos_orfaos AFTER DELETE ON "orcamento_anexos" FOR EACH ROW EXECUTE FUNCTION registrar_arquivo_orfao();
