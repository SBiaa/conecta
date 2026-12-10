-- AlterTable
ALTER TABLE "Pagamento" ADD COLUMN     "lembreteEnviadoEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Turma" ADD COLUMN     "local" TEXT;

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "alergias" TEXT,
ADD COLUMN     "contatoEmergenciaNome" TEXT,
ADD COLUMN     "contatoEmergenciaParentesco" TEXT,
ADD COLUMN     "contatoEmergenciaTelefone" TEXT,
ADD COLUMN     "observacoesSaude" TEXT;

-- CreateTable
CREATE TABLE "AvisoAula" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "texto" TEXT,
    "dataInicio" DATE NOT NULL,
    "dataFim" DATE NOT NULL,
    "projetoId" INTEGER,
    "turmaId" INTEGER,
    "autorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AvisoAula_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evento" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT,
    "local" TEXT,
    "inicio" TIMESTAMP(3) NOT NULL,
    "vagas" INTEGER,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoInscricao" (
    "id" SERIAL NOT NULL,
    "eventoId" INTEGER NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoInscricao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicacaoAutomatica" (
    "chave" TEXT NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicacaoAutomatica_pkey" PRIMARY KEY ("chave")
);

-- CreateIndex
CREATE INDEX "AvisoAula_dataFim_idx" ON "AvisoAula"("dataFim");

-- CreateIndex
CREATE INDEX "Evento_inicio_idx" ON "Evento"("inicio");

-- CreateIndex
CREATE INDEX "EventoInscricao_usuarioId_idx" ON "EventoInscricao"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "EventoInscricao_eventoId_usuarioId_key" ON "EventoInscricao"("eventoId", "usuarioId");

-- AddForeignKey
ALTER TABLE "AvisoAula" ADD CONSTRAINT "AvisoAula_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "Projeto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvisoAula" ADD CONSTRAINT "AvisoAula_turmaId_fkey" FOREIGN KEY ("turmaId") REFERENCES "Turma"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvisoAula" ADD CONSTRAINT "AvisoAula_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoInscricao" ADD CONSTRAINT "EventoInscricao_eventoId_fkey" FOREIGN KEY ("eventoId") REFERENCES "Evento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoInscricao" ADD CONSTRAINT "EventoInscricao_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

