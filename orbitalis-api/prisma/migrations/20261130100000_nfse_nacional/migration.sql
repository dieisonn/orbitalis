-- NFS-e Padrão Nacional: configuração fiscal por empresa e notas emitidas
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "cod_trib_nac" VARCHAR(6);

CREATE TABLE IF NOT EXISTS "configuracao_fiscal" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "empresa_id" UUID,
  "cnpj" VARCHAR(14),
  "inscricao_municipal" VARCHAR(20),
  "codigo_ibge" VARCHAR(7),
  "opcao_simples" VARCHAR(1) NOT NULL DEFAULT '3',
  "apuracao_simples" VARCHAR(1) NOT NULL DEFAULT '1',
  "aliquota_simples" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "serie" INTEGER NOT NULL DEFAULT 1,
  "ambiente" VARCHAR(10) NOT NULL DEFAULT 'restrita',
  "cod_trib_nac_padrao" VARCHAR(6),
  "nbs_padrao" VARCHAR(9),
  "certificado" BYTEA,
  "certificado_senha" TEXT,
  "cert_validade" TIMESTAMP(3),
  "cert_titular" VARCHAR(255),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "configuracao_fiscal_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "configuracao_fiscal_empresa_id_key" ON "configuracao_fiscal" ("empresa_id");

CREATE TABLE IF NOT EXISTS "notas_fiscais_servico" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "empresa_id" UUID,
  "numero" SERIAL NOT NULL,
  "status" VARCHAR(12) NOT NULL DEFAULT 'pendente',
  "ambiente" VARCHAR(10) NOT NULL,
  "serie" INTEGER NOT NULL,
  "n_dps" INTEGER NOT NULL,
  "dps_id" VARCHAR(45) NOT NULL DEFAULT '',
  "cliente_id" UUID,
  "orcamento_id" UUID,
  "ordem_servico_id" UUID,
  "tomador_doc" VARCHAR(14) NOT NULL,
  "tomador_nome" VARCHAR(300) NOT NULL,
  "tomador_email" VARCHAR(80),
  "tomador_telefone" VARCHAR(20),
  "cod_trib_nac" VARCHAR(6) NOT NULL,
  "nbs" VARCHAR(9),
  "descricao" TEXT NOT NULL,
  "valor" DECIMAL(12,2) NOT NULL,
  "competencia" DATE NOT NULL,
  "chave_acesso" VARCHAR(50),
  "numero_nfse" VARCHAR(20),
  "emitida_em" TIMESTAMP(3),
  "xml_nfse" TEXT,
  "erros" JSONB,
  "cancelada_em" TIMESTAMP(3),
  "cancelamento_motivo" VARCHAR(255),
  "erros_cancelamento" JSONB,
  "criado_por_id" UUID,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notas_fiscais_servico_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "notas_fiscais_servico_empresa_id_ambiente_serie_n_dps_key" ON "notas_fiscais_servico" ("empresa_id", "ambiente", "serie", "n_dps");
CREATE UNIQUE INDEX IF NOT EXISTS "notas_fiscais_servico_empresa_id_numero_key" ON "notas_fiscais_servico" ("empresa_id", "numero");
CREATE INDEX IF NOT EXISTS "notas_fiscais_servico_empresa_id_criado_em_idx" ON "notas_fiscais_servico" ("empresa_id", "criado_em");
CREATE INDEX IF NOT EXISTS "notas_fiscais_servico_orcamento_id_idx" ON "notas_fiscais_servico" ("orcamento_id");
