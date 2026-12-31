import type { PrismaClient, Prisma } from '../generated/prisma/client.ts';
import {
  calcularPromedios,
  calcularDimensionamiento,
  calcularTotalesCotizacion,
  calcularBeneficiosAmbientales,
  calcularROI,
  calcularTIR5Anos,
  generarCodigoAbreviado,
  TIPO_EQUIPO_INVERSOR_POR_DEFECTO,
  type GuardarProyectoInput,
  type InversorSeleccionado,
} from '@cotizador/shared';
import type { Inversor } from '../generated/prisma/client.ts';
import { NoEncontradoError, ErrorApi } from '../errores.ts';

type Cliente = PrismaClient | Prisma.TransactionClient;

/**
 * Resuelve la lista de inversores del Paso 3 contra el catálogo, conservando
 * el orden del payload. Una clave que ya no existe (inversor borrado del
 * catálogo entre que el asesor armó la cotización y la guardó) se descarta:
 * no hay nada que congelar para ese renglón.
 */
async function resolverInversores(
  tx: Cliente,
  seleccionados: InversorSeleccionado[]
): Promise<Array<{ catalogo: Inversor; seleccion: InversorSeleccionado }>> {
  if (seleccionados.length === 0) return [];

  const catalogo = await tx.inversor.findMany({ where: { clave: { in: seleccionados.map((s) => s.clave) } } });
  const porClave = new Map(catalogo.map((inv) => [inv.clave, inv]));

  return seleccionados
    .map((seleccion) => ({ catalogo: porClave.get(seleccion.clave), seleccion }))
    .filter((item): item is { catalogo: Inversor; seleccion: InversorSeleccionado } => item.catalogo !== undefined);
}

/** Campos del contacto que captura el Paso 1, sin el `codigo` (que no se recalcula). */
function camposContacto(datosContacto: GuardarProyectoInput['datosContacto']) {
  return {
    nombre: datosContacto.nombre,
    apellidoPaterno: datosContacto.apellidoPaterno,
    apellidoMaterno: datosContacto.apellidoMaterno,
    telefono: datosContacto.telefono,
    celular: datosContacto.celular,
    email: datosContacto.email,
    estado: datosContacto.estado,
    localidad: datosContacto.localidad,
    fuenteContacto: datosContacto.fuenteContacto,
    estatus: datosContacto.estatus,
    notas: datosContacto.notas,
    esEmpresa: datosContacto.mostrarEmpresariales,
    rfc: datosContacto.empresariales.rfc,
    cargo: datosContacto.empresariales.cargo,
    razonSocial: datosContacto.empresariales.razonSocial,
    actividadComercial: datosContacto.empresariales.actividadComercial,
  };
}

/**
 * Devuelve el id del contacto al que pertenece el proyecto, creándolo o
 * actualizándolo según el caso.
 *
 * `contactoIdActual` es la pieza que evita duplicados: al **editar** un
 * proyecto, el contacto ya existe y hay que escribir encima de él. Sin esto,
 * cada "Guardar" de los pasos 1 a 4 creaba un contacto nuevo con los mismos
 * datos y repuntaba el proyecto hacia él, dejando el anterior huérfano en la
 * lista de Contactos. Sólo se notaba al abrir esa lista y verla llena de
 * copias del mismo cliente.
 *
 * El `codigo` no se recalcula al actualizar: es el identificador visible del
 * contacto y cambiarlo porque se corrigió un apellido rompería la referencia
 * que el usuario ya tiene anotada.
 */
async function resolverContacto(
  tx: Cliente,
  payload: GuardarProyectoInput,
  contactoIdActual?: string
): Promise<string> {
  const { datosContacto } = payload;

  // El usuario eligió explícitamente otro contacto del selector del Paso 1:
  // manda esa elección, incluso si el proyecto ya tenía otro.
  if (datosContacto.contactoExistenteId) {
    const existente = await tx.contacto.findUnique({ where: { id: datosContacto.contactoExistenteId } });
    if (!existente || existente.deletedAt) throw new NoEncontradoError('Contacto');
    return existente.id;
  }

  if (contactoIdActual) {
    await tx.contacto.update({ where: { id: contactoIdActual }, data: camposContacto(datosContacto) });
    return contactoIdActual;
  }

  const nombreCompleto = [datosContacto.nombre, datosContacto.apellidoPaterno, datosContacto.apellidoMaterno]
    .filter(Boolean)
    .join(' ');

  const contacto = await tx.contacto.create({
    data: {
      codigo: generarCodigoAbreviado(nombreCompleto, String(Date.now()).slice(-6)),
      ...camposContacto(datosContacto),
    },
  });

  return contacto.id;
}

