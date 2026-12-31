import { supabase } from './supabase.js'
import { pdfHoja, pdfEncabezado, pdfCliente, pdfCajas, pdfTablaSimple, pdfGracias, htmlFacturaPDF, pdfBloqueFactura, descargarPDF } from './pdf.js'
import { abrirDetalleFactura } from './factura_detalle.js'
import { fechaLocal } from './finanzas_analytics.js'
import { metodoPagoTexto, montarSelectorMetodoPago, planificarAbonoGeneral, registrarPago, validarMetodoPago } from './pagos.js'
import { agruparAbonosPorFecha, calcularCuentaCliente } from './cuenta_resumen.js'
import { cargarDatosCuentaCliente, cargarProductosFacturas } from './cuenta_datos.js'
import { descargarResumenMovimientos } from './pdf_cuenta.js'

// =============================
// ELEMENTOS
// =============================
const nombreCliente = document.getElementById('nombreCliente')
const totalFacturadoEl = document.getElementById('totalFacturado')
const totalPagadoEl = document.getElementById('totalPagado')
const totalDebeEl = document.getElementById('totalDebe')
const lista = document.getElementById('listaFacturas')
const buscarNumero = document.getElementById('buscarNumero')
const filtroFecha = document.getElementById('filtroFecha')

// MODAL ABONO
const modalAbono = document.getElementById('modalAbono')
const modalPendiente = document.getElementById('modalPendiente')
const modalRestante = document.getElementById('modalRestante')
const inputAbono = document.getElementById('inputAbono')
const inputFechaAbono = document.getElementById('inputFechaAbono')
const cancelarAbono = document.getElementById('cancelarAbono')
const confirmarAbono = document.getElementById('confirmarAbono')
const botonAbonoGeneral = document.getElementById('abonarSaldoCliente')
const distribucionAbono = document.getElementById('distribucionAbono')
const metodoAbonoCuenta = montarSelectorMetodoPago(document.getElementById('metodoAbonoCuenta'))
const metodoEditAbono = montarSelectorMetodoPago(document.getElementById('metodoEditAbono'))

// MODAL SUCCESS
const modalSuccess = document.getElementById('modalSuccess')
const descargarAbonoPDF = document.getElementById('descargarAbonoPDF')
const cerrarSuccess = document.getElementById('cerrarSuccess')

// =============================
const params = new URLSearchParams(window.location.search)
const clienteId = params.get('id')
document.getElementById('crearFacturaCliente').href = `factura.html?cliente=${encodeURIComponent(clienteId || '')}&volver=cuenta`

let facturas = []
let abonos = []
let facturaActual = null
let pendienteActual = 0
let ultimoAbono = null
let ultimoPagoGeneral = null
let modoAbonoGeneral = false
let estadoFiltro = 'todos'

function formatearFechaGuate(fecha) {
  if (!fecha) return ''

  return new Date(fecha).toLocaleDateString('sv-SE', {
    timeZone: 'America/Guatemala'
  })
}

// Muestra una fecha correctamente en Guatemala.
// Las cadenas solo-fecha (YYYY-MM-DD) se parsean como UTC por JS,
// lo que retrocede un día en zonas UTC-. Agregar T12:00:00 fuerza
// el parsing como hora local y no cruza el límite de medianoche.
function fmtFecha(fecha) {
  if (!fecha) return ''
  const str = /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ? `${fecha}T12:00:00`
    : fecha
  return new Date(str).toLocaleDateString()
}

function filtrarFacturas() {

  const num = buscarNumero.value.toLowerCase()
  const fecha = filtroFecha.value
  const estado = estadoFiltro

  let filtradas = facturas.filter(f => {

    const matchNumero = f.numero.toString().includes(num)

    let matchFecha = true
    if (fecha) {
      matchFecha = formatearFechaGuate(f.fecha) === fecha
    }

    let matchEstado = true
    if (estado !== 'todos') {
      matchEstado = f.estado === estado
    }

    return matchNumero && matchFecha && matchEstado
  })

  renderFacturas(filtradas)
}

buscarNumero.addEventListener('input', filtrarFacturas)
filtroFecha.addEventListener('change', filtrarFacturas)

const btnTodos = document.getElementById('filtroTodos')
const btnPendiente = document.getElementById('filtroPendiente')
const btnAbonado = document.getElementById('filtroAbonado')
const btnPagado = document.getElementById('filtroPagado')

// función para activar estilo bonito
function activarBoton(btnActivo) {
  document.querySelectorAll('.filtro-btn').forEach(b => {
    b.classList.remove('ring-2', 'ring-primary', 'bg-primary', 'text-white')
  })

  btnActivo.classList.add('ring-2', 'ring-blue-200')
}

// eventos
btnTodos.onclick = () => {
  estadoFiltro = 'todos'
  activarBoton(btnTodos)
  filtrarFacturas()
}

btnPendiente.onclick = () => {
  estadoFiltro = 'pendiente'
  activarBoton(btnPendiente)
  filtrarFacturas()
}

btnAbonado.onclick = () => {
  estadoFiltro = 'abonado'
  activarBoton(btnAbonado)
  filtrarFacturas()
}

btnPagado.onclick = () => {
  estadoFiltro = 'pagado'
  activarBoton(btnPagado)
  filtrarFacturas()
}

// =============================
// CARGAR DATA
// =============================
let clienteActual = null

async function cargarEstado() {
  botonAbonoGeneral.disabled = true

  const { data: cliente, error: errorCliente } = await supabase
    .from('clientes')
    .select('*')
    .eq('id', clienteId)
    .single()
  if (errorCliente) throw errorCliente

  clienteActual = cliente
  nombreCliente.textContent = `Cliente: ${cliente.nombre}`

  const datosCuenta = await cargarDatosCuentaCliente(clienteId)
  facturas = datosCuenta.facturas
  abonos = datosCuenta.abonos

  calcularResumen()
  renderHistorialAbonos()
  renderFacturas(facturas)
  botonAbonoGeneral.disabled = planificarAbonoGeneral(facturas, abonos).pendienteTotal <= 0
}

// =============================
// RESUMEN
// =============================
function pagadoDeFactura(f) {
  if (f.estado === 'pagado') return Number(f.total)
  return abonos
    .filter(a => a.factura_id === f.id)
    .reduce((sum, a) => sum + Number(a.monto), 0)
}

function calcularTotales(listaFacturas = facturas) {
  let totalFacturado = 0
  let totalPagado = 0

  listaFacturas.forEach(f => {
    totalFacturado += Number(f.total)
    totalPagado += pagadoDeFactura(f)
  })

  return { totalFacturado, totalPagado, debe: totalFacturado - totalPagado }
}

