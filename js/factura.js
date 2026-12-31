import { supabase } from './supabase.js'
import { htmlFacturaPDF, descargarPDF } from './pdf.js'
import { cargarModalCliente, abrirModalCliente } from './modalCliente.js'
import { crearCategoria, crearSubcategoria } from './catalogo.js'
import { fechaLocal } from './finanzas_analytics.js'
import { montarSelectorMetodoPago, validarMetodoPago } from './pagos.js'
import { cargarDatosCuentaCliente } from './cuenta_datos.js'
import { calcularCuentaCliente } from './cuenta_resumen.js'

const parametrosFactura = new URLSearchParams(window.location.search)
const facturaEditarId = parametrosFactura.get('editar')
const clienteInicialId = parametrosFactura.get('cliente')

function fmtFecha(fecha) {
  if (!fecha) return ''
  const str = /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ? `${fecha}T12:00:00`
    : fecha
  return new Date(str).toLocaleDateString()
}

// =============================
// ELEMENTOS
// =============================
const clienteBtn = document.getElementById('clienteBtn')
const clienteList = document.getElementById('clienteList')
const clienteText = document.getElementById('clienteText')
const clienteSelect = document.getElementById('clienteSelect')

const tipoBtn = document.getElementById('tipoBtn')
const tipoList = document.getElementById('tipoList')
const tipoText = document.getElementById('tipoText')
const tipoInput = document.getElementById('tipo')

const fechaFactura = document.getElementById('fechaFactura')

const productosTable = document.getElementById('productosTable')
const addBtn = document.getElementById('addProducto')
const totalSpan = document.getElementById('total')
const guardarBtn = document.getElementById('guardarFactura')
const saldoAnteriorInput = document.getElementById('saldoAnterior')
const subtotalProductosSpan = document.getElementById('subtotalProductos')
const saldoAnteriorDisplay = document.getElementById('saldoAnteriorDisplay')

const modalSuccess = document.getElementById('modalSuccess')
const descargarDesdeModal = document.getElementById('descargarDesdeModal')
const cerrarModalSuccess = document.getElementById('cerrarModalSuccess')
const tablaProductosContainer = document.getElementById('tablaProductosContainer')
const cardsProductosContainer = document.getElementById('cardsProductosContainer')
const seccionAbonoInicial = document.getElementById('seccionAbonoInicial')
const abonoInicial = document.getElementById('abonoInicial')
const restanteInicial = document.getElementById('restanteInicial')
const camposMetodoAbonoInicial = document.getElementById('metodoAbonoInicial')
const metodoAbonoInicial = montarSelectorMetodoPago(camposMetodoAbonoInicial)
const modalNuevaSubcategoria = document.getElementById('modalNuevaSubcategoria')
const formNuevaSubcategoria = document.getElementById('formNuevaSubcategoria')
const nombreNuevaSubcategoria = document.getElementById('nombreNuevaSubcategoria')
const categoriaNuevaSubcategoria = document.getElementById('categoriaNuevaSubcategoria')
const panelNuevaCategoria = document.getElementById('panelNuevaCategoria')
const nombreNuevaCategoria = document.getElementById('nombreNuevaCategoria')
const errorNuevaSubcategoria = document.getElementById('errorNuevaSubcategoria')

function esMobile() {
  return window.innerWidth < 1024
}

// =============================
// STATE
// =============================
let categorias = []
let subcategorias = []
let descripciones = []
let total = 0
let facturaGuardada = null
let facturaEditando = null
let detallesOriginales = []
let abonosExistentes = []
let calendario
let seleccionarSubcategoriaNueva = null
let modoProductosMobile = null

const escaparHtml = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c])

// =============================
// DROPDOWNS GENERALES (CLIENTE + TIPO)
// =============================
function setupDropdown(btn, list, textEl, inputEl = null, onChange = null) {

  btn.onclick = () => list.classList.toggle('hidden')

  document.addEventListener('click', (e) => {
    if (!btn.contains(e.target) && !list.contains(e.target)) {
      list.classList.add('hidden')
    }
  })

  list.querySelectorAll('div[data-value]').forEach(item => {
    item.onclick = () => {
      if (inputEl) inputEl.value = item.dataset.value
      if (onChange) onChange(item.dataset.value)

      textEl.textContent = item.textContent
      textEl.classList.remove('text-gray-500')

      list.classList.add('hidden')
    }
  })
}

// =============================
// CLIENTE
// =============================
clienteBtn.onclick = () => clienteList.classList.toggle('hidden')

document.addEventListener('click', (e) => {
  if (!clienteBtn.contains(e.target) && !clienteList.contains(e.target)) {
    clienteList.classList.add('hidden')
  }
})

