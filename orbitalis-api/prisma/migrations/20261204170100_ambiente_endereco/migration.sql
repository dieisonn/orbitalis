-- Ambiente vinculado a um endereço do cliente (null = endereço principal, como já valia para a O.S.) — aditivo
ALTER TABLE "ambientes" ADD COLUMN "endereco_id" VARCHAR(40);