function calcularResumen() {
  const resumen = calcularCuentaCliente(facturas, abonos)
  totalFacturadoEl.textContent = `C$ ${resumen.compras.toFixed(2)}`
  totalPagadoEl.textContent = `C$ ${resumen.pagos.toFixed(2)}`
  totalDebeEl.textContent = `C$ ${resumen.saldoFinal.toFixed(2)}`
  const nota = document.getElementById('notaSaldoAnterior')
  nota.classList.toggle('hidden', !resumen.saldosAnteriores)
  nota.textContent = resumen.saldosAnteriores
    ? `Además: C$ ${resumen.saldosAnteriores.toFixed(2)} de saldo anterior fuera del sistema`
    : ''
}

const historialAbonosEl = document.getElementById('historialAbonos')
const verTodosAbonosEl = document.getElementById('verTodosAbonos')
let gruposHistorial = []
let historialExpandido = false

function renderHistorialAbonos() {
  gruposHistorial = agruparAbonosPorFecha(facturas, abonos)
  document.getElementById('contadorHistorialAbonos').textContent =
    `${gruposHistorial.length} día${gruposHistorial.length === 1 ? '' : 's'} con abonos`
  historialAbonosEl.replaceChildren()
  if (!gruposHistorial.length) {
    const vacio = document.createElement('p')
    vacio.className = 'text-sm text-gray-500'
    vacio.textContent = 'Todavía no hay abonos registrados para este cliente.'
    historialAbonosEl.appendChild(vacio)
  }
  for (const grupo of (historialExpandido ? gruposHistorial : gruposHistorial.slice(0, 6))) {
    const tarjeta = document.createElement('details')
    tarjeta.className = 'border border-gray-200 rounded-xl p-3 sm:p-4 min-w-0 bg-gray-50'
    const encabezado = document.createElement('summary')
    encabezado.className = 'cursor-pointer list-none'
    const cabecera = document.createElement('div')
    cabecera.className = 'flex flex-wrap items-start justify-between gap-2'
    const datos = document.createElement('div')
    const fecha = document.createElement('p')
    fecha.className = 'font-semibold text-gray-800'
    fecha.textContent = `Abonos del ${fmtFecha(grupo.fecha)}`
    const metodo = document.createElement('p')
    metodo.className = 'text-sm text-gray-500'
    metodo.textContent = grupo.metodos.length === 1
      ? metodoPagoTexto(grupo.metodos[0])
      : `${grupo.metodos.length} métodos de pago`
    datos.append(fecha, metodo)
    const monto = document.createElement('strong')
    monto.className = 'text-green-700 whitespace-nowrap'
    monto.textContent = `C$ ${grupo.monto.toFixed(2)}`
    cabecera.append(datos, monto)
    encabezado.appendChild(cabecera)
    const accion = document.createElement('span')
    accion.className = 'block mt-2 text-xs font-semibold text-primary'
    accion.textContent = 'Ver distribución'
    encabezado.appendChild(accion)
    tarjeta.appendChild(encabezado)
    tarjeta.addEventListener('toggle', () => {
      accion.textContent = tarjeta.open ? 'Ocultar distribución' : 'Ver distribución'
    })

    const contenido = document.createElement('div')
    contenido.className = 'mt-3 pt-3 border-t border-gray-200'

    const aplicaciones = document.createElement('div')
    aplicaciones.className = 'space-y-1 text-sm text-gray-600'
    grupo.aplicaciones.forEach(parte => {
      const linea = document.createElement('p')
      linea.className = 'flex justify-between gap-3'
      const factura = document.createElement('span')
      factura.textContent = `Factura #${parte.numero}`
      const importe = document.createElement('span')
      importe.className = 'whitespace-nowrap'
      importe.textContent = `C$ ${parte.monto.toFixed(2)}`
      linea.append(factura, importe)
      aplicaciones.appendChild(linea)
    })
    contenido.appendChild(aplicaciones)
    if (grupo.metodos.length > 1) {
      const metodos = document.createElement('p')
      metodos.className = 'mt-2 text-xs text-gray-500'
      metodos.textContent = grupo.metodos.map(item =>
        `${metodoPagoTexto(item)}: C$ ${item.monto.toFixed(2)}`).join(' · ')
      contenido.appendChild(metodos)
    }
    const boton = document.createElement('button')
    boton.type = 'button'
    boton.dataset.comprobante = grupo.clave
    boton.className = 'mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline'
    boton.textContent = 'Descargar comprobante PDF'
    contenido.appendChild(boton)
    tarjeta.appendChild(contenido)
    historialAbonosEl.appendChild(tarjeta)
  }
  verTodosAbonosEl.classList.toggle('hidden', gruposHistorial.length <= 6)
  verTodosAbonosEl.textContent = historialExpandido ? 'Mostrar menos' : 'Ver todos los abonos'
}

verTodosAbonosEl.addEventListener('click', () => {
  historialExpandido = !historialExpandido
  renderHistorialAbonos()
})

historialAbonosEl.addEventListener('click', async evento => {
  const boton = evento.target.closest('[data-comprobante]')
  if (!boton || boton.disabled) return
  const grupo = gruposHistorial.find(item => item.clave === boton.dataset.comprobante)
  if (!grupo) return
  boton.disabled = true
  try {
    await generarAbonoGeneralPDF(grupo)
  } catch (error) {
    alert(error.message || 'No se pudo descargar el comprobante')
  } finally {
    boton.disabled = false
  }
})


