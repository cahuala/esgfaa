-- AlterTable
ALTER TABLE "revista_submissoes" ADD COLUMN     "imagens" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "paginacao" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "revista_numeros" (
    "id" SERIAL NOT NULL,
    "numero" INTEGER NOT NULL,
    "titulo" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "capa_titulo" TEXT NOT NULL DEFAULT '',
    "capa_texto" TEXT NOT NULL DEFAULT '',
    "capa" TEXT,
    "editorial" JSONB NOT NULL DEFAULT '{}',
    "sumario" JSONB NOT NULL DEFAULT '{}',
    "estado" TEXT NOT NULL DEFAULT 'rascunho',
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revista_numeros_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revista_numero_itens" (
    "id" SERIAL NOT NULL,
    "numero_id" INTEGER NOT NULL,
    "submissao_id" INTEGER NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "revista_numero_itens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "revista_numeros_numero_key" ON "revista_numeros"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "revista_numero_itens_submissao_id_key" ON "revista_numero_itens"("submissao_id");

-- AddForeignKey
ALTER TABLE "revista_numero_itens" ADD CONSTRAINT "revista_numero_itens_numero_id_fkey" FOREIGN KEY ("numero_id") REFERENCES "revista_numeros"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revista_numero_itens" ADD CONSTRAINT "revista_numero_itens_submissao_id_fkey" FOREIGN KEY ("submissao_id") REFERENCES "revista_submissoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

