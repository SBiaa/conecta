-- CreateEnum
CREATE TYPE "TipoEnquete" AS ENUM ('ENQUETE', 'QUIZ');

-- CreateTable
CREATE TABLE "Enquete" (
    "id" SERIAL NOT NULL,
    "tipo" "TipoEnquete" NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT,
    "secreta" BOOLEAN NOT NULL DEFAULT false,
    "encerraEm" DATE,
    "encerradaEm" TIMESTAMP(3),
    "projetoId" INTEGER,
    "turmaId" INTEGER,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Enquete_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnquetePergunta" (
    "id" SERIAL NOT NULL,
    "enqueteId" INTEGER NOT NULL,
    "ordem" INTEGER NOT NULL,
    "texto" TEXT NOT NULL,
    "explicacao" TEXT,

    CONSTRAINT "EnquetePergunta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnqueteOpcao" (
    "id" SERIAL NOT NULL,
    "perguntaId" INTEGER NOT NULL,
    "ordem" INTEGER NOT NULL,
    "texto" TEXT NOT NULL,
    "correta" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EnqueteOpcao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnqueteParticipacao" (
    "id" SERIAL NOT NULL,
    "enqueteId" INTEGER NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnqueteParticipacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnqueteResposta" (
    "participacaoId" INTEGER NOT NULL,
    "perguntaId" INTEGER NOT NULL,
    "opcaoId" INTEGER NOT NULL,

    CONSTRAINT "EnqueteResposta_pkey" PRIMARY KEY ("participacaoId","perguntaId")
);

-- CreateIndex
CREATE INDEX "EnquetePergunta_enqueteId_idx" ON "EnquetePergunta"("enqueteId");

-- CreateIndex
CREATE INDEX "EnqueteOpcao_perguntaId_idx" ON "EnqueteOpcao"("perguntaId");

-- CreateIndex
CREATE INDEX "EnqueteParticipacao_usuarioId_idx" ON "EnqueteParticipacao"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "EnqueteParticipacao_enqueteId_usuarioId_key" ON "EnqueteParticipacao"("enqueteId", "usuarioId");

-- CreateIndex
CREATE INDEX "EnqueteResposta_opcaoId_idx" ON "EnqueteResposta"("opcaoId");

-- AddForeignKey
ALTER TABLE "Enquete" ADD CONSTRAINT "Enquete_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "Projeto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enquete" ADD CONSTRAINT "Enquete_turmaId_fkey" FOREIGN KEY ("turmaId") REFERENCES "Turma"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnquetePergunta" ADD CONSTRAINT "EnquetePergunta_enqueteId_fkey" FOREIGN KEY ("enqueteId") REFERENCES "Enquete"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnqueteOpcao" ADD CONSTRAINT "EnqueteOpcao_perguntaId_fkey" FOREIGN KEY ("perguntaId") REFERENCES "EnquetePergunta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnqueteParticipacao" ADD CONSTRAINT "EnqueteParticipacao_enqueteId_fkey" FOREIGN KEY ("enqueteId") REFERENCES "Enquete"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnqueteParticipacao" ADD CONSTRAINT "EnqueteParticipacao_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnqueteResposta" ADD CONSTRAINT "EnqueteResposta_participacaoId_fkey" FOREIGN KEY ("participacaoId") REFERENCES "EnqueteParticipacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnqueteResposta" ADD CONSTRAINT "EnqueteResposta_perguntaId_fkey" FOREIGN KEY ("perguntaId") REFERENCES "EnquetePergunta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnqueteResposta" ADD CONSTRAINT "EnqueteResposta_opcaoId_fkey" FOREIGN KEY ("opcaoId") REFERENCES "EnqueteOpcao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