// =============================
// RENDER
// =============================
function renderFacturas(listaData = facturas) {

  lista.innerHTML = ''
  const tamanoGrupos = new Map()
  abonos.forEach(abono => {
    if (abono.pago_grupo_id) {
      tamanoGrupos.set(abono.pago_grupo_id, (tamanoGrupos.get(abono.pago_grupo_id) || 0) + 1)
    }
  })

  listaData.forEach(f => {

    const abonosFactura = abonos.filter(a => a.factura_id === f.id)

    let abonadoReal = f.estado === 'pagado'
      ? f.total
      : abonosFactura.reduce((sum, a) => sum + Number(a.monto), 0)

    const pendiente = f.total - abonadoReal
    const porcentaje = Math.min((abonadoReal / f.total) * 100, 100)

    const colorBarra =
      f.estado === 'pagado'
        ? 'bg-green-500'
        : f.estado === 'abonado'
          ? 'bg-blue-500'
          : 'bg-yellow-400'

    const badge = `
      <span class="px-3 py-1 rounded text-xs ${
        f.estado === 'pagado'
          ? 'bg-green-100 text-green-700'
          : f.estado === 'abonado'
            ? 'bg-blue-100 text-blue-700'
            : 'bg-yellow-100 text-yellow-700'
      }">
        ${f.estado}
      </span>
    `

    let htmlAbonos = ''

    abonosFactura.forEach((a, index) => {
      htmlAbonos += `
        <div class="text-xs text-gray-600 flex justify-between border-t pt-1">
          <span>Abono #${f.numero}.${index + 1}</span>
          <span>C$  ${Number(a.monto).toFixed(2)}</span>
        </div>
      `
    })

    const fecha = f.fecha
      ? fmtFecha(f.fecha)
      : ''

    lista.innerHTML += `
      <div class="bg-white p-4 rounded-xl shadow space-y-3 cursor-pointer hover:shadow-md transition" data-factura-id="${f.id}" tabindex="0" role="group" aria-label="Factura número ${f.numero}; pulsa Enter para ver el detalle">

      <!-- HEADER -->
      <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3">

        <div>
          <p class="text-xs text-gray-400">Factura</p>
          <p class="text-2xl font-bold text-gray-900">
            #${f.numero}
          </p>
        </div>

        

        <!-- ESTADO (UN POCO MÁS A LA DERECHA) -->
        <div class="flex justify-center items-center md:ml-12">
          ${badge}
        </div>

        <!-- FECHA MÁS GRANDE -->
        <div class="text-base font-semibold text-gray-600 flex items-center gap-2 md:justify-end">
          <i data-lucide="calendar" class="w-5 h-5 text-primary"></i>
          ${fecha}
        </div>

        <!-- BOTONES EDITAR / ELIMINAR FACTURA -->
        <div class="flex justify-end gap-2">
          <a href="factura.html?editar=${encodeURIComponent(f.id)}&cliente=${encodeURIComponent(clienteId)}&volver=cuenta"
            class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600
                   hover:bg-primary/10 hover:text-primary border border-gray-200
                   transition-all duration-200 text-xs font-semibold">
            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            Editar
          </a>
          <button onclick="abrirConfirmarBorrarDirecto('${f.id}')"
            class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-500
                   hover:bg-red-100 border border-red-200
                   transition-all duration-200 text-xs font-semibold">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            Eliminar
          </button>
        </div>

      </div>


        <!-- RESUMEN IMPORTES -->
        <div class="grid grid-cols-3 gap-3 text-center mt-3">

          <div>
            <p class="text-xs text-gray-500">Total</p>
            <p class="text-xl font-bold text-gray-800">C$  ${f.total}</p>
          </div>

          <div>
            <p class="text-xs text-gray-500">Pagado</p>
            <p class="text-xl font-bold text-green-600">
              C$  ${abonadoReal.toFixed(2)}
            </p>
          </div>

          <div>
            <p class="text-xs text-gray-500">Pendiente</p>
            <p class="text-xl font-bold text-red-500">
              C$  ${pendiente.toFixed(2)}
            </p>
          </div>

        </div>

        <!-- BARRA -->
        <div class="w-full bg-gray-200 rounded-full h-3 overflow-hidden mt-3">
          <div 
            class="${colorBarra} h-3 transition-all duration-500"
            style="width: ${porcentaje}%">
          </div>
        </div>

        <!-- PORCENTAJE -->
        <p class="text-xs text-gray-500 text-right">
          ${porcentaje.toFixed(0)}% pagado
        </p>

      <!-- BOTÓN ABONAR (CENTRADO Y BONITO) -->
      <div class="flex justify-center gap-3">

        ${f.estado !== 'pagado' ? `
          <button onclick="abrirModalAbono('${f.id}', ${pendiente})"
            class="group flex items-center gap-2 px-6 py-2 rounded-full
                  bg-green-50 text-green-700 border border-green-200
                  hover:bg-green-100 hover:shadow-md
                  transition-all duration-200">

            <i data-lucide="plus-circle"
              class="w-4 h-4 text-green-600 group-hover:scale-110 transition"></i>

            <span class="font-semibold text-sm">
              Abonar
            </span>

          </button>
        ` : ''}

          <!-- NUEVO BOTÓN PDF COMPLETO -->
          <button onclick="descargarFacturaCompleta('${f.id}')"
            class="group flex items-center gap-2 px-6 py-2 rounded-full
                  bg-blue-50 text-blue-700 border border-blue-200
                  hover:bg-blue-100 hover:shadow-md transition">

            <i data-lucide="download" class="w-4 h-4"></i>
            <span class="text-sm font-semibold">Factura PDF</span>
          </button>

      </div>

      <!-- DROPDOWN ABONOS (solo si hay) -->
      ${abonosFactura.length ? `
      <div class="mt-2">

        <details class="group bg-gray-50 rounded-lg p-2">

          <summary class="cursor-pointer text-sm font-semibold text-gray-600 flex justify-between items-center">
            Ver abonos (${abonosFactura.length})
            <span class="text-xs text-gray-400 group-open:rotate-180 transition">⌄</span>
          </summary>

          <div class="mt-2 space-y-2">

            ${
              abonosFactura.length
  ? abonosFactura.map((a, index) => `
  <div class="bg-white border rounded-xl p-3 shadow-sm space-y-2">

    <!-- HEADER -->
    <div class="flex justify-between items-start">

      <div class="flex flex-col">

        <span class="text-gray-700 font-semibold text-sm">
          Abono #${f.numero}.${index + 1}
        </span>

        <!-- FECHA CORRECTA -->
        <div class="text-sm font-semibold text-gray-600 flex items-center gap-2 mt-1">

          <i data-lucide="calendar" class="w-4 h-4 text-primary"></i>

          ${a.fecha ? fmtFecha(a.fecha) : ''}

        </div>

        <p class="text-xs text-gray-500 mt-1">${metodoPagoTexto(a)}</p>
        ${tamanoGrupos.get(a.pago_grupo_id) > 1 ? '<p class="text-xs text-green-700">Parte de un abono general</p>' : ''}

      </div>

      <span class="font-bold text-green-600 text-sm">
        C$  ${Number(a.monto).toFixed(2)}
      </span>

    </div>

    <!-- BOTONES -->
    <div class="flex justify-end gap-3 pt-1 flex-wrap">

      <button
        onclick='abrirModalAbonoDetalle(${JSON.stringify(a)})'
        class="flex items-center gap-1 text-pink-500 hover:text-pink-600">
        <i data-lucide="eye" class="w-4 h-4"></i>
        <span class="text-xs">Ver</span>
      </button>

      <button
        onclick='descargarAbonoIndividual(${JSON.stringify(a)}, ${JSON.stringify(f)}, "${nombreCliente.textContent.replace("Cliente: ", "")}")'
        class="flex items-center gap-1 text-green-600 hover:text-green-700">
        <i data-lucide="download" class="w-4 h-4"></i>
        <span class="text-xs">PDF</span>
      </button>

      <button
        onclick='abrirModalEditarAbono(${JSON.stringify(a)}, ${JSON.stringify(f)})'
        class="flex items-center gap-1 text-blue-500 hover:text-blue-700">
        <i data-lucide="pencil" class="w-4 h-4"></i>
        <span class="text-xs">Editar</span>
      </button>

      <button
        onclick='abrirConfirmarBorrarAbono(${JSON.stringify(a)}, ${JSON.stringify(f)})'
        class="flex items-center gap-1 text-red-500 hover:text-red-700">
        <i data-lucide="trash-2" class="w-4 h-4"></i>
        <span class="text-xs">Eliminar</span>
      </button>

    </div>

  </div>
`).join('')
  : '<p class="text-xs text-gray-400">Sin abonos</p>'
            }

          </div>

        </details>

      </div>
      ` : ''}

      </div>
    `
  })

  lucide.createIcons()
}

