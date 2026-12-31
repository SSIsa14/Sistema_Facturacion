import { descargarPDF, fmtFecha } from './pdf.js'
import { metodoPagoTexto } from './pagos.js'

const escapar = valor => String(valor ?? '').replace(/[&<>"']/g, caracter => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[caracter])
const dinero = valor => `C$ ${Number(valor || 0).toFixed(2)}`

function descripcionMovimiento(movimiento, detallesPorFactura) {
  const numero = escapar(movimiento.numero)
  if (movimiento.tipo === 'compra') {
    const productos = detallesPorFactura.get(String(movimiento.facturaId)) || []
    const nombres = productos.map(producto => {
      const nombre = producto.descripcion?.trim() || producto.subcategorias?.nombre || 'Producto'
      return `${Number(producto.cantidad)} × ${nombre}`
    })
    const resumen = nombres.slice(0, 3).join(', ')
    const resto = nombres.length > 3 ? ` y ${nombres.length - 3} más` : ''
    return `<b>Compra · Factura #${numero}</b>${resumen ? `<br><span style="color:#666;">${escapar(resumen + resto)}</span>` : ''}`
  }
  if (movimiento.tipo === 'saldo_anterior') return `<b>Saldo anterior · Factura #${numero}</b><br><span style="color:#666;">Deuda no registrada como compra nueva</span>`
  if (movimiento.tipo === 'pago_contado') return `<b>Contado · Factura #${numero}</b>`
  const metodos = movimiento.grupo.metodos
  const detalleMetodo = metodos.length === 1 ? metodoPagoTexto(metodos[0]) : 'Varios métodos de pago'
  return `<b>Abono del ${fmtFecha(movimiento.fecha)}</b><br><span style="color:#666;">${escapar(detalleMetodo)}</span>`
}

export function htmlResumenMovimientos(cliente, resumen, detalles, desde, hasta) {
  const detallesPorFactura = new Map()
  for (const detalle of detalles) {
    const id = String(detalle.factura_id)
    if (!detallesPorFactura.has(id)) detallesPorFactura.set(id, [])
    detallesPorFactura.get(id).push(detalle)
  }
  const meses = new Map()
  for (const movimiento of resumen.movimientos) {
    const mes = movimiento.fecha.slice(0, 7)
    if (!meses.has(mes)) meses.set(mes, [])
    meses.get(mes).push(movimiento)
  }
  const tituloPeriodo = desde
    ? `${fmtFecha(desde)} al ${fmtFecha(hasta)}` : `Hasta el ${fmtFecha(hasta)}`
  const totales = [
    ...(resumen.saldoInicial > 0 ? [['Saldo pendiente al mes', resumen.saldoInicial]] : []),
    ['Abonos', resumen.pagos], ['Saldo pendiente', resumen.saldoFinal]
  ]
  const tablaMeses = [...meses].map(([mes, movimientos]) => {
    const [anio, numeroMes] = mes.split('-').map(Number)
    const nombreMes = new Intl.DateTimeFormat('es-NI', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(anio, numeroMes - 1, 1)))
    return `
      <section style="margin-top:18px;">
        <h2 class="pdf-keep" style="font-size:14px; color:#b02a75; border-bottom:2px solid #e13c96; padding-bottom:4px; margin-bottom:6px; text-transform:capitalize;">${escapar(nombreMes)}</h2>
        <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:11px;">
          <thead><tr style="background:#f7f7f7; color:#555;">
            <th style="width:13%; text-align:left; padding:7px 5px;">Fecha</th>
            <th style="width:42%; text-align:left; padding:7px 5px;">Movimiento</th>
            <th style="width:15%; text-align:right; padding:7px 5px;">Compra</th>
            <th style="width:15%; text-align:right; padding:7px 5px; color:#20803a;">Abono</th>
            <th style="width:15%; text-align:right; padding:7px 5px;">Saldo</th>
          </tr></thead>
          <tbody>${movimientos.map(movimiento => `
            <tr style="page-break-inside:avoid; border-bottom:1px solid #e8e8e8;">
              <td style="padding:7px 5px; vertical-align:top;">${fmtFecha(movimiento.fecha)}</td>
              <td style="padding:7px 5px; vertical-align:top; overflow-wrap:anywhere; ${movimiento.monto < 0 ? 'color:#20803a;' : ''}">${descripcionMovimiento(movimiento, detallesPorFactura)}</td>
              <td style="padding:7px 5px; text-align:right; vertical-align:top; white-space:nowrap;">${movimiento.monto > 0 ? dinero(movimiento.monto) : '—'}</td>
              <td style="padding:7px 5px; text-align:right; vertical-align:top; white-space:nowrap; color:#20803a;">${movimiento.monto < 0 ? dinero(-movimiento.monto) : '—'}</td>
              <td style="padding:7px 5px; text-align:right; vertical-align:top; white-space:nowrap; font-weight:bold;">${dinero(movimiento.saldo)}</td>
            </tr>`).join('')}</tbody>
        </table>
      </section>`
  }).join('')

  return `
    <div style="width:100%; font-family:Arial,sans-serif; font-size:12px; line-height:1.35; background:white; color:#333;">
      <div class="pdf-keep" style="display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #e13c96; padding-bottom:10px; margin-bottom:12px; gap:15px;">
        <img src="imagenes/logo_pdf.png" alt="" style="height:58px; width:auto;">
        <div style="text-align:right;"><div style="font-size:20px; font-weight:bold; color:#e13c96;">Compras y abonos</div><div>${escapar(tituloPeriodo)}</div></div>
      </div>
      <div class="pdf-keep" style="margin-bottom:12px;"><b>Cliente:</b> ${escapar(cliente?.nombre || '')}</div>
      <div class="pdf-keep" style="display:flex; gap:7px; margin-bottom:8px;">
        ${totales.map(([etiqueta, valor]) => `<div style="flex:1; min-width:0; background:#f7f7f7; border-radius:7px; padding:8px 5px; text-align:center;"><div style="font-size:10px; color:#777;">${etiqueta}</div><b style="font-size:12px; color:${etiqueta === 'Saldo pendiente' ? '#c02b4e' : etiqueta === 'Abonos' ? '#20803a' : '#333'};">${dinero(valor)}</b></div>`).join('')}
      </div>
      ${resumen.saldosAnteriores > 0 ? `<p style="font-size:11px; color:#666;">Además de las compras, hay ${dinero(resumen.saldosAnteriores)} de saldo anterior no registrado. Se muestra como movimiento separado.</p>` : ''}
      ${tablaMeses || '<p style="padding:20px 0; color:#666;">No hay movimientos en este período.</p>'}
      <div class="pdf-keep" style="display:flex; justify-content:flex-end; margin-top:18px; border-top:2px solid #e13c96; padding-top:9px; font-size:15px;"><b>Restante: ${dinero(resumen.saldoFinal)}</b></div>
      <p style="font-size:10px; color:#888; margin-top:12px;">Resumen basado en facturas y abonos registrados. Las compras de contado incluyen su pago.</p>
    </div>`
}

export async function descargarResumenMovimientos(cliente, resumen, detalles, desde, hasta) {
  const nombre = (cliente?.nombre || 'cliente').trim().replace(/[^\p{L}\p{N}-]+/gu, '_')
  await descargarPDF(
    htmlResumenMovimientos(cliente, resumen, detalles, desde, hasta),
    `compras_y_abonos_${nombre}.pdf`, { formato: 'a4' }
  )
}
