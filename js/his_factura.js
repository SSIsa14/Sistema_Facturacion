import { supabase } from './supabase.js'
import { htmlFacturaPDF, descargarPDF } from './pdf.js'
import { abrirDetalleFactura } from './factura_detalle.js'
import { fechaLocal } from './finanzas_analytics.js'
import { montarSelectorMetodoPago, registrarPago } from './pagos.js'
import { cargarDatosCuentaCliente } from './cuenta_datos.js'
import { calcularCuentaCliente } from './cuenta_resumen.js'

// =============================
// ELEMENTOS
// =============================
const lista = document.getElementById('listaFacturas')
const buscarNumero = document.getElementById('buscarNumero')
const clienteFiltro = document.getElementById('clienteFiltro')
const mesFiltro = document.getElementById('mesFiltro')
const anioFiltro = document.getElementById('anioFiltro')

const filtroTodos = document.getElementById('filtroTodos')
const filtroPendiente = document.getElementById('filtroPendiente')
const filtroPagado = document.getElementById('filtroPagado')
const filtroAbonado = document.getElementById('filtroAbonado')
const filtroFecha = document.getElementById('filtroFecha')

const modalAbonoFactura = document.getElementById('modalAbonoFactura')
const formAbonoFactura = document.getElementById('formAbonoFactura')
const montoAbonoFactura = document.getElementById('montoAbonoFactura')
const pendienteAbonoFactura = document.getElementById('pendienteAbonoFactura')
const restanteAbonoFactura = document.getElementById('restanteAbonoFactura')
const fechaAbonoFactura = document.getElementById('fechaAbonoFactura')
const errorAbonoFactura = document.getElementById('errorAbonoFactura')
const metodoAbonoHistorial = montarSelectorMetodoPago(document.getElementById('metodoAbonoHistorial'))

// PDF
const pdfContainer = document.getElementById('pdfContainer')
const pdfNumero = document.getElementById('pdfNumero')
const pdfCliente = document.getElementById('pdfCliente')
const pdfTipo = document.getElementById('pdfTipo')
const pdfEstado = document.getElementById('pdfEstado')
const pdfDetalle = document.getElementById('pdfDetalle')
const pdfTotal = document.getElementById('pdfTotal')

let facturas = []
let filtroEstado = 'todos'
let facturaAbonando = null
let pendienteAbonando = 0

// =============================
// CARGAR FACTURAS
// =============================
async function cargarFacturas() {
  const todas = []
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await supabase.from('facturas')
      .select('*, clientes(nombre)').order('numero', { ascending: false })
      .range(inicio, inicio + 999)
    if (error) throw error
    todas.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  facturas = todas
  llenarFiltros()
  filtrar()
}