lista.addEventListener('click', evento => {
  const tarjeta = evento.target.closest('[data-factura-id]')
  if (!tarjeta || evento.target.closest('button, a, summary, details, input, select')) return
  abrirDetalleFactura(tarjeta.dataset.facturaId).catch(error => alert(error.message || 'No se pudo abrir el detalle'))
})
lista.addEventListener('keydown', evento => {
  if (evento.target !== evento.target.closest('[data-factura-id]')) return
  if (evento.key !== 'Enter' && evento.key !== ' ') return
  evento.preventDefault()
  abrirDetalleFactura(evento.target.dataset.facturaId).catch(error => alert(error.message || 'No se pudo abrir el detalle'))
})

// =============================
// ABRIR MODAL
// =============================
function mostrarDistribucionAbono() {
  distribucionAbono.classList.toggle('hidden', !modoAbonoGeneral)
  if (!modoAbonoGeneral) return
  const monto = Number(inputAbono.value) || 0
  const plan = planificarAbonoGeneral(facturas, abonos, monto)
  if (!monto) {
    distribucionAbono.textContent = 'El abono se aplicará primero a la factura más antigua con saldo pendiente.'
    return
  }
  if (monto > plan.pendienteTotal) {
    distribucionAbono.textContent = `El abono no puede superar C$ ${plan.pendienteTotal.toFixed(2)}.`
    return
  }
  distribucionAbono.replaceChildren()
  const titulo = document.createElement('p')
  titulo.className = 'font-semibold text-green-900 mb-1'
  titulo.textContent = 'Así se distribuirá el abono:'
  distribucionAbono.appendChild(titulo)
  plan.aplicaciones.forEach(aplicacion => {
    const linea = document.createElement('p')
    linea.className = 'flex justify-between gap-3 text-gray-700'
    linea.textContent = `Factura #${aplicacion.numero} · C$ ${aplicacion.monto.toFixed(2)}`
    distribucionAbono.appendChild(linea)
  })
}

function abrirFormularioAbono(factura = null, pendiente = 0) {
  modoAbonoGeneral = !factura
  facturaActual = factura
  pendienteActual = pendiente
  document.getElementById('tituloModalAbono').textContent = modoAbonoGeneral
    ? 'Abonar saldo del cliente' : `Abonar factura #${factura.numero}`
  modalPendiente.textContent = `C$ ${pendiente.toFixed(2)}`
  modalRestante.textContent = `C$ ${pendiente.toFixed(2)}`
  inputAbono.value = ''
  inputAbono.max = pendiente.toFixed(2)
  inputFechaAbono.value = fechaLocal(new Date().toISOString())
  metodoAbonoCuenta.establecer()
  mostrarDistribucionAbono()
  modalAbono.classList.remove('hidden')
  modalAbono.classList.add('flex')
}

window.abrirModalAbono = (facturaId, pendiente) => {
  const factura = facturas.find(f => String(f.id) === String(facturaId))
  if (factura) abrirFormularioAbono(factura, pendiente)
}

botonAbonoGeneral.addEventListener('click', () => {
  const pendiente = planificarAbonoGeneral(facturas, abonos).pendienteTotal
  if (pendiente > 0) abrirFormularioAbono(null, pendiente)
})

// =============================
// CALCULAR RESTANTE
// =============================
inputAbono.addEventListener('input', () => {
  const val = Number(inputAbono.value) || 0
  const restante = pendienteActual - val
  modalRestante.textContent = `C$  ${Math.max(restante, 0).toFixed(2)}`
  mostrarDistribucionAbono()
})

// =============================
// CANCELAR
// =============================
cancelarAbono.onclick = () => {
  modalAbono.classList.add('hidden')
  modalAbono.classList.remove('flex')
}

// =============================
// CONFIRMAR ABONO
// =============================
confirmarAbono.onclick = async () => {
  // evita doble toque (registraba el abono dos veces)
  if (confirmarAbono.disabled) return
  confirmarAbono.disabled = true
  try {
    await registrarAbono()
  } catch (error) {
    alert(error.message || 'No se pudo registrar el abono')
  } finally {
    confirmarAbono.disabled = false
  }
}

async function registrarAbono() {
  const monto = Number(inputAbono.value)
  if (!Number.isFinite(monto) || monto <= 0 || monto > pendienteActual ||
      Math.abs(monto * 100 - Math.round(monto * 100)) > 1e-8) {
    throw new Error(`El abono debe estar entre C$ 0.01 y C$ ${pendienteActual.toFixed(2)}`)
  }
  if (!inputFechaAbono.value) throw new Error('Selecciona la fecha del abono')
  const metodoPago = metodoAbonoCuenta.obtener()
  validarMetodoPago(metodoPago)
  const pago = await registrarPago({
    clienteId,
    facturaId: modoAbonoGeneral ? null : facturaActual.id,
    monto,
    fecha: inputFechaAbono.value,
    metodoPago
  })
  ultimoPagoGeneral = pago
  ultimoAbono = modoAbonoGeneral ? null : pago.aplicaciones[0]
  document.getElementById('mensajeExitoAbono').textContent =
    `Se aplicó a ${pago.aplicaciones.length} factura(s). ¿Descargar comprobante?`
  modalAbono.classList.add('hidden')
  modalAbono.classList.remove('flex')

  modalSuccess.classList.remove('hidden')
  modalSuccess.classList.add('flex')
  cargarEstado().catch(error => {
    console.error(error)
    alert('Abono guardado. No se pudo actualizar la pantalla; recárgala para ver el saldo.')
  })
}


