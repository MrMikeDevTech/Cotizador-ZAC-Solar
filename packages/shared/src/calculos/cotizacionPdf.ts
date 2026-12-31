import { METODO_PAGO_POR_DEFECTO } from '../constants/metodosPago.ts';
import { normalizarTipoEquipoInversor } from '../schemas/proyecto.ts';
import { calcularPorcentajeDescuento, totalDeCargo } from './cotizacion.ts';
import type {
  DatosCotizacionPdf,
  EmpresaPdf,
  LineaCotizacionPdf,
} from '../types/cotizacionPdf.ts';

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const TITULO_POR_DEFECTO = 'Cotización de sistema fotovoltaico';
const TELEFONO_POR_DEFECTO = '***';
const CLIENTE_POR_DEFECTO = 'A QUIEN CORRESPONDA';

/**
 * Un concepto de la cotización tal como se guardó: sin el id de la plantilla
 * de origen (se pierde al persistir, ver `ProyectoCotizable`).
 */
interface ConceptoCotizacionPdf {
  concepto: string;
  costoBase: number;
  margenPorcentaje: number;
  orden: number;
}

interface CargoCotizacionPdf {
  nombre: string;
  /** Costo base; el importe impreso suma `margenPorcentaje`. */
  monto: number;
  margenPorcentaje?: number;
  orden: number;
}

/**
 * Un renglón de inversor de la cotización. Una obra puede llevar varios
 * (p. ej. un inversor de cadena más microinversores), así que el equipo de
 * conversión es una lista, no un campo suelto.
 *
 * Solo se declara lo que los documentos necesitan: `clave` y `wattsMax`
 * existen en el modelo real pero no se imprimen.
 */
export interface InversorCotizable {
  /** Nombre de catálogo, "Marca, Modelo". */
  nombre: string;
  /** "Inversor" o "Microinversor"; cualquier otro valor se trata como "Inversor". */
  tipoEquipo?: string;
  cantidad: number;
  /** Precio de catálogo por pieza. Solo se usa para repartir el importe del concepto. */
  precioUnitario?: number;
  orden?: number;
}

/**
 * Subconjunto de `Cotizacion` (vía Prisma, en `apps/backend`) que necesita
 * `construirCotizacionPdf`. Se define aquí, estructural, en vez de importar
 * el tipo de Prisma porque `packages/shared` no puede depender ni de Prisma
 * ni del renderer: cualquiera de los dos consumidores (API, desktop) puede
 * pasar su propio objeto siempre que tenga esta forma.
 */
export interface CotizacionCotizable {
  panelNombre: string;
  cantPaneles: number;
  /**
   * Renglones de inversor en el orden en que se capturaron. Es la fuente de
   * verdad; las tres columnas de abajo son el formato de un solo inversor de
   * la versión anterior y guardan el primer renglón. Opcional porque una
   * cotización anterior a la migración podría llegar sin lista: en ese caso se
   * reconstruye un renglón con esas columnas (ver `resolverInversores`).
   */
  inversores?: InversorCotizable[];
  inversorNombre: string;
  cantInversores: number;
  /** "Inversor" o "Microinversor"; opcional para quien aún no lo pasa (se asume "Inversor"). */
  tipoEquipoInversor?: string;
  estructuraNombre: string;
  estructuraPrecio: number;
  tamanoSistemaW: number;
  produccionPeriodo: number;
  subtotalGeneral: number;
  montoDescuento: number;
  subtotalConDescuento: number;
  montoIva: number;
  granTotal: number;
  metodoPago: string;
  /**
   * Observaciones capturadas en el Paso 4, una por línea. Si vienen vacías se
   * usan las de la empresa (Configuración → Cotización). Opcional para no
   * romper a quien aún no las pasa.
   */
  observaciones?: string;
  incluirIva: boolean;
  ocultarDesglose: boolean;
  descuento5: boolean;
  descuento10: boolean;
  conceptos: ConceptoCotizacionPdf[];
  cargos: CargoCotizacionPdf[];
}

/**
 * Subconjunto de `DatosContacto` (ver `types/dominio.ts`) + los dos campos
 * de empresa (`esEmpresa`, `razonSocial`) que en el modelo real de Prisma
 * viven en el mismo registro `Contacto`, no en el tipo de formulario del
 * wizard. Se repiten aquí en vez de importarlos porque el tipo del wizard no
 * los declara sueltos (van dentro de `empresariales`).
 */
