// Cálculos del panel. No modifica datos de Supabase.
const centavos = valor => Math.round((Number(valor) || 0) * 100)
const dinero = centavosValor => centavosValor / 100

export function fechaLocal(valor) {
  if (!valor) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return ''
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Managua', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(fecha)
  const parte = tipo => partes.find(p => p.type === tipo)?.value
  return `${parte('year')}-${parte('month')}-${parte('day')}`
}

export function mesesEntre(desde, hasta) {
  const meses = []
  let [anio, mes] = desde.slice(0, 7).split('-').map(Number)
  const fin = hasta.slice(0, 7)
  while (`${anio}-${String(mes).padStart(2, '0')}` <= fin) {
    const clave = `${anio}-${String(mes).padStart(2, '0')}`
    const etiqueta = new Intl.DateTimeFormat('es-NI', { month: 'short', year: '2-digit', timeZone: 'UTC' })
      .format(new Date(Date.UTC(anio, mes - 1, 1)))
    meses.push({ clave, etiqueta })
    mes++
    if (mes === 13) { mes = 1; anio++ }
  }
  return meses
}

function ordenados(mapa, nombres, limite) {
  return [...mapa.entries()]
    .filter(([, valor]) => valor > 0)
    .sort((a, b) => b[1] - a[1] || (nombres.get(a[0]) || '').localeCompare(nombres.get(b[0]) || '', 'es'))
    .slice(0, limite)
    .map(([id, valor]) => ({ id, nombre: nombres.get(id) || 'Sin nombre', valor: dinero(valor) }))
}