async function generarAbonoGeneralPDF(pago) {
  const aplicaciones = pago.aplicaciones || []
  const fechas = [...new Set(aplicaciones.map(a => fechaLocal(a.fecha)).filter(Boolean))].sort()
  const etiquetaFecha = fechas.length > 1
    ? `${fmtFecha(fechas[0])} al ${fmtFecha(fechas.at(-1))}`
    : fmtFecha(fechas[0])
  const metodos = pago.metodos || (aplicaciones[0] ? [{ ...aplicaciones[0], monto: pago.monto }] : [])
  const html = pdfHoja(`
    ${pdfEncabezado('Comprobante de Abono', [etiquetaFecha, `Aplicado a ${aplicaciones.length} factura(s)`])}
    ${pdfCliente(clienteActual)}
    ${metodos.length === 1
      ? `<div style="margin-bottom:6px;"><span style="color:#777;">Método de pago:</span> <b>${metodoPagoTexto(metodos[0])}</b></div>`
      : `<div style="margin-bottom:6px;">${pdfTablaSimple(
        [['Método de pago', 'left'], ['Monto', 'right']],
        metodos.map(metodo => [metodoPagoTexto(metodo), `C$ ${Number(metodo.monto).toFixed(2)}`])
      )}</div>`}
    ${pdfTablaSimple(
      fechas.length > 1
        ? [['Factura', 'left'], ['Fecha', 'left'], ['Abonado', 'right']]
        : [['Factura', 'left'], ['Abonado', 'right']],
      aplicaciones.map(aplicacion => fechas.length > 1
        ? [`#${aplicacion.numero}`, fmtFecha(aplicacion.fecha), `C$ ${Number(aplicacion.monto).toFixed(2)}`]
        : [`#${aplicacion.numero}`, `C$ ${Number(aplicacion.monto).toFixed(2)}`])
    )}
    <div style="margin-top:7px;">${pdfCajas([{ label: 'Total abonado', valor: pago.monto, color: 'green' }])}</div>
    ${pdfGracias()}
  `)
  const nombre = pago.fecha ? `abonos_${pago.fecha}` : `abono_${String(pago.grupo_id).slice(0, 8)}`
  await descargarPDF(html, `${nombre}.pdf`)
}

async function generarAbonoPDF({ factura, clienteNombre, ultimoAbono }) {
  if (!ultimoAbono || !factura) {
    console.error("Faltan datos para el PDF");
    return;
  }

  try {

    const { data: abonosFactura } = await supabase
      .from('abonos')
      .select('*')
      .eq('factura_id', factura.id);

    // mismo orden que en el historial, para que el No. coincida
    const listaAbonos = (abonosFactura || [])
      .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

    const totalAbonado = listaAbonos
      .reduce((sum, a) => sum + Number(a.monto), 0);

    const restante = Number(factura.total) - totalAbonado;

    // calcular número bonito tipo 19.1, 19.2 etc
    const index = listaAbonos.findIndex(a => a.id === ultimoAbono.id);
    const numeroAbono = `${factura.numero}.${index + 1}`;

    const html = pdfHoja(`
      ${pdfEncabezado('Comprobante de Abono', [`No. ${numeroAbono}`, fmtFecha(ultimoAbono.fecha)])}
      ${pdfCliente({ ...clienteActual, nombre: clienteNombre || clienteActual?.nombre })}
      <div style="margin-bottom:5px;"><span style="color:#777;">Factura:</span> <b>#${factura.numero}</b> &nbsp;·&nbsp; ${factura.tipo?.toUpperCase() || ''}</div>
      <div style="margin-bottom:5px;"><span style="color:#777;">Método de pago:</span> <b>${metodoPagoTexto(ultimoAbono)}</b></div>

      ${pdfCajas([
        { label: 'Total factura', valor: factura.total },
        { label: 'Este abono', valor: ultimoAbono.monto, color: 'green' },
        { label: 'Restante', valor: restante, color: '#d00' }
      ])}

      <div><span style="color:#777;">Total abonado:</span> <b>C$ ${totalAbonado.toFixed(2)}</b></div>

      ${pdfGracias()}
    `)

    await descargarPDF(html, `abono_${numeroAbono}.pdf`)

  } catch (error) {
    console.error("Error generando PDF:", error);
    throw error
  }
}

// =============================
// PDF
// =============================
descargarAbonoPDF.onclick = async () => {
  try {
    if (ultimoPagoGeneral) await generarAbonoGeneralPDF(ultimoPagoGeneral)
    else await generarAbonoPDF({
      factura: facturaActual,
      clienteNombre: nombreCliente.textContent.replace('Cliente: ', ''),
      ultimoAbono
    })
    modalSuccess.classList.add('hidden')
  } catch (error) {
    alert(error.message || 'No se pudo descargar el comprobante')
  }
};


window.descargarAbonoIndividual = async (abono, factura, clienteNombre) => {
  if (abono.pago_grupo_id) {
    const { data: grupo, error } = await supabase.from('abonos').select('*')
      .eq('pago_grupo_id', abono.pago_grupo_id)
    if (error) throw error
    if ((grupo || []).length) {
      const aplicaciones = grupo.map(parte => ({
        ...parte,
        numero: facturas.find(f => String(f.id) === String(parte.factura_id))?.numero || '—'
      }))
      await generarAbonoGeneralPDF({
        grupo_id: abono.pago_grupo_id,
        monto: aplicaciones.reduce((suma, parte) => suma + Number(parte.monto), 0),
        aplicaciones
      })
      return
    }
  }
  await generarAbonoPDF({ factura, clienteNombre, ultimoAbono: abono })
}



function obtenerNumeroAbono(a) {
  const factura = facturas.find(f =>
    abonos.some(x => x.factura_id === f.id && x.id === a.id)
  )

  if (!factura) return '#-'

  const lista = abonos
    .filter(x => x.factura_id === factura.id)
    .sort((x, y) => new Date(x.fecha) - new Date(y.fecha))

  const index = lista.findIndex(x => x.id === a.id)

  return `#${factura.numero}.${index + 1}`
}

const modalDetalle = document.getElementById('modalAbonoDetalle')
const contenidoDetalle = document.getElementById('contenidoAbonoDetalle')

window.abrirModalAbonoDetalle = (a) => {

  const numeroAbono = obtenerNumeroAbono(a)

  contenidoDetalle.innerHTML = `
    <div class="space-y-4">

      <!-- HEADER -->
      <div class="bg-gradient-to-r from-pink-50 to-green-50 p-4 rounded-xl">
        <p class="text-xs text-gray-500">Comprobante</p>
        <p class="text-xl font-bold text-gray-800">
          Abono ${numeroAbono}
        </p>
      </div>

      <!-- INFO -->
      <div class="bg-white border rounded-xl p-4 space-y-3">

        <div class="flex justify-between items-center">
          <span class="text-sm text-gray-500">Monto</span>
          <span class="text-lg font-bold text-green-600">
            C$  ${Number(a.monto).toFixed(2)}
          </span>
        </div>

        <div class="flex items-center gap-2 text-sm text-gray-600">
          <i data-lucide="calendar" class="w-4 h-4 text-primary"></i>
          ${a.fecha ? fmtFecha(a.fecha) : ''}
        </div>

        <p class="text-sm text-gray-600">${metodoPagoTexto(a)}</p>


      </div>

    </div>
  `

  modalDetalle.classList.remove('hidden')
  modalDetalle.classList.add('flex')

  lucide.createIcons()
}


window.cerrarModalAbonoDetalle = () => {
  modalDetalle.classList.add('hidden')
}

cerrarSuccess.onclick = () => {
  modalSuccess.classList.add('hidden')
}


