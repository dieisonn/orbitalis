-- Vínculo item da nota -> produto passa a lembrar a descrição e o NCM, para reconhecer o mesmo item vindo de outro fornecedor/código — aditivo
ALTER TABLE "vinculos_produto_fornecedor" ADD COLUMN "descricao" VARCHAR(255), ADD COLUMN "ncm" VARCHAR(10);
