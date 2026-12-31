-- Distingue inversores de cadena vs. microinversores en el catálogo.
-- Pre-marca como "Microinversor" los que ya traían esa pista en el nombre
-- (MIC/NEO de Growatt); el resto queda en el default "Inversor".
ALTER TABLE "Inversor" ADD COLUMN "tipoEquipo" TEXT NOT NULL DEFAULT 'Inversor';

UPDATE "Inversor"
SET "tipoEquipo" = 'Microinversor'
WHERE UPPER("nombre") LIKE '%MICRO%'
   OR UPPER("nombre") LIKE '%, MIC%'
   OR UPPER("nombre") LIKE '%, NEO%'
   OR UPPER("nombre") LIKE 'MIC %'
   OR UPPER("nombre") LIKE 'NEO %';
