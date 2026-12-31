'use client';

import React from 'react';
import Card from './Card';
import { panelesData, inversoresData } from '../../constants';
import type { RenglonInversor } from '../../types';

interface ResumenEquipoProps {
  panelKey?: string;
  cantPaneles?: number | '';
  renglonesInversor?: RenglonInversor[];
  tamanoSistema?: number;
  produccion?: number;
  autoconsumo?: number;
  periodo?: string;
}

/** Los nombres del catálogo vienen como "Marca, Modelo". */
function partirNombre(nombre: string, marcaPorDefecto: string) {
  const partes = nombre.split(',');
  return {
    marca: partes[0]?.trim() || marcaPorDefecto,
    modelo: partes[1]?.trim() || nombre,
  };
}

export default function ResumenEquipo({
  panelKey = '',
  cantPaneles = 0,
  renglonesInversor = [],
  tamanoSistema = 0,
  produccion = 0,
  autoconsumo = 0,
  periodo = 'Bimestral',
}: ResumenEquipoProps) {
  const panel = panelKey ? panelesData[panelKey] : undefined;

  const numPaneles = Number(cantPaneles) || 0;

  const { marca: marcaPanel, modelo: modeloPanel } = partirNombre(
    panel?.nombre || 'No seleccionado',
    'Solar'
  );

  // Un proyecto puede llevar varios equipos de conversión; se listan todos.
  // Sin ninguno capturado se deja un renglón "No seleccionado", como antes.
  const equipos = (renglonesInversor.length > 0 ? renglonesInversor : [null]).map((renglon, indice) => {
    const data = renglon?.clave ? inversoresData[renglon.clave] : undefined;
    return {
      id: renglon?.id ?? `sin-inversor-${indice}`,
      tipoEquipo: renglon?.tipoEquipo ?? 'Inversor',
      cantidad: Number(renglon?.cantidad) || 0,
      ...partirNombre(data?.nombre || 'No seleccionado', 'Growatt'),
    };
  });

  // Área estimada: ~2.795 m² por panel de alta potencia (ej. 600W+)
  const areaAprox = numPaneles > 0 ? (numPaneles * 2.795).toFixed(2) : '0';
  const unidadPeriodo = periodo === 'Bimestral' ? 'bimestre' : 'mes';

  return (
    <Card title="Información de equipo">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs md:text-sm text-gray-700">
        {/* COLUMNA 1: PANELES Y SISTEMA */}
        <div className="space-y-2.5">
          <p className="flex justify-between border-b border-gray-50 pb-1">
            <strong className="text-gray-500 font-medium">Modelo del panel:</strong>
            <span className="font-semibold text-gray-800 text-right truncate max-w-[220px]" title={modeloPanel}>
              {modeloPanel}
            </span>
          </p>
          <p className="flex justify-between border-b border-gray-50 pb-1">
            <strong className="text-gray-500 font-medium">Marca:</strong>
            <span className="font-semibold text-gray-800">{marcaPanel}</span>
          </p>
          <p className="flex justify-between border-b border-gray-50 pb-1">
            <strong className="text-gray-500 font-medium">Cantidad:</strong>
            <span className="font-bold text-[#00388d]">{numPaneles}</span>
          </p>
          <p className="flex justify-between border-b border-gray-50 pb-1">
            <strong className="text-gray-500 font-medium">Potencia:</strong>
            <span className="font-semibold text-gray-800">{panel ? `${panel.watts} W` : '0 W'}</span>
          </p>
          <p className="flex justify-between border-b border-gray-50 pb-1">
            <strong className="text-gray-500 font-medium">Producción del sistema:</strong>
            <span className="font-bold text-gray-800">
              {produccion.toLocaleString('es-MX', { maximumFractionDigits: 2 })} kWh/{unidadPeriodo}
            </span>
          </p>
          <p className="flex justify-between border-b border-gray-50 pb-1">
            <strong className="text-gray-500 font-medium">Área aprox.:</strong>
            <span className="font-semibold text-gray-800">{areaAprox} m²</span>
          </p>
          <p className="flex justify-between">
            <strong className="text-gray-500 font-medium">Tamaño del sistema:</strong>
            <span className="font-bold text-[#00388d]">
              {tamanoSistema > 0 ? `${tamanoSistema.toLocaleString('en-US')} W` : '0 W'}
            </span>
          </p>
        </div>

        {/* COLUMNA 2: INVERSORES Y RENDIMIENTO */}
        <div className="space-y-2.5">
          {equipos.map((equipo) => (
            <div key={equipo.id} className="space-y-2.5">
              <p className="flex justify-between border-b border-gray-50 pb-1">
                <strong className="text-gray-500 font-medium">Modelo de {equipo.tipoEquipo.toLowerCase()}:</strong>
                <span className="font-semibold text-gray-800 text-right truncate max-w-[220px]" title={equipo.modelo}>
                  {equipo.modelo}
                </span>
              </p>
              <p className="flex justify-between border-b border-gray-50 pb-1">
                <strong className="text-gray-500 font-medium">Marca:</strong>
                <span className="font-semibold text-gray-800">{equipo.marca}</span>
              </p>
              <p className="flex justify-between border-b border-gray-50 pb-1">
                <strong className="text-gray-500 font-medium">Cantidad:</strong>
                <span className="font-bold text-[#00388d]">{equipo.cantidad}</span>
              </p>
            </div>
          ))}
          <p className="flex justify-between">
            <strong className="text-gray-500 font-medium">Porcentaje de autoconsumo:</strong>
            <span className="font-bold text-[#2dd4bf] text-sm">
              {autoconsumo.toFixed(2)}%
            </span>
          </p>
        </div>
      </div>
    </Card>
  );
}
