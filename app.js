// app.js - procesado en Worker para archivos grandes de Excel
// Este archivo controla la UI, la carga del archivo, la inicialización del worker y el render de resultados.

const fmtUSD = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 }).format(v);
// Elementos de la página
const chartCanvas = document.getElementById('scatterChart');
const fileInput = document.getElementById('fileInput');
const divisionSelect = document.getElementById('divisionSelect');
const citySelect = document.getElementById('citySelect');
const storeSelect = document.getElementById('storeSelect');
const kpis = document.getElementById('kpis');
const tableBody = document.getElementById('tableBody');
const searchInput = document.getElementById('searchInput');
const metersNotice = document.getElementById('metersNotice');
const insights = document.getElementById('insights');
const progressWrapper = document.getElementById('progressWrapper');
const progressBar = document.getElementById('progressBar');
const progressText = document.getElementById('progressText');

let stores = [];
let divisionsBench = {};
let currentWorker = null;
let lastMainFile = null;
let chart = null;

function normalizeRowKeys(row) {
  const result = {};
  for (const key of Object.keys(row)) {
    const normalized = String(key || '').trim().toUpperCase().replace(/\s+/g, '_');
    result[normalized] = row[key];
  }
  return result;
}

function showProgress(message, percent = 0) {
  progressWrapper.hidden = false;
  progressText.textContent = message;
  progressBar.style.width = `${Math.min(100, Math.max(0, percent))}%`;
}

function hideProgress() {
  progressWrapper.hidden = true;
  progressBar.style.width = '0%';
}

async function createWorker() {
  // Si la app se abre como archivo local (file://), el navegador puede bloquear directamente la carga del worker.
  // En ese caso cargamos el script como texto y creamos un blob para evitar problemas de CORS.
  if (window.location.protocol === 'file:') {
    console.debug('Creando worker desde file:// usando fetch y Blob');
    const response = await fetch('worker.js');
    if (!response.ok) {
      throw new Error(`No se pudo cargar worker.js (${response.status} ${response.statusText})`);
    }
    const source = await response.text();
    const blob = new Blob([source], { type: 'application/javascript' });
    return new Worker(URL.createObjectURL(blob));
  }

  console.debug('Creando worker directamente desde worker.js');
  return new Worker('worker.js');
}

function attachWorkerHandlers(worker) {
  // Maneja los mensajes del worker para mostrar progreso, resultados o errores.
  worker.onmessage = (event) => {
    const { type, processed, stores: resultStores, error } = event.data;
    if (type === 'progress') {
      console.debug(`Worker progreso: ${processed} filas procesadas`);
      showProgress(`Procesando ${processed.toLocaleString()} filas...`, 75);
      return;
    }
    if (type === 'done') {
      console.info('Procesamiento completado correctamente.');
      stores = resultStores;
      divisionsBench = buildBenchmarkMap(stores);
      metersNotice.style.display = stores.some((s) => s.metros_total > 0) ? 'none' : 'block';
      renderAll();
      hideProgress();
      return;
    }
    if (type === 'error') {
      console.error('Error en el worker:', error);
      hideProgress();
      progressText.textContent = 'Error al procesar el archivo.';
      alert(`Error al procesar el archivo: ${error}`);
    }
  };
}

async function initWorker() {
  if (currentWorker) {
    currentWorker.terminate();
  }
  currentWorker = await createWorker();
  attachWorkerHandlers(currentWorker);
}

function computeBenchmarks(storeList) {
  return storeList.reduce((acc, store) => {
    if (store.usd_por_metro_mes != null) {
      acc[store.division] = acc[store.division] || { sum: 0, count: 0 };
      acc[store.division].sum += store.usd_por_metro_mes;
      acc[store.division].count += 1;
    }
    return acc;
  }, {});
}

function buildBenchmarkMap(storeList) {
  const raw = computeBenchmarks(storeList);
  return Object.keys(raw).reduce((acc, division) => {
    const bucket = raw[division];
    acc[division] = bucket.count ? bucket.sum / bucket.count : null;
    return acc;
  }, {});
}

async function startProcessingFile(file) {
  if (!file) return;
  lastMainFile = file;

  console.info('Iniciando procesamiento de archivo:', file.name);
  showProgress('Preparando worker...', 10);

  if (!currentWorker) {
    try {
      await initWorker();
    } catch (error) {
      console.error('Fallo al inicializar el worker:', error);
      progressText.textContent = 'No se pudo iniciar el worker.';
      alert(`No se pudo inicializar el worker: ${error.message}`);
      return;
    }
  }

  showProgress('Iniciando procesamiento...', 25);
  currentWorker.postMessage({ type: 'process', file });
}

fileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  await startProcessingFile(file);
});

function renderAll() {
  renderFilters();
  renderKPIs();
  renderTable();
  renderChart();
  renderInsights();
}

function preserveSelection(selectElement, value) {
  if (!value) return;
  const option = Array.from(selectElement.options).find((item) => item.value === value);
  if (option) selectElement.value = value;
}

function renderFilters() {
  const prevDiv = divisionSelect.value;
  const prevCity = citySelect.value;
  const prevStore = storeSelect.value;

  const divisions = ['All', ...Array.from(new Set(stores.map((s) => s.division)))];
  fillSelect(divisionSelect, divisions);
  preserveSelection(divisionSelect, prevDiv);

  const cities = ['All', ...Array.from(new Set(stores.map((s) => s.ciudad)))];
  fillSelect(citySelect, cities);
  preserveSelection(citySelect, prevCity);

  const storeOptions = [{ v: 'All', t: 'All' }, ...stores.map((s) => ({ v: s.codigo, t: s.tienda }))];
  fillSelect(storeSelect, storeOptions);
  preserveSelection(storeSelect, prevStore);

  divisionSelect.onchange = renderAll;
  citySelect.onchange = renderAll;
  storeSelect.onchange = renderAll;
  searchInput.oninput = renderTable;
}

function fillSelect(selectElement, items) {
  selectElement.innerHTML = '';
  items.forEach((item) => {
    if (typeof item === 'string') {
      selectElement.appendChild(createOption(item, item));
      return;
    }
    selectElement.appendChild(createOption(item.v, item.t));
  });
}

function createOption(value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  return option;
}

function filteredStores() {
  const division = divisionSelect.value;
  const city = citySelect.value;
  const storeCode = storeSelect.value;
  return stores.filter(
    (store) =>
      (division === 'All' || store.division === division) &&
      (city === 'All' || store.ciudad === city) &&
      (storeCode === 'All' || store.codigo === storeCode)
  );
}

function renderKPIs() {
  const filtered = filteredStores();
  const totalVenta = filtered.reduce((sum, item) => sum + item.venta_mes_total_usd, 0);
  const usable = filtered.filter((item) => item.usd_por_metro_mes != null);
  const avgUsdM = usable.length ? usable.reduce((sum, item) => sum + item.usd_por_metro_mes, 0) / usable.length : null;
  const criticalCount = usable.reduce((count, item) => count + (classifyQuadrant(item) === 'CRITICA' ? 1 : 0), 0);

  kpis.innerHTML = '';
  kpis.appendChild(createKpi('Venta Total', fmtUSD(totalVenta)));
  kpis.appendChild(createKpi('USD/m Promedio', avgUsdM != null ? fmtUSD(avgUsdM) : 'N/A'));
  kpis.appendChild(createKpi('Tiendas Críticas', criticalCount));
  kpis.appendChild(createKpi('Benchmark estimado', fmtUSD(Object.values(divisionsBench).reduce((sum, value) => sum + (value || 0), 0))));
}

function createKpi(label, value) {
  const card = document.createElement('div');
  card.className = 'kpi';
  card.innerHTML = `<div class="label">${label}</div><div class="value">${value}</div>`;
  return card;
}

function classifyQuadrant(store) {
  if (store.usd_por_metro_mes == null) return 'N/A';
  const benchmark = divisionsBench[store.division] || averageBenchmark();
  if (!benchmark) return 'N/A';
  const deviation = ((store.usd_por_metro_mes - benchmark) / benchmark) * 100;
  if (deviation >= 15) return 'SUB-ESPACIADA';
  if (deviation >= 0) return 'EFICIENTE';
  if (deviation >= -15) return 'SOBRE-ESPACIADA';
  return 'CRITICA';
}