export interface ContactoCotizable {
  nombre: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  telefono: string;
  celular: string;
  localidad: string;
  estado: string;
  esEmpresa: boolean;
  razonSocial: string;
}

/**
 * Subconjunto mínimo de `Proyecto` (vía Prisma) + su `contacto` y la
 * cotización vigente (`cotizaciones[0]`, siempre el array de una sola
 * versión que devuelve `GET /api/proyectos/:id`). No importa tipos de
 * Prisma ni del renderer: ver `CotizacionCotizable`.
 */
export interface ProyectoCotizable {
  nombre: string;
  localidadConsumo: string;
  contacto: ContactoCotizable;
  cotizaciones: [CotizacionCotizable, ...CotizacionCotizable[]] | CotizacionCotizable[];
}

export interface EntradaCotizacionPdf {
  proyecto: ProyectoCotizable;
  empresa: EmpresaPdf | null;
  /** Fecha de emisión. Se inyecta para que la función sea determinista y testeable. */
  fecha: Date;
  /**
   * Quién firma si Configuración no tiene un firmante fijo: normalmente el
   * usuario de la sesión, que es quien está cotizando.
   *
   * Sin esto, una empresa recién configurada entregaba cotizaciones **sin
   * línea de firma**, que es justo el hueco donde el cliente espera un
   * nombre. El firmante de Configuración sigue teniendo prioridad: sirve
   * para cuando siempre firma el mismo responsable comercial.
   */
  firmantePorDefecto?: { nombre: string; puesto?: string };
}