async function cargarClientes(seleccionarId = '') {
  const { data, error } = await supabase.from('clientes').select('*').order('nombre')
  if (error) throw error

  clienteList.innerHTML = `
    <div class="p-2 border-b sticky top-0 bg-white rounded-t-xl z-10">
      <input type="text"
        class="buscarCliente w-full p-2.5 border rounded-xl text-sm"
        placeholder="Buscar cliente...">
    </div>
    <div class="listaClientes"></div>
  `

  const listaClientes = clienteList.querySelector('.listaClientes')
  const buscarCliente = clienteList.querySelector('.buscarCliente')

  // ==============================
  // CLIENTES
  // ==============================
  const clientes = data || []
  clientes.forEach(c => {
    const div = document.createElement('div')
    div.className = "cliente-item mx-1 my-0.5 p-3 rounded-xl hover:bg-pink-50 cursor-pointer transition"
    div.textContent = c.nombre
    div.dataset.nombre = (c.nombre || '').toLowerCase()

    div.onclick = () => {
      clienteSelect.value = c.id
      clienteText.textContent = c.nombre
      clienteText.classList.remove('text-gray-500')
      clienteList.classList.add('hidden')
    }

    listaClientes.appendChild(div)
  })

  // ==============================
  // SEPARADOR VISUAL
  // ==============================
  const sep = document.createElement('div')
  sep.className = "border-t my-1"
  listaClientes.appendChild(sep)

  // ==============================
  // NUEVO CLIENTE
  // ==============================
  const nuevo = document.createElement('div')
  nuevo.className = "mx-1 my-0.5 p-3 rounded-xl text-primary font-medium hover:bg-pink-50 cursor-pointer flex items-center gap-2 transition"
  nuevo.innerHTML = `
    <i data-lucide="user-plus"></i>
    Nuevo cliente
  `

  nuevo.onclick = () => {
    abrirModalCliente(async (nuevoCliente) => {
      await cargarClientes(nuevoCliente.id)
    })
  }

  listaClientes.appendChild(nuevo)

  // ==============================
  // BUSCADOR
  // ==============================
  buscarCliente.addEventListener('click', (e) => e.stopPropagation())

  buscarCliente.addEventListener('input', () => {
    const val = buscarCliente.value.toLowerCase()

    listaClientes.querySelectorAll('.cliente-item').forEach(item => {
      const coincide = item.dataset.nombre.includes(val)
      item.style.display = coincide ? 'block' : 'none'
    })
  })

  const seleccionado = clientes.find(c => String(c.id) === String(seleccionarId))
  if (seleccionado) {
    clienteSelect.value = seleccionado.id
    clienteText.textContent = seleccionado.nombre
    clienteText.classList.remove('text-gray-500')
  }

  lucide.createIcons()
}

// =============================
// DATA
// =============================
async function cargarData() {
  await cargarCatalogo()
  const { data: descs } = await supabase
    .from('productos_factura')
    .select('descripcion, subcategoria_id')

  descripciones = (descs || []).filter(d => d.descripcion)
}

async function cargarCatalogo() {
  const { data: cat, error: errorCat } = await supabase.from('categorias').select('*')
  if (errorCat) throw errorCat
  const { data: sub, error: errorSub } = await supabase.from('subcategorias').select('*')
  if (errorSub) throw errorSub

  categorias = cat || []
  subcategorias = sub || []
}

// =============================
// PRODUCTOS DROPDOWN
// =============================
function getProductoDropdown() {
  return `
    <div class="p-2 border-b bg-white rounded-t-xl">
      <input type="text"
        placeholder="Buscar..."
        class="buscarSub w-full p-2.5 border rounded-xl text-sm">
    </div>

    <div class="listaSub">
      ${
        categorias.map(cat => {

          const subsUnicas = subcategorias
          .filter(s => s.categoria_id == cat.id)
          .filter((s, index, self) =>
            index === self.findIndex(x => x.nombre === s.nombre)
          )

        const subs = subsUnicas.map(s => `
          <div class="mx-1 p-2 rounded-lg hover:bg-pink-50 cursor-pointer sub-item"
            data-id="${s.id}"
            data-name="${escaparHtml(s.nombre)}"
            data-cat="${escaparHtml(cat.nombre.toLowerCase())}"
            data-sub="${escaparHtml(s.nombre.toLowerCase())}">
            ${escaparHtml(s.nombre)}
          </div>
        `).join('')

          return `
            <div class="bloque-cat">
              <div class="bg-pink-50 text-primary px-3 py-1.5 mx-1 rounded-lg text-xs font-bold">
                ${escaparHtml(cat.nombre)}
              </div>
              ${subs}
            </div>
          `
        }).join('')
      }
    </div>
    <div class="sinResultadosSub hidden p-3 m-1 rounded-xl bg-pink-50">
      <p class="text-sm text-gray-600 mb-2">No encontramos esa subcategoría.</p>
      <button type="button" class="agregarSubBusqueda w-full text-left text-primary font-semibold break-words"></button>
    </div>
    <button type="button" class="nuevaSub-item w-full p-3 text-left text-primary font-medium border-t hover:bg-pink-50 rounded-xl">+ Nueva subcategoría</button>
  `
}

