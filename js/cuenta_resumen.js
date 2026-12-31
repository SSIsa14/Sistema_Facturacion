import { fechaLocal } from './finanzas_analytics.js'

const centavos = valor => Math.round((Number(valor) || 0) * 100)
const importe = valor => valor / 100

export function agruparAbonos(facturas, abonos) {
  const porFactura = new Map(facturas.map(f => [String(f.id), f]))
  const grupos = new Map()

  for (const abono of abonos) {
    const factura = porFactura.get(String(abono.factura_id))
    if (!factura) continue
    const clave = abono.pago_grupo_id ? `grupo:${abono.pago_grupo_id}` : `abono:${abono.id}`
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        clave, grupoId: abono.pago_grupo_id || null, fecha: fechaLocal(abono.fecha),
        metodo_pago: abono.metodo_pago || null,
        banco_transferencia: abono.banco_transferencia || null,
        montoCent: 0, aplicaciones: []
      })
    }
    const grupo = grupos.get(clave)
    grupo.montoCent += centavos(abono.monto)
    grupo.aplicaciones.push({
      id: abono.id, factura_id: factura.id, numero: factura.numero,
      fecha: fechaLocal(abono.fecha), monto: importe(centavos(abono.monto)),
      metodo_pago: abono.metodo_pago || null,
      banco_transferencia: abono.banco_transferencia || null
    })
  }

  return [...grupos.values()].map(grupo => ({
    ...grupo,
    monto: importe(grupo.montoCent),
    fechas: [...new Set(grupo.aplicaciones.map(a => a.fecha))].sort(),
    aplicaciones: grupo.aplicaciones.sort((a, b) =>
      Number(a.numero) - Number(b.numero) || String(a.id).localeCompare(String(b.id)))
  })).map(grupo => ({ ...grupo, fecha: grupo.fechas.at(-1) || grupo.fecha }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.clave.localeCompare(a.clave))
}

// El historial para clientes es por día, aunque se hayan hecho varios pagos
// independientes o un abono general repartido entre facturas ese mismo día.
export function agruparAbonosPorFecha(facturas, abonos) {
  const porFactura = new Map(facturas.map(f => [String(f.id), f]))
  const dias = new Map()
  for (const abono of abonos) {
    const factura = porFactura.get(String(abono.factura_id))
    const fecha = fechaLocal(abono.fecha)
    if (!factura || !fecha) continue
    if (!dias.has(fecha)) {
      dias.set(fecha, { fecha, clave: `fecha:${fecha}`, montoCent: 0,
        porFactura: new Map(), porMetodo: new Map() })
    }
    const dia = dias.get(fecha)
    const montoCent = centavos(abono.monto)
    dia.montoCent += montoCent
    const facturaId = String(factura.id)
    if (!dia.porFactura.has(facturaId)) {
      dia.porFactura.set(facturaId, { factura_id: factura.id, numero: factura.numero, montoCent: 0 })
    }
    dia.porFactura.get(facturaId).montoCent += montoCent
    const metodo = abono.metodo_pago || null
    const banco = abono.banco_transferencia || null
    const claveMetodo = `${metodo || 'sin-dato'}:${banco || ''}`
    if (!dia.porMetodo.has(claveMetodo)) {
      dia.porMetodo.set(claveMetodo, { metodo_pago: metodo, banco_transferencia: banco, montoCent: 0 })
    }
    dia.porMetodo.get(claveMetodo).montoCent += montoCent
  }

  return [...dias.values()].map(dia => ({
    fecha: dia.fecha, clave: dia.clave, monto: importe(dia.montoCent),
    aplicaciones: [...dia.porFactura.values()]
      .sort((a, b) => Number(a.numero) - Number(b.numero) ||
        String(a.factura_id).localeCompare(String(b.factura_id)))
      .map(parte => ({ ...parte, fecha: dia.fecha, monto: importe(parte.montoCent) })),
    metodos: [...dia.porMetodo.values()].map(metodo => ({
      ...metodo, monto: importe(metodo.montoCent)
    }))
  })).sort((a, b) => b.fecha.localeCompare(a.fecha))
}

export function calcularCuentaCliente(facturas, abonos, opciones = {}) {
  const { incluirContado = true, desde = '', hasta = '9999-12-31' } = opciones
  const elegidas = facturas.filter(f => incluirContado || f.tipo === 'credito')
  const grupos = agruparAbonos(elegidas, abonos)
  const movimientos = []

  for (const factura of elegidas) {
    const fecha = fechaLocal(factura.fecha)
    if (!fecha) continue
    const total = centavos(factura.total)
    const saldoAnterior = Math.max(0, centavos(factura.saldo_anterior))
    const compra = Math.max(0, total - saldoAnterior)
    const base = { fecha, numero: factura.numero, facturaId: factura.id }
    if (compra) movimientos.push({ ...base, tipo: 'compra', montoCent: compra, orden: 0 })
    if (saldoAnterior) movimientos.push({ ...base, tipo: 'saldo_anterior', montoCent: saldoAnterior, orden: 1 })
    if (factura.tipo === 'contado' && total) {
      movimientos.push({ ...base, tipo: 'pago_contado', montoCent: -total, orden: 2 })
    }
  }

  for (const grupo of grupos) {
    for (const fecha of grupo.fechas) {
      if (!fecha) continue
      const aplicaciones = grupo.aplicaciones.filter(parte => parte.fecha === fecha)
      movimientos.push({
        fecha, tipo: 'abono',
        montoCent: -aplicaciones.reduce((suma, parte) => suma + centavos(parte.monto), 0),
        orden: 3, grupo: { ...grupo, aplicaciones }
      })
    }
  }

  movimientos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.orden - b.orden ||
    Number(a.numero || 0) - Number(b.numero || 0) ||
    String(a.facturaId || a.grupo?.clave || '').localeCompare(String(b.facturaId || b.grupo?.clave || '')))

  let saldoCent = 0
  let saldoInicialCent = 0
  let comprasCent = 0
  let saldosAnterioresCent = 0
  let pagosCent = 0
  const periodo = []
  for (const movimiento of movimientos) {
    if (movimiento.fecha < desde) {
      saldoCent += movimiento.montoCent
      saldoInicialCent = saldoCent
      continue
    }
    if (movimiento.fecha > hasta) break
    saldoCent += movimiento.montoCent
    if (movimiento.tipo === 'compra') comprasCent += movimiento.montoCent
    else if (movimiento.tipo === 'saldo_anterior') saldosAnterioresCent += movimiento.montoCent
    else pagosCent -= movimiento.montoCent
    periodo.push({ ...movimiento, monto: importe(movimiento.montoCent), saldo: importe(saldoCent) })
  }

  return {
    saldoInicial: importe(saldoInicialCent), compras: importe(comprasCent),
    saldosAnteriores: importe(saldosAnterioresCent), pagos: importe(pagosCent),
    saldoFinal: importe(saldoCent), movimientos: periodo, grupos
  }
}
