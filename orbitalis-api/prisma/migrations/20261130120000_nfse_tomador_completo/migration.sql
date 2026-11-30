ALTER TABLE "notas_fiscais_servico"
  ADD COLUMN "tomador_im" VARCHAR(20),
  ADD COLUMN "tomador_cep" VARCHAR(8),
  ADD COLUMN "tomador_logradouro" VARCHAR(255),
  ADD COLUMN "tomador_numero" VARCHAR(60),
  ADD COLUMN "tomador_complemento" VARCHAR(156),
  ADD COLUMN "tomador_bairro" VARCHAR(60),
  ADD COLUMN "tomador_cidade" VARCHAR(60),
  ADD COLUMN "tomador_uf" VARCHAR(2),
  ADD COLUMN "tomador_cod_municipio" VARCHAR(7),
  ADD COLUMN "local_prestacao_ibge" VARCHAR(7),
  ADD COLUMN "desconto" DECIMAL(12,2) NOT NULL DEFAULT 0;
