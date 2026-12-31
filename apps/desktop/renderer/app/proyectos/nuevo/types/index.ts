import type { TipoEquipoInversor } from '@cotizador/shared';

export interface ConsumoPeriodo {
  inicioStr: string;
  terminoStr: string;
  kwh: string;
  pago: string;
}

/**
 * Panel tal como lo consume el wizard. `precioUnitario` es imprescindible:
 * lo usan la recomendación de paquetes (para estimar la inversión) y la
 * cotización del Paso 4 (para el costo base de los conceptos). Antes se
 * descartaba al mapear la respuesta de la API, y el Paso 4 acabó cotizando
 * con un precio fijo escrito a mano en `page.tsx`, ignorando el catálogo.
 */
export interface PanelData {
  clave: string;
  nombre: string;
  watts: number;
  factorBifacial: number;
  precioUnitario: number;
}

/** Inversor del wizard. Mismo motivo que `PanelData` para `precioUnitario`. */
export interface InversorData {
  clave: string;
  nombre: string;
  wattsMax: number;
  precioUnitario: number;
  /** Decide en cuál de las dos listas del Paso 3 aparece este inversor. */
  tipoEquipo: TipoEquipoInversor;
}

/**
 * Un renglón del bloque de inversores del Paso 3. Una obra puede llevar varios
 * (p. ej. un inversor de cadena más un microinversor), así que cada renglón
 * trae su propio tipo de equipo.
 */
export interface RenglonInversor {
  /** Solo para la `key` de React y para identificar el renglón al editarlo; no se guarda. */
  id: string;
  clave: string;
  cantidad: number | '';
  tipoEquipo: TipoEquipoInversor;
}

export interface PasoWizard {
  num: number;
  label: string;
}

export interface DatosEmpresariales {
  rfc: string;
  cargo: string;
  razonSocial: string;
  actividadComercial: string;
}

export interface DatosContacto {
  contactoExistenteId?: string;
  nombre: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  telefono: string;
  celular: string;
  email: string;
  estado: string;
  localidad: string;
  fuenteContacto: string;
  estatus: string;
  notas: string;
  mostrarEmpresariales: boolean;
  empresariales: DatosEmpresariales;
}

// --- TIPOS PASO 4: OTROS CARGOS ---
export type MetodoPrecio = 'unitario' | 'watt' | 'panel';
export type TipoMoneda = 'MXN' | 'USD';

export interface EstructuraInstalacion {
  id: string;
  nombre: string;
  precio: number;
}

export interface CargoEditable {
  id: string;
  nombre: string;
  /** Costo base; el total suma el margen. */
  monto: number;
  margenPorcentaje?: number;
}

export interface ConceptoCotizacion {
  id: string;
  concepto: string;
  costoBase: number;
  margenPorcentaje: number;
}

// --- TIPOS PASO 5: CONFIRMACIÓN ---
export interface DatosEmpresa {
  nombre: string;
  telefono: string;
  localidad: string;
  email: string;
  descripcion: string;
}

export interface FilaRetornoInversion {
  periodo: string;
  consumoHistorico: number;
  energiaGenerada: number;
  diferencia: number;
  nuevoConsumo: number;
  bancoSolar: number;
  nuevoPagoCFE: number;
  pagoHistorico: number;
  ahorroPeriodo: number;
}

