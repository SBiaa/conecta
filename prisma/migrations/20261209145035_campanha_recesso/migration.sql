-- CreateTable
CREATE TABLE "ConfiguracaoCampanha" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "chavePix" TEXT,
    "pixCopiaCola" TEXT,
    "desafioInicio" DATE NOT NULL,
    "desafioFim" DATE NOT NULL,
    "desafioMinimoCheckins" INTEGER NOT NULL DEFAULT 18,
    "desafioAbertoATodos" BOOLEAN NOT NULL DEFAULT true,
    "desafioPermiteRetroativo" BOOLEAN NOT NULL DEFAULT true,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfiguracaoCampanha_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesafioCheckIn" (
    "id" SERIAL NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "registradoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesafioCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DesafioCheckIn_usuarioId_idx" ON "DesafioCheckIn"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "DesafioCheckIn_usuarioId_data_key" ON "DesafioCheckIn"("usuarioId", "data");

-- AddForeignKey
ALTER TABLE "DesafioCheckIn" ADD CONSTRAINT "DesafioCheckIn_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesafioCheckIn" ADD CONSTRAINT "DesafioCheckIn_registradoPorId_fkey" FOREIGN KEY ("registradoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed da configuração única da campanha (id = 1), com as datas do recesso
-- combinadas. A coordenação pode ajustar tudo depois pela tela de admin.
INSERT INTO "ConfiguracaoCampanha" ("id", "desafioInicio", "desafioFim", "atualizadoEm")
VALUES (1, '2026-12-18', '2027-01-07', CURRENT_TIMESTAMP);