function mostrarErrorSubcategoria(mensaje = '') {
  errorNuevaSubcategoria.textContent = mensaje
  errorNuevaSubcategoria.classList.toggle('hidden', !mensaje)
}

function llenarCategorias(selectedId = '') {
  categoriaNuevaSubcategoria.replaceChildren()
  const placeholder = new Option('Selecciona una categoría', '')
  categoriaNuevaSubcategoria.add(placeholder)
  categorias.sort((a, b) => a.nombre.localeCompare(b.nombre)).forEach(c => {
    categoriaNuevaSubcategoria.add(new Option(c.nombre, c.id))
  })
  categoriaNuevaSubcategoria.value = selectedId
  categoriaNuevaSubcategoria.dispatchEvent(new Event('ui-select:sync'))
}

async function abrirModalNuevaSubcategoria(seleccionar, nombreInicial = '') {
  seleccionarSubcategoriaNueva = seleccionar
  formNuevaSubcategoria.reset()
  nombreNuevaSubcategoria.value = nombreInicial
  panelNuevaCategoria.classList.add('hidden')
  mostrarErrorSubcategoria()
  await cargarCatalogo()
  llenarCategorias()
  modalNuevaSubcategoria.classList.remove('hidden')
  modalNuevaSubcategoria.classList.add('flex')
  document.body.style.overflow = 'hidden'
  nombreNuevaSubcategoria.focus()
}

function cerrarModalNuevaSubcategoria() {
  modalNuevaSubcategoria.classList.add('hidden')
  modalNuevaSubcategoria.classList.remove('flex')
  document.body.style.overflow = ''
}
document.getElementById('cancelarNuevaSubcategoria').onclick = cerrarModalNuevaSubcategoria

document.getElementById('mostrarNuevaCategoria').onclick = () => {
  panelNuevaCategoria.classList.remove('hidden')
  nombreNuevaCategoria.focus()
}

document.getElementById('guardarNuevaCategoria').onclick = async e => {
  const boton = e.currentTarget
  if (boton.disabled) return
  boton.disabled = true
  mostrarErrorSubcategoria()
  try {
    const categoria = await crearCategoria(nombreNuevaCategoria.value)
    await cargarCatalogo()
    llenarCategorias(categoria.id)
    nombreNuevaCategoria.value = ''
    panelNuevaCategoria.classList.add('hidden')
  } catch (error) {
    mostrarErrorSubcategoria(error.message || 'No se pudo crear la categoría')
  } finally {
    boton.disabled = false
  }
}

formNuevaSubcategoria.addEventListener('submit', async e => {
  e.preventDefault()
  const boton = document.getElementById('guardarNuevaSubcategoria')
  if (boton.disabled) return
  boton.disabled = true
  mostrarErrorSubcategoria()
  try {
    const subcategoria = await crearSubcategoria(nombreNuevaSubcategoria.value, categoriaNuevaSubcategoria.value)
    await cargarCatalogo()
    document.querySelectorAll('.productoList').forEach(list => {
      list.innerHTML = getProductoDropdown()
    })
    seleccionarSubcategoriaNueva?.(subcategoria)
    cerrarModalNuevaSubcategoria()
  } catch (error) {
    mostrarErrorSubcategoria(error.message || 'No se pudo crear la subcategoría')
  } finally {
    boton.disabled = false
  }
})

// =============================
// PRODUCTOS
// =============================
addBtn.onclick = () => {
  actualizarVistaProductos()
  agregarProducto()
}

function leerProducto(container) {
  return {
    subcategoriaId: container.querySelector('.subcategoria')?.value || '',
    subcategoriaNombre: container.querySelector('.productoBtn span')?.textContent || '',
    descripcion: container.querySelector('.descripcion')?.value || '',
    cantidad: container.querySelector('.cantidad')?.value || '1',
    precio: container.querySelector('.precio')?.value || '0'
  }
}

function actualizarVistaProductos() {
  const mobile = esMobile()
  if (modoProductosMobile === mobile) return

  const productos = modoProductosMobile === null ? [] : Array.from(
    modoProductosMobile
      ? cardsProductosContainer.querySelectorAll(':scope > div')
      : productosTable.querySelectorAll('tr')
  ).map(leerProducto)

  productosTable.replaceChildren()
  cardsProductosContainer.replaceChildren()
  modoProductosMobile = mobile
  tablaProductosContainer.classList.toggle('hidden', mobile)
  cardsProductosContainer.classList.toggle('hidden', !mobile)
  document.getElementById('tituloProductosMobile').classList.toggle('hidden', !mobile)
  productos.forEach(agregarProducto)
  calcularTotal()
}

