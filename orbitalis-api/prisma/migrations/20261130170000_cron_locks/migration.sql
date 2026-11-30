CREATE TABLE "cron_locks" (
    "nome" TEXT NOT NULL,
    "ate" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "cron_locks_pkey" PRIMARY KEY ("nome")
);
