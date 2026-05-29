# NewApp - Espacio-Venta (static SPA)

## Cómo usar

1. Preferible: servir el directorio `newapp/` desde un servidor local. Por ejemplo:
   - `cd newapp`
   - `python -m http.server 8000`
   - Abrir `http://localhost:8000`

2. Alternativa: abrir `index.html` directamente con doble clic.
   - La app intenta cargar `worker.js` como un blob cuando se ejecuta desde `file://`.
   - Si el navegador bloquea el Web Worker en `file://`, usa un servidor local.

3. Subir un archivo Excel (.xlsx) con al menos estas columnas (los nombres no son sensibles a mayúsculas):
   - `CODIGO_DE_TIENDA` (o `NOMBRE_DE_TIENDA`)
   - `NOMBRE_DE_TIENDA`
   - `CIUDAD`
   - `VENTAS_EN_VALORES`
   - `VENTAS_EN_UNIDADES` (opcional)
   - `COSTO_TOTAL` (opcional)
   - `MARGEN_BRUTO_DE_LA_VENTA` (opcional)
   - `DIVISION` (opcional)

4. No es necesario subir un segundo archivo. El archivo principal debe incluir la columna `TAMAÑO` o alguna variante de metros (`METROS_LINEALES`, `METROS`, `M2`) para calcular `USD/m` y cuadrantes.

## Qué hace la app

- Procesa el Excel en segundo plano usando un Web Worker.
- Agrupa los datos por tienda y calcula métricas clave.
- Muestra KPIs, una tabla filtrable, un gráfico scatter y notas de insights.
- Si no se detectan metros, se mostrará una nota y no se calcularán los cuadrantes.

## Dependencias

- SheetJS (`xlsx`) desde CDN
- Chart.js desde CDN

## Notas

- Esta es una SPA estática en vanilla JS.
- Para evitar bloqueos por `file://` y obtener un comportamiento más consistente, ejecutar desde un servidor local es la mejor opción.