/** Redondea a 2 decimales evitando el ruido binario de coma flotante (p. ej. 0.1 + 0.2). */
function redondear2(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

/**
 * Compara un texto sin distinguir mayúsculas ni acentos, para detectar
 * "Panel" / "panel" / "PANEL" por igual aunque venga con tilde.
 */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * Renglones de inversor a imprimir, ordenados por `orden`.
 *
 * Las cotizaciones guardadas antes de que el equipo de conversión fuera una
 * lista no traen `inversores`: se reconstruye un único renglón con las
 * columnas sueltas, que es exactamente lo que imprimían esas cotizaciones.
 */
export function resolverInversores(cotizacion: CotizacionCotizable): InversorCotizable[] {
  const lista = cotizacion.inversores ?? [];
  if (lista.length === 0) {
    return [
      {
        nombre: cotizacion.inversorNombre,
        tipoEquipo: cotizacion.tipoEquipoInversor,
        cantidad: cotizacion.cantInversores,
      },
    ];
  }
  return [...lista].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
}

/** "Microinversor marca **Hoymiles, HMS-2000**", como en la plantilla aprobada. */
function descripcionInversor(inversor: InversorCotizable): string {
  return `${normalizarTipoEquipoInversor(inversor.tipoEquipo)} marca **${inversor.nombre}**`;
}

/**
 * Reparte `importe` en partes proporcionales a `pesos`, al centavo, de forma
 * que la suma de las partes sea **exactamente** `redondear2(importe)`: el
 * residuo de redondeo se acumula en la última. Es lo que permite partir el
 * concepto de inversores en varias líneas sin tocar el invariante de que las
 * líneas suman el total. Con todos los pesos en cero, reparte por igual.
 */
function repartirImporte(importe: number, pesos: number[]): number[] {
  const total = redondear2(importe);
  const sumaPesos = pesos.reduce((acc, peso) => acc + peso, 0);
  const efectivos = sumaPesos > 0 ? pesos : pesos.map(() => 1);
  const divisor = sumaPesos > 0 ? sumaPesos : efectivos.length;

  const partes = efectivos.map((peso) => redondear2((total * peso) / divisor));
  const residuo = redondear2(total - partes.reduce((acc, parte) => acc + parte, 0));
  if (residuo !== 0 && partes.length > 0) {
    partes[partes.length - 1] = redondear2(partes[partes.length - 1]! + residuo);
  }
  return partes;
}

/**
 * Convierte un concepto en sus líneas de tabla (normalmente una; el concepto
 * de inversores da una por renglón de equipo).
 *
 * La cantidad es heurística y necesaria: los `ConceptoCotizacion` capturados en
 * el wizard vienen de una plantilla ("Precio de paneles", "Precio de
 * inversores"…), pero al guardarse en BD se les asigna un id nuevo (uuid) que
 * no conserva ninguna relación con esa plantilla ni con el equipo elegido. Lo
 * único que sí sobrevive es el snapshot del equipo, así que se infiere por el
 * nombre del concepto. Si el usuario lo renombra a algo que no contiene
 * "panel" ni "inversor", degrada a una línea de cantidad 1 sin romper el total
 * — solo se pierde el detalle de cantidad, no el dinero.
 *
 * **Reparto del importe entre varios inversores:** el concepto guarda un solo
 * `costoBase` para todo el equipo de conversión, así que se divide entre los
 * renglones en proporción a `cantidad × precioUnitario` (el peso que cada
 * equipo tiene en ese costo). Se eligió repartir, y no imprimir un único
 * renglón de importe con varias descripciones, porque la tabla tiene columna
 * de Cantidad: con un solo renglón habría que sumar cantidades de equipos
 * distintos y el precio dejaría de corresponder a lo que se lee en la línea.
 * Si el catálogo no dejó precio unitario se reparte por cantidad, y si
 * tampoco, por igual.
 */
function lineasDeConcepto(
  concepto: ConceptoCotizacionPdf,
  cotizacion: CotizacionCotizable
): LineaCotizacionPdf[] {
  const importe = concepto.costoBase * (1 + concepto.margenPorcentaje / 100);
  const nombreNormalizado = normalizar(concepto.concepto);

  if (nombreNormalizado.includes('panel') && cotizacion.cantPaneles > 0) {
    return [
      {
        descripcion: `Panel marca **${cotizacion.panelNombre}**`,
        cantidad: cotizacion.cantPaneles,
        importe: redondear2(importe),
      },
    ];
  }

  if (nombreNormalizado.includes('inversor')) {
    const inversores = resolverInversores(cotizacion).filter((i) => i.cantidad > 0);
    if (inversores.length > 0) {
      const porPrecio = inversores.map((i) => i.cantidad * (i.precioUnitario ?? 0));
      const pesos = porPrecio.some((p) => p > 0) ? porPrecio : inversores.map((i) => i.cantidad);
      const partes = repartirImporte(importe, pesos);
      return inversores.map((inversor, i) => ({
        descripcion: descripcionInversor(inversor),
        cantidad: inversor.cantidad,
        importe: partes[i]!,
      }));
    }
  }

  return [{ descripcion: concepto.concepto, cantidad: 1, importe: redondear2(importe) }];
}

/**
 * Hasta cuánto desvío se considera residuo de redondeo y se absorbe en
 * silencio. Un peso cubre de sobra el redondeo a centavos de una docena de
 * líneas; por encima de eso, el origen está mal y conviene que se vea.
 */
const TOLERANCIA_REDONDEO = 1;

/** Construye las líneas de la tabla cuando no se oculta el desglose. */
function construirLineasDesglosadas(cotizacion: CotizacionCotizable): LineaCotizacionPdf[] {
  const lineas: LineaCotizacionPdf[] = [];

  const conceptosOrdenados = [...cotizacion.conceptos].sort((a, b) => a.orden - b.orden);
  for (const concepto of conceptosOrdenados) {
    lineas.push(...lineasDeConcepto(concepto, cotizacion));
  }

  if (cotizacion.estructuraPrecio > 0) {
    lineas.push({
      descripcion: cotizacion.estructuraNombre,
      cantidad: 1,
      importe: redondear2(cotizacion.estructuraPrecio),
    });
  }

  const cargosOrdenados = [...cotizacion.cargos].sort((a, b) => a.orden - b.orden);
  for (const cargo of cargosOrdenados) {
    if (cargo.monto > 0) {
      lineas.push({ descripcion: cargo.nombre, cantidad: 1, importe: redondear2(totalDeCargo(cargo)) });
    }
  }

  if (cotizacion.montoDescuento > 0) {
    const porcentaje = calcularPorcentajeDescuento(cotizacion.descuento5, cotizacion.descuento10);
    lineas.push({
      descripcion: `Descuento (${porcentaje}%)`,
      cantidad: 1,
      importe: redondear2(-cotizacion.montoDescuento),
    });
  }

  if (cotizacion.montoIva > 0) {
    lineas.push({ descripcion: 'IVA', cantidad: 1, importe: redondear2(cotizacion.montoIva) });
  }

  // El redondeo por línea puede dejar un desvío de centavos frente a
  // `granTotal` (p. ej. 57779.995 → 57780.00 repartido en varias líneas que
  // redondean cada una hacia abajo). Se corrige para que el invariante
  // "suma de líneas == total" se cumpla exactamente, nunca aproximadamente.
  const totalRedondeado = redondear2(cotizacion.granTotal);
  const sumaLineas = redondear2(lineas.reduce((acc, linea) => acc + linea.importe, 0));
  const diferencia = redondear2(totalRedondeado - sumaLineas);

  if (diferencia !== 0 && lineas.length > 0) {
    if (Math.abs(diferencia) <= TOLERANCIA_REDONDEO) {
      // Residuo de redondeo: se absorbe en la última línea sin que se note.
      const ultima = lineas[lineas.length - 1]!;
      lineas[lineas.length - 1] = { ...ultima, importe: redondear2(ultima.importe + diferencia) };
    } else {
      // Desvío grande: los datos de origen son incoherentes (p. ej. un
      // `granTotal` que no corresponde a los conceptos guardados). Absorberlo
      // en la última línea la dejaría sin sentido —se llegó a ver un "IVA:
      // −275.20"— así que se emite como línea propia: el documento sigue
      // cuadrando y la anomalía queda a la vista en vez de disfrazada.
      lineas.push({ descripcion: 'Ajuste', cantidad: 1, importe: diferencia });
    }
  }

  return lineas;
}

/** Formatea una fecha en es-MX con mes en palabra: "28/Agosto/2026". */
function formatearFecha(fecha: Date): string {
  const dia = fecha.getDate();
  const mes = MESES_ES[fecha.getMonth()];
  const anio = fecha.getFullYear();
  return `${dia}/${mes}/${anio}`;
}

/**
 * Nombre del cliente a imprimir. Las empresas se identifican por razón
 * social, no por el nombre de la persona de contacto; si no hay nada
 * capturado, se usa la fórmula estándar de facturación genérica en vez de
 * dejar el campo vacío.
 */
function resolverCliente(contacto: ContactoCotizable): string {
  if (contacto.esEmpresa && contacto.razonSocial.trim() !== '') {
    return contacto.razonSocial.trim();
  }

  const nombreCompleto = [contacto.nombre, contacto.apellidoPaterno, contacto.apellidoMaterno]
    .map((parte) => parte.trim())
    .filter(Boolean)
    .join(' ');

  return nombreCompleto !== '' ? nombreCompleto : CLIENTE_POR_DEFECTO;
}

/**
 * Ubicación del proyecto para el documento: "Localidad, Estado" del contacto
 * (p. ej. "Ixtapa de la Concepción, Nayarit").
 *
 * Respaldos, en orden, cuando falta la localidad del contacto:
 * 1. "Municipio, Estado": el municipio sale de `localidadConsumo`, que el
 *    Paso 2 guarda como un solo texto "Estado - Municipio".
 * 2. Solo el estado.
 * 3. `localidadConsumo` tal cual, si no tiene ese formato.
 */
function resolverUbicacion(proyecto: ProyectoCotizable): string {
  const localidad = proyecto.contacto.localidad.trim();
  const estadoContacto = proyecto.contacto.estado.trim();

  const partesConsumo = proyecto.localidadConsumo.split(' - ').map((parte) => parte.trim());
  const consumoConFormato = partesConsumo.length >= 2;
  const estadoConsumo = consumoConFormato ? (partesConsumo[0] ?? '') : '';
  const municipio = consumoConFormato ? partesConsumo.slice(1).join(' - ') : '';
  const estado = estadoContacto || estadoConsumo;

  const unir = (lugar: string) => [lugar, estado].filter(Boolean).join(', ');

  if (localidad !== '') return unir(localidad);
  if (municipio !== '') return unir(municipio);
  if (estado !== '') return estado;
  return proyecto.localidadConsumo.trim();
}

function resolverTelefono(contacto: ContactoCotizable): string {
  if (contacto.telefono.trim() !== '') return contacto.telefono.trim();
  if (contacto.celular.trim() !== '') return contacto.celular.trim();
  return TELEFONO_POR_DEFECTO;
}

/** Sustituye los placeholders `{kwp}` y `{kwh}` de la plantilla de intro de la empresa. */
function resolverIntro(empresa: EmpresaPdf | null, cotizacion: CotizacionCotizable): string {
  const kwp = (cotizacion.tamanoSistemaW / 1000).toFixed(2);
  const kwh = Math.round(cotizacion.produccionPeriodo).toString();

  const plantilla = empresa?.introPlantilla.trim();
  if (plantilla) {
    return plantilla.replace(/\{kwp\}/g, kwp).replace(/\{kwh\}/g, kwh);
  }

  return (
    'En atención a su interés en adquirir un sistema de generación solar, y derivado del ' +
    'estudio técnico realizado con base en su historial de consumo, ponemos a su disposición ' +
    'la presente cotización para el suministro e instalación de un sistema fotovoltaico ' +
    `interconectado a la red de CFE de ${kwp} kWp, con una producción estimada de ${kwh} kWh ` +
    'por periodo. El equipo propuesto es nuevo, cuenta con la garantía de sus fabricantes, y ' +
    'la instalación se entrega en operación e incluye la gestión del contrato de ' +
    'interconexión ante CFE.'
  );
}

/** Partes un texto multilínea en observaciones, sin viñeta propia (el documento pone la suya). */
function lineasDeObservaciones(texto: string | undefined): string[] {
  return (texto ?? '')
    .split('\n')
    .map((linea) => linea.trim().replace(/^[•·*-]\s*/, ''))
    .filter(Boolean);
}

/**
 * Las observaciones de la cotización mandan sobre las de la empresa: son las
 * que el asesor escribió para este cliente. Las de Configuración son el
 * texto por defecto cuando no se capturó nada.
 */
function resolverObservaciones(
  empresa: EmpresaPdf | null,
  cotizacion: CotizacionCotizable
): string[] {
  const propias = lineasDeObservaciones(cotizacion.observaciones);
  if (propias.length > 0) return propias;
  return lineasDeObservaciones(empresa?.observaciones);
}

/**
 * Traduce el proyecto + cotización vigente + datos de empresa al documento
 * plano que consume la plantilla de impresión (`DatosCotizacionPdf`).
 *
 * Es una función pura: no hace I/O ni usa `Date.now()` (la fecha de emisión
 * se recibe por parámetro) para poder probarla sin depender del reloj ni de
 * la base de datos.
 */
export function construirCotizacionPdf(entrada: EntradaCotizacionPdf): DatosCotizacionPdf {
  const { proyecto, empresa, fecha } = entrada;
  const cotizacion = proyecto.cotizaciones[0];
  if (!cotizacion) {
    throw new Error('El proyecto no tiene una cotización vigente (cotizaciones[0] vacío).');
  }

  const lineas: LineaCotizacionPdf[] = cotizacion.ocultarDesglose
    ? [
        {
          descripcion: empresa?.tituloCotizacion.trim() || TITULO_POR_DEFECTO,
          cantidad: 1,
          importe: redondear2(cotizacion.granTotal),
        },
      ]
    : construirLineasDesglosadas(cotizacion);

  return {
    titulo: empresa?.tituloCotizacion.trim() || TITULO_POR_DEFECTO,
    fecha: formatearFecha(fecha),
    cliente: resolverCliente(proyecto.contacto),
    ubicacion: resolverUbicacion(proyecto),
    telefono: resolverTelefono(proyecto.contacto),
    metodoPago: cotizacion.metodoPago.trim() || METODO_PAGO_POR_DEFECTO,
    intro: resolverIntro(empresa, cotizacion),
    lineas,
    total: redondear2(cotizacion.granTotal),
    observaciones: resolverObservaciones(empresa, cotizacion),
    firmaNombre: empresa?.firmaNombre.trim() || entrada.firmantePorDefecto?.nombre.trim() || '',
    firmaPuesto: empresa?.firmaPuesto.trim() || entrada.firmantePorDefecto?.puesto?.trim() || '',
    mostrarLogo: empresa !== null,
  };
}
