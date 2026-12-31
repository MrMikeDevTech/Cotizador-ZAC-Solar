-- Varios inversores por cotización (p. ej. un inversor de cadena más microinversores).
--
-- Las columnas "inversor*" y "cantInversores" de Cotizacion NO se eliminan: siguen
-- guardando el primer renglón de la lista. Así una instalación a la que haya que
-- revertirle el instalador sigue leyendo la base sin quedarse sin equipo, y el
-- backfill de abajo nunca depende de datos que ya no existan.

CREATE TABLE "CotizacionInversor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cotizacionId" TEXT NOT NULL,
    "inversorId" TEXT,
    "clave" TEXT NOT NULL DEFAULT '',
    "nombre" TEXT NOT NULL DEFAULT '',
    "wattsMax" REAL NOT NULL DEFAULT 0,
    "tipoEquipo" TEXT NOT NULL DEFAULT 'Inversor',
    "cantidad" INTEGER NOT NULL DEFAULT 0,
    "precioUnitario" REAL NOT NULL DEFAULT 0,
    "orden" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CotizacionInversor_cotizacionId_fkey" FOREIGN KEY ("cotizacionId") REFERENCES "Cotizacion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CotizacionInversor_inversorId_fkey" FOREIGN KEY ("inversorId") REFERENCES "Inversor" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "CotizacionInversor_cotizacionId_orden_idx" ON "CotizacionInversor"("cotizacionId", "orden");

-- Cada cotización que ya existía pasa a tener su inversor único como primer
-- renglón. Sin esto, reimprimir una cotización vieja saldría sin equipo.
--
-- El id se deriva del de la cotización (hay como mucho una fila por cotización,
-- así que es único) en vez de generar un uuid, que en SQLite puro es engorroso.
-- `precioUnitario` queda en 0 porque el formato anterior nunca lo guardó: el
-- precio del equipo vive en el concepto "Precio de inversores" de la cotización.
INSERT INTO "CotizacionInversor" (
    "id", "cotizacionId", "inversorId", "clave", "nombre", "wattsMax", "tipoEquipo", "cantidad", "precioUnitario", "orden"
)
SELECT
    'migrado-' || "id",
    "id",
    "inversorId",
    "inversorClave",
    "inversorNombre",
    "inversorWattsMax",
    "tipoEquipoInversor",
    "cantInversores",
    0,
    0
FROM "Cotizacion"
WHERE "inversorId" IS NOT NULL OR "inversorClave" <> '' OR "cantInversores" > 0;
