// Mejora visual para selects existentes; el <select> sigue siendo la fuente de valor.
const controles = new Set()

function mejorarSelect(select) {
  // Flatpickr administra su propio selector de mes y necesita conservar su estructura.
  if (select.closest('.flatpickr-calendar')) return
  if (select.dataset.uiSelect === 'off') return
  if (select.dataset.uiSelect === 'listo') return
  select.dataset.uiSelect = 'listo'
  select.hidden = true
  select.setAttribute('aria-hidden', 'true')
  select.tabIndex = -1

  const wrapper = document.createElement('div')
  wrapper.className = 'ui-select'
  if (select.classList.contains('sm:w-auto')) wrapper.classList.add('ui-select-compact')
  select.parentNode.insertBefore(wrapper, select)
  wrapper.appendChild(select)

  const boton = document.createElement('button')
  boton.type = 'button'
  boton.className = 'ui-select-button'
  boton.setAttribute('aria-haspopup', 'listbox')
  boton.setAttribute('aria-expanded', 'false')
  const etiquetaOriginal = document.querySelector(`label[for="${select.id}"]`)
  const etiqueta = etiquetaOriginal?.textContent.trim() ||
    select.getAttribute('aria-label') || 'Seleccionar opción'
  const texto = document.createElement('span')
  texto.className = 'ui-select-label'
  const flecha = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  flecha.setAttribute('viewBox', '0 0 24 24')
  flecha.setAttribute('fill', 'none')
  flecha.setAttribute('stroke', 'currentColor')
  flecha.setAttribute('stroke-width', '2')
  flecha.setAttribute('class', 'ui-select-chevron')
  const trazo = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  trazo.setAttribute('d', 'm6 9 6 6 6-6')
  flecha.appendChild(trazo)
  boton.append(texto, flecha)

  const lista = document.createElement('div')
  lista.className = 'ui-select-list'
  lista.hidden = true
  const buscar = document.createElement('input')
  buscar.type = 'search'
  buscar.className = 'ui-select-search'
  buscar.placeholder = 'Buscar opción...'
  buscar.setAttribute('aria-label', `Buscar en ${etiqueta}`)
  const opciones = document.createElement('div')
  opciones.id = `opciones-${select.id}`
  opciones.setAttribute('role', 'listbox')
  opciones.setAttribute('aria-label', etiqueta)
  const sinResultados = document.createElement('p')
  sinResultados.className = 'ui-select-empty'
  sinResultados.textContent = 'Sin coincidencias'
  sinResultados.hidden = true
  lista.append(buscar, opciones, sinResultados)
  boton.setAttribute('aria-controls', opciones.id)
  wrapper.append(boton, lista)
  etiquetaOriginal?.addEventListener('click', event => {
    event.preventDefault()
    boton.focus()
    abrir()
  })

  function cerrar() {
    lista.hidden = true
    boton.setAttribute('aria-expanded', 'false')
  }

  function abrir() {
    controles.forEach(control => control.cerrar())
    buscar.value = ''
    filtrarOpciones()
    lista.hidden = false
    boton.setAttribute('aria-expanded', 'true')
    const espacioAbajo = window.innerHeight - boton.getBoundingClientRect().bottom
    const espacioArriba = boton.getBoundingClientRect().top
    if (espacioAbajo < 240 && espacioArriba > espacioAbajo) {
      lista.style.top = 'auto'
      lista.style.bottom = 'calc(100% + 7px)'
    } else {
      lista.style.top = ''
      lista.style.bottom = ''
    }
  }

  function filtrarOpciones() {
    const texto = buscar.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim()
    let visibles = 0
    opciones.querySelectorAll('.ui-select-option').forEach(item => {
      const nombre = item.textContent.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es')
      item.hidden = !nombre.includes(texto)
      if (!item.hidden) visibles++
    })
    sinResultados.hidden = visibles > 0
  }

  function sincronizar() {
    const seleccionada = select.selectedOptions[0] || select.options[0]
    texto.textContent = seleccionada?.textContent || 'Seleccionar'
    boton.setAttribute('aria-label', `${etiqueta}: ${texto.textContent}`)
    boton.disabled = select.disabled
    opciones.replaceChildren(...Array.from(select.options, opcion => {
      const item = document.createElement('button')
      item.type = 'button'
      item.className = 'ui-select-option'
      item.setAttribute('role', 'option')
      item.setAttribute('aria-selected', String(opcion.value === select.value))
      item.textContent = opcion.textContent
      item.disabled = opcion.disabled
      item.addEventListener('click', () => {
        select.value = opcion.value
        select.dispatchEvent(new Event('change', { bubbles: true }))
        cerrar()
        boton.focus()
      })
      return item
    }))
    buscar.hidden = select.options.length <= 8 && select.dataset.search !== 'always'
    buscar.value = ''
    filtrarOpciones()
  }

  buscar.addEventListener('input', filtrarOpciones)
  boton.addEventListener('click', () => lista.hidden ? abrir() : cerrar())
  boton.addEventListener('keydown', event => {
    if (event.key === 'Escape') cerrar()
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      abrir()
      const items = Array.from(opciones.querySelectorAll('.ui-select-option:not(:disabled):not([hidden])'))
      const indice = items.findIndex(item => item.getAttribute('aria-selected') === 'true')
      items[event.key === 'ArrowDown' ? Math.min(indice + 1, items.length - 1) : Math.max(indice - 1, 0)]?.focus()
    }
  })
  lista.addEventListener('keydown', event => {
    if (event.key === 'Escape') { cerrar(); boton.focus(); return }
    if (event.key === 'Tab') { cerrar(); return }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const items = Array.from(opciones.querySelectorAll('.ui-select-option:not(:disabled):not([hidden])'))
    const indice = items.indexOf(document.activeElement)
    const siguiente = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
      event.key === 'ArrowDown' ? Math.min(indice + 1, items.length - 1) : Math.max(indice - 1, 0)
    items[siguiente]?.focus()
  })
  select.addEventListener('change', sincronizar)
  select.addEventListener('ui-select:sync', sincronizar)
  new MutationObserver(sincronizar).observe(select, { childList: true, subtree: true, characterData: true })
  controles.add({ wrapper, cerrar })
  sincronizar()
}

document.querySelectorAll('select').forEach(mejorarSelect)
document.addEventListener('click', event => {
  controles.forEach(control => {
    if (!control.wrapper.contains(event.target)) control.cerrar()
  })
})
window.addEventListener('resize', () => controles.forEach(control => control.cerrar()))
