-- Visitas à biblioteca marcadas no site (sem conta): o pedido, a decisão da biblioteca e o cancelamento pelo visitante.
CREATE TABLE IF NOT EXISTS "biblioteca_agendamentos" (
  "id" SERIAL PRIMARY KEY,
  "codigo" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "documento" TEXT NOT NULL DEFAULT '',
  "instituicao" TEXT NOT NULL DEFAULT '',
  "email" TEXT NOT NULL DEFAULT '',
  "contacto" TEXT NOT NULL DEFAULT '',
  "data" TEXT NOT NULL,
  "hora" TEXT NOT NULL,
  "pessoas" INTEGER NOT NULL DEFAULT 1,
  "motivo" TEXT NOT NULL DEFAULT '',
  "estado" TEXT NOT NULL DEFAULT 'pendente',
  "resposta" TEXT NOT NULL DEFAULT '',
  "respondido_em" TIMESTAMPTZ(3),
  "respondido_por" TEXT NOT NULL DEFAULT '',
  "cancelado_em" TIMESTAMPTZ(3),
  "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "biblioteca_agendamentos_codigo_key" ON "biblioteca_agendamentos"("codigo");
CREATE INDEX IF NOT EXISTS "biblioteca_agendamentos_data_idx" ON "biblioteca_agendamentos"("data");