export function calcularFinanzas(datos, filtros) {
  const { desde, hasta, clienteId = 'todos', tipo = 'todos', categoriaId = 'todas', limite = 5 } = filtros
  const facturas = (datos.facturas || []).map(f => ({
    ...f,
    dia: fechaLocal(f.fecha),
    totalCent: centavos(f.total),
    ventaCent: Math.max(0, centavos(f.total) - centavos(f.saldo_anterior))
  }))
  const porId = new Map(facturas.map(f => [String(f.id), f]))
  const clientes = new Map((datos.clientes || []).map(c => [String(c.id), c.nombre]))
  const categorias = new Map((datos.categorias || []).map(c => [String(c.id), c.nombre]))
  const subcategorias = new Map((datos.subcategorias || []).map(s => [String(s.id), s]))
  const nombreSub = new Map((datos.subcategorias || []).map(s => [String(s.id), s.nombre]))

  const enAlcance = f =>
    (clienteId === 'todos' || String(f.cliente_id) === String(clienteId)) &&
    (tipo === 'todos' || f.tipo === tipo)
  const enPeriodo = dia => dia && dia >= desde && dia <= hasta
  const facturasPeriodo = facturas.filter(f => enAlcance(f) && enPeriodo(f.dia))
  const idsPeriodo = new Set(facturasPeriodo.map(f => String(f.id)))
  const abonos = (datos.abonos || []).map(a => ({
    ...a, dia: fechaLocal(a.fecha), montoCent: centavos(a.monto)
  }))
  const abonosPorFactura = new Map()
  const abonosTotales = new Map()
  abonos.forEach(a => {
    const id = String(a.factura_id)
    if (!abonosPorFactura.has(id)) abonosPorFactura.set(id, [])
    abonosPorFactura.get(id).push(a)
    if (a.dia) abonosTotales.set(id, (abonosTotales.get(id) || 0) + a.montoCent)
  })

  const meses = mesesEntre(desde, hasta)
  const ventasMes = new Map(meses.map(m => [m.clave, 0]))
  const cobrosMes = new Map(meses.map(m => [m.clave, 0]))
  let ventasCent = 0
  let cobrosCent = 0
  const clientesCompra = new Map()
  const clientesDeuda = new Map()

  facturasPeriodo.forEach(f => {
    ventasCent += f.ventaCent
    const mes = f.dia.slice(0, 7)
    ventasMes.set(mes, (ventasMes.get(mes) || 0) + f.ventaCent)
    const cliente = String(f.cliente_id || 'sin-cliente')
    clientesCompra.set(cliente, (clientesCompra.get(cliente) || 0) + f.ventaCent)
    if (f.tipo === 'contado') {
      cobrosCent += f.totalCent
      cobrosMes.set(mes, (cobrosMes.get(mes) || 0) + f.totalCent)
    }
  })

  abonos.forEach(a => {
    const factura = porId.get(String(a.factura_id))
    if (!factura || factura.tipo === 'contado' || !enAlcance(factura) || !enPeriodo(a.dia)) return
    cobrosCent += a.montoCent
    const mes = a.dia.slice(0, 7)
    cobrosMes.set(mes, (cobrosMes.get(mes) || 0) + a.montoCent)
  })

  function deudaFactura(f, corte) {
    if (f.tipo !== 'credito' || !f.dia || f.dia > corte) return 0
    // Sin un abono final registrado no conocemos la fecha real de liquidación.
    if (f.estado === 'pagado' && (abonosTotales.get(String(f.id)) || 0) < f.totalCent) return 0
    const abonado = (abonosPorFactura.get(String(f.id)) || [])
      .filter(a => a.dia && a.dia <= corte)
      .reduce((total, a) => total + a.montoCent, 0)
    return Math.max(0, f.totalCent - abonado)
  }

  const facturasDeuda = facturas.filter(enAlcance)
  facturasDeuda.forEach(f => {
    const deuda = deudaFactura(f, hasta)
    if (!deuda) return
    const cliente = String(f.cliente_id || 'sin-cliente')
    clientesDeuda.set(cliente, (clientesDeuda.get(cliente) || 0) + deuda)
  })
  const pendienteCent = [...clientesDeuda.values()].reduce((total, valor) => total + valor, 0)
  const mensual = meses.map(m => {
    const ultimoDia = new Date(Date.UTC(Number(m.clave.slice(0, 4)), Number(m.clave.slice(5, 7)), 0))
      .toISOString().slice(0, 10)
    const corte = m.clave === hasta.slice(0, 7) ? hasta : ultimoDia
    const deuda = facturasDeuda.reduce((total, f) => total + deudaFactura(f, corte), 0)
    return {
      ...m,
      ventas: dinero(ventasMes.get(m.clave) || 0),
      cobros: dinero(cobrosMes.get(m.clave) || 0),
      pendiente: dinero(deuda)
    }
  })

  const porCategoria = new Map()
  const porSubcategoria = new Map()
  const detalles = datos.detalles || []
  detalles.forEach(d => {
    if (!idsPeriodo.has(String(d.factura_id))) return
    const valor = centavos(Number(d.cantidad) * Number(d.precio))
    if (valor <= 0) return
    const subId = String(d.subcategoria_id || 'sin-subcategoria')
    const sub = subcategorias.get(subId)
    const catId = String(sub?.categoria_id || 'sin-categoria')
    porCategoria.set(catId, (porCategoria.get(catId) || 0) + valor)
    if (categoriaId === 'todas' || catId === String(categoriaId)) {
      porSubcategoria.set(subId, (porSubcategoria.get(subId) || 0) + valor)
    }
  })
  categorias.set('sin-categoria', 'Sin categoría')
  nombreSub.set('sin-subcategoria', 'Sin subcategoría')
  clientes.set('sin-cliente', 'Sin cliente')
  const categoriasOrdenadas = ordenados(porCategoria, categorias, Infinity)
  const categoriasDestacadas = categoriasOrdenadas.slice(0, limite)
  const otrasCategorias = categoriasOrdenadas.slice(limite)
  if (otrasCategorias.length) {
    categoriasDestacadas.push({
      id: 'otras', nombre: 'Otras',
      valor: Math.round(otrasCategorias.reduce((total, c) => total + c.valor, 0) * 100) / 100
    })
  }

  return {
    resumen: {
      ventas: dinero(ventasCent), cobros: dinero(cobrosCent),
      pendiente: dinero(pendienteCent), facturas: facturasPeriodo.length,
      clientes: new Set(facturasPeriodo.filter(f => f.ventaCent > 0).map(f => String(f.cliente_id))).size,
      ticketMedio: facturasPeriodo.length ? dinero(Math.round(ventasCent / facturasPeriodo.length)) : 0
    },
    mensual,
    clientesCompra: ordenados(clientesCompra, clientes, limite),
    clientesDeuda: ordenados(clientesDeuda, clientes, limite),
    categorias: categoriasDestacadas,
    subcategorias: ordenados(porSubcategoria, nombreSub, limite)
  }
}
