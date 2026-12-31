import test from 'node:test'
import assert from 'node:assert/strict'
import { agruparAbonos, agruparAbonosPorFecha, calcularCuentaCliente } from '../js/cuenta_resumen.js'

const facturas = [
  { id: 'f2', numero: 2, fecha: '2026-02-05', total: 800, saldo_anterior: 0, tipo: 'credito' },
  { id: 'f1', numero: 1, fecha: '2026-01-10', total: 200, saldo_anterior: 0, tipo: 'credito' },
  { id: 'f3', numero: 3, fecha: '2026-03-01', total: 50, saldo_anterior: 0, tipo: 'contado' }
]
const abonos = [
  { id: 'a2', factura_id: 'f2', fecha: '2026-02-20', monto: 800, pago_grupo_id: 'g1', metodo_pago: 'transferencia', banco_transferencia: 'BANPRO' },
  { id: 'a1', factura_id: 'f1', fecha: '2026-02-20', monto: 200, pago_grupo_id: 'g1', metodo_pago: 'transferencia', banco_transferencia: 'BANPRO' }
]

test('un abono general se muestra como un pago con dos aplicaciones', () => {
  const grupos = agruparAbonos(facturas, abonos)
  assert.equal(grupos.length, 1)
  assert.equal(grupos[0].monto, 1000)
  assert.deepEqual(grupos[0].aplicaciones.map(a => [a.numero, a.monto]), [[1, 200], [2, 800]])
})

test('el historial reúne todos los abonos del día y suma por factura y método', () => {
  const facturasDia = [
    { id: 'f1', numero: 1, fecha: '2026-04-01', tipo: 'credito', total: 700 },
    { id: 'f2', numero: 2, fecha: '2026-04-01', tipo: 'credito', total: 800 }
  ]
  const abonosDia = [
    { id: 'a1', factura_id: 'f1', fecha: '2026-04-15', monto: 200,
      pago_grupo_id: 'g1', metodo_pago: 'efectivo' },
    { id: 'a2', factura_id: 'f2', fecha: '2026-04-15', monto: 800,
      pago_grupo_id: 'g1', metodo_pago: 'efectivo' },
    { id: 'a3', factura_id: 'f1', fecha: '2026-04-15', monto: 500,
      metodo_pago: 'transferencia', banco_transferencia: 'BAC' }
  ]
  const dias = agruparAbonosPorFecha(facturasDia, abonosDia)
  assert.equal(dias.length, 1)
  assert.equal(dias[0].fecha, '2026-04-15')
  assert.equal(dias[0].monto, 1500)
  assert.deepEqual(dias[0].aplicaciones.map(a => [a.numero, a.monto]), [[1, 700], [2, 800]])
  assert.deepEqual(dias[0].metodos.map(m => [m.metodo_pago, m.monto]),
    [['efectivo', 1000], ['transferencia', 500]])
  const resumen = calcularCuentaCliente(facturasDia, abonosDia)
  const lineasAbono = resumen.movimientos.filter(m => m.tipo === 'abono')
  assert.equal(lineasAbono.length, 1)
  assert.equal(lineasAbono[0].monto, -1500)
  assert.equal(resumen.saldoFinal, 0)
})

test('una parte de un abono editada a otro día aparece en la fecha correcta', () => {
  const dias = agruparAbonosPorFecha(facturas, [abonos[0], { ...abonos[1], fecha: '2026-02-21' }])
  assert.deepEqual(dias.map(dia => [dia.fecha, dia.monto]),
    [['2026-02-21', 200], ['2026-02-20', 800]])
})

test('el cuaderno arrastra el saldo previo y liquida las compras de contado', () => {
  const resumen = calcularCuentaCliente(facturas, abonos, {
    desde: '2026-02-01', hasta: '2026-03-31'
  })
  assert.equal(resumen.saldoInicial, 200)
  assert.equal(resumen.compras, 850)
  assert.equal(resumen.pagos, 1050)
  assert.equal(resumen.saldoFinal, 0)
  assert.deepEqual(resumen.movimientos.map(m => m.tipo),
    ['compra', 'abono', 'compra', 'pago_contado'])
  assert.equal(resumen.movimientos.at(-1).saldo, 0)
})

test('saldo anterior fuera del sistema se distingue de una compra nueva', () => {
  const datos = [{ id: 'f1', numero: 1, fecha: '2026-01-01', total: 150,
    saldo_anterior: 100, tipo: 'credito' }]
  const pagos = [{ id: 'a1', factura_id: 'f1', fecha: '2026-01-03', monto: 50 }]
  const resumen = calcularCuentaCliente(datos, pagos)
  assert.equal(resumen.compras, 50)
  assert.equal(resumen.saldosAnteriores, 100)
  assert.equal(resumen.pagos, 50)
  assert.equal(resumen.saldoFinal, 100)
  assert.equal(resumen.grupos.length, 1)
})

test('fechas de base de datos no retroceden un día', () => {
  const resumen = calcularCuentaCliente(facturas, abonos)
  assert.equal(resumen.movimientos[0].fecha, '2026-01-10')
  assert.equal(resumen.movimientos[2].fecha, '2026-02-20')
})

test('si se editan fechas de partes de un pago, el saldo respeta cada fecha', () => {
  const cambiados = [abonos[0], { ...abonos[1], fecha: '2026-03-03' }]
  const resumen = calcularCuentaCliente(facturas, cambiados, {
    desde: '2026-03-01', hasta: '2026-03-31'
  })
  assert.deepEqual(resumen.grupos[0].fechas, ['2026-02-20', '2026-03-03'])
  assert.equal(resumen.saldoInicial, 200)
  assert.equal(resumen.pagos, 250)
  assert.equal(resumen.saldoFinal, 0)
})
