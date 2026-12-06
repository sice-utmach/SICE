import { supabase } from './supabase.js'

const cache = {}

const seleccionRubrica = `
  id, tipo, nombre, nota_especial, profesor_id, version, activa, creado_en,
  rubrica_categorias (
    id, nombre, orden,
    rubrica_criterios (
      id, nombre, observacion, orden,
      rubrica_opciones ( id, etiqueta, puntos, orden )
    )
  )
`

function ordenarRubrica(rubrica) {
  rubrica.rubrica_categorias.sort((a, b) => a.orden - b.orden)
  rubrica.rubrica_categorias.forEach(cat => {
    cat.rubrica_criterios.sort((a, b) => a.orden - b.orden)
    cat.rubrica_criterios.forEach(crit => {
      crit.rubrica_opciones.sort((a, b) => a.orden - b.orden)
    })
  })
  return rubrica
}

function invalidarCache() {
  Object.keys(cache).forEach(key => delete cache[key])
}

// Configuración de evaluación de un hemisemestre: rúbricas, ponderaciones y
// si usa coevaluación. Es la única fuente para calificar, coevaluar,
// autoevaluar y calcular notas; no depende de quién haya iniciado sesión.
export async function obtenerEvaluacionHemisemestre(hemisemestreId) {
  const { data, error } = await supabase
    .from('configuracion_notas_hemisemestre')
    .select(
      'hemisemestre_id, usa_coevaluacion, usa_evaluador, aplicada_en, peso_docente_expositor, peso_coevaluacion_expositor, peso_docente_evaluador, peso_coevaluacion_evaluador, rubrica_calif_expositor_id, rubrica_calif_evaluador_id, rubrica_coeval_expositor_id, rubrica_coeval_evaluador_id'
    )
    .eq('hemisemestre_id', hemisemestreId)
    .maybeSingle()
  if (error) throw error
  if (!data)
    throw new Error('El hemisemestre no tiene configuración de evaluación.')

  const usaEvaluador = data.usa_evaluador
  const ids = {
    CALIF_EXPOSITOR: data.rubrica_calif_expositor_id,
    CALIF_EVALUADOR: usaEvaluador ? data.rubrica_calif_evaluador_id : null,
    COEVAL_EXPOSITOR: data.usa_coevaluacion
      ? data.rubrica_coeval_expositor_id
      : null,
    COEVAL_EVALUADOR:
      data.usa_coevaluacion && usaEvaluador
        ? data.rubrica_coeval_evaluador_id
        : null
  }
  if (!ids.CALIF_EXPOSITOR || (usaEvaluador && !ids.CALIF_EVALUADOR))
    throw new Error(
      'El hemisemestre no tiene rúbricas de calificación configuradas.'
    )
  if (
    data.usa_coevaluacion &&
    (!ids.COEVAL_EXPOSITOR || (usaEvaluador && !ids.COEVAL_EVALUADOR))
  )
    throw new Error(
      'El hemisemestre no tiene rúbricas de coevaluación configuradas.'
    )

  const entradas = await Promise.all(
    Object.entries(ids).map(async ([tipo, id]) => [
      tipo,
      id ? await obtenerRubricaPorId(id) : null
    ])
  )

  return {
    hemisemestreId: data.hemisemestre_id,
    usaCoevaluacion: data.usa_coevaluacion,
    usaEvaluador,
    aplicadaEn: data.aplicada_en,
    ponderaciones: {
      peso_docente_expositor: data.peso_docente_expositor,
      peso_coevaluacion_expositor: data.peso_coevaluacion_expositor,
      peso_docente_evaluador: data.peso_docente_evaluador,
      peso_coevaluacion_evaluador: data.peso_coevaluacion_evaluador
    },
    rubricas: Object.fromEntries(entradas)
  }
}

// Rúbricas y pesos que corresponden a un rol dentro de una configuración.
// Si el hemisemestre no usa el rol evaluador, nadie puede tenerlo (lo impide
// la base de datos); por seguridad se trata como expositor.
export function evaluacionDeRol(configuracion, rolGrupo) {
  const evaluador = rolGrupo === 'evaluador' && configuracion.usaEvaluador
  const { rubricas, ponderaciones } = configuracion
  return {
    rubricaDocente: evaluador
      ? rubricas.CALIF_EVALUADOR
      : rubricas.CALIF_EXPOSITOR,
    rubricaCoevaluacion: evaluador
      ? rubricas.COEVAL_EVALUADOR
      : rubricas.COEVAL_EXPOSITOR,
    pesoDocente: evaluador
      ? ponderaciones.peso_docente_evaluador
      : ponderaciones.peso_docente_expositor,
    pesoCoevaluacion: evaluador
      ? ponderaciones.peso_coevaluacion_evaluador
      : ponderaciones.peso_coevaluacion_expositor
  }
}

