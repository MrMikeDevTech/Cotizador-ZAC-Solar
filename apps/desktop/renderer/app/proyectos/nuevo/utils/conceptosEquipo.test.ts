import { describe, expect, test } from 'bun:test';
import { CONCEPTOS_COTIZACION_DEFECTO as DEFECTO_WIZARD } from '../constants';
import type { InversorData, RenglonInversor } from '../types';
import {
  costoBaseInversores,
  esConceptoDeInversores,
  esConceptoDePaneles,
  precioBasePorPanel,
} from './conceptosEquipo.ts';

describe('conceptos de equipo', () => {
  test('proyecto nuevo: se reconocen por id de plantilla', () => {
    expect(esConceptoDePaneles({ id: '1', concepto: 'Lo que sea' })).toBe(true);
    expect(esConceptoDeInversores({ id: '2', concepto: 'Lo que sea' })).toBe(true);
  });

  test('proyecto reabierto: id uuid, se reconocen por nombre', () => {
    const uuid = '0b9c6c1e-5f7a-4f43-9b3e-1a2b3c4d5e6f';
    expect(esConceptoDePaneles({ id: uuid, concepto: 'Precio de paneles' })).toBe(true);
    expect(esConceptoDeInversores({ id: uuid, concepto: ' precio  de INVERSORES ' })).toBe(true);
  });

  test('no confunde paneles con inversores ni con otros conceptos', () => {
    const uuid = '0b9c6c1e-5f7a-4f43-9b3e-1a2b3c4d5e6f';
    expect(esConceptoDePaneles({ id: uuid, concepto: 'Precio de inversores' })).toBe(false);
    expect(esConceptoDeInversores({ id: uuid, concepto: 'Precio de paneles' })).toBe(false);
    expect(esConceptoDePaneles({ id: uuid, concepto: 'Soporte para paneles' })).toBe(false);
    expect(esConceptoDePaneles({ id: '3', concepto: 'Mano de obra' })).toBe(false);
  });
});

describe('costo base del concepto de inversores', () => {
  const catalogo: Record<string, InversorData> = {
    growatt5k: {
      clave: 'growatt5k',
      nombre: 'Growatt, 5 kW',
      wattsMax: 5000,
      precioUnitario: 13500,
      tipoEquipo: 'Inversor',
    },
    hoymiles2k: {
      clave: 'hoymiles2k',
      nombre: 'Hoymiles, 2 kW',
      wattsMax: 2000,
      precioUnitario: 7200,
      tipoEquipo: 'Microinversor',
    },
  };

  const renglon = (datos: Partial<RenglonInversor>): RenglonInversor => ({
    id: 'r',
    clave: '',
    cantidad: '',
    tipoEquipo: 'Inversor',
    ...datos,
  });

  test('un solo renglón: precio unitario por cantidad', () => {
    expect(costoBaseInversores([renglon({ clave: 'growatt5k', cantidad: 2 })], catalogo)).toBe(27000);
  });

  test('varios renglones: suma inversor y microinversor', () => {
    const renglones = [
      renglon({ id: '1', clave: 'growatt5k', cantidad: 1 }),
      renglon({ id: '2', clave: 'hoymiles2k', cantidad: 3, tipoEquipo: 'Microinversor' }),
    ];
    expect(costoBaseInversores(renglones, catalogo)).toBe(13500 + 7200 * 3);
  });

  test('los renglones sin modelo, sin cantidad o fuera del catálogo no suman', () => {
    const renglones = [
      renglon({ id: '1', clave: 'growatt5k', cantidad: 1 }),
      renglon({ id: '2' }),
      renglon({ id: '3', clave: 'descatalogado', cantidad: 4 }),
      renglon({ id: '4', clave: 'hoymiles2k' }),
    ];
    expect(costoBaseInversores(renglones, catalogo)).toBe(13500);
  });

  test('sin renglones el costo es cero', () => {
    expect(costoBaseInversores([], catalogo)).toBe(0);
  });
});

describe('conceptos que se cobran por panel', () => {
  const uuid = '0b9c6c1e-5f7a-4f43-9b3e-1a2b3c4d5e6f';

  test('precios base por panel: eléctrico 1,090, mano de obra 950, estructura de aluminio 1,050', () => {
    expect(precioBasePorPanel({ id: '3', concepto: 'Precio material eléctrico' })).toBe(1090);
    expect(precioBasePorPanel({ id: '4', concepto: 'Mano de obra' })).toBe(950);
    expect(precioBasePorPanel({ id: '5', concepto: 'Estructura de aluminio' })).toBe(1050);
  });

  test('en un proyecto reabierto (ids uuid) se reconocen por nombre', () => {
    expect(precioBasePorPanel({ id: uuid, concepto: 'Mano de obra' })).toBe(950);
    expect(precioBasePorPanel({ id: uuid, concepto: ' estructura  de ALUMINIO' })).toBe(1050);
  });

  test('paneles, inversores y conceptos ajenos no son por panel', () => {
    expect(precioBasePorPanel({ id: '1', concepto: 'Precio de paneles' })).toBeNull();
    expect(precioBasePorPanel({ id: '2', concepto: 'Precio de inversores' })).toBeNull();
    expect(precioBasePorPanel({ id: uuid, concepto: 'Flete' })).toBeNull();
  });

  test('los conceptos por defecto del wizard incluyen la estructura de aluminio, con el precio de un panel', () => {
    const porNombre = Object.fromEntries(DEFECTO_WIZARD.map((c) => [c.concepto, c.costoBase]));
    expect(porNombre['Precio material eléctrico']).toBe(1090);
    expect(porNombre['Mano de obra']).toBe(950);
    expect(porNombre['Estructura de aluminio']).toBe(1050);
  });
});
