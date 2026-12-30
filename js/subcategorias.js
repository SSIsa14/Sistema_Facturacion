import { supabase } from './supabase.js'
import { crearCategoria, crearSubcategoria } from './catalogo.js'

let editandoId = null

// =============================
// ELEMENTOS
// =============================
const modal = document.getElementById('modal')
const openModal = document.getElementById('openModal')
const closeModal = document.getElementById('closeModal')
const form = document.getElementById('formSubcategoria')
const table = document.getElementById('tablaSubcategorias')
const modalTitle = document.getElementById('modalTitle')

// DROPDOWN
const dropdownBtn = document.getElementById('dropdownBtn')
const dropdownList = document.getElementById('dropdownList')
const dropdownText = document.getElementById('dropdownText')
const categoriaHidden = document.getElementById('categoria')
const panelCrearCategoria = document.getElementById('panelCrearCategoria')
const nombreCrearCategoria = document.getElementById('nombreCrearCategoria')
const errorSubcategoria = document.getElementById('errorSubcategoria')
const cards = document.getElementById('cardsSubcategorias')
const buscar = document.getElementById('buscarSubcategorias')
const filtroCategoria = document.getElementById('filtroCategoria')
const orden = document.getElementById('ordenSubcategorias')
const resumen = document.getElementById('resumenSubcategorias')
const vacio = document.getElementById('vacioSubcategorias')
const tablaContainer = document.getElementById('contenedorTablaSubcategorias')

let categoriasCache = []
let subcategoriasCache = []

const normalizar = valor => String(valor || '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim()
const escaparHtml = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c])

function mostrarError(mensaje = '') {
  errorSubcategoria.textContent = mensaje
  errorSubcategoria.classList.toggle('hidden', !mensaje)
}

function seleccionarCategoria(categoria) {
  categoriaHidden.value = categoria.id
  dropdownText.textContent = categoria.nombre
  dropdownText.classList.remove('text-gray-500')
  dropdownList.classList.add('hidden')
}

// =============================
// DROPDOWN TOGGLE
// =============================
dropdownBtn.onclick = () => {
  dropdownList.classList.toggle('hidden')
}

// cerrar al click fuera
document.addEventListener('click', (e) => {
  if (!dropdownBtn.contains(e.target) && !dropdownList.contains(e.target)) {
    dropdownList.classList.add('hidden')
  }
})

// =============================
// CARGAR CATEGORÍAS (DROPDOWN)
// =============================
async function cargarCategorias(selectedId = null) {
  const { data, error } = await supabase.from('categorias').select('*')
  if (error) throw error

  categoriasCache = data || []

  dropdownList.innerHTML = ''

  categoriasCache.forEach(c => {
    const item = document.createElement('div')

    item.className = `
      mx-1 my-0.5 p-3 rounded-xl hover:bg-pink-50 cursor-pointer transition
    `

    item.textContent = c.nombre

    item.onclick = () => {
      seleccionarCategoria(c)
    }

    dropdownList.appendChild(item)
  })

  const nueva = document.createElement('button')
  nueva.type = 'button'
  nueva.className = 'w-full p-3 text-left text-primary font-medium border-t hover:bg-pink-50 rounded-xl'
  nueva.textContent = '+ Crear categoría'
  nueva.onclick = () => {
    panelCrearCategoria.classList.remove('hidden')
    dropdownList.classList.add('hidden')
    nombreCrearCategoria.focus()
  }
  dropdownList.appendChild(nueva)

  // preselección
  if (selectedId) {
    const sel = categoriasCache.find(c => c.id === selectedId)
    if (sel) seleccionarCategoria(sel)
  }
}

document.getElementById('mostrarCrearCategoria').onclick = () => {
  panelCrearCategoria.classList.remove('hidden')
  nombreCrearCategoria.focus()
}

document.getElementById('guardarCrearCategoria').onclick = async e => {
  const boton = e.currentTarget
  if (boton.disabled) return
  boton.disabled = true
  mostrarError()
  try {
    const categoria = await crearCategoria(nombreCrearCategoria.value)
    await cargarCategorias(categoria.id)
    panelCrearCategoria.classList.add('hidden')
    nombreCrearCategoria.value = ''
  } catch (error) {
    mostrarError(error.message || 'No se pudo crear la categoría')
  } finally {
    boton.disabled = false
  }
}

// =============================
// ABRIR MODAL
// =============================
openModal.onclick = async () => {
  editandoId = null
  form.reset()

  dropdownText.textContent = "Selecciona una categoría"
  dropdownText.classList.add('text-gray-500')
  categoriaHidden.value = ""
  panelCrearCategoria.classList.add('hidden')
  nombreCrearCategoria.value = ''
  mostrarError()

  modalTitle.textContent = "Nueva Subcategoría"

  try {
    await cargarCategorias()
  } catch (error) {
    return alert(error.message || 'No se pudieron cargar las categorías')
  }

  modal.classList.remove('hidden')
  modal.classList.add('flex')
}

// =============================
// CERRAR MODAL
// =============================
closeModal.onclick = () => {
  modal.classList.add('hidden')
  modal.classList.remove('flex')
}

