// =============================
// DISEÑO COMÚN DE TODOS LOS PDFs (hoja 4.25 x 5.5 in)
// =============================
// Saltos de página: una factura puede seguir en la hoja siguiente,
// pero nunca se parte una fila ni un bloque marcado con class="pdf-keep".
import { metodoPagoTexto } from './pagos.js'

const ROSA = '#E13C96'
const ROSA_OSCURO = '#B02A75'
const ROSA_CLARO = '#FDEEF6'
const GRIS_CLARO = '#F6F6F6'
const LINEA = '#EDEDED'

const dinero = n => Number(n || 0).toFixed(2)

export function fmtFecha(fecha) {
  if (!fecha) return ''
  const str = /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? `${fecha}T12:00:00` : fecha
  return new Date(str).toLocaleDateString()
}

// estilos de tabla
const num = 'text-align:right; white-space:nowrap;'
const td = `padding:2px 4px; border-bottom:1px solid ${LINEA}; vertical-align:top;`
const thRosa = `padding:3px 4px 2px; font-size:8.5px; font-weight:bold; text-transform:uppercase; letter-spacing:.3px; color:${ROSA_OSCURO}; border-bottom:1px solid ${ROSA};`
const thGris = `padding:2px 4px; font-size:8.5px; font-weight:bold; text-transform:uppercase; letter-spacing:.3px; color:#666; background:${GRIS_CLARO};`