function agregarProducto(datos = {}) {

  // =============================
  // MOBILE → CARD
  // =============================
  if (modoProductosMobile) {

    const card = document.createElement('div')

    card.className = "bg-white border rounded-xl p-4 space-y-3 shadow"

    card.innerHTML = `
      <!-- PRODUCTO -->
      <div class="relative">
        <label class="text-sm text-gray-500">Producto</label>

        <button class="productoBtn w-full flex justify-between items-center p-3 border rounded-lg bg-white text-gray-500">
          <span>Selecciona producto</span>
          <i data-lucide="chevron-down"></i>
        </button>

        <div class="productoList hidden absolute z-[9999] top-full left-0 mt-1 w-full bg-white border border-pink-100 rounded-2xl shadow-lg max-h-60 overflow-auto p-1">
          ${getProductoDropdown()}
        </div>

        <input type="hidden" class="subcategoria">
      </div>

      <!-- DESCRIPCIÓN -->
      <div>
        <label class="text-sm text-gray-500">Descripción</label>
        <div class="relative">
        <input placeholder="Descripción"
          class="descripcion border p-2 w-full rounded-lg">

        <div class="descList hidden absolute z-[9999] bg-white border w-full rounded-lg shadow max-h-40 overflow-auto"></div>
      </div>
      </div>

      <!-- CANTIDAD Y PRECIO -->
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="text-sm text-gray-500">Cantidad</label>
          <input type="number" class="cantidad border p-2 rounded-lg w-full" value="1">
        </div>

        <div>
          <label class="text-sm text-gray-500">Precio</label>
          <input type="number" class="precio border p-2 rounded-lg w-full" value="0">
        </div>
      </div>

      <!-- TOTAL -->
      <div class="flex justify-between items-center">
        <span class="text-gray-500 text-sm">Subtotal</span>
        <span class="subtotal font-bold text-lg">0.00</span>
      </div>

      <!-- ELIMINAR -->
      <button class="delete w-full py-2 rounded-lg bg-red-100 text-red-600 text-sm">
        Eliminar
      </button>
    `

    cardsProductosContainer.appendChild(card)

    setupProductoLogic(card, datos)

  }

  // =============================
  // DESKTOP → TABLA
  // =============================
  else {

    const row = document.createElement('tr')

    row.innerHTML = `
      <td class="p-2 relative">

        <button class="productoBtn w-full flex justify-between items-center p-3 border rounded-lg bg-white shadow-sm text-gray-500">
          <span>Selecciona producto</span>
          <i data-lucide="chevron-down"></i>
        </button>

        <div class="productoList hidden absolute z-[999] mt-1 w-full bg-white border border-pink-100 rounded-2xl shadow-lg max-h-60 overflow-auto p-1">
          
        ${getProductoDropdown()}
        </div>

        <input type="hidden" class="subcategoria">
      </td>

      <td class="p-2">
        <div class="relative">
        <input class="descripcion border p-2 w-full rounded-lg"
          placeholder="Descripción">

        <div class="descList hidden absolute z-[9999] bg-white border w-full rounded-lg shadow max-h-40 overflow-auto"></div>
      </div>
      </td>

      <td class="p-2">
        <input type="number" class="cantidad border p-1 w-full" value="1">
      </td>

      <td class="p-2">
        <input type="number" class="precio border p-1 w-full" value="0">
      </td>

      <td class="subtotal p-2">0.00</td>

      <td class="p-2">
        <button class="delete text-red-500">
          <i data-lucide="trash-2"></i>
        </button>
      </td>
    `

    productosTable.appendChild(row)

    setupProductoLogic(row, datos)
  }

  lucide.createIcons()
}

document.addEventListener('click', (e) => {
  document.querySelectorAll('.descList').forEach(list => {
    const input = list.previousElementSibling

    if (
      !list.contains(e.target) &&
      !input.contains(e.target)
    ) {
      list.classList.add('hidden')
    }
  })
})

