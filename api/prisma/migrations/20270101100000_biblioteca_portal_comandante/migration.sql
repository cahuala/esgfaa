-- As obras da biblioteca só aparecem no portal com a autorização do Comandante (pedido → aprovado). As que já lá
-- estavam continuam publicadas (nada desaparece de repente); as novas começam só na biblioteca.
ALTER TABLE "biblioteca_obras" ADD COLUMN IF NOT EXISTS "portal" TEXT NOT NULL DEFAULT 'local';
ALTER TABLE "biblioteca_obras" ADD COLUMN IF NOT EXISTS "portal_pedido_por" TEXT NOT NULL DEFAULT '';
ALTER TABLE "biblioteca_obras" ADD COLUMN IF NOT EXISTS "portal_pedido_em" TIMESTAMPTZ(3);
ALTER TABLE "biblioteca_obras" ADD COLUMN IF NOT EXISTS "portal_motivo" TEXT NOT NULL DEFAULT '';
UPDATE "biblioteca_obras" SET "portal" = 'aprovado' WHERE "portal" = 'local' AND "criado_em" < now();
