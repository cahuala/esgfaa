-- Avisos no telemóvel e no computador para quem trabalha no painel (ex.: o bibliotecário recebe os pedidos de visita
-- mesmo sem o sistema aberto): um aparelho por linha; não passa a outros sistemas
CREATE TABLE "subscricoes_painel" (
    "id" SERIAL NOT NULL,
    "utilizador_id" INTEGER NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "aparelho" TEXT NOT NULL DEFAULT '',
    "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "subscricoes_painel_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "subscricoes_painel_endpoint_key" ON "subscricoes_painel"("endpoint");
CREATE INDEX "subscricoes_painel_utilizador_id_idx" ON "subscricoes_painel"("utilizador_id");
ALTER TABLE "subscricoes_painel" ADD CONSTRAINT "subscricoes_painel_utilizador_id_fkey" FOREIGN KEY ("utilizador_id") REFERENCES "utilizadores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
