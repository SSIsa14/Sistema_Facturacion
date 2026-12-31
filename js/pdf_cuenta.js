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
  if (resumen.saldoInicial > 0 && desde) meses.set(desde.slice(0, 7), [])
  for (const movimiento of resumen.movimientos) {
    const mes = movimiento.fecha.slice(0, 7)
    if (!meses.has(mes)) meses.set(mes, [])
    meses.get(mes).push(movimiento)
  }
  const tituloPeriodo = desde
    ? `${fmtFecha(desde)} al ${fmtFecha(hasta)}` : `Hasta el ${fmtFecha(hasta)}`
  if (!meses.size) meses.set((desde || hasta).slice(0, 7), [])
  const periodos = [...meses]
  const tablaMeses = periodos.map(([mes, movimientos], indice) => {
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
            <th style="width:15%; text-align:right; padding:7px 5px;">Saldo pendiente</th>
          </tr></thead>
          <tbody>
            ${indice === 0 && resumen.saldoInicial > 0 ? `
              <tr class="pdf-keep" style="background:#fdf0f7; border-bottom:1px solid #e8e8e8;">
                <td style="padding:7px 5px;">${fmtFecha(desde)}</td>
                <td style="padding:7px 5px; font-weight:bold;">Saldo pendiente al mes</td>
                <td style="padding:7px 5px; text-align:right;">—</td>
                <td style="padding:7px 5px; text-align:right;">—</td>
                <td style="padding:7px 5px; text-align:right; font-weight:bold; white-space:nowrap;">${dinero(resumen.saldoInicial)}</td>
              </tr>` : ''}
            ${!resumen.movimientos.length && resumen.saldoInicial <= 0 ? '<tr><td colspan="5" style="padding:12px 5px; color:#666;">No hay movimientos en este período.</td></tr>' : ''}
            ${movimientos.map(movimiento => `
            <tr style="page-break-inside:avoid; border-bottom:1px solid #e8e8e8;">
              <td style="padding:7px 5px; vertical-align:top;">${fmtFecha(movimiento.fecha)}</td>
              <td style="padding:7px 5px; vertical-align:top; overflow-wrap:anywhere; ${movimiento.monto < 0 ? 'color:#20803a;' : ''}">${descripcionMovimiento(movimiento, detallesPorFactura)}</td>
              <td style="padding:7px 5px; text-align:right; vertical-align:top; white-space:nowrap;">${movimiento.monto > 0 ? dinero(movimiento.monto) : '—'}</td>
              <td style="padding:7px 5px; text-align:right; vertical-align:top; white-space:nowrap; color:#20803a;">${movimiento.monto < 0 ? dinero(-movimiento.monto) : '—'}</td>
              <td style="padding:7px 5px; text-align:right; vertical-align:top; white-space:nowrap; font-weight:bold;">${dinero(movimiento.saldo)}</td>
            </tr>`).join('')}
          </tbody>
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
      ${tablaMeses}
      <div class="pdf-keep" style="display:flex; gap:8px; margin-top:10px;">
        <div style="flex:1; min-width:0; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; border-radius:6px; background:#f7f7f7;">
          <span style="font-size:10px; color:#777;">Total de abonos</span>
          <b style="font-size:11px; color:#20803a; white-space:nowrap;">${dinero(resumen.pagos)}</b>
        </div>
        <div style="flex:1; min-width:0; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; border-radius:6px; background:#f7f7f7;">
          <span style="font-size:10px; color:#777;">Saldo pendiente</span>
          <b style="font-size:11px; color:#555; white-space:nowrap;">${dinero(resumen.saldoFinal)}</b>
        </div>
      </div>
    </div>`
}

export async function descargarResumenMovimientos(cliente, resumen, detalles, desde, hasta) {
  const nombre = (cliente?.nombre || 'cliente').trim().replace(/[^\p{L}\p{N}-]+/gu, '_')
  await descargarPDF(
    htmlResumenMovimientos(cliente, resumen, detalles, desde, hasta),
    `compras_y_abonos_${nombre}.pdf`, { formato: 'a4' }
  )
}