function tabla(columnas, filas, estiloTh) {
  return `
    <table style="width:100%; border-collapse:collapse; font-size:9.5px;">
      <thead>
        <tr>${columnas.map(([titulo, alinear]) => `<th style="${estiloTh} text-align:${alinear};">${titulo}</th>`).join('')}</tr>
      </thead>
      <tbody>
        ${filas.map(celdas => `
          <tr>${celdas.map((valor, i) => `<td style="${td} ${columnas[i][1] === 'right' ? num : `text-align:${columnas[i][1]};`}">${valor}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>`
}

// Hoja completa: sin padding propio, el margen lo pone el PDF
export function pdfHoja(contenido) {
  return `
  <div style="width:100%; font-family: Arial, sans-serif; background:white; color:#333; font-size:10px; line-height:1.3;">
    ${contenido}
  </div>`
}

// Logo a la izquierda, título y datos a la derecha
export function pdfEncabezado(titulo, lineas = []) {
  return `
    <div class="pdf-keep" style="display:flex; justify-content:space-between; align-items:center; padding-bottom:4px; margin-bottom:5px; border-bottom:2px solid ${ROSA};">
      <img src="imagenes/logo_pdf.png" style="height:38px; width:auto;" />
      <div style="text-align:right;">
        <div style="font-size:12.5px; font-weight:bold; color:${ROSA};">${titulo}</div>
        ${lineas.filter(Boolean).map(l => `<div style="font-size:9px; color:#777;">${l}</div>`).join('')}
      </div>
    </div>`
}

export function pdfCliente(cliente) {
  const extra = [
    cliente?.direccion?.trim() && `Dir: ${cliente.direccion}`,
    cliente?.telefono?.trim() && `Tel: ${cliente.telefono}`
  ].filter(Boolean).join(' &nbsp;·&nbsp; ')

  return `
    <div class="pdf-keep" style="margin-bottom:6px;">
      <div><span style="color:#777;">Cliente:</span> <b>${cliente?.nombre || ''}</b></div>
      ${extra ? `<div style="font-size:9px; color:#777;">${extra}</div>` : ''}
    </div>`
}

// Cajitas de resumen (Total / Abono / Restante, etc.)
export function pdfCajas(items) {
  return `
    <div class="pdf-keep" style="display:flex; gap:5px; margin-bottom:6px;">
      ${items.map(({ label, valor, color = '#333' }) => `
        <div style="flex:1; text-align:center; background:${GRIS_CLARO}; padding:4px 2px; border-radius:5px;">
          <div style="font-size:8px; color:#888; text-transform:uppercase; letter-spacing:.3px;">${label}</div>
          <div style="font-size:11px; font-weight:bold; color:${color};">C$ ${dinero(valor)}</div>
        </div>`).join('')}
    </div>`
}

// Tabla simple con encabezado gris (lista de facturas del estado de cuenta)
export function pdfTablaSimple(columnas, filas) {
  return tabla(columnas, filas, thGris)
}

export function pdfTablaProductos(detalles) {
  return tabla(
    [['Producto', 'left'], ['Cant.', 'center'], ['Precio', 'right'], ['Total', 'right']],
    detalles.map(d => [d.descripcion || '', d.cantidad, dinero(d.precio), dinero(d.cantidad * d.precio)]),
    thRosa
  )
}

function filaTotal(label, valor, fuerte = false, conLinea = false) {
  return `
    <div style="display:flex; justify-content:space-between; gap:12px; ${fuerte ? `font-size:11px; font-weight:bold; color:${ROSA};` : 'color:#555;'} ${conLinea ? 'border-top:1px solid #ddd; padding-top:2px; margin-top:2px;' : ''}">
      <span>${label}</span><span style="white-space:nowrap;">C$ ${dinero(valor)}</span>
    </div>`
}

export function pdfTotales(factura, detalles) {
  const subtotal = detalles.reduce((acc, d) => acc + d.cantidad * d.precio, 0)
  const saldo = Number(factura.saldo_anterior) || 0

  return `
    <div class="pdf-keep" style="display:flex; justify-content:flex-end; margin-top:4px;">
      <div style="min-width:145px; background:${GRIS_CLARO}; padding:3px 7px; border-radius:5px;">
        ${saldo > 0 ? filaTotal('Subtotal', subtotal) + filaTotal('Saldo anterior', saldo) : ''}
        ${filaTotal('Total', factura.total, true, saldo > 0)}
      </div>
    </div>`
}

// Historial de abonos: no se muestra en contado ni si no hay abonos
export function pdfAbonos(factura, abonosFactura) {
  if (factura.tipo === 'contado' || !abonosFactura.length) return ''

  const lista = [...abonosFactura].sort((a, b) => new Date(a.fecha) - new Date(b.fecha))
  const abonado = lista.reduce((s, a) => s + Number(a.monto), 0)

  return `
    <div class="pdf-keep" style="margin-top:6px;">
      <div style="font-size:9px; font-weight:bold; color:#666; text-transform:uppercase; letter-spacing:.3px; margin-bottom:1px;">Abonos</div>
      ${tabla(
        [['No.', 'left'], ['Fecha', 'left'], ['Pago', 'left'], ['Monto', 'right']],
        lista.map((a, i) => [`${factura.numero}.${i + 1}`, fmtFecha(a.fecha),
          a.metodo_pago ? metodoPagoTexto(a) : 'Sin dato', `C$ ${dinero(a.monto)}`]),
        thGris
      )}
      <div style="display:flex; justify-content:space-between; margin-top:2px; font-size:9.5px;">
        <span><span style="color:#777;">Abonado:</span> <b>C$ ${dinero(abonado)}</b></span>
        <span><span style="color:#777;">Restante:</span> <b style="color:${ROSA_OSCURO};">C$ ${dinero(Number(factura.total) - abonado)}</b></span>
      </div>
    </div>`
}

export function pdfGracias() {
  return `
    <div class="pdf-keep" style="margin-top:8px; padding-top:5px; border-top:1px dashed #E9B3D0; text-align:center; font-size:9px; color:${ROSA}; font-weight:bold;">
      Gracias por su preferencia, será un gusto atenderle nuevamente
    </div>`
}

export function pdfResumenCuenta(resumen) {
  if (!resumen) return ''
  const ultimos = resumen.grupos.slice(0, 3)
  return `
    <div class="pdf-keep" style="margin-top:8px; padding:7px; border:1px solid ${LINEA}; border-radius:6px;">
      <div style="font-size:10px; font-weight:bold; color:${ROSA_OSCURO}; margin-bottom:4px;">Resumen de cuenta del cliente</div>
      ${pdfCajas([
        { label: 'Compras', valor: resumen.compras },
        { label: 'Pagos', valor: resumen.pagos, color: '#20803a' },
        { label: 'Debe', valor: resumen.saldoFinal, color: '#c02b4e' }
      ])}
      ${resumen.saldosAnteriores > 0 ? `<div style="font-size:8.5px; color:#666;">Incluye C$ ${dinero(resumen.saldosAnteriores)} de saldo anterior no registrado como compra nueva.</div>` : ''}
      ${ultimos.length ? `
        <div style="margin-top:4px; font-size:8.5px; color:#666;">Últimos abonos:</div>
        ${ultimos.map(grupo => `<div style="display:flex; justify-content:space-between; gap:8px; font-size:8.5px;">
          <span>${fmtFecha(grupo.fecha)} · ${grupo.aplicaciones.length > 1 ? 'Varias facturas' : `Factura #${grupo.aplicaciones[0]?.numero || '—'}`}</span>
          <b>C$ ${dinero(grupo.monto)}</b>
        </div>`).join('')}` : ''}
    </div>`
}

// Factura individual completa
export function htmlFacturaPDF(factura, cliente, detalles, abonosFactura = [], resumen = null) {
  return pdfHoja(`
    ${pdfEncabezado(`Factura #${factura.numero || factura.id}`, [fmtFecha(factura.fecha), factura.tipo?.toUpperCase()])}
    ${pdfCliente(cliente)}
    ${pdfTablaProductos(detalles)}
    ${pdfTotales(factura, detalles)}
    ${pdfAbonos(factura, abonosFactura)}
    ${pdfResumenCuenta(resumen)}
    ${pdfGracias()}
  `)
}

// Bloque de factura sin logo ni cliente, para el estado de cuenta
export function pdfBloqueFactura(factura, detalles, abonosFactura) {
  return `
    <div style="margin-top:10px;">
      <!-- título + productos + totales juntos; los abonos sí pueden pasar a la otra hoja -->
      <div class="pdf-keep">
        <div style="display:flex; justify-content:space-between; align-items:baseline; background:${ROSA_CLARO}; border-left:3px solid ${ROSA}; border-radius:3px; padding:3px 6px; margin-bottom:2px;">
          <b style="font-size:11px; color:${ROSA_OSCURO};">Factura #${factura.numero}</b>
          <span style="font-size:9px; color:#777;">${fmtFecha(factura.fecha)} · ${factura.tipo?.toUpperCase() || ''}</span>
        </div>
        ${pdfTablaProductos(detalles)}
        ${pdfTotales(factura, detalles)}
      </div>
      ${pdfAbonos(factura, abonosFactura)}
    </div>`
}

// Genera y descarga el PDF
export async function descargarPDF(html, filename, opciones = {}) {
  const temp = document.createElement('div')
  const formatoA4 = opciones.formato === 'a4'

  // fuera de pantalla, pero con el ancho real de la hoja para que el corte de páginas cuadre
  temp.style.cssText = `position:fixed; top:-10000px; left:-10000px; width:${formatoA4 ? 727 : 379}px;`
  temp.innerHTML = html
  document.body.appendChild(temp)

  await new Promise(requestAnimationFrame)
  await new Promise(resolve => setTimeout(resolve, window.innerWidth < 768 ? 1200 : 500))

  await Promise.all([...temp.querySelectorAll('img')].map(img => new Promise(res => {
    if (img.complete) return res()
    img.onload = res
    img.onerror = res
  })))

  try {
    await html2pdf()
      .from(temp.firstElementChild)
      .set({
        margin: formatoA4 ? 0.35 : 0.15,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: window.innerWidth < 768 ? 2 : 2.5,
          useCORS: true,
          scrollY: 0,
          // sin esto, en compu la barra de scroll corre el contenido 8px y corta el borde derecho
          windowWidth: document.documentElement.clientWidth
        },
        jsPDF: { unit: 'in', format: formatoA4 ? 'a4' : [4.25, 5.5], orientation: 'portrait' },
        // sin 'avoid-all': así una factura larga sigue en la otra hoja en vez de dejar un hueco
        pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.pdf-keep'] }
      })
      .save()
  } finally {
    document.body.removeChild(temp)
  }
}
