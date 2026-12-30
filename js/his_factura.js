import { supabase } from './supabase.js'
import { htmlFacturaPDF, descargarPDF } from './pdf.js'

// =============================
// ELEMENTOS
// =============================
const lista = document.getElementById('listaFacturas')
const buscarNumero = document.getElementById('buscarNumero')
const buscarCliente = document.getElementById('buscarCliente')

const filtroTodos = document.getElementById('filtroTodos')
const filtroPendiente = document.getElementById('filtroPendiente')
const filtroPagado = document.getElementById('filtroPagado')
const filtroAbonado = document.getElementById('filtroAbonado')
const filtroFecha = document.getElementById('filtroFecha')

const modal = document.getElementById('modalDetalle')
const detalleContenido = document.getElementById('detalleContenido')
const cerrarDetalle = document.getElementById('cerrarDetalle')
const modalAbonoFactura = document.getElementById('modalAbonoFactura')
const formAbonoFactura = document.getElementById('formAbonoFactura')
const montoAbonoFactura = document.getElementById('montoAbonoFactura')
const pendienteAbonoFactura = document.getElementById('pendienteAbonoFactura')
const restanteAbonoFactura = document.getElementById('restanteAbonoFactura')
const fechaAbonoFactura = document.getElementById('fechaAbonoFactura')
const errorAbonoFactura = document.getElementById('errorAbonoFactura')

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
  const { data } = await supabase
    .from('facturas')
    .select(`*, clientes ( nombre )`)
    .order('numero', { ascending: false })

  facturas = data || []
  filtrar()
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
    const fecha = new Date(`${fechaAbonoFactura.value}T12:00:00`)
    if (Number.isNaN(fecha.getTime())) throw new Error('Selecciona una fecha válida')

    const { data: abono, error: errorInsertar } = await supabase.from('abonos')
      .insert([{ factura_id: facturaAbonando.id, monto, fecha: fecha.toISOString() }])
      .select().single()
    if (errorInsertar) throw errorInsertar

    const estado = monto >= pendiente ? 'pagado' : 'abonado'
    const { error: errorEstado } = await supabase.from('facturas')
      .update({ estado }).eq('id', facturaAbonando.id)
    if (errorEstado) {
      await supabase.from('abonos').delete().eq('id', abono.id)
      throw errorEstado
    }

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

function formatearFechaGuate(fecha) {
  if (!fecha) return ''

  return new Date(fecha).toLocaleDateString('sv-SE', {
    timeZone: 'America/Guatemala'
  }) // YYYY-MM-DD
}

// =============================
// FILTRAR
// =============================
function filtrar() {
  const num = buscarNumero.value.toLowerCase()
  const cli = buscarCliente.value.toLowerCase()
  const fecha = filtroFecha.value

  let filtrados = facturas.filter(f => {

    const matchNumero = f.numero.toString().includes(num)
    const matchCliente = f.clientes?.nombre?.toLowerCase().includes(cli)

    let matchFecha = true

    if (fecha) {
      matchFecha = formatearFechaGuate(f.fecha) === fecha
    }

    return matchNumero && matchCliente && matchFecha
  })

  if (filtroEstado !== 'todos') {
    filtrados = filtrados.filter(f => f.estado === filtroEstado)
  }

  renderFacturas(filtrados)
}

// EVENTOS
buscarNumero.addEventListener('input', filtrar)
buscarCliente.addEventListener('input', filtrar)
filtroFecha.addEventListener('change', filtrar)

filtroTodos.onclick = () => { filtroEstado = 'todos'; filtrar() }
filtroPendiente.onclick = () => { filtroEstado = 'pendiente'; filtrar() }
filtroPagado.onclick = () => { filtroEstado = 'pagado'; filtrar() }
filtroAbonado.onclick = () => { filtroEstado = 'abonado'; filtrar() }

// =============================
// VER DETALLE
// =============================
window.verDetalle = async (id) => {

  const { data } = await supabase
    .from('productos_factura')
    .select(`
      *,
      subcategorias (
        nombre,
        categorias ( nombre )
      )
    `)
    .eq('factura_id', id)

  const totalItems = data.length
  const totalGeneral = data.reduce((acc, p) => acc + (p.cantidad * p.precio), 0)

  let html = `
    <div class="space-y-4">

      <!-- HEADER BONITO -->
      <div class="bg-gradient-to-r from-pink-50 to-green-50 p-4 rounded-xl">
        <p class="text-xs text-gray-500">Detalle de factura</p>
        <p class="text-xl font-bold text-gray-800">
          ${totalItems} productos
        </p>
        <p class="text-sm text-gray-600 mt-1">
          Total: <span class="font-bold text-gray-900">C$ ${totalGeneral.toFixed(2)}</span>
        </p>
      </div>
  `

  data.forEach(p => {

    const subtotal = p.cantidad * p.precio

    html += `
      <div class="bg-white border rounded-xl p-4 shadow-sm hover:shadow-md transition space-y-2">

        <!-- CATEGORIA -->
        <div class="flex justify-between items-start">

          <div>
            <p class="text-xs text-gray-400">Categoría</p>
            <p class="font-semibold text-gray-700">
              ${p.subcategorias?.categorias?.nombre || '—'}
            </p>
          </div>

          <span class="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded">
            x${p.cantidad}
          </span>

        </div>

        <!-- PRODUCTO -->
        <div>
          <p class="text-xs text-gray-400">Subcategoría</p>
          <p class="font-bold text-gray-700">
            ${p.subcategorias?.nombre || ''}
          </p>
        </div>

        <!-- DESCRIPCION -->
        <p class="text-sm text-gray-400">Descripción</p>
          <p class="font-bold text-gray-700">  
          ${p.descripcion || ''}
        </p>

        <!-- FOOTER -->
        <div class="flex justify-between items-center pt-2 border-t">

          <p class="text-sm text-gray-500">
            C$ ${Number(p.precio).toFixed(2)} c/u
          </p>

          <p class="text-lg font-bold text-green-600">
            C$ ${subtotal.toFixed(2)}
          </p>

        </div>

      </div>
    `
  })

  html += `</div>`

  detalleContenido.innerHTML = html

  modal.classList.remove('hidden')
  modal.classList.add('flex')

  lucide.createIcons()
}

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

  await descargarPDF(
    htmlFacturaPDF(factura, factura.clientes, detalles || [], abonos || []),
    `factura_${factura.numero}.pdf`
  )
}

// =============================
cerrarDetalle.onclick = () => {
  modal.classList.add('hidden')
}

// =============================
cargarFacturas()
