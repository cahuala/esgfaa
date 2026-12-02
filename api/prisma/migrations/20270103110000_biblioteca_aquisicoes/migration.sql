-- AlterTable
ALTER TABLE "biblioteca_obras" ADD COLUMN     "aquisicao" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "doacao_id" INTEGER;

-- CreateTable
CREATE TABLE "biblioteca_doacoes" (
    "id" SERIAL NOT NULL,
    "doador" TEXT NOT NULL,
    "tipo_doador" TEXT NOT NULL DEFAULT 'instituicao',
    "contacto" TEXT NOT NULL DEFAULT '',
    "data" DATE NOT NULL,
    "documento" TEXT NOT NULL DEFAULT '',
    "observacoes" TEXT NOT NULL DEFAULT '',
    "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criada_por" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "biblioteca_doacoes_pkey" PRIMARY KEY ("id")
);

