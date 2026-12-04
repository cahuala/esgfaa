-- Avisos no telemóvel e no computador (Web Push): os aparelhos onde cada conta ligou os avisos (ex.: os prazos do dia)
CREATE TABLE "subscricoes_avisos" (
    "id" SERIAL NOT NULL,
    "utilizador_id" INTEGER NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "aparelho" TEXT NOT NULL DEFAULT '',
    "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "subscricoes_avisos_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "subscricoes_avisos_endpoint_key" ON "subscricoes_avisos"("endpoint");
CREATE INDEX "subscricoes_avisos_utilizador_id_idx" ON "subscricoes_avisos"("utilizador_id");
ALTER TABLE "subscricoes_avisos" ADD CONSTRAINT "subscricoes_avisos_utilizador_id_fkey" FOREIGN KEY ("utilizador_id") REFERENCES "utilizadores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
