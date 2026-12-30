import { supabase } from './supabase.js'
import { calcularFinanzas, fechaLocal } from './finanzas_analytics.js'

const $ = id => document.getElementById(id)
const formatoDinero = new Intl.NumberFormat('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const formatoCorto = new Intl.NumberFormat('es-NI', { notation: 'compact', maximumFractionDigits: 1 })
const moneda = valor => `C$ ${formatoDinero.format(valor || 0)}`
const sincronizarSelect = id => $(id).dispatchEvent(new Event('ui-select:sync'))
const paleta = ['#E13C96', '#8AC440', '#8B5CF6', '#38BDF8', '#F59E0B', '#14B8A6', '#F472B6', '#A3E635', '#6366F1', '#FB923C']
const graficas = new Map()
let datos = null

async function obtenerTodos(tabla, columnas = '*') {
  const resultado = []
  const tamano = 1000
  for (let inicio = 0; ; inicio += tamano) {
    const { data, error } = await supabase.from(tabla)
      .select(columnas).order('id', { ascending: true }).range(inicio, inicio + tamano - 1)
    if (error) throw new Error(`No se pudo cargar ${tabla}: ${error.message}`)
    resultado.push(...(data || []))
    if (!data || data.length < tamano) break
  }
  return resultado
}

function actualizarMesesDisponibles() {
  const hoy = fechaLocal(new Date().toISOString())
  const anioElegido = $('anioMesFiltro').value || hoy.slice(0, 4)
  for (const opcion of $('mesNumeroFiltro').options) {
    opcion.disabled = Boolean(opcion.value && anioElegido === hoy.slice(0, 4) && opcion.value > hoy.slice(5, 7))
  }
  if ($('mesNumeroFiltro').selectedOptions[0]?.disabled) $('mesNumeroFiltro').value = hoy.slice(5, 7)
  sincronizarSelect('mesNumeroFiltro')
}

function rangoRapido(tipo) {
  const hoy = fechaLocal(new Date().toISOString())
  const anio = Number(hoy.slice(0, 4))
  if (tipo === 'mes') {
    actualizarMesesDisponibles()
    const numeroMes = $('mesNumeroFiltro').value || hoy.slice(5, 7)
    const anioMes = $('anioMesFiltro').value || hoy.slice(0, 4)
    $('mesNumeroFiltro').value = numeroMes
    $('anioMesFiltro').value = anioMes
    sincronizarSelect('mesNumeroFiltro')
    sincronizarSelect('anioMesFiltro')
    const mesElegido = `${anioMes}-${numeroMes}`
    const ultimoDia = new Date(Date.UTC(anioMes, numeroMes, 0)).toISOString().slice(0, 10)
    return [`${mesElegido}-01`, mesElegido === hoy.slice(0, 7) ? hoy : ultimoDia]
  }
  if (tipo === 'anio') return [`${anio}-01-01`, hoy]
  if (tipo === 'anterior') return [`${anio - 1}-01-01`, `${anio - 1}-12-31`]
  const mes = Number(hoy.slice(5, 7))
  const inicio = new Date(Date.UTC(anio, mes - 12, 1)).toISOString().slice(0, 10)
  return [inicio, hoy]
}

function aplicarPeriodo(tipo) {
  if (tipo === 'personalizado') return
  if (tipo !== 'mes') {
    $('mesNumeroFiltro').value = ''
    $('anioMesFiltro').value = ''
    sincronizarSelect('mesNumeroFiltro')
    sincronizarSelect('anioMesFiltro')
  }
  const [desde, hasta] = rangoRapido(tipo)
  $('desdeFiltro').value = desde
  $('hastaFiltro').value = hasta
}

function llenarAnios() {
  const hoy = fechaLocal(new Date().toISOString())
  const anioActual = Number(hoy.slice(0, 4))
  const anioSeleccionado = $('anioMesFiltro').value
  const fechas = [...(datos?.facturas || []), ...(datos?.abonos || [])]
    .map(fila => Number(fechaLocal(fila.fecha).slice(0, 4)))
    .filter(anio => Number.isInteger(anio) && anio >= 1900 && anio <= anioActual)
  const anioMinimo = Math.min(anioActual - 1, ...fechas)
  $('anioMesFiltro').replaceChildren(new Option('Año', ''))
  for (let anio = anioActual; anio >= anioMinimo; anio--) {
    $('anioMesFiltro').add(new Option(String(anio), String(anio)))
  }
  $('anioMesFiltro').value = anioSeleccionado || ''
  sincronizarSelect('anioMesFiltro')
  actualizarMesesDisponibles()
}

function llenarOpciones() {
  llenarAnios()
  const clienteSeleccionado = $('clienteFiltro').value
  $('clienteFiltro').replaceChildren(new Option('Todos los clientes', 'todos'))
  const clientesOrdenados = [...datos.clientes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  clientesOrdenados.forEach(c => {
    $('clienteFiltro').add(new Option(c.nombre, c.id))
  })
  $('clienteFiltro').value = datos.clientes.some(c => String(c.id) === clienteSeleccionado)
    ? clienteSeleccionado : 'todos'
  sincronizarSelect('clienteFiltro')

  const categoriaSeleccionada = $('categoriaProductoFiltro').value
  $('categoriaProductoFiltro').replaceChildren(new Option('Todas las categorías', 'todas'))
  const categoriasOrdenadas = [...datos.categorias].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  categoriasOrdenadas.forEach(c => {
    $('categoriaProductoFiltro').add(new Option(c.nombre, c.id))
  })
  $('categoriaProductoFiltro').value = datos.categorias.some(c => String(c.id) === categoriaSeleccionada)
    ? categoriaSeleccionada : 'todas'
}

function destruir(id) {
  graficas.get(id)?.destroy()
  graficas.delete(id)
}

function crearGrafica(id, config) {
  destruir(id)
  graficas.set(id, new Chart($(id), config))
}

function opcionesBase() {
  return {
    responsive: true, maintainAspectRatio: false,
    animation: { duration: 350 },
    plugins: {
      legend: { labels: { usePointStyle: true, boxWidth: 9, padding: 18 } },
      tooltip: {
        backgroundColor: '#32283a', padding: 11, cornerRadius: 10,
        callbacks: { label: ctx => `${ctx.dataset.label || ctx.label}: ${moneda(ctx.parsed.y ?? ctx.parsed.x ?? ctx.parsed)}` }
      }
    }
  }
}

function mostrarVacio(idGrafica, idVacio, vacio) {
  $(idGrafica).style.visibility = vacio ? 'hidden' : 'visible'
  $(idVacio).classList.toggle('hidden', !vacio)
  if (vacio) destruir(idGrafica)
  return vacio
}

function renderMensual(mensual) {
  const etiquetas = mensual.map(m => m.etiqueta)
  const hayVentas = mensual.some(m => m.ventas > 0 || m.cobros > 0)
  const hayPendiente = mensual.some(m => m.pendiente > 0)
  const ancho = `${Math.max(360, mensual.length * 64)}px`
  $('anchoVentas').style.minWidth = hayVentas ? ancho : '100%'
  $('anchoPendiente').style.minWidth = hayPendiente ? ancho : '100%'
  const ejes = {
    x: { grid: { display: false }, ticks: { maxRotation: 45, minRotation: 0 } },
    y: { beginAtZero: true, grid: { color: '#f3f0f4' }, ticks: { callback: v => `C$ ${formatoCorto.format(v)}` } }
  }

  if (!mostrarVacio('graficaVentas', 'vacioMensualVentas', !hayVentas)) crearGrafica('graficaVentas', {
    type: 'bar',
    data: { labels: etiquetas, datasets: [
      { label: 'Ventas', data: mensual.map(m => m.ventas), backgroundColor: '#E13C96', borderRadius: 6, maxBarThickness: 25 },
      { label: 'Cobros', data: mensual.map(m => m.cobros), backgroundColor: '#8AC440', borderRadius: 6, maxBarThickness: 25 }
    ] },
    options: { ...opcionesBase(), scales: ejes }
  })

  if (!mostrarVacio('graficaPendiente', 'vacioMensualPendiente', !hayPendiente)) {
    const contexto = $('graficaPendiente').getContext('2d')
    const relleno = contexto.createLinearGradient(0, 0, 0, 330)
    relleno.addColorStop(0, 'rgba(139, 92, 246, 0.28)')
    relleno.addColorStop(1, 'rgba(139, 92, 246, 0.01)')
    crearGrafica('graficaPendiente', {
      type: 'line',
      data: { labels: etiquetas, datasets: [{
        label: 'Pendiente', data: mensual.map(m => m.pendiente), borderColor: '#8B5CF6',
        backgroundColor: relleno, fill: true, tension: 0.35, borderWidth: 3,
        pointRadius: 3, pointHoverRadius: 6, pointBackgroundColor: '#8B5CF6'
      }] },
      options: { ...opcionesBase(), scales: ejes }
    })
  }
}

function renderBarras(idGrafica, idVacio, filas, color, abrirCliente = false) {
  $(idGrafica).parentElement.style.height = filas.length > 5 ? `${Math.max(320, filas.length * 38)}px` : ''
  if (mostrarVacio(idGrafica, idVacio, filas.length === 0)) return
  const maxCaracteres = window.matchMedia('(max-width: 640px)').matches ? 14 : 18
  crearGrafica(idGrafica, {
    type: 'bar',
    data: {
      labels: filas.map(f => f.nombre.length > maxCaracteres
        ? `${f.nombre.slice(0, maxCaracteres - 1)}…` : f.nombre),
      datasets: [{ label: 'Total', data: filas.map(f => f.valor), backgroundColor: color, borderRadius: 7, maxBarThickness: 30 }]
    },
    options: {
      ...opcionesBase(), indexAxis: 'y',
      onClick: (_event, elementos) => {
        if (!abrirCliente || !elementos.length) return
        const id = filas[elementos[0].index]?.id
        if (id && id !== 'sin-cliente') window.location.href = `estado_cuenta.html?id=${encodeURIComponent(id)}`
      },
      plugins: {
        ...opcionesBase().plugins,
        legend: { display: false },
        tooltip: { ...opcionesBase().plugins.tooltip, callbacks: {
          title: items => filas[items[0].dataIndex]?.nombre || '',
          label: item => moneda(item.parsed.x)
        } }
      },
      scales: {
        x: { beginAtZero: true, grid: { color: '#f3f0f4' }, ticks: { callback: v => `C$ ${formatoCorto.format(v)}` } },
        y: { grid: { display: false }, ticks: { font: { size: 11 } } }
      }
    }
  })
}

function renderCategorias(filas) {
  if (mostrarVacio('graficaCategorias', 'vacioCategorias', filas.length === 0)) {
    $('leyendaCategorias').replaceChildren()
    return
  }
  crearGrafica('graficaCategorias', {
    type: 'doughnut',
    data: { labels: filas.map(f => f.nombre), datasets: [{
      data: filas.map(f => f.valor), backgroundColor: filas.map((_, i) => paleta[i % paleta.length]),
      borderColor: '#fff', borderWidth: 3, hoverOffset: 6
    }] },
    options: { ...opcionesBase(), cutout: '62%', plugins: {
      ...opcionesBase().plugins, legend: { display: false },
      tooltip: { ...opcionesBase().plugins.tooltip, callbacks: { label: item => `${item.label}: ${moneda(item.parsed)}` } }
    } }
  })
  $('leyendaCategorias').replaceChildren(...filas.map((fila, i) => {
    const item = document.createElement('div')
    item.className = 'flex items-center justify-between gap-2 min-w-0'
    const nombre = document.createElement('span')
    nombre.className = 'flex items-center gap-2 min-w-0 truncate'
    const punto = document.createElement('span')
    punto.className = 'w-3 h-3 shrink-0 rounded-full'
    punto.style.backgroundColor = paleta[i % paleta.length]
    const texto = document.createElement('span')
    texto.className = 'truncate'
    texto.textContent = fila.nombre
    nombre.append(punto, texto)
    const valor = document.createElement('strong')
    valor.className = 'shrink-0 text-gray-700'
    valor.textContent = moneda(fila.valor)
    item.append(nombre, valor)
    return item
  }))
}

function renderLista(id, filas, clientes = false) {
  const elementos = filas.map((fila, indice) => {
    const enlace = clientes && fila.id !== 'sin-cliente'
    const item = document.createElement(enlace ? 'a' : 'div')
    item.className = `flex items-center justify-between gap-3 border-t border-gray-100 py-2 text-sm ${enlace ? 'hover:text-primary' : ''}`
    if (enlace) item.href = `estado_cuenta.html?id=${encodeURIComponent(fila.id)}`
    const nombre = document.createElement('span')
    nombre.className = 'min-w-0 break-words'
    nombre.textContent = `${indice + 1}. ${fila.nombre}`
    const valor = document.createElement('strong')
    valor.className = 'shrink-0'
    valor.textContent = moneda(fila.valor)
    item.append(nombre, valor)
    return item
  })
  $(id).replaceChildren(...elementos)
}

function render() {
  if (!datos) return
  const desde = $('desdeFiltro').value
  const hasta = $('hastaFiltro').value
  const errorFiltros = $('errorFiltros')
  let mensaje = ''
  if (!desde || !hasta) mensaje = 'Selecciona ambas fechas.'
  else if (desde > hasta) mensaje = 'La fecha inicial debe ser anterior a la final.'
  else {
    const [anioDesde, mesDesde] = desde.slice(0, 7).split('-').map(Number)
    const [anioHasta, mesHasta] = hasta.slice(0, 7).split('-').map(Number)
    if ((anioHasta - anioDesde) * 12 + mesHasta - mesDesde + 1 > 60) {
      mensaje = 'Elige un período de hasta cinco años.'
    }
  }
  errorFiltros.textContent = mensaje
  errorFiltros.classList.toggle('hidden', !mensaje)
  if (mensaje) return

  const resultado = calcularFinanzas(datos, {
    desde, hasta, clienteId: $('clienteFiltro').value, tipo: $('tipoFiltro').value,
    categoriaId: $('categoriaProductoFiltro').value, limite: Number($('limiteRanking').value)
  })
  $('kpiVentas').textContent = moneda(resultado.resumen.ventas)
  $('kpiCobros').textContent = moneda(resultado.resumen.cobros)
  $('kpiPendiente').textContent = moneda(resultado.resumen.pendiente)
  $('kpiFacturas').textContent = resultado.resumen.facturas.toLocaleString('es-NI')
  $('kpiClientes').textContent = resultado.resumen.clientes.toLocaleString('es-NI')
  $('kpiTicket').textContent = moneda(resultado.resumen.ticketMedio)
  $('contenidoFinanzas').classList.remove('hidden')
  renderMensual(resultado.mensual)
  renderBarras('graficaClientesCompra', 'vacioClientesCompra', resultado.clientesCompra, '#E13C96', true)
  renderBarras('graficaClientesDeuda', 'vacioClientesDeuda', resultado.clientesDeuda, '#8B5CF6', true)
  renderLista('listaClientesCompra', resultado.clientesCompra, true)
  renderLista('listaClientesDeuda', resultado.clientesDeuda, true)
  renderCategorias(resultado.categorias)
  renderBarras('graficaSubcategorias', 'vacioSubcategorias', resultado.subcategorias, '#8AC440')
  renderLista('listaSubcategorias', resultado.subcategorias)
  lucide.createIcons()
}

async function cargar() {
  $('actualizarFinanzas').disabled = true
  $('cargandoFinanzas').classList.remove('hidden')
  $('errorFinanzas').classList.add('hidden')
  try {
    if (typeof Chart === 'undefined') throw new Error('No se pudieron cargar las gráficas. Revisa la conexión a internet.')
    const [facturas, abonos, detalles, clientes, categorias, subcategorias] = await Promise.all([
      obtenerTodos('facturas'), obtenerTodos('abonos'), obtenerTodos('productos_factura'),
      obtenerTodos('clientes'), obtenerTodos('categorias'), obtenerTodos('subcategorias')
    ])
    datos = { facturas, abonos, detalles, clientes, categorias, subcategorias }
    llenarOpciones()
    render()
  } catch (error) {
    console.error(error)
    $('errorFinanzas').textContent = error.message || 'No se pudieron cargar las finanzas.'
    $('errorFinanzas').classList.remove('hidden')
  } finally {
    $('actualizarFinanzas').disabled = false
    $('cargandoFinanzas').classList.add('hidden')
  }
}

$('periodoFiltro').addEventListener('change', () => { aplicarPeriodo($('periodoFiltro').value); render() })
const camposMes = ['mesNumeroFiltro', 'anioMesFiltro']
camposMes.forEach(id => $(id).addEventListener('change', () => {
  $('periodoFiltro').value = 'mes'
  sincronizarSelect('periodoFiltro')
  aplicarPeriodo('mes')
  render()
}))
const camposFecha = ['desdeFiltro', 'hastaFiltro']
camposFecha.forEach(id => $(id).addEventListener('change', () => {
  $('periodoFiltro').value = 'personalizado'
  $('mesNumeroFiltro').value = ''
  $('anioMesFiltro').value = ''
  sincronizarSelect('mesNumeroFiltro')
  sincronizarSelect('anioMesFiltro')
  sincronizarSelect('periodoFiltro')
  render()
}))
const camposFiltro = ['clienteFiltro', 'tipoFiltro', 'categoriaProductoFiltro', 'limiteRanking']
camposFiltro.forEach(id => $(id).addEventListener('change', render))
$('actualizarFinanzas').addEventListener('click', cargar)
$('restablecerFiltros').addEventListener('click', () => {
  $('periodoFiltro').value = '12m'
  $('clienteFiltro').value = 'todos'
  $('tipoFiltro').value = 'todos'
  $('categoriaProductoFiltro').value = 'todas'
  $('limiteRanking').value = '5'
  camposFiltro.forEach(sincronizarSelect)
  sincronizarSelect('periodoFiltro')
  aplicarPeriodo('12m')
  render()
})

llenarAnios()
aplicarPeriodo('12m')
cargar()