/**
 * `estructuraCongelada`: id y precio de la estructura de la cotización vigente. Si
 * el payload sigue apuntando a esa misma estructura se conserva **su precio de
 * entonces** en vez del del catálogo: re-guardar un proyecto no debe cambiar el
 * total porque el catálogo se actualizó después.
 */
async function construirSnapshotCotizacion(
  tx: Cliente,
  payload: GuardarProyectoInput,
  estructuraCongelada?: { id: string; precio: number } | null
) {
  const factoresRaw = await tx.factoresCalculo.findUnique({ where: { id: '1' } });
  if (!factoresRaw) throw new ErrorApi('SIN_CONFIGURAR', 'Los factores de cálculo no están configurados', 500);
  const factores = { ...factoresRaw, factoresEstacionales: JSON.parse(factoresRaw.factoresEstacionales) as number[] };

  const panel = payload.equipo.panelClave
    ? await tx.panel.findUnique({ where: { clave: payload.equipo.panelClave } })
    : null;
  const inversores = await resolverInversores(tx, payload.equipo.inversores);
  const estructura = payload.otrosCargos.estructuraId
    ? await tx.estructura.findUnique({ where: { id: payload.otrosCargos.estructuraId } })
    : null;

  const precioEstructuraAplicado =
    estructuraCongelada && estructura && estructura.id === estructuraCongelada.id
      ? estructuraCongelada.precio
      : (estructura?.precio ?? 0);

  const { consumoPromedioKwh, pagoPromedioCFE } = calcularPromedios(payload.datosProyecto.consumos);

  const dimensionamiento = calcularDimensionamiento({
    panel: panel ?? undefined,
    cantPaneles: payload.equipo.cantPaneles,
    consumoPromedioKwh,
    pagoPromedioCFE,
    factores,
  });

  const totales = calcularTotalesCotizacion({
    conceptos: payload.otrosCargos.conceptos,
    cargosEditables: payload.otrosCargos.cargosEditables,
    precioEstructura: precioEstructuraAplicado,
    descuento5: payload.otrosCargos.descuento5,
    descuento10: payload.otrosCargos.descuento10,
    incluirIva: payload.otrosCargos.incluirIva,
    ivaPorcentaje: factores.ivaPorcentaje,
  });

  const multiplicadorAnual = payload.datosProyecto.periodo === 'Bimestral' ? 6 : 12;
  const ahorroAnual = dimensionamiento.ahorro * multiplicadorAnual;

  const ambiental = calcularBeneficiosAmbientales(
    dimensionamiento.produccion,
    payload.datosProyecto.periodo,
    factores.factorCo2,
    factores.factorArboles,
    factores.factorKmAuto
  );

  const roiTexto = calcularROI(totales.granTotal, ahorroAnual);
  const tirPorcentaje = calcularTIR5Anos(totales.granTotal, ahorroAnual, factores.inflacionCfe);

  return {
    panel,
    inversores,
    estructura,
    precioEstructuraAplicado,
    consumoPromedioKwh,
    pagoPromedioCFE,
    dimensionamiento,
    totales,
    ahorroAnual,
    ambiental,
    roiTexto,
    tirPorcentaje,
  };
}

/** Resuelve el slug de fase a su fila. Falla claro si la fase no existe. */
async function resolverFase(tx: Cliente, faseSlug: string) {
  const fase = await tx.funnelFase.findUnique({ where: { slug: faseSlug } });
  if (!fase || fase.deletedAt) throw new NoEncontradoError(`Fase ${faseSlug}`);
  return fase;
}

