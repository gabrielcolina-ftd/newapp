// worker.js - ejecuta el procesamiento pesado de Excel en un hilo separado.
// Este worker recibe el archivo, lo parsea con SheetJS y agrega datos por tienda.
importScripts('https://cdn.sheetjs.com/xlsx-latest/package/dist/xlsx.full.min.js');

function normalizeKey(value) {
  return String(value || '').trim().toUpperCase().replace(/\s+/g, '_');
}

function* rowIterator(sheet) {
  const ref = sheet['!ref'];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  if (range.s.r > range.e.r) return;

  const headers = [];
  for (let C = range.s.c; C <= range.e.c; ++C) {
    const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r, c: C })];
    headers[C] = cell ? normalizeKey(cell.v) : `COL_${C}`;
  }

  for (let R = range.s.r + 1; R <= range.e.r; ++R) {
    const row = {};
    let hasValue = false;

    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cell = sheet[XLSX.utils.encode_cell({ r: R, c: C })];
      const value = cell ? cell.v : '';
      row[headers[C]] = value;
      if (value !== '' && value != null) hasValue = true;
    }

    if (hasValue) yield row;
  }
}

function numeric(value) {
  return Number(value || 0) || 0;
}

function processRow(row, agg, metersByCode) {
  const code = String(row.CODIGO_DE_TIENDA || row.COD_TIENDA || row.NOMBRE_DE_TIENDA || '').trim();
  if (!code) return null;

  const current = agg[code] || {
    codigo: code,
    tienda: String(row.NOMBRE_DE_TIENDA || row.TIENDA || code),
    ciudad: String(row.CIUDAD || 'N/A'),
    division: String(row.DIVISION || 'Sin División'),
    venta_mes_total_usd: 0,
    ventas_en_unidades: 0,
    costo_total: 0,
    margen_total: 0,
    filas: 0,
    metros_total: 0
  };

  current.venta_mes_total_usd += numeric(row.VENTAS_EN_VALORES);
  current.ventas_en_unidades += numeric(row.VENTAS_EN_UNIDADES);
  current.costo_total += numeric(row.COSTO_TOTAL);
  current.margen_total += numeric(row.MARGEN_BRUTO_DE_LA_VENTA);
  current.filas += 1;

  const inputMeters = numeric(row.METROS_LINEALES || row.METROS || row.TAMAÑO || row.METROS_TOTALES || row.M2);
  if (metersByCode && metersByCode[code] != null) {
    current.metros_total = metersByCode[code];
  } else {
    current.metros_total += inputMeters;
  }

  agg[code] = current;
  return current;
}

onmessage = async (event) => {
  const { type, file, metersByCode } = event.data;
  if (type !== 'process') return;

  try {
    const arrayBuffer = await file.arrayBuffer();
    const wb = XLSX.read(arrayBuffer, { type: 'array' });
    const agg = {};
    let processedCount = 0;

    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;

      for (const row of rowIterator(sheet)) {
        processRow(row, agg, metersByCode);
        processedCount += 1;

        if (processedCount % 5000 === 0) {
          postMessage({ type: 'progress', processed: processedCount });
        }
      }
    }

    const stores = Object.values(agg).map((s) => ({
      ...s,
      margen_promedio: s.filas ? s.margen_total / s.filas : 0,
      usd_por_metro_mes: s.metros_total ? s.venta_mes_total_usd / s.metros_total : null
    }));

    postMessage({ type: 'done', stores });
  } catch (error) {
    console.error('Worker error:', error);
    postMessage({ type: 'error', error: String(error) });
  }
};