window.descargarFacturaCompleta = async (facturaId) => {

  const factura = facturas.find(f => f.id === facturaId)

  // DETALLES
  const { data: detalles } = await supabase
    .from('productos_factura')
    .select('*')
    .eq('factura_id', facturaId)

  // ABONOS
  const { data: abonosFactura } = await supabase
    .from('abonos')
    .select('*')
    .eq('factura_id', facturaId)

  await descargarPDF(
    htmlFacturaPDF(factura, clienteActual, detalles || [], abonosFactura || []),
    `factura_${factura.numero}.pdf`
  )
}

// =============================
// ESTADO DE CUENTA PDF CON SELECCIÓN DE FACTURAS
// =============================
const btnEstadoCuentaPDF = document.getElementById('descargarEstadoCuentaPDF')
const modalEstadoPDF = document.getElementById('modalOpcionesEstadoPDF')
const generarEstadoBtn = document.getElementById('generarEstadoPDF')
const panelFacturasEstadoPDF = document.getElementById('seleccionFacturasEstadoPDF')
const listaFacturasEstadoPDF = document.getElementById('listaFacturasEstadoPDF')
const buscarFacturaEstadoPDF = document.getElementById('buscarFacturaEstadoPDF')
const etiquetasEstadoPDF = {
  todas: 'Todas las facturas', pendientes: 'Solo pendientes',
  pendientes_abonadas: 'Pendientes y abonadas', abonadas: 'Solo abonadas',
  seleccionadas: 'Facturas seleccionadas'
}

function facturasEstadoSeleccionadas() {
  const alcance = document.querySelector('input[name="alcanceEstadoPDF"]:checked')?.value || 'todas'
  if (alcance === 'seleccionadas') {
    const ids = new Set([...listaFacturasEstadoPDF.querySelectorAll('input:checked')].map(input => input.value))
    return { alcance, lista: facturas.filter(f => ids.has(String(f.id))) }
  }
  const estados = {
    todas: null, pendientes: ['pendiente'],
    pendientes_abonadas: ['pendiente', 'abonado'], abonadas: ['abonado']
  }[alcance]
  return { alcance, lista: estados ? facturas.filter(f => estados.includes(f.estado)) : [...facturas] }
}

function filtrarListaFacturasEstadoPDF() {
  const busqueda = buscarFacturaEstadoPDF.value.trim().toLocaleLowerCase('es')
  let visibles = 0
  listaFacturasEstadoPDF.querySelectorAll('label').forEach(etiqueta => {
    etiqueta.hidden = !etiqueta.dataset.busqueda.includes(busqueda)
    if (!etiqueta.hidden) visibles++
  })
  document.getElementById('sinFacturasEstadoPDF').classList.toggle('hidden', visibles > 0)
}

function poblarFacturasEstadoPDF() {
  const elegidas = new Set([...listaFacturasEstadoPDF.querySelectorAll('input:checked')].map(input => input.value))
  const ordenadas = [...facturas].sort((a, b) =>
    fechaLocal(b.fecha).localeCompare(fechaLocal(a.fecha)) || Number(b.numero) - Number(a.numero))
  listaFacturasEstadoPDF.replaceChildren(...ordenadas.map(factura => {
    const etiqueta = document.createElement('label')
    etiqueta.className = 'flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 cursor-pointer text-sm'
    etiqueta.dataset.busqueda = `${factura.numero} ${fechaLocal(factura.fecha)} ${fmtFecha(factura.fecha)} ${factura.estado}`.toLocaleLowerCase('es')
    const casilla = document.createElement('input')
    casilla.type = 'checkbox'
    casilla.value = String(factura.id)
    casilla.checked = elegidas.has(casilla.value)
    casilla.className = 'w-4 h-4 shrink-0 accent-pink-600'
    const datos = document.createElement('span')
    datos.className = 'min-w-0 flex-1'
    const titulo = document.createElement('span')
    titulo.className = 'block font-semibold text-gray-800'
    titulo.textContent = `Factura #${factura.numero} · ${fmtFecha(factura.fecha)}`
    const detalle = document.createElement('span')
    detalle.className = 'block text-xs text-gray-500'
    detalle.textContent = `C$ ${Number(factura.total).toFixed(2)} · ${factura.estado}`
    datos.append(titulo, detalle)
    etiqueta.append(casilla, datos)
    return etiqueta
  }))
  filtrarListaFacturasEstadoPDF()
}

function actualizarConteoEstadoPDF() {
  const { alcance, lista } = facturasEstadoSeleccionadas()
  panelFacturasEstadoPDF.classList.toggle('hidden', alcance !== 'seleccionadas')
  document.getElementById('conteoEstadoPDF').textContent =
    `${lista.length} factura${lista.length === 1 ? '' : 's'} en el PDF`
  generarEstadoBtn.disabled = !lista.length
}

btnEstadoCuentaPDF.onclick = () => {
  if (!facturas.length) return alert('Este cliente no tiene facturas')
  buscarFacturaEstadoPDF.value = ''
  poblarFacturasEstadoPDF()
  actualizarConteoEstadoPDF()
  modalEstadoPDF.classList.remove('hidden')
  modalEstadoPDF.classList.add('flex')
}
document.getElementById('opcionesEstadoPDF').addEventListener('change', actualizarConteoEstadoPDF)
listaFacturasEstadoPDF.addEventListener('change', actualizarConteoEstadoPDF)
buscarFacturaEstadoPDF.addEventListener('input', filtrarListaFacturasEstadoPDF)
function cambiarFacturasVisiblesEstadoPDF(seleccionar) {
  listaFacturasEstadoPDF.querySelectorAll('label:not([hidden]) input').forEach(input => { input.checked = seleccionar })
  actualizarConteoEstadoPDF()
}
document.getElementById('seleccionarFacturasEstadoPDF').onclick = () => cambiarFacturasVisiblesEstadoPDF(true)
document.getElementById('quitarFacturasEstadoPDF').onclick = () => cambiarFacturasVisiblesEstadoPDF(false)
document.getElementById('cancelarEstadoPDF').onclick = () => {
  modalEstadoPDF.classList.add('hidden')
  modalEstadoPDF.classList.remove('flex')
}

