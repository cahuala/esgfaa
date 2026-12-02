-- CreateTable
CREATE TABLE "revista_seccoes" (
    "id" SERIAL NOT NULL,
    "nome" JSONB NOT NULL,
    "cor" TEXT NOT NULL DEFAULT '#a5121b',
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "tipos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revista_seccoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revista_submissoes" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'artigo',
    "titulo" TEXT NOT NULL,
    "resumo" TEXT NOT NULL DEFAULT '',
    "palavras" TEXT NOT NULL DEFAULT '',
    "lingua" TEXT NOT NULL DEFAULT 'pt',
    "seccao_id" INTEGER,
    "autores" JSONB NOT NULL DEFAULT '[]',
    "instituicao" TEXT NOT NULL DEFAULT '',
    "contacto_nome" TEXT NOT NULL,
    "contacto_email" TEXT NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'sistema',
    "estado" TEXT NOT NULL DEFAULT 'recebida',
    "ronda" INTEGER NOT NULL DEFAULT 1,
    "notas" TEXT NOT NULL DEFAULT '',
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revista_submissoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revista_ficheiros" (
    "id" SERIAL NOT NULL,
    "submissao_id" INTEGER NOT NULL,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "nome" TEXT NOT NULL,
    "caminho" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL DEFAULT 0,
    "enviado_por" TEXT NOT NULL DEFAULT 'autor',
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revista_ficheiros_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revista_avaliacoes" (
    "id" SERIAL NOT NULL,
    "submissao_id" INTEGER NOT NULL,
    "avaliador_id" INTEGER NOT NULL,
    "avaliador" TEXT NOT NULL DEFAULT '',
    "estado" TEXT NOT NULL DEFAULT 'pedida',
    "parecer" TEXT,
    "para_autor" TEXT NOT NULL DEFAULT '',
    "para_editor" TEXT NOT NULL DEFAULT '',
    "ronda" INTEGER NOT NULL DEFAULT 1,
    "prazo" DATE,
    "pedida_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "entregue_em" TIMESTAMPTZ(3),

    CONSTRAINT "revista_avaliacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revista_decisoes" (
    "id" SERIAL NOT NULL,
    "submissao_id" INTEGER NOT NULL,
    "utilizador_id" INTEGER NOT NULL,
    "nome" TEXT NOT NULL DEFAULT '',
    "decisao" TEXT NOT NULL,
    "motivo" TEXT NOT NULL DEFAULT '',
    "ronda" INTEGER NOT NULL DEFAULT 1,
    "em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revista_decisoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "revista_submissoes_codigo_key" ON "revista_submissoes"("codigo");

-- CreateIndex
CREATE INDEX "revista_submissoes_estado_idx" ON "revista_submissoes"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "revista_avaliacoes_submissao_id_avaliador_id_ronda_key" ON "revista_avaliacoes"("submissao_id", "avaliador_id", "ronda");

-- CreateIndex
CREATE UNIQUE INDEX "revista_decisoes_submissao_id_utilizador_id_ronda_key" ON "revista_decisoes"("submissao_id", "utilizador_id", "ronda");

-- AddForeignKey
ALTER TABLE "revista_submissoes" ADD CONSTRAINT "revista_submissoes_seccao_id_fkey" FOREIGN KEY ("seccao_id") REFERENCES "revista_seccoes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revista_ficheiros" ADD CONSTRAINT "revista_ficheiros_submissao_id_fkey" FOREIGN KEY ("submissao_id") REFERENCES "revista_submissoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revista_avaliacoes" ADD CONSTRAINT "revista_avaliacoes_submissao_id_fkey" FOREIGN KEY ("submissao_id") REFERENCES "revista_submissoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revista_decisoes" ADD CONSTRAINT "revista_decisoes_submissao_id_fkey" FOREIGN KEY ("submissao_id") REFERENCES "revista_submissoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