function setupProductoLogic(container, datos = {}) {

  const btn = container.querySelector('.productoBtn')
  const list = container.querySelector('.productoList')
  const hidden = container.querySelector('.subcategoria')

  const descInput = container.querySelector('.descripcion')
  const descList = container.querySelector('.descList')

  const cant = container.querySelector('.cantidad')
  const precio = container.querySelector('.precio')
  const subtotal = container.querySelector('.subtotal')

  let subcategoriaSeleccionada = null

  // =============================
  // ABRIR DROPDOWN
  // =============================
  btn.onclick = (e) => {
    e.stopPropagation()
    list.classList.toggle('hidden')
  }

  // =============================
  // BUSCADOR SUBCATEGORIA
  // =============================
  list.addEventListener('input', e => {
    if (!e.target.matches('.buscarSub')) return
    const nombreBuscado = e.target.value.trim()
    const val = nombreBuscado.toLowerCase()
    let coincidencias = 0

    list.querySelectorAll('.bloque-cat').forEach(bloque => {

      let hayVisible = false

      bloque.querySelectorAll('.sub-item').forEach(item => {

        const cat = item.dataset.cat
        const sub = item.dataset.sub

        const coincide =
          cat.includes(val) || sub.includes(val)

        item.style.display = coincide ? 'block' : 'none'

        if (coincide) {
          hayVisible = true
          coincidencias++
        }
      })

      // ocultar toda la categoría si no hay coincidencias
      bloque.style.display = hayVisible ? 'block' : 'none'
    })

    const sinResultados = Boolean(nombreBuscado) && coincidencias === 0
    list.querySelector('.sinResultadosSub').classList.toggle('hidden', !sinResultados)
    list.querySelector('.nuevaSub-item').classList.toggle('hidden', sinResultados)
    list.querySelector('.agregarSubBusqueda').textContent = `+ Agregar subcategoría «${nombreBuscado}»`
  })

  list.addEventListener('click', e => e.stopPropagation())

  // =============================
  // SELECCIONAR SUBCATEGORIA
  // =============================
  function seleccionar(subcategoria) {
    hidden.value = subcategoria.id
    subcategoriaSeleccionada = subcategoria.id
    btn.querySelector('span').textContent = subcategoria.nombre
    btn.classList.remove('text-gray-500')
    list.classList.add('hidden')
    descInput.value = subcategoria.nombre
  }

  list.addEventListener('click', e => {
    const item = e.target.closest('.sub-item')
    if (item) seleccionar({ id: item.dataset.id, nombre: item.dataset.name })
    if (e.target.closest('.nuevaSub-item, .agregarSubBusqueda')) {
      list.classList.add('hidden')
      abrirModalNuevaSubcategoria(seleccionar, list.querySelector('.buscarSub')?.value.trim() || '').catch(error => {
        alert(error.message || 'No se pudo abrir el catálogo')
      })
    }
  })

  // =============================
  // AUTOCOMPLETE DESCRIPCION
  // =============================
  function mostrarSugerencias(filtro) {

    if (!subcategoriaSeleccionada) return

    const sugerencias = descripciones
      .filter(d =>
        d.subcategoria_id == subcategoriaSeleccionada &&
        d.descripcion.toLowerCase().includes(filtro.toLowerCase())
      )
      .slice(0, 5)

    if (!sugerencias.length) {
      descList.classList.add('hidden')
      return
    }

    descList.innerHTML = sugerencias.map(d => `
      <div class="p-2 hover:bg-gray-100 cursor-pointer">
        ${escaparHtml(d.descripcion)}
      </div>
    `).join('')

    descList.classList.remove('hidden')

    descList.querySelectorAll('div').forEach(div => {
      div.onclick = () => {
        descInput.value = div.textContent.trim()
        descList.classList.add('hidden')
      }
    })
  }

  descInput.addEventListener('input', (e) => {
    mostrarSugerencias(e.target.value)
  })


  // =============================
  // CALCULO
  // =============================
  function calc() {
    subtotal.textContent = (cant.value * precio.value).toFixed(2)
    calcularTotal()
  }

  cant.oninput = calc
  precio.oninput = calc
  precio.addEventListener('focus', () => {
    if (precio.value && Number(precio.value) === 0) precio.value = ''
  })
  precio.addEventListener('blur', () => {
    if (precio.value === '') {
      precio.value = '0'
      calc()
    }
  })

  if (datos.subcategoriaId) {
    const subcategoria = subcategorias.find(s => String(s.id) === String(datos.subcategoriaId))
    if (subcategoria) seleccionar(subcategoria)
    else {
      hidden.value = datos.subcategoriaId
      subcategoriaSeleccionada = datos.subcategoriaId
      btn.querySelector('span').textContent = datos.subcategoriaNombre || 'Producto'
      btn.classList.remove('text-gray-500')
    }
  }
  if (datos.descripcion !== undefined) descInput.value = datos.descripcion
  if (datos.cantidad !== undefined) cant.value = datos.cantidad
  if (datos.precio !== undefined) precio.value = datos.precio
  calc()

  container.querySelector('.delete').onclick = () => {
    container.remove()
    calcularTotal()
  }
}