generarEstadoBtn.onclick = async () => {
  if (generarEstadoBtn.disabled) return
  const { alcance, lista: seleccionadas } = facturasEstadoSeleccionadas()
  if (!seleccionadas.length) return

  generarEstadoBtn.disabled = true
  generarEstadoBtn.textContent = 'Generando...'

  try {
    const lista = seleccionadas.sort((a, b) => a.numero - b.numero)
    const detalles = await cargarProductosFacturas(lista.map(f => f.id))
    const { totalFacturado, totalPagado, debe } = calcularTotales(lista)

    const portada = `
      ${pdfEncabezado('Estado de Cuenta', [new Date().toLocaleDateString(), etiquetasEstadoPDF[alcance]])}
      ${pdfCliente(clienteActual)}
      ${pdfCajas([
        { label: 'Facturado', valor: totalFacturado },
        { label: 'Pagado', valor: totalPagado, color: 'green' },
        { label: 'Debe', valor: debe, color: '#d00' }
      ])}
      ${pdfTablaSimple(
        [['Factura', 'left'], ['Fecha', 'left'], ['Total', 'right'], ['Pendiente', 'right']],
        lista.map(f => [
          `#${f.numero}`,
          fmtFecha(f.fecha),
          Number(f.total).toFixed(2),
          (Number(f.total) - pagadoDeFactura(f)).toFixed(2)
        ])
      )}
    `

    // facturas seguidas (sin logo repetido); pueden seguir en la otra hoja sin partir filas
    const bloques = lista.map(f => pdfBloqueFactura(
      f,
      detalles.filter(d => d.factura_id === f.id),
      abonos.filter(a => a.factura_id === f.id)
    )).join('')

    const html = pdfHoja(portada + bloques + pdfGracias())

    const nombreArchivo = (clienteActual?.nombre || 'cliente').trim().replace(/\s+/g, '_')
    await descargarPDF(html, `estado_cuenta_${nombreArchivo}.pdf`)
    modalEstadoPDF.classList.add('hidden')
    modalEstadoPDF.classList.remove('flex')
  } catch (err) {
    console.error(err)
    alert(err.message || 'No se pudo generar el estado de cuenta')
  } finally {
    generarEstadoBtn.disabled = false
    generarEstadoBtn.textContent = 'Descargar PDF'
  }
}

// =============================
// CUADERNO DE COMPRAS Y PAGOS POR MESES
// =============================
const modalResumen = document.getElementById('modalResumenMovimientos')
const resumenDesdeEl = document.getElementById('resumenDesde')
const resumenHastaEl = document.getElementById('resumenHasta')
const generarResumenBtn = document.getElementById('generarResumenMovimientos')
const errorResumenEl = document.getElementById('errorResumenMovimientos')

function poblarMesesResumen() {
  const fechas = [...facturas.map(f => fechaLocal(f.fecha)), ...abonos.map(a => fechaLocal(a.fecha))]
    .filter(Boolean).sort()
  const hoy = fechaLocal(new Date().toISOString())
  const primerMes = (fechas[0] || hoy).slice(0, 7)
  const ultimoMes = (fechas.at(-1) > hoy ? fechas.at(-1) : hoy).slice(0, 7)
  const anteriorDesde = resumenDesdeEl.value
  const anteriorHasta = resumenHastaEl.value
  const opciones = []
  let [anio, mes] = primerMes.split('-').map(Number)
  while (`${anio}-${String(mes).padStart(2, '0')}` <= ultimoMes) {
    const clave = `${anio}-${String(mes).padStart(2, '0')}`
    const texto = new Intl.DateTimeFormat('es-NI', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(anio, mes - 1, 1)))
    opciones.push(new Option(texto[0].toUpperCase() + texto.slice(1), clave))
    mes++
    if (mes === 13) { mes = 1; anio++ }
  }
  resumenDesdeEl.replaceChildren(...opciones.map(opcion => opcion.cloneNode(true)))
  resumenHastaEl.replaceChildren(...opciones)
  resumenDesdeEl.value = anteriorDesde && opciones.some(o => o.value === anteriorDesde) ? anteriorDesde : primerMes
  resumenHastaEl.value = anteriorHasta && opciones.some(o => o.value === anteriorHasta) ? anteriorHasta : ultimoMes
  resumenDesdeEl.dispatchEvent(new Event('ui-select:sync'))
  resumenHastaEl.dispatchEvent(new Event('ui-select:sync'))
}

function obtenerPeriodoResumen() {
  const desdeMes = resumenDesdeEl.value
  const hastaMes = resumenHastaEl.value
  if (!desdeMes || !hastaMes || desdeMes > hastaMes) {
    throw new Error('El mes inicial debe ser igual o anterior al mes final.')
  }
  const [anio, mes] = hastaMes.split('-').map(Number)
  return {
    desde: `${desdeMes}-01`,
    hasta: new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10)
  }
}

function actualizarVistaPreviaResumen() {
  try {
    const { desde, hasta } = obtenerPeriodoResumen()
    const resumen = calcularCuentaCliente(facturas, abonos, { desde, hasta })
    document.getElementById('vistaPreviaResumen').innerHTML = `
      <div class="grid grid-cols-2 gap-2">
        ${resumen.saldoInicial > 0 ? `<span>Saldo pendiente al mes: <b>C$ ${resumen.saldoInicial.toFixed(2)}</b></span>` : ''}
        <span class="text-green-700">Abonos: <b>C$ ${resumen.pagos.toFixed(2)}</b></span>
        <span>Saldo pendiente: <b>C$ ${resumen.saldoFinal.toFixed(2)}</b></span>
      </div>
      <p class="mt-2 text-xs text-gray-500">${resumen.movimientos.length} movimientos${resumen.saldosAnteriores ? ` · C$ ${resumen.saldosAnteriores.toFixed(2)} de saldo anterior` : ''}</p>`
    errorResumenEl.classList.add('hidden')
    generarResumenBtn.disabled = false
  } catch (error) {
    errorResumenEl.textContent = error.message
    errorResumenEl.classList.remove('hidden')
    generarResumenBtn.disabled = true
  }
}

document.getElementById('abrirResumenMovimientos').onclick = () => {
  if (!facturas.length) return alert('Este cliente no tiene facturas')
  poblarMesesResumen()
  actualizarVistaPreviaResumen()
  modalResumen.classList.remove('hidden')
  modalResumen.classList.add('flex')
}
document.getElementById('cancelarResumenMovimientos').onclick = () => {
  modalResumen.classList.add('hidden')
  modalResumen.classList.remove('flex')
}
for (const control of [resumenDesdeEl, resumenHastaEl]) {
  control.addEventListener('change', actualizarVistaPreviaResumen)
}

generarResumenBtn.onclick = async () => {
  if (generarResumenBtn.disabled) return
  generarResumenBtn.disabled = true
  generarResumenBtn.textContent = 'Generando...'
  try {
    const { desde, hasta } = obtenerPeriodoResumen()
    const resumen = calcularCuentaCliente(facturas, abonos, { desde, hasta })
    const ids = [...new Set(resumen.movimientos
      .filter(movimiento => movimiento.tipo === 'compra')
      .map(movimiento => movimiento.facturaId))]
    const detalles = await cargarProductosFacturas(ids)
    await descargarResumenMovimientos(clienteActual, resumen, detalles, desde, hasta)
    modalResumen.classList.add('hidden')
    modalResumen.classList.remove('flex')
  } catch (error) {
    console.error(error)
    errorResumenEl.textContent = error.message || 'No se pudo generar el resumen'
    errorResumenEl.classList.remove('hidden')
  } finally {
    generarResumenBtn.disabled = false
    generarResumenBtn.textContent = 'Descargar PDF'
  }
}

// =============================
document.addEventListener('DOMContentLoaded', () => {
  cargarEstado()
})


// La edición usa el mismo formulario de factura.html que la creación.
let facturaEditando = null
const modalConfirmarBorrar = document.getElementById('modalConfirmarBorrar')
const textoBorradoAdv = document.getElementById('textoBorradoAdvertencia')

// ============================================================
// ELIMINAR FACTURA
// ============================================================
window.abrirConfirmarBorrar = () => {
  if (!facturaEditando) return

  const abonosCount = abonos.filter(a => a.factura_id === facturaEditando.id).length

  let advertencia = `Se eliminará la factura <strong>#${facturaEditando.numero}</strong> de forma permanente.`
  advertencia += `<br><br>También se eliminarán:`
  advertencia += `<br>• Todos los productos de la factura`
  if (abonosCount > 0) {
    advertencia += `<br>• <strong>${abonosCount} abono(s)</strong> registrado(s)`
  }
  advertencia += `<br><br><span class="text-red-600 font-semibold">Esta acción no se puede deshacer.</span>`

  textoBorradoAdv.innerHTML = advertencia

  modalConfirmarBorrar.classList.remove('hidden')
  modalConfirmarBorrar.classList.add('flex')
  lucide.createIcons()
}

