ALTER TABLE "usuarios"
  ADD COLUMN "totp_segredo" TEXT,
  ADD COLUMN "totp_ativo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "totp_ultimo_passo" BIGINT,
  ADD COLUMN "totp_tentativas" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "totp_bloqueado_ate" TIMESTAMP(3),
  ADD COLUMN "totp_recuperacao" TEXT[] DEFAULT ARRAY[]::TEXT[];