// =============================
// TOTAL
// =============================
function calcularTotal() {
  let subtotalProductos = 0

  document.querySelectorAll('.subtotal').forEach(el => {
    subtotalProductos += Number(el.textContent)
  })

  const saldoAnterior = Number(saldoAnteriorInput.value) || 0
  total = subtotalProductos + saldoAnterior

  subtotalProductosSpan.textContent = subtotalProductos.toFixed(2)
  saldoAnteriorDisplay.textContent = saldoAnterior.toFixed(2)
  totalSpan.textContent = total.toFixed(2)
  actualizarRestanteInicial()
}

function actualizarRestanteInicial() {
  abonoInicial.max = Math.max(total, 0).toFixed(2)
  restanteInicial.textContent = Math.max(total - (Number(abonoInicial.value) || 0), 0).toFixed(2)
  camposMetodoAbonoInicial.classList.toggle('hidden', Boolean(facturaEditando) || Number(abonoInicial.value) <= 0)
}

function actualizarTipoFactura(tipo) {
  seccionAbonoInicial.classList.toggle('hidden', tipo !== 'credito' || Boolean(facturaEditando))
  if (tipo !== 'credito') abonoInicial.value = '0'
  actualizarRestanteInicial()
}

saldoAnteriorInput.addEventListener('input', calcularTotal)
abonoInicial.addEventListener('input', actualizarRestanteInicial)

// =============================
// GUARDAR
// =============================
guardarBtn.onclick = async () => {
  if (guardarBtn.disabled) return
  try {
    if (!clienteSelect.value) throw new Error('Selecciona un cliente')
    if (!tipoInput.value) throw new Error('Selecciona el tipo de factura')
    if (!calendario.selectedDates[0]) throw new Error('Selecciona una fecha válida')
    const saldoAnterior = Number(saldoAnteriorInput.value || 0)
    if (!Number.isFinite(saldoAnterior) || saldoAnterior < 0) throw new Error('El saldo no registrado debe ser mayor o igual a cero')
    const detalles = obtenerDetallesFormulario()
    calcularTotal()
    const montoAbono = facturaEditando ? 0 : tipoInput.value === 'credito' ? Number(abonoInicial.value || 0) : 0
    if (!Number.isFinite(montoAbono) || montoAbono < 0 || montoAbono > total ||
        Math.abs(montoAbono * 100 - Math.round(montoAbono * 100)) > 1e-8) {
      throw new Error('El abono debe estar entre C$ 0.00 y el total de la factura')
    }
    const metodoPago = montoAbono > 0 ? metodoAbonoInicial.obtener() : null
    if (metodoPago) validarMetodoPago(metodoPago)

    guardarBtn.disabled = true
    guardarBtn.textContent = 'Guardando...'
    if (facturaEditando) await actualizarFactura(detalles)
    else await guardarFactura(detalles, montoAbono, metodoPago)
  } catch (err) {
    console.error(err)
    alert(err.message || 'Error al guardar la factura, revisa tu conexión')
    guardarBtn.disabled = false
    guardarBtn.textContent = facturaEditando ? 'Guardar cambios' : 'Guardar'
  }
}

function obtenerDetallesFormulario() {
  const filas = [
    ...document.querySelectorAll('#productosTable tr'),
    ...document.querySelectorAll('#cardsProductosContainer > div')
  ]
  if (!filas.length) throw new Error('Agrega al menos un producto')
  const detalles = filas.map(fila => ({
      subcategoria_id: fila.querySelector('.subcategoria')?.value || null,
      descripcion: fila.querySelector('.descripcion')?.value.trim() || '',
      cantidad: Number(fila.querySelector('.cantidad')?.value),
      precio: Number(fila.querySelector('.precio')?.value)
  })).filter(detalle => detalle.subcategoria_id || detalle.descripcion || detalle.precio > 0)
  if (!detalles.length) throw new Error('Agrega al menos un producto')
  return detalles.map((detalle, indice) => {
    if (!detalle.subcategoria_id && !detalle.descripcion) throw new Error(`Selecciona o describe el producto ${indice + 1}`)
    if (!Number.isFinite(detalle.cantidad) || detalle.cantidad <= 0) throw new Error(`La cantidad del producto ${indice + 1} debe ser mayor que cero`)
    if (!Number.isFinite(detalle.precio) || detalle.precio < 0) throw new Error(`El precio del producto ${indice + 1} no puede ser negativo`)
    return detalle
  })
}

function mostrarFacturaGuardada(factura) {
  facturaGuardada = factura
  modalSuccess.classList.remove('hidden')
  modalSuccess.classList.add('flex')
  lucide.createIcons()
}

