-- Visitas à biblioteca: os livros que o visitante quer consultar, a verificação do bibliotecário e o encaminhamento
-- ao Comandante, que defere ou indefere.
ALTER TABLE "biblioteca_agendamentos" ADD COLUMN IF NOT EXISTS "livros" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "biblioteca_agendamentos" ADD COLUMN IF NOT EXISTS "livros_verificados" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "biblioteca_agendamentos" ADD COLUMN IF NOT EXISTS "parecer" TEXT NOT NULL DEFAULT '';
ALTER TABLE "biblioteca_agendamentos" ADD COLUMN IF NOT EXISTS "encaminhado_por" TEXT NOT NULL DEFAULT '';
ALTER TABLE "biblioteca_agendamentos" ADD COLUMN IF NOT EXISTS "encaminhado_em" TIMESTAMPTZ(3);
