-- reuniões convocadas pelo Comandante (com os chefes das repartições): a ordem de trabalhos, os convocados com a
-- resposta (presente, ausente, representado), os documentos para apreciação e a acta. Só tabelas novas.
CREATE TABLE "reunioes" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "data" TIMESTAMPTZ(3) NOT NULL,
    "duracao_min" INTEGER NOT NULL DEFAULT 60,
    "local" TEXT NOT NULL DEFAULT '',
    "ordem_trabalhos" TEXT NOT NULL DEFAULT '',
    "estado" TEXT NOT NULL DEFAULT 'marcada',
    "acta" TEXT NOT NULL DEFAULT '',
    "convocada_por_id" INTEGER NOT NULL,
    "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reunioes_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "reunioes_convocados" (
    "reuniao_id" INTEGER NOT NULL,
    "utilizador_id" INTEGER NOT NULL,
    "resposta" TEXT NOT NULL DEFAULT 'pendente',
    "observacao" TEXT NOT NULL DEFAULT '',
    "respondido_em" TIMESTAMPTZ(3),
    CONSTRAINT "reunioes_convocados_pkey" PRIMARY KEY ("reuniao_id","utilizador_id")
);
CREATE TABLE "reunioes_documentos" (
    "id" SERIAL NOT NULL,
    "reuniao_id" INTEGER NOT NULL,
    "ficheiro" TEXT NOT NULL,
    "nome_original" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "assunto" TEXT NOT NULL DEFAULT '',
    "apreciacao" TEXT NOT NULL DEFAULT '',
    "enviado_por_id" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reunioes_documentos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "reunioes_data_idx" ON "reunioes"("data");
CREATE INDEX "reunioes_convocados_utilizador_id_idx" ON "reunioes_convocados"("utilizador_id");
ALTER TABLE "reunioes" ADD CONSTRAINT "reunioes_convocada_por_id_fkey" FOREIGN KEY ("convocada_por_id") REFERENCES "utilizadores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reunioes_convocados" ADD CONSTRAINT "reunioes_convocados_reuniao_id_fkey" FOREIGN KEY ("reuniao_id") REFERENCES "reunioes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reunioes_convocados" ADD CONSTRAINT "reunioes_convocados_utilizador_id_fkey" FOREIGN KEY ("utilizador_id") REFERENCES "utilizadores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reunioes_documentos" ADD CONSTRAINT "reunioes_documentos_reuniao_id_fkey" FOREIGN KEY ("reuniao_id") REFERENCES "reunioes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reunioes_documentos" ADD CONSTRAINT "reunioes_documentos_enviado_por_id_fkey" FOREIGN KEY ("enviado_por_id") REFERENCES "utilizadores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