async function guardarFactura(detalles, montoAbono, metodoPago) {
  const tipo = tipoInput.value
  const estado = tipo === 'contado' || (montoAbono > 0 && montoAbono >= total)
    ? 'pagado' : montoAbono > 0 ? 'abonado' : 'pendiente'

  const saldoAnterior = Number(saldoAnteriorInput.value) || 0
  const fechaSeleccionada = calendario.selectedDates[0]

  const { data: factura, error } = await supabase
    .from('facturas')
    .insert([{
      cliente_id: clienteSelect.value,
      tipo,
      estado,
      fecha: fechaSeleccionada,
      total,
      saldo_anterior: saldoAnterior
    }])
    .select()
    .single()
  if (error) throw error

  const { error: errorDetalles } = await supabase.from('productos_factura')
    .insert(detalles.map(detalle => ({ ...detalle, factura_id: factura.id })))
  if (errorDetalles) {
    // sin esto quedaba una factura sin productos; se borra para que reintentar no la duplique
    await supabase.from('facturas').delete().eq('id', factura.id)
    throw errorDetalles
  }

  if (montoAbono > 0) {
    const { error: errorAbono } = await supabase.from('abonos').insert([{
      factura_id: factura.id,
      monto: montoAbono,
      fecha: fechaSeleccionada.toISOString(),
      metodo_pago: metodoPago.metodo_pago,
      banco_transferencia: metodoPago.metodo_pago === 'transferencia' ? metodoPago.banco_transferencia : null
    }])
    if (errorAbono) {
      await supabase.from('productos_factura').delete().eq('factura_id', factura.id)
      await supabase.from('facturas').delete().eq('id', factura.id)
      throw errorAbono
    }
  }

  mostrarFacturaGuardada(factura)
}

async function actualizarFactura(detalles) {
  const factura = facturaEditando
  const { data: abonosActuales, error: errorAbonos } = await supabase.from('abonos')
    .select('monto').eq('factura_id', factura.id)
  if (errorAbonos) throw errorAbonos
  abonosExistentes = abonosActuales || []
  const abonado = abonosExistentes.reduce((suma, abono) => suma + Number(abono.monto), 0)
  if (tipoInput.value === 'contado' && abonosExistentes.length) {
    throw new Error('Esta factura tiene abonos. Elimínalos antes de cambiarla a contado.')
  }
  if (total + 0.001 < abonado) {
    throw new Error('El total no puede ser menor que los abonos ya registrados.')
  }
  const mismoTipoYTotal = factura.tipo === tipoInput.value && Math.abs(Number(factura.total) - total) < 0.005
  const estado = tipoInput.value === 'contado' || (abonado > 0 && abonado >= total)
    ? 'pagado' : abonado > 0 ? 'abonado' : mismoTipoYTotal ? factura.estado : 'pendiente'
  const cambios = {
    cliente_id: clienteSelect.value,
    tipo: tipoInput.value,
    fecha: calendario.selectedDates[0].toISOString(),
    estado,
    total,
    saldo_anterior: Number(saldoAnteriorInput.value) || 0
  }

  // Se conservan los productos anteriores hasta que los nuevos se hayan guardado.
  const { data: nuevos, error: errorInsertar } = await supabase.from('productos_factura')
    .insert(detalles.map(detalle => ({ ...detalle, factura_id: factura.id }))).select('id')
  if (errorInsertar) throw errorInsertar
  const idsNuevos = (nuevos || []).map(producto => producto.id)
  let cabeceraActualizada = false
  let facturaActualizada = null
  try {
    const { data: actualizada, error: errorActualizar } = await supabase.from('facturas')
      .update(cambios).eq('id', factura.id).select().single()
    if (errorActualizar) throw errorActualizar
    cabeceraActualizada = true
    facturaActualizada = actualizada
    if (detallesOriginales.length) {
      const { error: errorEliminar } = await supabase.from('productos_factura')
        .delete().in('id', detallesOriginales.map(producto => producto.id))
      if (errorEliminar) throw errorEliminar
    }
  } catch (error) {
    const restauraciones = []
    if (cabeceraActualizada) {
      restauraciones.push(supabase.from('facturas').update({
        cliente_id: factura.cliente_id, tipo: factura.tipo, fecha: factura.fecha,
        estado: factura.estado, total: factura.total, saldo_anterior: factura.saldo_anterior
      }).eq('id', factura.id))
    }
    if (idsNuevos.length) restauraciones.push(supabase.from('productos_factura').delete().in('id', idsNuevos))
    const resultados = await Promise.allSettled(restauraciones)
    if (resultados.some(resultado => resultado.status === 'rejected' || resultado.value?.error)) {
      throw new Error('La edición no se completó y no se pudo restaurar todo. Revisa esta factura antes de intentarlo de nuevo.')
    }
    throw error
  }
  mostrarFacturaGuardada(facturaActualizada)
}

