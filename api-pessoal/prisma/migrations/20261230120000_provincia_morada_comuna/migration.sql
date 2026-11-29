-- a morada com a província e a comuna (da lista oficial de Angola: províncias, municípios e comunas). Só acrescenta.
ALTER TABLE "pessoas" ADD COLUMN "provincia_morada" TEXT NOT NULL DEFAULT '';
ALTER TABLE "pessoas" ADD COLUMN "comuna" TEXT NOT NULL DEFAULT '';
