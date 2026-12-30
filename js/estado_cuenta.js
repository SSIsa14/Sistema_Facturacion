import { supabase } from './supabase.js'
import { pdfHoja, pdfEncabezado, pdfCliente, pdfCajas, pdfTablaSimple, pdfGracias, htmlFacturaPDF, pdfBloqueFactura, descargarPDF } from './pdf.js'
import { abrirDetalleFactura } from './factura_detalle.js'
import { fechaLocal } from './finanzas_analytics.js'
import { metodoPagoTexto, montarSelectorMetodoPago, planificarAbonoGeneral, registrarPago, validarMetodoPago } from './pagos.js'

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

  facturas = []
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await supabase.from('facturas').select('*')
      .eq('cliente_id', clienteId).order('numero', { ascending: false })
      .range(inicio, inicio + 999)
    if (error) throw error
    facturas.push(...(data || []))
    if (!data || data.length < 1000) break
  }

  abonos = []
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await supabase.from('abonos').select('*')
      .order('id', { ascending: true }).range(inicio, inicio + 999)
    if (error) throw error
    abonos.push(...(data || []))
    if (!data || data.length < 1000) break
  }

  calcularResumen()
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

function calcularTotales() {
  let totalFacturado = 0
  let totalPagado = 0

  facturas.forEach(f => {
    totalFacturado += Number(f.total)
    totalPagado += pagadoDeFactura(f)
  })

  return { totalFacturado, totalPagado, debe: totalFacturado - totalPagado }
}

function calcularResumen() {
  const { totalFacturado, totalPagado, debe } = calcularTotales()

  totalFacturadoEl.textContent = `C$  ${totalFacturado.toFixed(2)}`
  totalPagadoEl.textContent = `C$  ${totalPagado.toFixed(2)}`
  totalDebeEl.textContent = `C$  ${debe.toFixed(2)}`
}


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
  ultimoPagoGeneral = modoAbonoGeneral ? pago : null
  ultimoAbono = modoAbonoGeneral ? null : pago.aplicaciones[0]
  document.getElementById('mensajeExitoAbono').textContent = modoAbonoGeneral
    ? `Se aplicó a ${pago.aplicaciones.length} factura(s). ¿Descargar comprobante?`
    : '¿Deseas descargar el comprobante?'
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
  const fecha = aplicaciones[0]?.fecha || ''
  const metodo = metodoPagoTexto(aplicaciones[0])
  const html = pdfHoja(`
    ${pdfEncabezado('Comprobante de Abono', [fmtFecha(fecha), 'Abono general'])}
    ${pdfCliente(clienteActual)}
    <div style="margin-bottom:6px;"><span style="color:#777;">Método de pago:</span> <b>${metodo}</b></div>
    ${pdfTablaSimple(
      [['Factura', 'left'], ['Abonado', 'right']],
      aplicaciones.map(aplicacion => [`#${aplicacion.numero}`, `C$ ${Number(aplicacion.monto).toFixed(2)}`])
    )}
    <div style="margin-top:7px;">${pdfCajas([{ label: 'Total abonado', valor: pago.monto, color: 'green' }])}</div>
    ${pdfGracias()}
  `)
  await descargarPDF(html, `abono_general_${String(pago.grupo_id).slice(0, 8)}.pdf`)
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
    if ((grupo || []).length > 1) {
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
// ESTADO DE CUENTA COMPLETO (todas las facturas + abonos en un PDF)
// =============================
// shortcut: todo va en un solo canvas; bien hasta ~20 facturas por cliente, si crece mucho generar por partes
const btnEstadoCuentaPDF = document.getElementById('descargarEstadoCuentaPDF')

btnEstadoCuentaPDF.onclick = async () => {
  if (btnEstadoCuentaPDF.disabled) return
  if (!facturas.length) return alert('Este cliente no tiene facturas')

  const textoOriginal = btnEstadoCuentaPDF.innerHTML
  btnEstadoCuentaPDF.disabled = true
  btnEstadoCuentaPDF.textContent = 'Generando PDF...'

  try {
    // de la más vieja a la más nueva
    const lista = [...facturas].sort((a, b) => a.numero - b.numero)

    const { data: detalles, error } = await supabase
      .from('productos_factura')
      .select('*')
      .in('factura_id', lista.map(f => f.id))
    if (error) throw error

    const { totalFacturado, totalPagado, debe } = calcularTotales()

    const portada = `
      ${pdfEncabezado('Estado de Cuenta', [new Date().toLocaleDateString()])}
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
      (detalles || []).filter(d => d.factura_id === f.id),
      abonos.filter(a => a.factura_id === f.id)
    )).join('')

    const html = pdfHoja(portada + bloques + pdfGracias())

    const nombreArchivo = (clienteActual?.nombre || 'cliente').trim().replace(/\s+/g, '_')
    await descargarPDF(html, `estado_cuenta_${nombreArchivo}.pdf`)
  } catch (err) {
    console.error(err)
    alert('Error al generar el estado de cuenta, revisa tu conexión')
  } finally {
    btnEstadoCuentaPDF.disabled = false
    btnEstadoCuentaPDF.innerHTML = textoOriginal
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
