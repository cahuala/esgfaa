-- A planta da biblioteca (estantes e prateleiras), o horário configurável e a ocupação das salas para o portal.
CREATE TABLE IF NOT EXISTS "biblioteca_estantes" (
  "id" SERIAL PRIMARY KEY,
  "codigo" TEXT NOT NULL,
  "nome" TEXT NOT NULL DEFAULT '',
  "local" TEXT NOT NULL DEFAULT '',
  "prateleiras" INTEGER NOT NULL DEFAULT 5,
  "assuntos" TEXT NOT NULL DEFAULT '',
  "ordem" INTEGER NOT NULL DEFAULT 0,
  "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "biblioteca_estantes_codigo_key" ON "biblioteca_estantes"("codigo");

CREATE TABLE IF NOT EXISTS "biblioteca_config" (
  "chave" TEXT PRIMARY KEY,
  "valor" JSONB NOT NULL,
  "atualizado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE "biblioteca_exemplares" ADD COLUMN IF NOT EXISTS "estante_id" INTEGER;
ALTER TABLE "biblioteca_exemplares" ADD COLUMN IF NOT EXISTS "prateleira" TEXT NOT NULL DEFAULT '';
DO $$ BEGIN
  ALTER TABLE "biblioteca_exemplares" ADD CONSTRAINT "biblioteca_exemplares_estante_id_fkey" FOREIGN KEY ("estante_id") REFERENCES "biblioteca_estantes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "biblioteca_salas" ADD COLUMN IF NOT EXISTS "ocupados" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "biblioteca_salas" ADD COLUMN IF NOT EXISTS "horario" JSONB;
-- a ocupação de agora, pelas entradas sem saída
UPDATE "biblioteca_salas" s SET "ocupados" = (SELECT count(*) FROM "biblioteca_visitas" v WHERE v."sala_id" = s."id" AND v."saida" IS NULL);
