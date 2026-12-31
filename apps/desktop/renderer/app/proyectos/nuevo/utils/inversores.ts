import {
  TIPO_EQUIPO_INVERSOR_POR_DEFECTO,
  normalizarTipoEquipoInversor,
  type InversorSeleccionado,
  type TipoEquipoInversor,
} from '@cotizador/shared';
import type { RenglonInversor } from '../types';

export function crearRenglonInversor(
  tipoEquipo: TipoEquipoInversor = TIPO_EQUIPO_INVERSOR_POR_DEFECTO
): RenglonInversor {
  return { id: crypto.randomUUID(), clave: '', cantidad: '', tipoEquipo };
}

/**
 * Renglones listos para el payload. Los que quedaron sin modelo se descartan:
 * el contrato exige `clave` no vacía y un renglón a medio llenar no es equipo
 * cotizado, solo un bloque que el asesor abrió y no usó.
 */
export function renglonesAPayload(renglones: RenglonInversor[]): InversorSeleccionado[] {
  return renglones
    .filter((renglon) => renglon.clave !== '')
    .map((renglon) => ({
      clave: renglon.clave,
      cantidad: Number(renglon.cantidad) || 0,
      tipoEquipo: renglon.tipoEquipo,
    }));
}

/**
 * Reconstruye los renglones del Paso 3 al reabrir un proyecto.
 *
 * Si la cotización no trae lista (proyecto guardado antes de este cambio y sin
 * migrar), se rearma una lista de uno con las columnas viejas, para que se vea
 * exactamente igual que antes. Sin ningún dato queda un renglón vacío: el paso
 * nunca puede quedarse sin bloque.
 */
export function renglonesDesdeCotizacion(cotizacion: {
  inversores?: Array<{ clave?: string; cantidad?: number; tipoEquipo?: unknown }> | null;
  inversorClave?: string | null;
  cantInversores?: number | null;
  tipoEquipoInversor?: unknown;
}): RenglonInversor[] {
  const lista = (cotizacion.inversores ?? []).filter((inversor) => Boolean(inversor?.clave));

  if (lista.length > 0) {
    return lista.map((inversor) => ({
      id: crypto.randomUUID(),
      clave: inversor.clave!,
      cantidad: inversor.cantidad ?? 0,
      tipoEquipo: normalizarTipoEquipoInversor(inversor.tipoEquipo),
    }));
  }

  if (cotizacion.inversorClave) {
    return [
      {
        id: crypto.randomUUID(),
        clave: cotizacion.inversorClave,
        cantidad: cotizacion.cantInversores ?? 0,
        tipoEquipo: normalizarTipoEquipoInversor(cotizacion.tipoEquipoInversor),
      },
    ];
  }

  return [crearRenglonInversor(normalizarTipoEquipoInversor(cotizacion.tipoEquipoInversor))];
}

/**
 * Identifica el equipo de inversores cotizado. El `tipoEquipo` queda fuera a
 * propósito: no cambia ningún costo, y recalcular por cambiarlo pisaría los
 * costos que el asesor ajustó a mano en el Paso 4.
 */
export function firmaInversores(renglones: RenglonInversor[]): string {
  return renglones.map((renglon) => `${renglon.clave}:${Number(renglon.cantidad) || 0}`).join(',');
}
