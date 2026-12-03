-- AlterTable
ALTER TABLE "Viagem" ADD COLUMN "driveFolderId" TEXT;

-- AlterTable
ALTER TABLE "ViagemMidia" ADD COLUMN "driveId" TEXT;

-- CreateTable
CREATE TABLE "IntegracaoGoogle" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "email" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "conectadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "conectadoPorId" TEXT NOT NULL,

    CONSTRAINT "IntegracaoGoogle_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "IntegracaoGoogle" ADD CONSTRAINT "IntegracaoGoogle_conectadoPorId_fkey" FOREIGN KEY ("conectadoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
