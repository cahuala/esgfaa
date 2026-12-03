-- Visitas à biblioteca: quem é o visitante (estudante, docente, investigador, outro) e a credencial que o estudante
-- envia no site (o ficheiro privado; vai com o pedido ao Comandante)
ALTER TABLE "biblioteca_agendamentos" ADD COLUMN "tipo" TEXT NOT NULL DEFAULT '';
ALTER TABLE "biblioteca_agendamentos" ADD COLUMN "credencial_id" TEXT;
