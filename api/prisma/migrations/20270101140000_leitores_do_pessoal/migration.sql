-- o efectivo da Escola vem do Sistema de Pessoal: cada leitor do pessoal fica ligado à sua pessoa (pessoal-<id>),
-- com o posto; o resto da ficha consulta-se no Pessoal (não se guarda aqui)
ALTER TABLE "biblioteca_leitores" ADD COLUMN "ref_pessoal" TEXT;
ALTER TABLE "biblioteca_leitores" ADD COLUMN "posto" TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX "biblioteca_leitores_ref_pessoal_key" ON "biblioteca_leitores"("ref_pessoal");