window.cerrarConfirmarBorrar = () => {
  modalConfirmarBorrar.classList.add('hidden')
  modalConfirmarBorrar.classList.remove('flex')
}

window.confirmarEliminarFactura = async () => {
  if (!facturaEditando) return

  // Eliminar en orden correcto (FK constraints)
  await supabase.from('abonos').delete().eq('factura_id', facturaEditando.id)
  await supabase.from('productos_factura').delete().eq('factura_id', facturaEditando.id)
  await supabase.from('facturas').delete().eq('id', facturaEditando.id)

  cerrarConfirmarBorrar()
  facturaEditando = null
  await cargarEstado()
}

// Eliminar factura DIRECTAMENTE desde la tarjeta (sin abrir el modal de edición)
window.abrirConfirmarBorrarDirecto = async (facturaId) => {
  facturaEditando = facturas.find(f => f.id === facturaId)
  if (!facturaEditando) return
  abrirConfirmarBorrar()
}


// ============================================================
// EDITAR ABONO
// ============================================================
let abonoEditando     = null
let facturaDelAbono   = null

const modalEditarAbono        = document.getElementById('modalEditarAbono')
const modalConfirmarBorrarAb  = document.getElementById('modalConfirmarBorrarAbono')
const editAbonoMontoEl        = document.getElementById('editAbonoMonto')
const editAbonoFechaEl        = document.getElementById('editAbonoFecha')
const textoBorradoAbonoEl     = document.getElementById('textoBorradoAbono')

window.abrirModalEditarAbono = (abono, factura) => {
  abonoEditando   = abono
  facturaDelAbono = factura

  editAbonoMontoEl.value = Number(abono.monto).toFixed(2)
  // La columna fecha es DATE: usar el mismo YYYY-MM-DD que se muestra.
  editAbonoFechaEl.value = fechaLocal(abono.fecha)
  metodoEditAbono.establecer(abono.metodo_pago, abono.banco_transferencia)

  modalEditarAbono.classList.remove('hidden')
  modalEditarAbono.classList.add('flex')
}

window.cerrarModalEditarAbono = () => {
  modalEditarAbono.classList.add('hidden')
  modalEditarAbono.classList.remove('flex')
}

window.guardarEdicionAbono = async () => {
  if (!abonoEditando) return

  const nuevoMonto = Number(editAbonoMontoEl.value)
  if (!Number.isFinite(nuevoMonto) || nuevoMonto <= 0) { alert('Monto inválido'); return }
  const metodoPago = metodoEditAbono.obtener()
  try {
    if (metodoPago.metodo_pago) validarMetodoPago(metodoPago)
    else if (metodoPago.banco_transferencia) throw new Error('Selecciona el método de pago')
  } catch (error) {
    alert(error.message)
    return
  }

  const nuevaFecha = editAbonoFechaEl.value
    ? new Date(`${editAbonoFechaEl.value}T12:00:00`).toISOString()
    : abonoEditando.fecha

  // Actualizar abono
  const { error } = await supabase.from('abonos')
    .update({ monto: nuevoMonto, fecha: nuevaFecha,
      metodo_pago: metodoPago.metodo_pago,
      banco_transferencia: metodoPago.metodo_pago === 'transferencia' ? metodoPago.banco_transferencia : null })
    .eq('id', abonoEditando.id)
  if (error) return alert(error.message || 'No se pudo editar el abono')

  // Recalcular estado de la factura
  await recalcularEstadoFactura(facturaDelAbono.id)

  cerrarModalEditarAbono()
  await cargarEstado()
}


// ============================================================
// ELIMINAR ABONO
// ============================================================
window.abrirConfirmarBorrarAbono = (abono, factura) => {
  abonoEditando   = abono
  facturaDelAbono = factura

  textoBorradoAbonoEl.innerHTML = `
    Se eliminará el abono de <strong>C$ ${Number(abono.monto).toFixed(2)}</strong>
    de la factura <strong>#${factura.numero}</strong>.<br><br>
    <span class="text-red-600 font-semibold">Esta acción no se puede deshacer.</span>
  `

  modalConfirmarBorrarAb.classList.remove('hidden')
  modalConfirmarBorrarAb.classList.add('flex')
  lucide.createIcons()
}

window.cerrarConfirmarBorrarAbono = () => {
  modalConfirmarBorrarAb.classList.add('hidden')
  modalConfirmarBorrarAb.classList.remove('flex')
}

window.confirmarEliminarAbono = async () => {
  if (!abonoEditando) return

  await supabase.from('abonos').delete().eq('id', abonoEditando.id)

  // Recalcular estado de la factura
  await recalcularEstadoFactura(facturaDelAbono.id)

  cerrarConfirmarBorrarAbono()
  abonoEditando   = null
  facturaDelAbono = null
  await cargarEstado()
}


// Recalcula y actualiza el estado de una factura según sus abonos actuales
async function recalcularEstadoFactura(facturaId) {
  const factura = facturas.find(f => f.id === facturaId)
  if (!factura) return

  const { data: abonosActuales } = await supabase
    .from('abonos').select('monto').eq('factura_id', facturaId)

  const totalAbonado = (abonosActuales || [])
    .reduce((s, a) => s + Number(a.monto), 0)

  let nuevoEstado
  if (factura.tipo === 'contado') {
    nuevoEstado = 'pagado'
  } else if (totalAbonado >= Number(factura.total)) {
    nuevoEstado = 'pagado'
  } else if (totalAbonado > 0) {
    nuevoEstado = 'abonado'
  } else {
    nuevoEstado = 'pendiente'
  }

  await supabase.from('facturas')
    .update({ estado: nuevoEstado })
    .eq('id', facturaId)
}
