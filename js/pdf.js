// =============================
// DISEÑO COMÚN DE TODOS LOS PDFs (hoja 4.25 x 5.5 in)
// =============================

const ROSA = '#E13C96'
const ROSA_CLARO = '#FDEEF6'

const dinero = n => Number(n || 0).toFixed(2)

export function fmtFecha(fecha) {
  if (!fecha) return ''
  const str = /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? `${fecha}T12:00:00` : fecha
  return new Date(str).toLocaleDateString()
}

const th = 'padding:3px 4px; font-weight:bold; color:#B02A75; background:' + ROSA_CLARO + ';'
const td = 'padding:3px 4px; border-bottom:1px solid #eee; vertical-align:top;'
const num = 'text-align:right; white-space:nowrap;'

// Hoja completa: sin padding propio, el margen lo pone el PDF
export function pdfHoja(contenido) {
  return `
  <div style="width:100%; font-family: Arial, sans-serif; background:white; color:#333; font-size:11px; line-height:1.3;">
    ${contenido}
  </div>`
}

// Logo a la izquierda, título y datos a la derecha
export function pdfEncabezado(titulo, lineas = []) {
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:5px; margin-bottom:6px; border-bottom:2px solid ${ROSA};">
      <img src="imagenes/logo_pdf.png" style="height:44px; width:auto;" />
      <div style="text-align:right;">
        <div style="font-size:14px; font-weight:bold; color:${ROSA};">${titulo}</div>
        ${lineas.filter(Boolean).map(l => `<div style="font-size:10px; color:#666;">${l}</div>`).join('')}
      </div>
    </div>`
}

export function pdfCliente(cliente) {
  const extra = [
    cliente?.direccion?.trim() && `<b>Dir:</b> ${cliente.direccion}`,
    cliente?.telefono?.trim() && `<b>Tel:</b> ${cliente.telefono}`
  ].filter(Boolean).join(' &nbsp;·&nbsp; ')

  return `
    <div style="margin-bottom:6px; font-size:11px;">
      <div><b>Cliente:</b> ${cliente?.nombre || ''}</div>
      ${extra ? `<div style="color:#555;">${extra}</div>` : ''}
    </div>`
}

export function pdfTablaProductos(detalles) {
  return `
    <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
      <thead>
        <tr>
          <th style="${th} text-align:left;">Producto</th>
          <th style="${th} text-align:center;">Cant.</th>
          <th style="${th} ${num}">Precio</th>
          <th style="${th} ${num}">Total</th>
        </tr>
      </thead>
      <tbody>
        ${detalles.map(d => `
          <tr>
            <td style="${td}">${d.descripcion || ''}</td>
            <td style="${td} text-align:center;">${d.cantidad}</td>
            <td style="${td} ${num}">${dinero(d.precio)}</td>
            <td style="${td} ${num}">${dinero(d.cantidad * d.precio)}</td>
          </tr>`).join('')}
      </tbody>
    </table>`
}

function filaTotal(label, valor, fuerte = false) {
  return `
    <div style="display:flex; justify-content:space-between; gap:12px; ${fuerte ? `font-size:12px; font-weight:bold; color:${ROSA}; border-top:1px solid #ddd; padding-top:2px; margin-top:2px;` : ''}">
      <span>${label}</span><span style="white-space:nowrap;">C$ ${dinero(valor)}</span>
    </div>`
}

export function pdfTotales(factura, detalles) {
  const subtotal = detalles.reduce((acc, d) => acc + d.cantidad * d.precio, 0)
  const saldo = Number(factura.saldo_anterior) || 0

  return `
    <div style="display:flex; justify-content:flex-end; margin-top:5px;">
      <div style="min-width:150px; font-size:11px;">
        ${saldo > 0 ? filaTotal('Subtotal:', subtotal) + filaTotal('Saldo anterior:', saldo) : ''}
        ${filaTotal('Total:', factura.total, true)}
      </div>
    </div>`
}

// Historial de abonos: no se muestra en contado ni si no hay abonos
export function pdfAbonos(factura, abonosFactura) {
  if (factura.tipo === 'contado' || !abonosFactura.length) return ''

  const lista = [...abonosFactura].sort((a, b) => new Date(a.fecha) - new Date(b.fecha))
  const abonado = lista.reduce((s, a) => s + Number(a.monto), 0)

  return `
    <div style="margin-top:6px;">
      <div style="font-size:11px; font-weight:bold; margin-bottom:2px;">Abonos</div>
      <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
        <thead>
          <tr>
            <th style="${th} text-align:left;">No.</th>
            <th style="${th} text-align:left;">Fecha</th>
            <th style="${th} ${num}">Monto</th>
          </tr>
        </thead>
        <tbody>
          ${lista.map((a, i) => `
            <tr>
              <td style="${td}">${factura.numero}.${i + 1}</td>
              <td style="${td}">${fmtFecha(a.fecha)}</td>
              <td style="${td} ${num}">C$ ${dinero(a.monto)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
      <div style="display:flex; justify-content:space-between; margin-top:3px; font-size:11px;">
        <span><b>Abonado:</b> C$ ${dinero(abonado)}</span>
        <span><b>Restante:</b> C$ ${dinero(Number(factura.total) - abonado)}</span>
      </div>
    </div>`
}

export function pdfGracias() {
  return `
    <div style="margin-top:8px; text-align:center; font-size:9.5px; color:${ROSA}; font-weight:bold;">
      Gracias por su preferencia, será un gusto atenderle nuevamente
    </div>`
}

// Factura individual completa
export function htmlFacturaPDF(factura, cliente, detalles, abonosFactura = []) {
  return pdfHoja(`
    ${pdfEncabezado(`Factura #${factura.numero || factura.id}`, [fmtFecha(factura.fecha), factura.tipo?.toUpperCase()])}
    ${pdfCliente(cliente)}
    ${pdfTablaProductos(detalles)}
    ${pdfTotales(factura, detalles)}
    ${pdfAbonos(factura, abonosFactura)}
    ${pdfGracias()}
  `)
}

// Bloque de factura sin logo ni cliente, para el estado de cuenta
export function pdfBloqueFactura(factura, detalles, abonosFactura) {
  return `
    <div style="margin-top:10px;">
      <div style="display:flex; justify-content:space-between; align-items:baseline; border-bottom:1px solid ${ROSA}; padding-bottom:2px; margin-bottom:3px;">
        <b style="font-size:12px; color:${ROSA};">Factura #${factura.numero}</b>
        <span style="font-size:10px; color:#666;">${fmtFecha(factura.fecha)} · ${factura.tipo?.toUpperCase() || ''}</span>
      </div>
      ${pdfTablaProductos(detalles)}
      ${pdfTotales(factura, detalles)}
      ${pdfAbonos(factura, abonosFactura)}
    </div>`
}

// Genera y descarga el PDF
export async function descargarPDF(html, filename) {
  const temp = document.createElement('div')

  // fuera de pantalla, pero con el ancho real de la hoja para que el corte de páginas cuadre
  temp.style.cssText = 'position:fixed; top:-10000px; left:-10000px; width:379px;'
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
        margin: 0.15,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: window.innerWidth < 768 ? 2 : 2.5,
          useCORS: true,
          scrollY: 0,
          // sin esto, en compu la barra de scroll corre el contenido 8px y corta el borde derecho
          windowWidth: document.documentElement.clientWidth
        },
        jsPDF: { unit: 'in', format: [4.25, 5.5], orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'], avoid: 'tr' }
      })
      .save()
  } finally {
    document.body.removeChild(temp)
  }
}
