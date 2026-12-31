import { describe, expect, test } from 'bun:test';
import {
  calcularEjeY,
  calcularPuntosGrafica,
  construirCotizacionLargaPdf,
  formatearDinero,
} from './cotizacionLargaPdf.ts';
import type { ProyectoCotizableLargo } from './cotizacionLargaPdf.ts';
import type { InversorCotizable } from './cotizacionPdf.ts';

/** Consumos del ejemplo de referencia (más reciente primero). */
const CONSUMOS = [
  { inicioStr: 'Mar 2026', terminoStr: 'May 2026', kwh: 400, pago: 828.36 },
  { inicioStr: 'Ene 2026', terminoStr: 'Mar 2026', kwh: 133, pago: 171.72 },
  { inicioStr: 'Nov 2025', terminoStr: 'Ene 2026', kwh: 104, pago: 133.55 },
  { inicioStr: 'Sep 2025', terminoStr: 'Nov 2025', kwh: 440, pago: 1057.37 },
  { inicioStr: 'Jul 2025', terminoStr: 'Sep 2025', kwh: 638, pago: 1875.78 },
  { inicioStr: 'May 2025', terminoStr: 'Jul 2025', kwh: 514, pago: 1308.67 },
];

function proyecto(consumos = CONSUMOS, montoIva = 0): ProyectoCotizableLargo {
  return {
    nombre: 'Casa Pérez',
    localidadConsumo: 'Monterrey',
    periodo: 'Bimestral',
    contacto: {
      nombre: 'Juan',
      apellidoPaterno: 'Pérez',
      apellidoMaterno: 'López',
      telefono: '555',
      celular: '',
      localidad: 'Monterrey',
      estado: 'NL',
      esEmpresa: false,
      razonSocial: '',
    },
    consumos,
    cotizaciones: [
      {
        panelNombre: 'Jinko, JKM615N-78HL4-V.',
        cantPaneles: 3,
        inversorNombre: 'Growatt, MIN 2500TL - X2',
        cantInversores: 1,
        estructuraNombre: 'Estructura',
        estructuraPrecio: 3600,
        tamanoSistemaW: 1845,
        produccionPeriodo: 430,
        subtotalGeneral: 33460.05,
        montoDescuento: 0,
        subtotalConDescuento: 33460.05,
        montoIva,
        granTotal: 33460.05 + montoIva,
        metodoPago: 'Contado',
        incluirIva: montoIva > 0,
        ocultarDesglose: false,
        descuento5: false,
        descuento10: false,
        conceptos: [
          { concepto: 'Precio de paneles', costoBase: 13200, margenPorcentaje: 0, orden: 0 },
          { concepto: 'Precio de inversores', costoBase: 9580.05, margenPorcentaje: 0, orden: 1 },
          { concepto: 'Mano de Obra', costoBase: 3600, margenPorcentaje: 0, orden: 2 },
        ],
        cargos: [{ nombre: 'Precio material eléctrico', monto: 3480, orden: 0 }],
      },
    ],
  };
}

const construir = (p = proyecto()) =>
  construirCotizacionLargaPdf({
    proyecto: p,
    empresa: null,
    fecha: new Date(2026, 5, 1),
    firmantePorDefecto: { nombre: 'María Fernanda Ruiz' },
    pagoMinimoCfe: 60,
  });

/** Proyecto con la lista de inversores que recibe hoy el documento. */
function proyectoCon(inversores: InversorCotizable[]): ProyectoCotizableLargo {
  const p = proyecto();
  p.cotizaciones[0].inversores = inversores;
  return p;
}

