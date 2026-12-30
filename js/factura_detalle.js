import { supabase } from './supabase.js'

let modalPendiente = null

const escaparHtml = valor => String(valor ?? '').replace(/[&<>"']/g, caracter => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'
})[caracter])

async function obtenerModal() {
  if (modalPendiente) return modalPendiente
  modalPendiente = (async () => {
    const respuesta = await fetch('components/modalDetalleFactura.html')
    if (!respuesta.ok) throw new Error('No se pudo abrir el detalle de la factura')
    document.body.insertAdjacentHTML('beforeend', await respuesta.text())
    const modal = document.getElementById('modalDetalle')
    const cerrar = () => {
      modal.classList.add('hidden')
      modal.classList.remove('flex')
    }
    modal.querySelector('#cerrarDetalle').addEventListener('click', cerrar)
    modal.addEventListener('click', evento => { if (evento.target === modal) cerrar() })
    document.addEventListener('keydown', evento => {
      if (evento.key === 'Escape' && !modal.classList.contains('hidden')) cerrar()
    })
    return modal
  })().catch(error => {
    modalPendiente = null
    throw error
  })
  return modalPendiente
}

export async function abrirDetalleFactura(id) {
  const modal = await obtenerModal()
  const { data, error } = await supabase.from('productos_factura')
    .select('*, subcategorias(nombre, categorias(nombre))').eq('factura_id', id)
  if (error) throw error
  const productos = data || []
  const total = productos.reduce((suma, producto) =>
    suma + Number(producto.cantidad) * Number(producto.precio), 0)

  const tarjetas = productos.map(producto => {
    const subtotal = Number(producto.cantidad) * Number(producto.precio)
    return `
      <div class="bg-white border rounded-xl p-4 shadow-sm space-y-2">
        <div class="flex justify-between items-start gap-3">
          <div>
            <p class="text-xs text-gray-400">Categoría</p>
            <p class="font-semibold text-gray-700">${escaparHtml(producto.subcategorias?.categorias?.nombre || '—')}</p>
          </div>
          <span class="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded">x${Number(producto.cantidad)}</span>
        </div>
        <div>
          <p class="text-xs text-gray-400">Subcategoría</p>
          <p class="font-bold text-gray-700">${escaparHtml(producto.subcategorias?.nombre || '—')}</p>
        </div>
        <div>
          <p class="text-xs text-gray-400">Descripción</p>
          <p class="font-bold text-gray-700 break-words">${escaparHtml(producto.descripcion)}</p>
        </div>
        <div class="flex justify-between items-center gap-3 pt-2 border-t">
          <p class="text-sm text-gray-500">C$ ${Number(producto.precio).toFixed(2)} c/u</p>
          <p class="text-lg font-bold text-green-600">C$ ${subtotal.toFixed(2)}</p>
        </div>
      </div>`
  }).join('')

  modal.querySelector('#detalleContenido').innerHTML = `
    <div class="space-y-4">
      <div class="bg-gradient-to-r from-pink-50 to-green-50 p-4 rounded-xl">
        <p class="text-xs text-gray-500">Detalle de factura</p>
        <p class="text-xl font-bold text-gray-800">${productos.length} productos</p>
        <p class="text-sm text-gray-600 mt-1">Total productos: <strong class="text-gray-900">C$ ${total.toFixed(2)}</strong></p>
      </div>
      ${tarjetas || '<p class="text-sm text-gray-500">Esta factura no tiene productos registrados.</p>'}
    </div>`
  modal.classList.remove('hidden')
  modal.classList.add('flex')
  window.lucide?.createIcons()
}