export async function guardarProyecto(
  prisma: PrismaClient,
  payload: GuardarProyectoInput,
  proyectoIdExistente?: string
) {
  return prisma.$transaction(async (tx) => {
    // Se lee antes que nada: `resolverContacto` necesita saber a qué contacto
    // apunta ya el proyecto para actualizarlo en vez de crear uno nuevo.
    const existente = proyectoIdExistente
      ? await tx.proyecto.findUnique({ where: { id: proyectoIdExistente } })
      : null;
    if (proyectoIdExistente && (!existente || existente.deletedAt)) {
      throw new NoEncontradoError('Proyecto');
    }

    const contactoId = await resolverContacto(tx, payload, existente?.contactoId);
    const vigente = existente
      ? await tx.cotizacion.findFirst({
          where: { proyectoId: existente.id },
          orderBy: { version: 'desc' },
          select: { estructuraId: true, estructuraPrecio: true },
        })
      : null;
    const snapshot = await construirSnapshotCotizacion(
      tx,
      payload,
      vigente?.estructuraId ? { id: vigente.estructuraId, precio: vigente.estructuraPrecio } : null
    );
    const fase = await resolverFase(tx, payload.faseSlug);

    const datosProyecto = {
      contactoId,
      nombre: payload.datosProyecto.nombreProyecto,
      localidadConsumo: payload.datosProyecto.localidadConsumo,
      hilos: payload.datosProyecto.hilos,
      nombreRecibo: payload.datosProyecto.nombreRecibo,
      numeroServicio: payload.datosProyecto.numeroServicio,
      direccion: payload.datosProyecto.direccion,
      codigoPostal: payload.datosProyecto.codigoPostal,
      numeroMedidor: payload.datosProyecto.numeroMedidor,
      tarifa: payload.datosProyecto.tarifaSeleccionada,
      usarNuevaTarifa: payload.datosProyecto.usarNuevaTarifa,
      ivaCfe: payload.datosProyecto.ivaCFE,
      aplicarDac: payload.datosProyecto.aplicarDac,
      aplicarDap: payload.datosProyecto.aplicarDap,
      porcentajeDap: payload.datosProyecto.porcentajeDap,
      periodo: payload.datosProyecto.periodo,
      fechaInicio: payload.datosProyecto.fechaInicio,
      faseId: fase.id,
      pasoActual: payload.pasoActual,
    };

    let proyectoId: string;
    let siguienteVersion = 1;

    if (proyectoIdExistente) {
      await tx.proyecto.update({ where: { id: proyectoIdExistente }, data: datosProyecto });
      await tx.consumoPeriodo.deleteMany({ where: { proyectoId: proyectoIdExistente } });
      proyectoId = proyectoIdExistente;

      const totalCotizaciones = await tx.cotizacion.count({ where: { proyectoId } });
      siguienteVersion = totalCotizaciones + 1;
    } else {
      const codigo = generarCodigoAbreviado(
        payload.datosProyecto.nombreProyecto || 'proyecto',
        String(Date.now()).slice(-6)
      );
      const nuevoProyecto = await tx.proyecto.create({ data: { codigo, ...datosProyecto } });
      proyectoId = nuevoProyecto.id;
    }

    await tx.consumoPeriodo.createMany({
      data: payload.datosProyecto.consumos.map((consumo, orden) => ({
        proyectoId,
        orden,
        inicioStr: consumo.inicioStr,
        terminoStr: consumo.terminoStr,
        kwh: Number(consumo.kwh) || 0,
        pago: Number(consumo.pago) || 0,
      })),
    });

    // Las columnas inversor* de Cotizacion son el formato de un solo inversor
    // de antes del selector múltiple; se siguen llenando con el primero de la
    // lista para que un instalador anterior pueda revertirse sin perder datos.
    const primerInversor = snapshot.inversores[0];

    const cotizacion = await tx.cotizacion.create({
      data: {
        proyectoId,
        version: siguienteVersion,
        panelId: snapshot.panel?.id,
        panelClave: snapshot.panel?.clave ?? '',
        panelNombre: snapshot.panel?.nombre ?? '',
        panelWatts: snapshot.panel?.watts ?? 0,
        cantPaneles: payload.equipo.cantPaneles,
        inversorId: primerInversor?.catalogo.id,
        inversorClave: primerInversor?.catalogo.clave ?? '',
        inversorNombre: primerInversor?.catalogo.nombre ?? '',
        inversorWattsMax: primerInversor?.catalogo.wattsMax ?? 0,
        cantInversores: primerInversor?.seleccion.cantidad ?? 0,
        tipoEquipoInversor: primerInversor?.seleccion.tipoEquipo ?? TIPO_EQUIPO_INVERSOR_POR_DEFECTO,
        estructuraId: snapshot.estructura?.id,
        estructuraNombre: snapshot.estructura?.nombre ?? '',
        estructuraPrecio: snapshot.estructura ? snapshot.precioEstructuraAplicado : 0,
        tamanoSistemaW: snapshot.dimensionamiento.tamanoSistema,
        produccionPeriodo: snapshot.dimensionamiento.produccion,
        autoconsumoPct: snapshot.dimensionamiento.autoconsumo,
        nuevoPago: snapshot.dimensionamiento.nuevoPago,
        ahorroPeriodo: snapshot.dimensionamiento.ahorro,
        ahorroAnual: snapshot.ahorroAnual,
        subtotalGeneral: snapshot.totales.subtotalGeneral,
        montoDescuento: snapshot.totales.montoDescuento,
        subtotalConDescuento: snapshot.totales.subtotalConDescuento,
        montoIva: snapshot.totales.montoIVA,
        granTotal: snapshot.totales.granTotal,
        roiTexto: snapshot.roiTexto,
        tirPorcentaje: snapshot.tirPorcentaje,
        kgCo2: snapshot.ambiental.kgCO2,
        arboles: snapshot.ambiental.arboles,
        kmAuto: snapshot.ambiental.kmAuto,
        metodoPrecio: payload.otrosCargos.metodoPrecio,
        metodoPago: payload.otrosCargos.metodoPago,
        observaciones: payload.otrosCargos.observaciones,
        tipoMoneda: payload.otrosCargos.tipoMoneda,
        valorDolar: payload.otrosCargos.valorDolar,
        incluirIva: payload.otrosCargos.incluirIva,
        ocultarDesglose: payload.otrosCargos.ocultarDesglose,
        descuento5: payload.otrosCargos.descuento5,
        descuento10: payload.otrosCargos.descuento10,
        conceptos: {
          create: payload.otrosCargos.conceptos.map((concepto, orden) => ({
            concepto: concepto.concepto,
            costoBase: concepto.costoBase,
            margenPorcentaje: concepto.margenPorcentaje,
            orden,
          })),
        },
        cargos: {
          create: payload.otrosCargos.cargosEditables.map((cargo, orden) => ({
            nombre: cargo.nombre,
            monto: cargo.monto,
            margenPorcentaje: cargo.margenPorcentaje,
            orden,
          })),
        },
        inversores: {
          create: snapshot.inversores.map(({ catalogo, seleccion }, orden) => ({
            inversorId: catalogo.id,
            clave: catalogo.clave,
            nombre: catalogo.nombre,
            wattsMax: catalogo.wattsMax,
            tipoEquipo: seleccion.tipoEquipo,
            cantidad: seleccion.cantidad,
            precioUnitario: catalogo.precioUnitario,
            orden,
          })),
        },
      },
      include: { conceptos: true, cargos: true, inversores: { orderBy: { orden: 'asc' } } },
    });

    return obtenerProyectoHidratado(tx, proyectoId, cotizacion.id);
  });
}

export async function obtenerProyectoHidratado(tx: Cliente, proyectoId: string, cotizacionId?: string) {
  const proyecto = await tx.proyecto.findUnique({
    where: { id: proyectoId },
    include: {
      contacto: true,
      fase: true,
      consumos: { orderBy: { orden: 'asc' } },
      cotizaciones: {
        where: cotizacionId ? { id: cotizacionId } : undefined,
        orderBy: { version: 'desc' },
        take: 1,
        include: {
          conceptos: { orderBy: { orden: 'asc' } },
          cargos: { orderBy: { orden: 'asc' } },
          inversores: { orderBy: { orden: 'asc' } },
        },
      },
    },
  });
  if (!proyecto || proyecto.deletedAt) throw new NoEncontradoError('Proyecto');
  return proyecto;
}

export { construirSnapshotCotizacion };
