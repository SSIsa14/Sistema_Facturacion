import { supabase } from './supabase.js'
import { crearCategoria } from './catalogo.js'

const modal = document.getElementById('modal')
const form = document.getElementById('formCategoria')
const nombreInput = document.getElementById('nombre')
const errorCategoria = document.getElementById('errorCategoria')
const table = document.getElementById('tablaCategorias')
const cards = document.getElementById('cardsCategorias')
const buscar = document.getElementById('buscarCategorias')
const filtro = document.getElementById('filtroCategorias')
const orden = document.getElementById('ordenCategorias')
const resumen = document.getElementById('resumenCategorias')
const vacio = document.getElementById('vacioCategorias')
const tablaContainer = document.getElementById('contenedorTablaCategorias')
const modalTitle = document.getElementById('modalTitle')

let editandoId = null
let categorias = []
let conteos = new Map()

const normalizar = valor => String(valor || '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim()
const escaparHtml = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c])

function mostrarError(mensaje = '') {
  errorCategoria.textContent = mensaje
  errorCategoria.classList.toggle('hidden', !mensaje)
}

function cerrarModal() {
  modal.classList.add('hidden')
  modal.classList.remove('flex')
}

function render() {
  const texto = normalizar(buscar.value)
  const lista = categorias.filter(c => {
    const coincide = normalizar(c.nombre).includes(texto)
    const cantidad = conteos.get(c.id) || 0
    return coincide && (filtro.value === 'todas' ||
      (filtro.value === 'con' && cantidad > 0) ||
      (filtro.value === 'sin' && cantidad === 0))
  }).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }) *
    (orden.value === 'desc' ? -1 : 1))

  resumen.textContent = `${lista.length} de ${categorias.length} categorías`
  vacio.classList.toggle('hidden', lista.length > 0)
  tablaContainer.style.display = lista.length === 0 ? 'none' : ''
  cards.classList.toggle('hidden', lista.length === 0)

  table.innerHTML = lista.map(c => `
    <tr class="border-t">
      <td class="p-3 font-medium">${escaparHtml(c.nombre)}</td>
      <td class="p-3 text-gray-600">${conteos.get(c.id) || 0}</td>
      <td class="p-3">
        <div class="flex justify-center gap-2">
          <button type="button" onclick="editar('${c.id}')" class="p-2 text-blue-600" aria-label="Editar categoría ${escaparHtml(c.nombre)}"><i data-lucide="pencil" class="w-5 h-5"></i></button>
          <button type="button" onclick="eliminar('${c.id}')" class="p-2 text-red-600" aria-label="Eliminar categoría ${escaparHtml(c.nombre)}"><i data-lucide="trash-2" class="w-5 h-5"></i></button>
        </div>
      </td>
    </tr>`).join('')

  cards.innerHTML = lista.map(c => `
    <div class="bg-white rounded-xl shadow p-4 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="font-semibold break-words">${escaparHtml(c.nombre)}</p>
        <p class="text-sm text-gray-500">${conteos.get(c.id) || 0} subcategorías</p>
      </div>
      <div class="flex shrink-0 gap-1">
        <button type="button" onclick="editar('${c.id}')" class="p-3 rounded-lg bg-blue-50 text-blue-600" aria-label="Editar categoría ${escaparHtml(c.nombre)}"><i data-lucide="pencil" class="w-5 h-5"></i></button>
        <button type="button" onclick="eliminar('${c.id}')" class="p-3 rounded-lg bg-red-50 text-red-600" aria-label="Eliminar categoría ${escaparHtml(c.nombre)}"><i data-lucide="trash-2" class="w-5 h-5"></i></button>
      </div>
    </div>`).join('')
  lucide.createIcons()
}

async function cargar() {
  const [cats, subs] = await Promise.all([
    supabase.from('categorias').select('*'),
    supabase.from('subcategorias').select('categoria_id')
  ])
  if (cats.error) throw cats.error
  if (subs.error) throw subs.error
  categorias = cats.data || []
  conteos = new Map()
  const subcategorias = subs.data || []
  subcategorias.forEach(s => {
    conteos.set(s.categoria_id, (conteos.get(s.categoria_id) || 0) + 1)
  })
  render()
}

buscar.addEventListener('input', render)
filtro.addEventListener('change', render)
orden.addEventListener('change', render)

document.getElementById('openModal').onclick = () => {
  editandoId = null
  form.reset()
  mostrarError()
  modalTitle.textContent = 'Nueva Categoría'
  modal.classList.remove('hidden')
  modal.classList.add('flex')
  nombreInput.focus()
}
document.getElementById('closeModal').onclick = cerrarModal

form.addEventListener('submit', async e => {
  e.preventDefault()
  const boton = form.querySelector('[type="submit"]')
  if (boton.disabled) return
  boton.disabled = true
  mostrarError()
  try {
    const nombre = nombreInput.value.trim()
    if (!nombre) throw new Error('Escribe el nombre de la categoría')
    if (editandoId) {
      const { error } = await supabase.from('categorias').update({ nombre }).eq('id', editandoId)
      if (error) throw error
    } else {
      if (categorias.some(c => normalizar(c.nombre) === normalizar(nombre))) {
        throw new Error('Esa categoría ya existe')
      }
      await crearCategoria(nombre)
    }
    cerrarModal()
    await cargar()
  } catch (error) {
    mostrarError(error.message || 'No se pudo guardar la categoría')
  } finally {
    boton.disabled = false
  }
})

window.editar = id => {
  const categoria = categorias.find(c => c.id === id)
  if (!categoria) return
  editandoId = id
  nombreInput.value = categoria.nombre
  mostrarError()
  modalTitle.textContent = 'Editar Categoría'
  modal.classList.remove('hidden')
  modal.classList.add('flex')
  nombreInput.focus()
}

window.eliminar = async id => {
  if (!confirm('¿Eliminar categoría?')) return
  const { error } = await supabase.from('categorias').delete().eq('id', id)
  if (error) return alert(error.message || 'No se pudo eliminar la categoría')
  try { await cargar() } catch (err) { alert(err.message || 'No se pudo actualizar la lista') }
}

cargar().catch(error => alert(error.message || 'No se pudieron cargar las categorías'))
