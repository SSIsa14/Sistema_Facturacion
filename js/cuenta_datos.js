import { supabase } from './supabase.js'

export async function cargarDatosCuentaCliente(clienteId) {
  const facturas = []
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await supabase.from('facturas').select('*')
      .eq('cliente_id', clienteId).order('numero', { ascending: false })
      .range(inicio, inicio + 999)
    if (error) throw error
    facturas.push(...(data || []))
    if (!data || data.length < 1000) break
  }

  const abonos = []
  const ids = facturas.map(f => f.id)
  for (let bloque = 0; bloque < ids.length; bloque += 80) {
    const lote = ids.slice(bloque, bloque + 80)
    for (let inicio = 0; ; inicio += 1000) {
      const { data, error } = await supabase.from('abonos').select('*')
        .in('factura_id', lote).order('id').range(inicio, inicio + 999)
      if (error) throw error
      abonos.push(...(data || []))
      if (!data || data.length < 1000) break
    }
  }
  return { facturas, abonos }
}

export async function cargarProductosFacturas(ids) {
  const detalles = []
  for (let bloque = 0; bloque < ids.length; bloque += 80) {
    const lote = ids.slice(bloque, bloque + 80)
    for (let inicio = 0; ; inicio += 1000) {
      const { data, error } = await supabase.from('productos_factura')
        .select('*, subcategorias(nombre)').in('factura_id', lote)
        .order('id').range(inicio, inicio + 999)
      if (error) throw error
      detalles.push(...(data || []))
      if (!data || data.length < 1000) break
    }
  }
  return detalles
}