function llenarFiltros() {
  const clienteSeleccionado = clienteFiltro.value
  const clientes = new Map(facturas.filter(f => f.cliente_id && f.clientes?.nombre)
    .map(f => [String(f.cliente_id), f.clientes.nombre]))
  clienteFiltro.replaceChildren(new Option('Todos los clientes', 'todos'))
  const clientesOrdenados = [...clientes.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'))
  clientesOrdenados
    .forEach(([id, nombre]) => clienteFiltro.add(new Option(nombre, id)))
  clienteFiltro.value = clientes.has(clienteSeleccionado) ? clienteSeleccionado : 'todos'
  clienteFiltro.dispatchEvent(new Event('ui-select:sync'))

  const anioSeleccionado = anioFiltro.value
  const anios = [...new Set(facturas.map(f => fechaLocal(f.fecha).slice(0, 4)).filter(Boolean))]
    .sort((a, b) => b.localeCompare(a))
  anioFiltro.replaceChildren(new Option('Todos los años', ''))
  anios.forEach(anio => anioFiltro.add(new Option(anio, anio)))
  anioFiltro.value = anios.includes(anioSeleccionado) ? anioSeleccionado : ''
  anioFiltro.dispatchEvent(new Event('ui-select:sync'))
}

// =============================
// BADGE
// =============================
function badgeEstado(estado) {
  const config = {
    pendiente: {
      label: 'Pendiente',
      class: 'bg-yellow-100 text-yellow-700'
    },
    abonado: {
      label: 'Abonada',
      class: 'bg-blue-100 text-blue-700'
    },
    pagado: {
      label: 'Pagada',
      class: 'bg-green-100 text-green-700'
    }
  }

  const e = config[estado] || {
    label: estado,
    class: 'bg-gray-100 text-gray-700'
  }

  return `<span class="px-2 py-1 rounded text-xs ${e.class}">${e.label}</span>`
}

// =============================
// RENDER MEJORADO PRO
// =============================
function renderFacturas(listaData) {
  lista.innerHTML = ''
  if (!listaData.length) {
    lista.innerHTML = '<p class="bg-white border rounded-2xl p-6 text-center text-gray-500">No hay facturas con estos filtros.</p>'
    return
  }

  listaData.forEach(f => {

    const fecha = f.fecha
      ? new Date(f.fecha).toLocaleDateString('es-GT', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        })
      : ''

    lista.innerHTML += `
      <div class="bg-white rounded-2xl shadow hover:shadow-lg transition p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border border-gray-100">

        <!-- INFO IZQUIERDA -->
        <div class="flex flex-col">
          
          <p class="text-sm text-gray-400">Factura</p>
          <p class="text-xl font-bold text-gray-800">#${f.numero}</p>

          <p class="text-lg font-semibold text-gray-800 mt-2 flex items-center gap-2">
            <i data-lucide="user" class="w-4 h-4 text-secondary"></i>
            ${f.clientes?.nombre || 'Sin cliente'}
          </p>

          <!--  FECHA DESTACADA -->
          <p class="text-base font-semibold text-gray-700 mt-2 flex items-center gap-2">
            <i data-lucide="calendar" class="w-4 h-4 text-primary"></i>
            ${fecha}
          </p>
        </div>

        <!-- INFO CENTRO -->
        <div class="text-sm text-gray-700 space-y-1">
          <p>
            <span class="font-semibold">Tipo:</span> ${f.tipo}
          </p>

          <p class="text-lg font-bold text-gray-900">
            C$ ${Number(f.total).toFixed(2)}
          </p>
        </div>

        <!-- ESTADO -->
        <div>
          ${badgeEstado(f.estado)}
        </div>

        <!-- ACCIONES -->
        <div class="flex flex-wrap items-center gap-2">
          ${f.tipo === 'credito' && f.estado !== 'pagado' ? `
          <button onclick="abrirAbonoFactura('${f.id}')"
            class="group flex items-center gap-2 px-6 py-2 rounded-full bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 hover:shadow-md transition-all duration-200"
            title="Abonar factura">
            <i data-lucide="plus-circle" class="w-4 h-4 text-green-600 group-hover:scale-110 transition"></i>
            <span class="font-semibold text-sm">Abonar</span>
          </button>` : ''}
          
          <button 
            onclick="verDetalle('${f.id}')"
            class="p-2 rounded-lg hover:bg-gray-100 text-primary transition"
            title="Ver detalle"
          >
            <i data-lucide="eye"></i>
          </button>

          <button 
            onclick="descargarPDFHistorial('${f.id}')"
            class="p-2 rounded-lg hover:bg-gray-100 text-blue-600 transition"
            title="Descargar PDF"
          >
            <i data-lucide="download"></i>
          </button>

        </div>

      </div>
    `
  })

  lucide.createIcons()
}

function mostrarErrorAbono(mensaje = '') {
  errorAbonoFactura.textContent = mensaje
  errorAbonoFactura.classList.toggle('hidden', !mensaje)
}

async function obtenerPendiente(factura) {
  const { data, error } = await supabase.from('abonos')
    .select('monto').eq('factura_id', factura.id)
  if (error) throw error
  const abonado = (data || []).reduce((s, a) => s + Number(a.monto), 0)
  return Math.max(0, Math.round((Number(factura.total) - abonado) * 100) / 100)
}

