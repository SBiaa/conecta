-- CreateTable
CREATE TABLE "DiaComAula" (
    "data" DATE NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaComAula_pkey" PRIMARY KEY ("data")
);