// =============================
// PDF
// =============================
async function generarFacturaPDF() {

  if (!facturaGuardada) {
    alert("No hay factura")
    return
  }

  //  1. TRAER CLIENTE DESDE BD
  const { data: cliente } = await supabase
    .from('clientes')
    .select('*')
    .eq('id', facturaGuardada.cliente_id)
    .single()

  //  2. TRAER PRODUCTOS
  const { data: detalles } = await supabase
  .from('productos_factura')
  .select(`
    *,
    subcategorias(nombre)
  `)
  .eq('factura_id', facturaGuardada.id)

  const { data: abonosFactura } = await supabase.from('abonos')
    .select('*').eq('factura_id', facturaGuardada.id)
  const datosCuenta = await cargarDatosCuentaCliente(facturaGuardada.cliente_id)

  await descargarPDF(
    htmlFacturaPDF(facturaGuardada, cliente, detalles || [], abonosFactura || [],
      calcularCuentaCliente(datosCuenta.facturas, datosCuenta.abonos)),
    `factura_${facturaGuardada.numero || facturaGuardada.id}.pdf`
  )
}

function destinoDespuesDeGuardar() {
  if (parametrosFactura.get('volver') === 'cuenta' || facturaEditando || clienteInicialId) {
    return `estado_cuenta.html?id=${encodeURIComponent(clienteSelect.value || facturaEditando?.cliente_id || clienteInicialId)}`
  }
  return 'index.html'
}

// MODAL
descargarDesdeModal.onclick = async () => {
  try {
    await generarFacturaPDF()
    window.location.href = destinoDespuesDeGuardar()
  } catch (error) {
    alert(error.message || 'No se pudo descargar el PDF')
  }
}
cerrarModalSuccess.onclick = () => {
  modalSuccess.classList.add('hidden')
  window.location.href = destinoDespuesDeGuardar()
}

async function cargarFacturaEdicion() {
  const { data: factura, error } = await supabase.from('facturas')
    .select('*').eq('id', facturaEditarId).single()
  if (error || !factura) throw error || new Error('No se encontró la factura')
  const [{ data: productos, error: errorProductos }, { data: abonos, error: errorAbonos }] = await Promise.all([
    supabase.from('productos_factura').select('*').eq('factura_id', factura.id),
    supabase.from('abonos').select('*').eq('factura_id', factura.id)
  ])
  if (errorProductos || errorAbonos) throw errorProductos || errorAbonos
  facturaEditando = factura
  detallesOriginales = productos || []
  abonosExistentes = abonos || []
  await cargarClientes(factura.cliente_id)
  document.title = `Editar factura #${factura.numero}`
  document.getElementById('tituloFormularioFactura').textContent = `Editar factura #${factura.numero}`
  document.getElementById('tituloFacturaGuardada').textContent = 'Factura actualizada'
  guardarBtn.textContent = 'Guardar cambios'
  tipoInput.value = factura.tipo
  tipoText.textContent = factura.tipo === 'credito' ? 'Crédito' : 'Contado'
  tipoText.classList.remove('text-gray-500')
  calendario.setDate(fechaLocal(factura.fecha), true)
  saldoAnteriorInput.value = factura.saldo_anterior || 0
  actualizarVistaProductos()
  detallesOriginales.forEach(producto => agregarProducto({
    subcategoriaId: producto.subcategoria_id,
    descripcion: producto.descripcion,
    cantidad: producto.cantidad,
    precio: producto.precio
  }))
  if (!detallesOriginales.length) agregarProducto()
  calcularTotal()
  actualizarTipoFactura(factura.tipo)
}

// INIT
async function init() {
  setupDropdown(tipoBtn, tipoList, tipoText, tipoInput, actualizarTipoFactura)

  // FECHA 
  calendario = flatpickr("#fechaFactura", {
  dateFormat: "Y-m-d",
  defaultDate: "today",
  allowInput: true
})

  try {
    await cargarModalCliente()
    await cargarData()
    if (facturaEditarId) await cargarFacturaEdicion()
    else {
      document.title = 'Nueva Factura'
      await cargarClientes(clienteInicialId)
      actualizarVistaProductos()
      if (esMobile()) addBtn.click()
    }
    const volver = document.getElementById('volverEstadoCuenta')
    if (clienteInicialId || facturaEditando || parametrosFactura.get('volver') === 'cuenta') {
      volver.href = `estado_cuenta.html?id=${encodeURIComponent(clienteInicialId || facturaEditando?.cliente_id || clienteSelect.value)}`
      volver.classList.remove('hidden')
    }
    window.addEventListener('resize', actualizarVistaProductos)
  } catch (error) {
    console.error(error)
    alert(error.message || 'No se pudo cargar la factura')
    guardarBtn.disabled = true
  }
}

init()