window.abrirAbonoFactura = async id => {
  mostrarErrorAbono()
  try {
    const { data: factura, error } = await supabase.from('facturas')
      .select('*').eq('id', id).single()
    if (error) throw error
    if (factura.tipo !== 'credito') throw new Error('Esta factura es de contado')
    const pendiente = await obtenerPendiente(factura)
    if (pendiente <= 0) {
      await cargarFacturas()
      return alert('Esta factura ya está pagada')
    }

    facturaAbonando = factura
    pendienteAbonando = pendiente
    document.getElementById('tituloAbonoFactura').textContent = `Abonar factura #${factura.numero}`
    pendienteAbonoFactura.textContent = pendiente.toFixed(2)
    restanteAbonoFactura.textContent = pendiente.toFixed(2)
    montoAbonoFactura.value = ''
    montoAbonoFactura.max = pendiente.toFixed(2)
    metodoAbonoHistorial.establecer()
    const hoy = new Date()
    fechaAbonoFactura.value = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`
    modalAbonoFactura.classList.remove('hidden')
    modalAbonoFactura.classList.add('flex')
  } catch (error) {
    alert(error.message || 'No se pudo abrir el abono')
  }
}

montoAbonoFactura.addEventListener('input', () => {
  const monto = Number(montoAbonoFactura.value) || 0
  restanteAbonoFactura.textContent = Math.max(0, pendienteAbonando - monto).toFixed(2)
})

document.getElementById('cancelarAbonoFactura').onclick = () => {
  modalAbonoFactura.classList.add('hidden')
  modalAbonoFactura.classList.remove('flex')
}

formAbonoFactura.addEventListener('submit', async e => {
  e.preventDefault()
  const boton = document.getElementById('guardarAbonoFactura')
  if (boton.disabled || !facturaAbonando) return
  boton.disabled = true
  mostrarErrorAbono()
  try {
    const monto = Number(montoAbonoFactura.value)
    const pendiente = await obtenerPendiente(facturaAbonando)
    if (!Number.isFinite(monto) || monto <= 0 || monto > pendiente ||
        Math.abs(monto * 100 - Math.round(monto * 100)) > 1e-8 || !fechaAbonoFactura.value) {
      throw new Error(`El abono debe estar entre C$ 0.01 y C$ ${pendiente.toFixed(2)}`)
    }
    await registrarPago({
      clienteId: facturaAbonando.cliente_id,
      facturaId: facturaAbonando.id,
      monto,
      fecha: fechaAbonoFactura.value,
      metodoPago: metodoAbonoHistorial.obtener()
    })

    modalAbonoFactura.classList.add('hidden')
    modalAbonoFactura.classList.remove('flex')
    facturaAbonando = null
    await cargarFacturas()
    alert('Abono guardado correctamente')
  } catch (error) {
    mostrarErrorAbono(error.message || 'No se pudo guardar el abono')
  } finally {
    boton.disabled = false
  }
})

// =============================
// FILTRAR
// =============================
function filtrar() {
  const num = buscarNumero.value.toLowerCase()
  const fecha = filtroFecha.value
  const mes = mesFiltro.value
  const anio = anioFiltro.value
  const cliente = clienteFiltro.value

  let filtrados = facturas.filter(f => {
    const dia = fechaLocal(f.fecha)
    return String(f.numero).includes(num) &&
      (cliente === 'todos' || String(f.cliente_id) === cliente) &&
      (!fecha || dia === fecha) &&
      (!mes || dia.slice(5, 7) === mes) &&
      (!anio || dia.slice(0, 4) === anio)
  })

  if (filtroEstado !== 'todos') {
    filtrados = filtrados.filter(f => f.estado === filtroEstado)
  }

  renderFacturas(filtrados)
}

// EVENTOS
buscarNumero.addEventListener('input', filtrar)
clienteFiltro.addEventListener('change', filtrar)
const selectsPeriodo = [mesFiltro, anioFiltro]
selectsPeriodo.forEach(select => select.addEventListener('change', () => {
  filtroFecha.value = ''
  filtrar()
}))
filtroFecha.addEventListener('change', () => {
  mesFiltro.value = ''
  anioFiltro.value = ''
  mesFiltro.dispatchEvent(new Event('ui-select:sync'))
  anioFiltro.dispatchEvent(new Event('ui-select:sync'))
  filtrar()
})
document.getElementById('limpiarFiltros').addEventListener('click', () => {
  buscarNumero.value = ''
  clienteFiltro.value = 'todos'
  mesFiltro.value = ''
  anioFiltro.value = ''
  filtroFecha.value = ''
  const selects = [clienteFiltro, mesFiltro, anioFiltro]
  selects.forEach(select => select.dispatchEvent(new Event('ui-select:sync')))
  filtroEstado = 'todos'
  filtrar()
})

filtroTodos.onclick = () => { filtroEstado = 'todos'; filtrar() }
filtroPendiente.onclick = () => { filtroEstado = 'pendiente'; filtrar() }
filtroPagado.onclick = () => { filtroEstado = 'pagado'; filtrar() }
filtroAbonado.onclick = () => { filtroEstado = 'abonado'; filtrar() }

// =============================
// VER DETALLE
// =============================
window.verDetalle = id => abrirDetalleFactura(id).catch(error => {
  alert(error.message || 'No se pudo abrir el detalle')
})

// =============================
// PDF (MISMO DISEÑO)
// =============================
window.descargarPDFHistorial = async (id) => {

  // 1. FACTURA
  const { data: factura } = await supabase
    .from('facturas')
    .select(`*, clientes (*)`)
    .eq('id', id)
    .single()

  // 2. DETALLES
  const { data: detalles } = await supabase
    .from('productos_factura')
    .select(`
      *,
      subcategorias (
        nombre,
        categorias ( nombre )
      )
    `)
    .eq('factura_id', id)

  // 3. ABONOS
  const { data: abonos } = await supabase
    .from('abonos')
    .select('*')
    .eq('factura_id', id)
  const datosCuenta = await cargarDatosCuentaCliente(factura.cliente_id)

  await descargarPDF(
    htmlFacturaPDF(factura, factura.clientes, detalles || [], abonos || [],
      calcularCuentaCliente(datosCuenta.facturas, datosCuenta.abonos)),
    `factura_${factura.numero}.pdf`
  )
}

// =============================
cargarFacturas().catch(error => {
  lista.textContent = error.message || 'No se pudieron cargar las facturas'
})
