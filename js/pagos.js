import { supabase } from './supabase.js'
import { fechaLocal } from './finanzas_analytics.js'

const centavos = monto => Math.round((Number(monto) || 0) * 100)

export function metodoPagoTexto(abono) {
  if (abono?.metodo_pago === 'efectivo') return 'Efectivo'
  if (abono?.metodo_pago === 'transferencia') {
    const nombre = abono.banco_transferencia === 'BANPRO' ? 'Banpro' : abono.banco_transferencia
    return nombre ? `Transferencia · ${nombre}` : 'Transferencia'
  }
  return 'Método no registrado'
}

export function planificarAbonoGeneral(facturas, abonos, monto = 0) {
  const abonadoPorFactura = new Map()
  for (const abono of abonos) {
    const id = String(abono.factura_id)
    abonadoPorFactura.set(id, (abonadoPorFactura.get(id) || 0) + centavos(abono.monto))
  }
  const pendientes = facturas
    .filter(factura => factura.tipo === 'credito' && factura.estado !== 'pagado')
    .map(factura => ({
      factura,
      pendiente: Math.max(0, centavos(factura.total) - (abonadoPorFactura.get(String(factura.id)) || 0))
    }))
    .filter(fila => fila.pendiente > 0)
    .sort((a, b) => fechaLocal(a.factura.fecha).localeCompare(fechaLocal(b.factura.fecha)) ||
      Number(a.factura.numero) - Number(b.factura.numero) || String(a.factura.id).localeCompare(String(b.factura.id)))
  let disponible = Math.max(0, centavos(monto))
  const aplicaciones = []
  for (const { factura, pendiente } of pendientes) {
    if (!disponible) break
    const aplicado = Math.min(disponible, pendiente)
    aplicaciones.push({ factura_id: factura.id, numero: factura.numero, monto: aplicado / 100 })
    disponible -= aplicado
  }
  return {
    pendienteTotal: pendientes.reduce((suma, fila) => suma + fila.pendiente, 0) / 100,
    aplicaciones,
    excedente: disponible / 100
  }
}

export function montarSelectorMetodoPago(host) {
  const nombre = host.id
  host.innerHTML = `
    <fieldset>
      <legend class="block text-sm font-medium text-gray-700 mb-2">Método de pago</legend>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label class="pago-opcion flex items-center gap-2 border rounded-xl p-3 cursor-pointer text-sm min-w-0">
          <input type="radio" name="${nombre}-metodo" value="efectivo" class="accent-pink-600">
          <span>Efectivo</span>
        </label>
        <label class="pago-opcion flex items-center gap-2 border rounded-xl p-3 cursor-pointer text-sm min-w-0">
          <input type="radio" name="${nombre}-metodo" value="transferencia" class="accent-pink-600">
          <span>Transferencia</span>
        </label>
      </div>
      <div class="pago-bancos hidden mt-3">
        <p class="text-sm font-medium text-gray-700 mb-2">Banco de la transferencia</p>
        <div class="grid grid-cols-1 gap-2">
          <label class="pago-opcion flex items-center justify-between gap-3 border rounded-xl px-3 py-2 cursor-pointer text-sm min-w-0 min-h-14">
            <span class="flex items-center gap-2 min-w-0"><input type="radio" name="${nombre}-banco" value="BAC" class="accent-pink-600"><span>BAC</span></span>
            <img src="imagenes/bancos/bac.svg" alt="" class="block w-24 h-10 object-contain shrink-0">
          </label>
          <label class="pago-opcion flex items-center justify-between gap-3 border rounded-xl px-3 py-2 cursor-pointer text-sm min-w-0 min-h-14">
            <span class="flex items-center gap-2 min-w-0"><input type="radio" name="${nombre}-banco" value="LAFISE" class="accent-pink-600"><span>LAFISE</span></span>
            <img src="imagenes/bancos/lafise.svg" alt="" class="block w-24 h-10 object-contain shrink-0">
          </label>
          <label class="pago-opcion flex items-center justify-between gap-3 border rounded-xl px-3 py-2 cursor-pointer text-sm min-w-0 min-h-14">
            <span class="flex items-center gap-2 min-w-0"><input type="radio" name="${nombre}-banco" value="BANPRO" class="accent-pink-600"><span>Banpro</span></span>
            <img src="imagenes/bancos/banpro.png" alt="" class="block w-24 h-10 object-contain shrink-0">
          </label>
        </div>
      </div>
    </fieldset>`

  const seleccion = selector => host.querySelector(`${selector}:checked`)?.value || null
  const actualizar = () => {
    const metodo = seleccion(`input[name="${nombre}-metodo"]`)
    host.querySelector('.pago-bancos').classList.toggle('hidden', metodo !== 'transferencia')
    if (metodo !== 'transferencia') {
      host.querySelectorAll(`input[name="${nombre}-banco"]`).forEach(input => { input.checked = false })
    }
    host.querySelectorAll('.pago-opcion').forEach(opcion => {
      const activa = opcion.querySelector('input').checked
      opcion.classList.toggle('border-primary', activa)
      opcion.classList.toggle('bg-pink-50', activa)
    })
  }
  host.addEventListener('change', actualizar)

  return {
    obtener() {
      return {
        metodo_pago: seleccion(`input[name="${nombre}-metodo"]`),
        banco_transferencia: seleccion(`input[name="${nombre}-banco"]`)
      }
    },
    establecer(metodo = null, banco = null) {
      host.querySelectorAll('input[type="radio"]').forEach(input => {
        input.checked = input.value === (input.name.endsWith('-metodo') ? metodo : banco)
      })
      actualizar()
    }
  }
}

export function validarMetodoPago({ metodo_pago, banco_transferencia }) {
  if (metodo_pago !== 'efectivo' && metodo_pago !== 'transferencia') {
    throw new Error('Selecciona efectivo o transferencia')
  }
  if (metodo_pago === 'transferencia' && !['BAC', 'LAFISE', 'BANPRO'].includes(banco_transferencia)) {
    throw new Error('Selecciona BAC, LAFISE o Banpro')
  }
}

export async function registrarPago({ clienteId, facturaId = null, monto, fecha, metodoPago }) {
  validarMetodoPago(metodoPago)
  const { data, error } = await supabase.rpc('registrar_abono_cliente', {
    p_cliente_id: clienteId,
    p_factura_id: facturaId,
    p_monto: monto,
    p_fecha: fecha,
    p_metodo_pago: metodoPago.metodo_pago,
    p_banco_transferencia: metodoPago.metodo_pago === 'transferencia' ? metodoPago.banco_transferencia : null
  })
  if (error) {
    if (error.code === '22P02' && /enum estado_factura/i.test(error.message || '')) {
      throw new Error('Falta aplicar la corrección de la función de abonos en Supabase.')
    }
    if (/registrar_abono_cliente|schema cache/i.test(error.message || '')) {
      throw new Error('Falta aplicar la actualización de la base de datos para registrar abonos.')
    }
    throw error
  }
  return data
}