describe('equipo (hojas 4 y 5)', () => {
  test('marca y modelo salen del nombre de catálogo, nunca de la clave interna', () => {
    const d = construir();
    expect(d.panel).toEqual({ marca: 'Jinko', modelo: 'JKM615N-78HL4-V', cantidad: 3 });
    expect(d.inversores).toHaveLength(1);
    expect(d.inversores[0]).toMatchObject({
      marca: 'Growatt',
      modelo: 'MIN 2500TL - X2',
      cantidad: 1,
    });
  });

  test('sin lista de inversores se cae a las columnas sueltas (cotizaciones anteriores)', () => {
    const d = construir();
    expect(d.inversores).toEqual([
      { tipo: 'Inversor', marca: 'Growatt', modelo: 'MIN 2500TL - X2', cantidad: 1 },
    ]);
    expect(d.tituloInversores).toBe('Inversores');
    expect(d.conceptoGarantiaInversores).toBe('Inversor');
  });

  test('"Microinversor" se respeta y cualquier otro valor cae a "Inversor"', () => {
    const p = proyecto();
    p.cotizaciones[0].tipoEquipoInversor = 'Microinversor';
    expect(construir(p).inversores[0]!.tipo).toBe('Microinversor');
    expect(construir(p).tituloInversores).toBe('Microinversores');
    p.cotizaciones[0].tipoEquipoInversor = 'Otra cosa';
    expect(construir(p).inversores[0]!.tipo).toBe('Inversor');
  });

  test('dos inversores: un renglón cada uno, en el orden capturado', () => {
    const d = construir(
      proyectoCon([
        { nombre: 'Growatt, MIN 2500TL - X2', tipoEquipo: 'Inversor', cantidad: 1, precioUnitario: 7000, orden: 0 },
        { nombre: 'Hoymiles, HMS-2000', tipoEquipo: 'Inversor', cantidad: 2, precioUnitario: 1000, orden: 1 },
      ])
    );
    expect(d.inversores).toEqual([
      { tipo: 'Inversor', marca: 'Growatt', modelo: 'MIN 2500TL - X2', cantidad: 1 },
      { tipo: 'Inversor', marca: 'Hoymiles', modelo: 'HMS-2000', cantidad: 2 },
    ]);
  });

  test('equipo mezclado: cada renglón sale con SU tipo, no con uno de la cotización', () => {
    const p = proyectoCon([
      { nombre: 'Growatt, MIN 2500TL - X2', tipoEquipo: 'Inversor', cantidad: 1, precioUnitario: 7000, orden: 0 },
      { nombre: 'Hoymiles, HMS-2000', tipoEquipo: 'Microinversor', cantidad: 4, precioUnitario: 1200, orden: 1 },
    ]);
    // La columna vieja dice "Inversor" (es el primer renglón); no debe mandar
    // sobre el tipo del microinversor.
    p.cotizaciones[0].tipoEquipoInversor = 'Inversor';
    const d = construir(p);

    expect(d.inversores.map((i) => i.tipo)).toEqual(['Inversor', 'Microinversor']);
    expect(d.tituloInversores).toBe('Inversores y microinversores');
    expect(d.conceptoGarantiaInversores).toBe('Inversores y microinversores');
  });

  test('tres inversores, incluidos dos microinversores, conservan tipo y cantidad', () => {
    const d = construir(
      proyectoCon([
        { nombre: 'Growatt, MIN 2500TL - X2', tipoEquipo: 'Inversor', cantidad: 1, precioUnitario: 7000, orden: 0 },
        { nombre: 'Hoymiles, HMS-2000', tipoEquipo: 'Microinversor', cantidad: 4, precioUnitario: 1200, orden: 1 },
        { nombre: 'APsystems, DS3-L', tipoEquipo: 'Microinversor', cantidad: 2, precioUnitario: 1500, orden: 2 },
      ])
    );
    expect(d.inversores).toHaveLength(3);
    expect(d.inversores.map((i) => `${i.tipo}:${i.marca}:${i.cantidad}`)).toEqual([
      'Inversor:Growatt:1',
      'Microinversor:Hoymiles:4',
      'Microinversor:APsystems:2',
    ]);
  });

  test('solo microinversores: el título y el concepto de garantías van en ese idioma', () => {
    const d = construir(
      proyectoCon([
        { nombre: 'Hoymiles, HMS-2000', tipoEquipo: 'Microinversor', cantidad: 4, precioUnitario: 1200, orden: 0 },
        { nombre: 'APsystems, DS3-L', tipoEquipo: 'Microinversor', cantidad: 2, precioUnitario: 1500, orden: 1 },
      ])
    );
    expect(d.tituloInversores).toBe('Microinversores');
    expect(d.conceptoGarantiaInversores).toBe('Microinversor');
  });

  test('la lista llega ordenada aunque venga desordenada por `orden`', () => {
    const d = construir(
      proyectoCon([
        { nombre: 'B, Dos', tipoEquipo: 'Microinversor', cantidad: 2, orden: 1 },
        { nombre: 'A, Uno', tipoEquipo: 'Inversor', cantidad: 1, orden: 0 },
      ])
    );
    expect(d.inversores.map((i) => i.marca)).toEqual(['A', 'B']);
  });
});

