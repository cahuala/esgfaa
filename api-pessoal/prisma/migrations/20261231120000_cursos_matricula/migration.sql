-- CreateTable
CREATE TABLE "cursos_matricula" (
    "id" SERIAL NOT NULL,
    "ano_letivo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "sigla" TEXT NOT NULL DEFAULT '',
    "edicao" TEXT NOT NULL DEFAULT '',
    "vagas" INTEGER NOT NULL DEFAULT 0,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criado_por" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "cursos_matricula_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cursos_matricula_ano_letivo_nome_key" ON "cursos_matricula"("ano_letivo", "nome");

