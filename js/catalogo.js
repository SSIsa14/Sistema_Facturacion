import { supabase } from './supabase.js'

const clave = nombre => nombre.trim().toLocaleLowerCase('es')

export async function crearCategoria(nombre) {
  nombre = nombre.trim()
  if (!nombre) throw new Error('Escribe el nombre de la categoría')

  const { data: existentes, error: errorConsulta } = await supabase.from('categorias').select('id, nombre')
  if (errorConsulta) throw errorConsulta

  const existente = (existentes || []).find(c => clave(c.nombre) === clave(nombre))
  if (existente) return existente

  const { data, error } = await supabase.from('categorias')
    .insert([{ nombre }]).select().single()
  if (error) throw error
  return data
}

export async function crearSubcategoria(nombre, categoriaId) {
  nombre = nombre.trim()
  if (!nombre) throw new Error('Escribe el nombre de la subcategoría')
  if (!categoriaId) throw new Error('Selecciona una categoría')

  const { data: existentes, error: errorConsulta } = await supabase.from('subcategorias')
    .select('id, nombre, categoria_id').eq('categoria_id', categoriaId)
  if (errorConsulta) throw errorConsulta

  const existente = (existentes || []).find(s => clave(s.nombre) === clave(nombre))
  if (existente) return existente

  const { data, error } = await supabase.from('subcategorias')
    .insert([{ nombre, categoria_id: categoriaId }]).select().single()
  if (error) throw error
  return data
}
