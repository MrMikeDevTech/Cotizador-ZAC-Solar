import { z } from 'zod';
import { datosContactoSchema } from './contacto.ts';

export const consumoPeriodoSchema = z.object({
  inicioStr: z.string().default(''),
  terminoStr: z.string().default(''),
  kwh: z.string().default('0'),
  pago: z.string().default('0'),
});

export const datosProyectoSchema = z.object({
  nombreProyecto: z.string().default(''),
  localidadConsumo: z.string().default(''),
  hilos: z.string().default('1 hilo'),
  nombreRecibo: z.string().default(''),
  numeroServicio: z.string().default(''),
  /** Datos del domicilio y medidor del recibo CFE; los usa la Carta Poder. */
  direccion: z.string().default(''),
  codigoPostal: z.string().default(''),
  numeroMedidor: z.string().default(''),
  ivaCFE: z.number().default(16),
  porcentajeDap: z.string().default(''),
  usarNuevaTarifa: z.boolean().default(false),
  tarifaSeleccionada: z.string().default('1A'),
  aplicarDac: z.boolean().default(false),
  aplicarDap: z.boolean().default(false),
  fechaInicio: z.string().default(''),
  periodo: z.string().default('Bimestral'),
  consumos: z.array(consumoPeriodoSchema).length(6),
});

/** Tipo de equipo de conversión que se cotiza; cambia el texto de las garantías en el PDF. */
export const TIPOS_EQUIPO_INVERSOR = ['Inversor', 'Microinversor'] as const;
export type TipoEquipoInversor = (typeof TIPOS_EQUIPO_INVERSOR)[number];
export const TIPO_EQUIPO_INVERSOR_POR_DEFECTO: TipoEquipoInversor = 'Inversor';

/** Cualquier valor que no sea "Microinversor" (vacío, antiguo, mal escrito) se trata como "Inversor". */
export function normalizarTipoEquipoInversor(valor: unknown): TipoEquipoInversor {
  return valor === 'Microinversor' ? 'Microinversor' : TIPO_EQUIPO_INVERSOR_POR_DEFECTO;
}

/** Un renglón de inversor del Paso 3. Una obra puede llevar varios. */
export const inversorSeleccionadoSchema = z.object({
  clave: z.string().min(1),
  cantidad: z.number().min(0),
  tipoEquipo: z.enum(TIPOS_EQUIPO_INVERSOR).default(TIPO_EQUIPO_INVERSOR_POR_DEFECTO),
});

export type InversorSeleccionado = z.infer<typeof inversorSeleccionadoSchema>;

/**
 * Equipo cotizado. La salida siempre trae `inversores` como lista; los campos
 * `inversorClave`/`cantInversores`/`tipoEquipoInversor` son el formato de un
 * solo inversor que usaba la versión anterior y se siguen aceptando a la
 * entrada, para que una app sin actualizar pueda guardar contra este backend.
 */
export const equipoSeleccionadoSchema = z
  .object({
    panelClave: z.string().min(1, 'Debe seleccionar un panel'),
    cantPaneles: z.number().min(0),
    inversores: z.array(inversorSeleccionadoSchema).optional(),
    inversorClave: z.string().optional(),
    cantInversores: z.number().min(0).optional(),
    tipoEquipoInversor: z.enum(TIPOS_EQUIPO_INVERSOR).optional(),
  })
  .transform(({ panelClave, cantPaneles, inversores, inversorClave, cantInversores, tipoEquipoInversor }) => ({
    panelClave,
    cantPaneles,
    inversores:
      inversores ??
      (inversorClave
        ? [
            {
              clave: inversorClave,
              cantidad: cantInversores ?? 0,
              tipoEquipo: tipoEquipoInversor ?? TIPO_EQUIPO_INVERSOR_POR_DEFECTO,
            },
          ]
        : []),
  }));

export const cargoEditableSchema = z.object({
  id: z.string(),
  nombre: z.string(),
  monto: z.number(),
  margenPorcentaje: z.number().default(0),
});

export const conceptoCotizacionSchema = z.object({
  id: z.string(),
  concepto: z.string(),
  costoBase: z.number(),
  margenPorcentaje: z.number(),
});

export const otrosCargosSchema = z.object({
  estructuraId: z.string().nullable().default(null),
  metodoPrecio: z.enum(['unitario', 'watt', 'panel']).default('unitario'),
  incluirIva: z.boolean().default(false),
  tipoMoneda: z.enum(['MXN', 'USD']).default('MXN'),
  valorDolar: z.number().default(16.9),
  ocultarDesglose: z.boolean().default(false),
  descuento5: z.boolean().default(false),
  descuento10: z.boolean().default(false),
  metodoPago: z.string().default('Contado'),
  observaciones: z.string().default(''),
  cargosEditables: z.array(cargoEditableSchema).default([]),
  conceptos: z.array(conceptoCotizacionSchema).default([]),
});

export const guardarProyectoSchema = z.object({
  datosContacto: datosContactoSchema,
  datosProyecto: datosProyectoSchema,
  equipo: equipoSeleccionadoSchema,
  otrosCargos: otrosCargosSchema,
  /// Slug de la fase del funnel. Sustituye al antiguo `estatus`: las fases son
  /// datos editables, así que no se puede restringir con un enum cerrado.
  faseSlug: z.string().min(1).default('borrador'),
  pasoActual: z.number().min(1).max(5).default(1),
});

export type GuardarProyectoInput = z.infer<typeof guardarProyectoSchema>;
