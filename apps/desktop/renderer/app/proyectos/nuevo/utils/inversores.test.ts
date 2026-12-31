import { describe, expect, test } from 'bun:test';
import type { RenglonInversor } from '../types';
import {
  crearRenglonInversor,
  firmaInversores,
  renglonesAPayload,
  renglonesDesdeCotizacion,
} from './inversores.ts';

const renglon = (datos: Partial<RenglonInversor>): RenglonInversor => ({
  id: 'r',
  clave: '',
  cantidad: '',
  tipoEquipo: 'Inversor',
  ...datos,
});

describe('renglón nuevo', () => {
  test('arranca vacío, con el tipo indicado y un id propio', () => {
    const nuevo = crearRenglonInversor('Microinversor');
    expect(nuevo.clave).toBe('');
    expect(nuevo.cantidad).toBe('');
    expect(nuevo.tipoEquipo).toBe('Microinversor');
    expect(nuevo.id).not.toBe(crearRenglonInversor('Microinversor').id);
  });

  test('sin tipo indicado es un inversor', () => {
    expect(crearRenglonInversor().tipoEquipo).toBe('Inversor');
  });
});

describe('payload de inversores', () => {
  test('manda clave, cantidad y tipo de cada renglón', () => {
    const renglones = [
      renglon({ id: '1', clave: 'growatt5k', cantidad: 1 }),
      renglon({ id: '2', clave: 'hoymiles2k', cantidad: 3, tipoEquipo: 'Microinversor' }),
    ];
    expect(renglonesAPayload(renglones)).toEqual([
      { clave: 'growatt5k', cantidad: 1, tipoEquipo: 'Inversor' },
      { clave: 'hoymiles2k', cantidad: 3, tipoEquipo: 'Microinversor' },
    ]);
  });

  test('descarta los renglones sin modelo y normaliza la cantidad vacía a 0', () => {
    const renglones = [renglon({ id: '1' }), renglon({ id: '2', clave: 'growatt5k' })];
    expect(renglonesAPayload(renglones)).toEqual([
      { clave: 'growatt5k', cantidad: 0, tipoEquipo: 'Inversor' },
    ]);
  });
});

describe('rehidratación de un proyecto guardado', () => {
  test('usa la lista de inversores de la cotización, en su orden', () => {
    const renglones = renglonesDesdeCotizacion({
      inversores: [
        { clave: 'growatt5k', cantidad: 1, tipoEquipo: 'Inversor' },
        { clave: 'hoymiles2k', cantidad: 4, tipoEquipo: 'Microinversor' },
      ],
      inversorClave: 'growatt5k',
      cantInversores: 1,
      tipoEquipoInversor: 'Inversor',
    });
    expect(renglones.map(({ clave, cantidad, tipoEquipo }) => ({ clave, cantidad, tipoEquipo }))).toEqual([
      { clave: 'growatt5k', cantidad: 1, tipoEquipo: 'Inversor' },
      { clave: 'hoymiles2k', cantidad: 4, tipoEquipo: 'Microinversor' },
    ]);
  });

  test('sin lista, rearma un renglón con las columnas viejas', () => {
    const renglones = renglonesDesdeCotizacion({
      inversores: [],
      inversorClave: 'hoymiles2k',
      cantInversores: 12,
      tipoEquipoInversor: 'Microinversor',
    });
    expect(renglones).toHaveLength(1);
    expect(renglones[0]!.clave).toBe('hoymiles2k');
    expect(renglones[0]!.cantidad).toBe(12);
    expect(renglones[0]!.tipoEquipo).toBe('Microinversor');
  });

  test('un tipo de equipo antiguo o ausente se trata como inversor', () => {
    const renglones = renglonesDesdeCotizacion({
      inversorClave: 'growatt5k',
      cantInversores: 1,
      tipoEquipoInversor: null,
    });
    expect(renglones[0]!.tipoEquipo).toBe('Inversor');
  });

  test('sin ningún dato deja un renglón vacío: el paso nunca se queda sin bloque', () => {
    const renglones = renglonesDesdeCotizacion({ inversores: null, inversorClave: '' });
    expect(renglones).toHaveLength(1);
    expect(renglones[0]!.clave).toBe('');
  });

  test('cada renglón rehidratado recibe un id distinto', () => {
    const renglones = renglonesDesdeCotizacion({
      inversores: [
        { clave: 'growatt5k', cantidad: 1, tipoEquipo: 'Inversor' },
        { clave: 'growatt5k', cantidad: 2, tipoEquipo: 'Inversor' },
      ],
    });
    expect(renglones[0]!.id).not.toBe(renglones[1]!.id);
  });
});

describe('firma del equipo de inversores', () => {
  test('cambia al cambiar modelo o cantidad', () => {
    const base = [renglon({ id: '1', clave: 'growatt5k', cantidad: 2 })];
    expect(firmaInversores(base)).not.toBe(firmaInversores([{ ...base[0]!, cantidad: 3 }]));
    expect(firmaInversores(base)).not.toBe(firmaInversores([{ ...base[0]!, clave: 'otro' }]));
  });

  test('no cambia al cambiar solo el tipo de equipo: no mueve ningún costo', () => {
    const base = renglon({ id: '1', clave: 'growatt5k', cantidad: 2 });
    expect(firmaInversores([base])).toBe(
      firmaInversores([{ ...base, tipoEquipo: 'Microinversor' }])
    );
  });

  test('distingue el orden y la cantidad de renglones', () => {
    const uno = renglon({ id: '1', clave: 'growatt5k', cantidad: 1 });
    const dos = renglon({ id: '2', clave: 'hoymiles2k', cantidad: 4 });
    expect(firmaInversores([uno, dos])).not.toBe(firmaInversores([dos, uno]));
    expect(firmaInversores([uno, dos])).not.toBe(firmaInversores([uno]));
  });

  test('un id nuevo no cambia la firma: no se recotiza por reordenar la UI', () => {
    const base = renglon({ id: '1', clave: 'growatt5k', cantidad: 2 });
    expect(firmaInversores([base])).toBe(firmaInversores([{ ...base, id: 'otro-id' }]));
  });
});
