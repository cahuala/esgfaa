-- Biblioteca ampla: leitores sem conta no portal (pessoal da Escola, externos, visitantes), salas de leitura com as
-- entradas e as consultas na sala, sugestões de compra e inventário. Só acrescenta: nada se apaga.

ALTER TABLE "biblioteca_emprestimos" ALTER COLUMN "conta_id" DROP NOT NULL;
ALTER TABLE "biblioteca_emprestimos" ADD COLUMN IF NOT EXISTS "leitor_id" INTEGER;
ALTER TABLE "biblioteca_exemplares" ADD COLUMN IF NOT EXISTS "verificado_em" TIMESTAMPTZ(3);

CREATE TABLE IF NOT EXISTS "biblioteca_leitores" (
  "id" SERIAL PRIMARY KEY,
  "numero" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "documento" TEXT NOT NULL DEFAULT '',
  "nip" TEXT NOT NULL DEFAULT '',
  "instituicao" TEXT NOT NULL DEFAULT '',
  "contacto" TEXT NOT NULL DEFAULT '',
  "email" TEXT NOT NULL DEFAULT '',
  "valido_ate" TIMESTAMPTZ(3),
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "observacoes" TEXT NOT NULL DEFAULT '',
  "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "biblioteca_leitores_numero_key" ON "biblioteca_leitores"("numero");
CREATE INDEX IF NOT EXISTS "biblioteca_leitores_nome_idx" ON "biblioteca_leitores"("nome");

CREATE TABLE IF NOT EXISTS "biblioteca_salas" (
  "id" SERIAL PRIMARY KEY,
  "nome" TEXT NOT NULL,
  "lugares" INTEGER NOT NULL DEFAULT 20,
  "descricao" TEXT NOT NULL DEFAULT '',
  "ativa" BOOLEAN NOT NULL DEFAULT true,
  "ordem" INTEGER NOT NULL DEFAULT 0,
  "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "biblioteca_visitas" (
  "id" SERIAL PRIMARY KEY,
  "sala_id" INTEGER NOT NULL REFERENCES "biblioteca_salas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "conta_id" INTEGER,
  "leitor_id" INTEGER REFERENCES "biblioteca_leitores"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "nome" TEXT NOT NULL,
  "documento" TEXT NOT NULL DEFAULT '',
  "tipo" TEXT NOT NULL,
  "motivo" TEXT NOT NULL DEFAULT '',
  "lugar" TEXT NOT NULL DEFAULT '',
  "entrada" TIMESTAMPTZ(3) NOT NULL,
  "saida" TIMESTAMPTZ(3),
  "registado_por" TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS "biblioteca_visitas_saida_idx" ON "biblioteca_visitas"("saida");
CREATE INDEX IF NOT EXISTS "biblioteca_visitas_entrada_idx" ON "biblioteca_visitas"("entrada");

CREATE TABLE IF NOT EXISTS "biblioteca_consultas" (
  "id" SERIAL PRIMARY KEY,
  "exemplar_id" INTEGER NOT NULL REFERENCES "biblioteca_exemplares"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "visita_id" INTEGER NOT NULL REFERENCES "biblioteca_visitas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "inicio" TIMESTAMPTZ(3) NOT NULL,
  "fim" TIMESTAMPTZ(3),
  "exemplar_ativo" INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS "biblioteca_consultas_exemplar_ativo_key" ON "biblioteca_consultas"("exemplar_ativo");
CREATE INDEX IF NOT EXISTS "biblioteca_consultas_visita_id_idx" ON "biblioteca_consultas"("visita_id");
CREATE INDEX IF NOT EXISTS "biblioteca_consultas_exemplar_id_idx" ON "biblioteca_consultas"("exemplar_id");

CREATE TABLE IF NOT EXISTS "biblioteca_sugestoes" (
  "id" SERIAL PRIMARY KEY,
  "conta_id" INTEGER REFERENCES "contas_portal"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "nome" TEXT NOT NULL DEFAULT '',
  "titulo" TEXT NOT NULL,
  "autores" TEXT NOT NULL DEFAULT '',
  "isbn" TEXT NOT NULL DEFAULT '',
  "motivo" TEXT NOT NULL DEFAULT '',
  "estado" TEXT NOT NULL DEFAULT 'pendente',
  "resposta" TEXT NOT NULL DEFAULT '',
  "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "respondida_em" TIMESTAMPTZ(3)
);
CREATE INDEX IF NOT EXISTS "biblioteca_sugestoes_estado_idx" ON "biblioteca_sugestoes"("estado");

CREATE TABLE IF NOT EXISTS "biblioteca_inventarios" (
  "id" SERIAL PRIMARY KEY,
  "inicio" TIMESTAMPTZ(3) NOT NULL,
  "fim" TIMESTAMPTZ(3),
  "por" TEXT NOT NULL DEFAULT '',
  "notas" TEXT NOT NULL DEFAULT ''
);

DO $$ BEGIN
  ALTER TABLE "biblioteca_emprestimos" ADD CONSTRAINT "biblioteca_emprestimos_leitor_id_fkey" FOREIGN KEY ("leitor_id") REFERENCES "biblioteca_leitores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "biblioteca_emprestimos_leitor_id_devolvido_em_idx" ON "biblioteca_emprestimos"("leitor_id", "devolvido_em");