describe('ubicación y método de pago (hoja 7)', () => {
  test('la ubicación es "Localidad, Estado" del contacto', () => {
    const p = proyecto();
    p.contacto = { ...p.contacto, localidad: 'Ixtapa de la Concepción', estado: 'Nayarit' };
    expect(construir(p).ubicacion).toBe('Ixtapa de la Concepción, Nayarit');
  });

  test('el método de pago elegido pasa tal cual, y vacío cae al valor por defecto', () => {
    const p = proyecto();
    p.cotizaciones[0].metodoPago = '50% Anticipo y 50% al finalizar';
    expect(construir(p).metodoPago).toBe('50% Anticipo y 50% al finalizar');
    p.cotizaciones[0].metodoPago = '';
    expect(construir(p).metodoPago).toBe('Contado / Transferencia');
  });
});

describe('pie de contacto', () => {
  test('sin empresa configurada usa nombre, dirección y teléfonos por defecto', () => {
    const { empresa } = construir();
    expect(empresa.nombre).toBe('ZAC Solar');
    expect(empresa.direccion).toBe('Zacualpan, Nayarit');
    expect(empresa.telefono).toBe('327-110-5784 / 327-112-8421');
  });

  test('con empresa configurada manda lo capturado; los campos vacíos caen al defecto', () => {
    const d = construirCotizacionLargaPdf({
      proyecto: proyecto(),
      empresa: {
        nombre: 'Solar del Norte',
        telefono: '  ',
        localidad: 'Tepic, Nayarit',
        email: 'hola@solar.mx',
        tituloCotizacion: '',
        introPlantilla: '',
        observaciones: '',
        firmaNombre: '',
        firmaPuesto: '',
      },
      fecha: new Date(2026, 5, 1),
      pagoMinimoCfe: 60,
    });
    expect(d.empresa).toMatchObject({
      nombre: 'Solar del Norte',
      correo: 'hola@solar.mx',
      direccion: 'Tepic, Nayarit',
      telefono: '327-110-5784 / 327-112-8421',
    });
  });
});

describe('formatearDinero', () => {
  test('el signo va antes del símbolo', () => {
    expect(formatearDinero(1057.37)).toBe('$1,057.37');
    expect(formatearDinero(-5141.97)).toBe('-$5,141.97');
  });

  test('un negativo que redondea a cero no imprime "-$0.00"', () => {
    expect(formatearDinero(-0.001)).toBe('$0.00');
  });
});

describe('geometría de las gráficas', () => {
  test('los ejes reproducen los del ejemplo de referencia', () => {
    expect(calcularEjeY(638, 10)).toEqual({ paso: 130, tope: 650 });
    expect(calcularEjeY(1875.78, 100)).toEqual({ paso: 400, tope: 2000 });
  });

  test('los puntos de consumo coinciden con los del ejemplo', () => {
    const cronologico = [514, 638, 440, 104, 133, 400];
    expect(calcularPuntosGrafica(cronologico, 650)).toBe(
      '85.0,58.0 141.7,30.9 198.4,74.1 255.1,147.4 311.8,141.1 368.5,82.8'
    );
  });

  test('con tope 0 no divide entre cero', () => {
    expect(calcularPuntosGrafica([0, 0], 0)).toBe('85.0,170.1 141.7,170.1');
    expect(calcularEjeY(0, 10).tope).toBeGreaterThan(0);
  });
});