function averageBenchmark() {
  const values = Object.values(divisionsBench).filter((value) => value != null);
  if (!values.length) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function renderTable() {
  const rows = filteredStores().filter((store) => {
    const query = searchInput.value.trim().toLowerCase();
    return (
      !query ||
      store.tienda.toLowerCase().includes(query) ||
      store.codigo.toLowerCase().includes(query)
    );
  });

  const fragment = document.createDocumentFragment();
  rows.forEach((store) => {
    const row = document.createElement('div');
    row.className = 'table-row';

    const left = document.createElement('div');
    left.innerHTML = `<div><strong>${store.tienda}</strong><div style="font-size:12px;color:#64748b">${store.ciudad} · ${store.division}</div></div>`;

    const mid = document.createElement('div');
    mid.innerHTML = `<div style="text-align:center">${store.usd_por_metro_mes != null ? fmtUSD(store.usd_por_metro_mes) : 'N/A'}</div><div style="font-size:12px;color:#94a3b8;text-align:center">${store.metros_total ? `${store.metros_total}m` : ''}</div>`;

    const right = document.createElement('div');
    const quadrant = classifyQuadrant(store);
    right.innerHTML = `<div style="text-align:right"><span class="badge">${quadrant}</span></div>`;

    row.appendChild(left);
    row.appendChild(mid);
    row.appendChild(right);
    fragment.appendChild(row);
  });

  tableBody.innerHTML = '';
  tableBody.appendChild(fragment);
}

function renderChart() {
  const points = filteredStores()
    .filter((store) => store.usd_por_metro_mes != null)
    .sort((a, b) => b.venta_mes_total_usd - a.venta_mes_total_usd)
    .slice(0, 1200)
    .map((store) => ({
      x: store.metros_total || 0,
      y: store.usd_por_metro_mes,
      label: store.tienda,
      quad: classifyQuadrant(store)
    }));

  const dataset = {
    label: 'Tiendas',
    data: points,
    pointBackgroundColor: points.map((item) => colorForQuadrant(item.quad)),
    pointRadius: 6
  };

  if (chart) chart.destroy();
  chart = new Chart(chartCanvas.getContext('2d'), {
    type: 'scatter',
    data: { datasets: [dataset] },
    options: {
      plugins: {
        tooltip: {
          callbacks: {
            label(context) {
              const p = context.raw;
              return `${p.label} — ${fmtUSD(p.y)} / ${p.x}m`;
            }
          }
        }
      },
      scales: {
        x: { title: { display: true, text: 'Metros' } },
        y: { title: { display: true, text: 'USD/m' } }
      }
    }
  });
}

function colorForQuadrant(quadrant) {
  if (quadrant === 'SUB-ESPACIADA') return '#0ea5a6';
  if (quadrant === 'EFICIENTE') return '#10b981';
  if (quadrant === 'SOBRE-ESPACIADA') return '#f59e0b';
  if (quadrant === 'CRITICA') return '#ef4444';
  return '#94a3b8';
}

function renderInsights() {
  const rows = filteredStores();
  const criticalCount = rows.reduce((count, store) => count + (classifyQuadrant(store) === 'CRITICA' ? 1 : 0), 0);
  const recs = rows.slice(0, 6).map((store) => {
    const quadrant = classifyQuadrant(store);
    const benchmark = divisionsBench[store.division] || averageBenchmark();
    const deviation = benchmark ? ((store.usd_por_metro_mes - benchmark) / benchmark) * 100 : 0;
    return { tienda: store.tienda, quadrant, rec: getRecommendedChange(quadrant, deviation) };
  });

  insights.innerHTML = `<h3>Insights</h3><p>Tiendas críticas: <strong>${criticalCount}</strong></p><ul>${recs
    .map(
      (item) =>
        `<li><strong>${item.tienda}:</strong> ${item.quadrant} — ${item.rec.action}${item.rec.pct ? ` ${item.rec.pct}%` : ''}</li>`
    )
    .join('')}</ul>`;
}

function getRecommendedChange(quadrant, deviation) {
  if (quadrant === 'SOBRE-ESPACIADA') {
    let reduction = deviation / 2;
    if (reduction > -15) reduction = -15;
    if (reduction < -30) reduction = -30;
    return { action: 'REDUCIR lineal', pct: Math.abs(Math.round(reduction)) };
  }
  if (quadrant === 'SUB-ESPACIADA') {
    let increase = deviation / 2;
    if (increase < 15) increase = 15;
    if (increase > 35) increase = 35;
    return { action: 'AMPLIAR lineal', pct: Math.round(increase) };
  }
  if (quadrant === 'CRITICA') return { action: 'AUDITAR urgente', pct: 0 };
  return { action: 'MODELO a replicar', pct: 0 };
}

renderKPIs();
renderTable();