export async function obtenerRubricaPorId(id) {
  const clave = `id:${id}`
  if (cache[clave]) return cache[clave]

  const { data, error } = await supabase
    .from('rubricas')
    .select(seleccionRubrica)
    .eq('id', id)
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('No se encontró la rúbrica ' + id)

  cache[clave] = ordenarRubrica(data)
  return cache[clave]
}

export async function obtenerRubricasGestion(profesorId) {
  const { data, error } = await supabase
    .from('rubricas')
    .select(seleccionRubrica)
    .or(`profesor_id.is.null,profesor_id.eq.${profesorId}`)
    .order('tipo')
    .order('version', { ascending: false })

  if (error) throw error
  return (data ?? []).map(ordenarRubrica)
}

export async function guardarRubrica({
  tipo,
  nombre,
  notaEspecial,
  categorias
}) {
  const { data, error } = await supabase.rpc('guardar_rubrica', {
    p_tipo: tipo,
    p_nombre: nombre.trim(),
    p_nota_especial: notaEspecial.trim() || null,
    p_categorias: categorias.map(categoria => ({
      nombre: categoria.nombre.trim(),
      criterios: categoria.rubrica_criterios.map(criterio => ({
        nombre: criterio.nombre.trim(),
        observacion: criterio.observacion.trim() || null,
        opciones: criterio.rubrica_opciones.map(opcion => ({
          etiqueta: opcion.etiqueta.trim(),
          puntos: Number(opcion.puntos)
        }))
      }))
    }))
  })

  if (error) throw error
  invalidarCache()
  return data
}

// Corrige textos de una versión propia sin crear otra versión.
export async function editarTextosRubrica(rubricaId, borrador) {
  const { error } = await supabase.rpc('editar_textos_rubrica', {
    p_rubrica_id: rubricaId,
    p_datos: {
      nombre: borrador.nombre.trim(),
      nota_especial: borrador.nota_especial.trim() || null,
      categorias: borrador.rubrica_categorias.map(categoria => ({
        id: categoria.id,
        nombre: categoria.nombre.trim(),
        criterios: categoria.rubrica_criterios.map(criterio => ({
          id: criterio.id,
          nombre: criterio.nombre.trim(),
          observacion: criterio.observacion.trim() || null,
          opciones: criterio.rubrica_opciones.map(opcion => ({
            id: opcion.id,
            etiqueta: opcion.etiqueta.trim()
          }))
        }))
      }))
    }
  })
  if (error) throw error
  invalidarCache()
}

export async function activarRubrica(rubricaId) {
  const { error } = await supabase.rpc('activar_rubrica', {
    p_rubrica_id: rubricaId
  })
  if (error) throw error
  invalidarCache()
}

export async function deshabilitarRubrica(rubricaId) {
  const { error } = await supabase.rpc('deshabilitar_rubrica', {
    p_rubrica_id: rubricaId
  })
  if (error) throw error
  invalidarCache()
}

export function puntajeMaximo(rubrica) {
  let max = 0
  rubrica.rubrica_categorias.forEach(cat =>
    cat.rubrica_criterios.forEach(crit => {
      max += Math.max(...crit.rubrica_opciones.map(o => Number(o.puntos)))
    })
  )
  return max
}

// Devuelve { respuestas, completo, puntaje } a partir de un Map criterioId→opcionId.
export function leerRespuestas(rubrica, seleccionadas) {
  const respuestas = {}
  let completo = true
  let puntaje = 0
  rubrica.rubrica_categorias.forEach(cat =>
    cat.rubrica_criterios.forEach(crit => {
      const opcionId = seleccionadas.get(crit.id)
      if (!opcionId) {
        completo = false
        return
      }
      respuestas[crit.id] = opcionId
      const opcion = crit.rubrica_opciones.find(o => o.id === opcionId)
      if (opcion) puntaje += Number(opcion.puntos)
    })
  )
  return { respuestas, completo, puntaje }
}