describe('construirCotizacionLargaPdf', () => {
  test('hoja 1: totales y orden (más reciente primero)', () => {
    const d = construir();
    expect(d.consumoHistorico[0]).toMatchObject({ inicio: 'Mar 2026', kwh: '400' });
    expect(d.totalKwh).toBe('2,229');
    expect(d.totalPagoCfe).toBe('$5,375.45');
  });

  test('hoja 2: el eje X es cronológico (al revés que las tablas)', () => {
    const d = construir();
    expect(d.graficaConsumo.ejeX.map((e) => `${e.mes}-${e.anio}`)).toEqual([
      'May-25',
      'Jul-25',
      'Sep-25',
      'Nov-25',
      'Ene-26',
      'Mar-26',
    ]);
    expect(d.graficaConsumo.ejeY).toHaveLength(6);
    expect(d.graficaConsumo.ejeY[0]).toBe('650');
    expect(d.graficaConsumo.ejeY[5]).toBe('0');
    expect(d.graficaConsumo.puntosConsumo.split(' ')).toHaveLength(6);
  });

  test('hoja 3: una fila por periodo y el ahorro anual suma las filas', () => {
    const d = construir();
    expect(d.retornoInversion).toHaveLength(6);
    expect(d.retornoInversion[0]).toMatchObject({ inicio: 'Mar 2026', termino: 'May 2026' });
    // Sin escalones reales el cálculo es aproximado y se avisa.
    expect(d.usoTarifaReal).toBe(false);
  });

  test('hoja 6: la proyección admite ahorro negativo (no se maquilla a 0)', () => {
    // Consumos casi nulos: la inversión no se recupera en 5 años.
    const bajos = CONSUMOS.map((c) => ({ ...c, kwh: 60, pago: 70 }));
    const d = construir(proyecto(bajos));
    expect(d.proyeccion.ahorro.startsWith('-$')).toBe(true);
    expect(d.proyeccion.anios).toBe(5);
  });

  test('hoja 6: la TIR sale como porcentaje de calcularTIR5Anos, sin reescalar', () => {
    const d = construir();
    const valor = Number(d.proyeccion.tir.replace(/[^0-9.-]/g, ''));
    // Con la inversión del ejemplo (≈ $33 mil) y ahorros de miles al año, la TIR es de
    // un par de decenas por ciento; si se multiplicara dos veces rondaría el 1,000 %.
    expect(valor).toBeGreaterThanOrEqual(0);
    expect(valor).toBeLessThan(100);
  });

  test('hoja 7: el IVA va en su bloque, no como línea, y las líneas suman el subtotal', () => {
    const d = construir(proyecto(CONSUMOS, 5353.61));
    expect(d.cotizacion.lineas.some((l) => l.descripcion === 'IVA')).toBe(false);
    const suma = d.cotizacion.lineas.reduce((acc, l) => acc + l.importe, 0);
    expect(suma).toBeCloseTo(33460.05, 2);
    expect(d.cotizacion.iva).toBe('$5,353.61');
    expect(d.cotizacion.total).toBe('$38,813.66');
    expect(d.asesorNombre).toBe('María Fernanda Ruiz');
    expect(d.clienteNombre).toBe('Juan Pérez López');
  });

  test.each([1, 2, 3])(
    'hoja 7: con %i inversores las filas siguen sumando el subtotal, cada una con su tipo',
    (cantidad) => {
      const inversores: InversorCotizable[] = [
        { nombre: 'Growatt, MIN 2500TL - X2', tipoEquipo: 'Inversor', cantidad: 1, precioUnitario: 7000, orden: 0 },
        { nombre: 'Hoymiles, HMS-2000', tipoEquipo: 'Microinversor', cantidad: 4, precioUnitario: 1200, orden: 1 },
        { nombre: 'APsystems, DS3-L', tipoEquipo: 'Microinversor', cantidad: 2, precioUnitario: 1500, orden: 2 },
      ].slice(0, cantidad);

      const p = proyecto(CONSUMOS, 5353.61);
      p.cotizaciones[0].inversores = inversores;
      const d = construirCotizacionLargaPdf({
        proyecto: p,
        empresa: null,
        fecha: new Date(2026, 5, 1),
        pagoMinimoCfe: 60,
      });

      const deInversor = d.cotizacion.lineas.filter((l) => /^(Micro)?[Ii]nversor marca/.test(l.descripcion));
      expect(deInversor).toHaveLength(cantidad);
      expect(deInversor.map((l) => l.descripcion.split(' marca ')[0])).toEqual(
        inversores.map((i) => i.tipoEquipo)
      );
      const suma = d.cotizacion.lineas.reduce((acc, l) => acc + l.importe, 0);
      expect(Math.round(suma * 100) / 100).toBeCloseTo(33460.05, 2);
    }
  );

  test('menos de 6 periodos no rompe las gráficas ni las tablas', () => {
    const d = construir(proyecto(CONSUMOS.slice(0, 3)));
    expect(d.retornoInversion).toHaveLength(3);
    expect(d.graficaPagos.puntosHistorico.split(' ')).toHaveLength(3);
  });
});
