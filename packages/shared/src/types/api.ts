import type { ConsumoPeriodo, DatosContacto, CargoEditable, ConceptoCotizacion, MetodoPrecio, TipoMoneda } from './dominio.ts';

export interface InversorSeleccionadoPayload {
  clave: string;
  cantidad: number;
  tipoEquipo: 'Inversor' | 'Microinversor';
}

/**
 * Una obra puede llevar varios inversores, así que `inversores` es la forma
 * vigente. Los campos sueltos son el formato de uno solo que usaba la versión
 * anterior: el backend los sigue aceptando y los normaliza a una lista de uno.
 */
export interface EquipoSeleccionado {
  panelClave: string;
  cantPaneles: number;
  inversores?: InversorSeleccionadoPayload[];
  inversorClave?: string;
  cantInversores?: number;
  /** Si se omite, el backend asume "Inversor". */
  tipoEquipoInversor?: 'Inversor' | 'Microinversor';
}

export interface OtrosCargosPayload {
  estructuraId: string | null;
  metodoPrecio: MetodoPrecio;
  metodoPago: string;
  observaciones: string;
  incluirIva: boolean;
  tipoMoneda: TipoMoneda;
  valorDolar: number;
  ocultarDesglose: boolean;
  descuento5: boolean;
  descuento10: boolean;
  cargosEditables: CargoEditable[];
  conceptos: ConceptoCotizacion[];
}

export interface DatosProyectoPayload {
  nombreProyecto: string;
  localidadConsumo: string;
  hilos: string;
  nombreRecibo: string;
  numeroServicio: string;
  direccion?: string;
  codigoPostal?: string;
  numeroMedidor?: string;
  ivaCFE: number;
  porcentajeDap: string;
  usarNuevaTarifa: boolean;
  tarifaSeleccionada: string;
  aplicarDac: boolean;
  aplicarDap: boolean;
  fechaInicio: string;
  periodo: string;
  consumos: ConsumoPeriodo[];
}

export interface GuardarProyectoPayload {
  datosContacto: DatosContacto;
  datosProyecto: DatosProyectoPayload;
  equipo: EquipoSeleccionado;
  otrosCargos: OtrosCargosPayload;
  /** Slug de la fase del funnel a la que entra el proyecto. */
  faseSlug: string;
  pasoActual: number;
}

export interface ApiError {
  error: {
    codigo: string;
    mensaje: string;
    detalles?: unknown;
  };
}