// =============================
// GUARDAR
// =============================
form.addEventListener('submit', async (e) => {
  e.preventDefault()

  const nombre = document.getElementById('nombre').value
  const categoria_id = categoriaHidden.value

  if (!categoria_id) {
    alert("Selecciona una categoría")
    return
  }

  const boton = form.querySelector('button[type="submit"]')
  if (boton.disabled) return
  boton.disabled = true
  mostrarError()
  try {
    if (editandoId) {
      const { error } = await supabase.from('subcategorias')
        .update({ nombre: nombre.trim(), categoria_id })
        .eq('id', editandoId)
      if (error) throw error
    } else {
      await crearSubcategoria(nombre, categoria_id)
    }

    modal.classList.add('hidden')
    modal.classList.remove('flex')
    await cargar()
  } catch (error) {
    mostrarError(error.message || 'No se pudo guardar la subcategoría')
  } finally {
    boton.disabled = false
  }
})

// =============================
// LISTAR
// =============================
async function cargar() {
  const [subs, cats] = await Promise.all([
    supabase.from('subcategorias').select('*, categorias ( nombre )'),
    supabase.from('categorias').select('id, nombre')
  ])
  if (subs.error) throw subs.error
  if (cats.error) throw cats.error
  subcategoriasCache = subs.data || []
  categoriasCache = cats.data || []

  const seleccionado = filtroCategoria.value
  filtroCategoria.replaceChildren(new Option('Todas las categorías', 'todas'))
  categoriasCache.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).forEach(c => {
    filtroCategoria.add(new Option(c.nombre, c.id))
  })
  filtroCategoria.value = categoriasCache.some(c => String(c.id) === seleccionado) ? seleccionado : 'todas'
  render()
}

function render() {
  const texto = normalizar(buscar.value)
  const lista = subcategoriasCache.filter(s => {
    const coincide = normalizar(s.nombre).includes(texto) ||
      normalizar(s.categorias?.nombre).includes(texto)
    return coincide && (filtroCategoria.value === 'todas' ||
      String(s.categoria_id) === filtroCategoria.value)
  }).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }) *
    (orden.value === 'desc' ? -1 : 1))

  resumen.textContent = `${lista.length} de ${subcategoriasCache.length} subcategorías`
  vacio.classList.toggle('hidden', lista.length > 0)
  tablaContainer.style.display = lista.length === 0 ? 'none' : ''
  cards.classList.toggle('hidden', lista.length === 0)

  table.innerHTML = lista.map(s => `
    <tr class="border-t">
      <td class="p-3 font-medium">${escaparHtml(s.nombre)}</td>
      <td class="p-3 text-gray-600">${escaparHtml(s.categorias?.nombre || 'Sin categoría')}</td>
      <td class="p-3">
        <div class="flex justify-center gap-2">
          <button type="button" onclick="editar('${s.id}')" class="p-2 text-blue-600" aria-label="Editar subcategoría ${escaparHtml(s.nombre)}"><i data-lucide="pencil" class="w-5 h-5"></i></button>
          <button type="button" onclick="eliminar('${s.id}')" class="p-2 text-red-600" aria-label="Eliminar subcategoría ${escaparHtml(s.nombre)}"><i data-lucide="trash-2" class="w-5 h-5"></i></button>
        </div>
      </td>
    </tr>`).join('')

  cards.innerHTML = lista.map(s => `
    <div class="bg-white rounded-xl shadow p-4 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="font-semibold break-words">${escaparHtml(s.nombre)}</p>
        <p class="text-sm text-gray-500 break-words">${escaparHtml(s.categorias?.nombre || 'Sin categoría')}</p>
      </div>
      <div class="flex shrink-0 gap-1">
        <button type="button" onclick="editar('${s.id}')" class="p-3 rounded-lg bg-blue-50 text-blue-600" aria-label="Editar subcategoría ${escaparHtml(s.nombre)}"><i data-lucide="pencil" class="w-5 h-5"></i></button>
        <button type="button" onclick="eliminar('${s.id}')" class="p-3 rounded-lg bg-red-50 text-red-600" aria-label="Eliminar subcategoría ${escaparHtml(s.nombre)}"><i data-lucide="trash-2" class="w-5 h-5"></i></button>
      </div>
    </div>`).join('')
  lucide.createIcons()
}

buscar.addEventListener('input', render)
filtroCategoria.addEventListener('change', render)
orden.addEventListener('change', render)

// =============================
// EDITAR
// =============================
window.editar = async (id) => {
  const { data } = await supabase
    .from('subcategorias')
    .select('*')
    .eq('id', id)
    .single()

  editandoId = id
  panelCrearCategoria.classList.add('hidden')
  nombreCrearCategoria.value = ''
  mostrarError()

  document.getElementById('nombre').value = data.nombre

  await cargarCategorias(data.categoria_id)

  modalTitle.textContent = "Editar Subcategoría"

  modal.classList.remove('hidden')
  modal.classList.add('flex')
}

// =============================
// ELIMINAR
// =============================
window.eliminar = async (id) => {
  if (!confirm("¿Eliminar subcategoría?")) return

  const { error } = await supabase.from('subcategorias').delete().eq('id', id)
  if (error) return alert(error.message || 'No se pudo eliminar la subcategoría')

  cargar().catch(err => alert(err.message || 'No se pudo actualizar la lista'))
}

// INIT
cargar().catch(error => alert(error.message || 'No se pudieron cargar las subcategorías'))
