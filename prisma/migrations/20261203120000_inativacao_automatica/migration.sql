-- CreateTable
CREATE TABLE "InativacaoAutomatica" (
    "id" SERIAL NOT NULL,
    "matriculaId" INTEGER NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mensalidadesEmAtraso" INTEGER NOT NULL,
    "valorEmAtraso" DECIMAL(10,2) NOT NULL,
    "mesesEmAtraso" TEXT[],
    "pagamentosCanceladosIds" INTEGER[],
    "revisadaEm" TIMESTAMP(3),
    "revisadaPorId" TEXT,
    "resultado" TEXT,
    "cobrancasRestauradas" INTEGER,

    CONSTRAINT "InativacaoAutomatica_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InativacaoAutomatica_matriculaId_idx" ON "InativacaoAutomatica"("matriculaId");

-- AddForeignKey
ALTER TABLE "InativacaoAutomatica" ADD CONSTRAINT "InativacaoAutomatica_matriculaId_fkey" FOREIGN KEY ("matriculaId") REFERENCES "Matricula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
