import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../../context/AuthContext.jsx'
import {
  activarRubrica,
  deshabilitarRubrica,
  editarTextosRubrica,
  guardarRubrica,
  obtenerRubricasGestion,
  puntajeMaximo
} from '../../../lib/rubricas.js'
import {
  aplicarConfiguracionHemisemestre,
  guardarConfiguracionNotasProfesor,
  obtenerConfiguracionNotasProfesor,
  obtenerHemisemestresConfiguracion
} from '../../../lib/data.js'
import {
  Aviso,
  Button,
  Campo,
  Input,
  Interruptor,
  MenuAcciones,
  Spinner,
  Textarea
} from '../../../components/ui/index.jsx'
import { notificar } from '../../../lib/notifications.js'
import AddIcon from '@mui/icons-material/Add'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CloseIcon from '@mui/icons-material/Close'
import HistoryIcon from '@mui/icons-material/History'
import LockIcon from '@mui/icons-material/Lock'
import UndoIcon from '@mui/icons-material/Undo'
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined'

const TIPOS = [
  {
    id: 'CALIF_EXPOSITOR',
    nombre: 'Calificación docente: Expositor',
    descripcion: 'Informe y diapositivas'
  },
  {
    id: 'CALIF_EVALUADOR',
    nombre: 'Calificación docente: Evaluador',
    descripcion: 'Informe y cuestionario'
  },
  {
    id: 'COEVAL_EXPOSITOR',
    nombre: 'Coevaluación: Expositor',
    descripcion: 'Exposición oral'
  },
  {
    id: 'COEVAL_EVALUADOR',
    nombre: 'Coevaluación: Evaluador',
    descripcion: 'Aplicación del cuestionario'
  }
]

const NOMBRE_TIPO = Object.fromEntries(TIPOS.map(tipo => [tipo.id, tipo.nombre]))

const TITULO_EDITOR = {
  CALIF_EXPOSITOR: 'Rúbrica docente del expositor',
  CALIF_EVALUADOR: 'Rúbrica docente del evaluador',
  COEVAL_EXPOSITOR: 'Coevaluación del expositor',
  COEVAL_EVALUADOR: 'Coevaluación del evaluador'
}

const COLUMNA_RUBRICA_POR_TIPO = {
  CALIF_EXPOSITOR: 'rubrica_calif_expositor_id',
  CALIF_EVALUADOR: 'rubrica_calif_evaluador_id',
  COEVAL_EXPOSITOR: 'rubrica_coeval_expositor_id',
  COEVAL_EVALUADOR: 'rubrica_coeval_evaluador_id'
}

const PONDERACIONES_INICIALES = {
  usa_coevaluacion: true,
  usa_evaluador: true,
  peso_docente_expositor: 70,
  peso_coevaluacion_expositor: 30,
  peso_docente_evaluador: 70,
  peso_coevaluacion_evaluador: 30
}

function validarPonderaciones(ponderaciones) {
  const pesos = [
    ponderaciones.peso_docente_expositor,
    ponderaciones.peso_coevaluacion_expositor,
    ponderaciones.peso_docente_evaluador,
    ponderaciones.peso_coevaluacion_evaluador
  ].map(Number)
  if (pesos.some(peso => !Number.isInteger(peso) || peso < 0 || peso > 100))
    return 'Usa porcentajes enteros entre 0 y 100.'
  const usaEvaluador = ponderaciones.usa_evaluador !== false
  if (
    pesos[0] + pesos[1] !== 100 ||
    (usaEvaluador && pesos[2] + pesos[3] !== 100)
  )
    return 'La ponderación de cada rol debe sumar exactamente 100%.'
  if (
    ponderaciones.usa_coevaluacion &&
    pesos[1] === 0 &&
    (!usaEvaluador || pesos[3] === 0)
  )
    return usaEvaluador
      ? 'Si usas coevaluación, al menos un rol debe tener un peso de coevaluación mayor que 0%.'
      : 'Si usas coevaluación, su peso debe ser mayor que 0%.'
  return ''
}

function nuevaClave() {
  return `nuevo-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function copiarRubrica(rubrica) {
  return {
    id: rubrica.id,
    tipo: rubrica.tipo,
    nombre: rubrica.nombre,
    nota_especial: rubrica.nota_especial ?? '',
    rubrica_categorias: rubrica.rubrica_categorias.map(categoria => ({
      ...categoria,
      rubrica_criterios: categoria.rubrica_criterios.map(criterio => ({
        ...criterio,
        observacion: criterio.observacion ?? '',
        rubrica_opciones: criterio.rubrica_opciones.map(opcion => ({
          ...opcion,
          puntos: String(opcion.puntos)
        }))
      }))
    }))
  }
}

function crearCategoria() {
  return {
    id: nuevaClave(),
    nombre: 'Nueva categoría',
    orden: 0,
    rubrica_criterios: [
      {
        id: nuevaClave(),
        nombre: 'Nuevo criterio',
        observacion: '',
        orden: 0,
        rubrica_opciones: [
          { id: nuevaClave(), etiqueta: 'Cumple', puntos: '10', orden: 0 },
          { id: nuevaClave(), etiqueta: 'No cumple', puntos: '0', orden: 0 }
        ]
      }
    ]
  }
}

// true si solo cambiaron textos (nombres, etiquetas, observaciones): mismas
// categorías, criterios y opciones, en el mismo orden y con los mismos puntos.
function soloCambianTextos(original, borrador) {
  const categoriasA = original.rubrica_categorias
  const categoriasB = borrador.rubrica_categorias
  if (categoriasA.length !== categoriasB.length) return false
  return categoriasA.every((categoria, i) => {
    const otra = categoriasB[i]
    if (categoria.id !== otra.id) return false
    if (categoria.rubrica_criterios.length !== otra.rubrica_criterios.length)
      return false
    return categoria.rubrica_criterios.every((criterio, j) => {
      const otro = otra.rubrica_criterios[j]
      if (criterio.id !== otro.id) return false
      if (criterio.rubrica_opciones.length !== otro.rubrica_opciones.length)
        return false
      return criterio.rubrica_opciones.every((opcion, k) => {
        const otraOpcion = otro.rubrica_opciones[k]
        return (
          opcion.id === otraOpcion.id &&
          Number(opcion.puntos) === Number(otraOpcion.puntos)
        )
      })
    })
  })
}

function validarBorrador(borrador) {
  if (!borrador.nombre.trim()) return 'Escribe un nombre para la rúbrica.'
  if (borrador.rubrica_categorias.length === 0)
    return 'Agrega al menos una categoría.'

  for (const categoria of borrador.rubrica_categorias) {
    if (!categoria.nombre.trim()) return 'Completa el nombre de cada categoría.'
    if (categoria.rubrica_criterios.length === 0)
      return `Agrega al menos un criterio en «${categoria.nombre}».`
    for (const criterio of categoria.rubrica_criterios) {
      if (!criterio.nombre.trim()) return 'Completa el nombre de cada criterio.'
      if (criterio.rubrica_opciones.length < 2)
        return `El criterio «${criterio.nombre}» requiere al menos dos opciones.`
      if (!criterio.rubrica_opciones.some(opcion => Number(opcion.puntos) > 0))
        return `El criterio «${criterio.nombre}» necesita al menos una opción con puntaje mayor que cero.`
      for (const opcion of criterio.rubrica_opciones) {
        if (!opcion.etiqueta.trim())
          return `Completa todas las opciones de «${criterio.nombre}».`
        if (
          !Number.isFinite(Number(opcion.puntos)) ||
          Number(opcion.puntos) < 0
        )
          return `Revisa el puntaje de «${opcion.etiqueta}». Usa un número igual o mayor que cero.`
      }
    }
  }
  return ''
}

// Puntaje máximo de un criterio: su mejor opción.
function maximoCriterio(criterio) {
  const puntos = criterio.rubrica_opciones
    .map(opcion => Number(opcion.puntos))
    .filter(Number.isFinite)
  return puntos.length ? Math.max(...puntos) : 0
}

function maximoCategoria(categoria) {
  return categoria.rubrica_criterios.reduce(
    (total, criterio) => total + maximoCriterio(criterio),
    0
  )
}

function contarCriterios(rubrica) {
  return rubrica.rubrica_categorias.reduce(
    (total, categoria) => total + categoria.rubrica_criterios.length,
    0
  )
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`

// Botón de icono para quitar elementos del borrador: discreto hasta el hover.
function BotonQuitar({ etiqueta, onClick, className = '' }) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      onClick={onClick}
      className={`inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-sm text-ink-soft transition-colors hover:bg-sice-red-soft hover:text-sice-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sice-red/40 dark:hover:bg-red-500/10 dark:hover:text-red-300 ${className}`}
    >
      <CloseIcon style={{ width: '1rem', height: '1rem' }} />
    </button>
  )
}

function BotonAgregar({ children, onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300 ${className}`}
    >
      <AddIcon style={{ width: '0.95rem', height: '0.95rem' }} />
      {children}
    </button>
  )
}

function EditorRubrica({
  rubrica,
  esPropia,
  siguienteVersion,
  onCancelar,
  onGuardada
}) {
  const [borrador, setBorrador] = useState(() => copiarRubrica(rubrica))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const maximo = useMemo(() => puntajeMaximo(borrador), [borrador])
  // En una versión propia, si solo cambian textos se corrige la misma versión
  // (no altera ninguna nota). Cualquier cambio de puntos o estructura crea
  // una versión nueva, que solo usarán los hemisemestres no aplicados.
  const correccionTextos = useMemo(
    () => esPropia && soloCambianTextos(rubrica, borrador),
    [esPropia, rubrica, borrador]
  )

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [])

  function actualizarCategoria(indice, cambios) {
    setBorrador(actual => ({
      ...actual,
      rubrica_categorias: actual.rubrica_categorias.map((categoria, i) =>
        i === indice ? { ...categoria, ...cambios } : categoria
      )
    }))
  }

  function actualizarCriterio(indiceCategoria, indiceCriterio, cambios) {
    setBorrador(actual => ({
      ...actual,
      rubrica_categorias: actual.rubrica_categorias.map((categoria, i) =>
        i !== indiceCategoria
          ? categoria
          : {
              ...categoria,
              rubrica_criterios: categoria.rubrica_criterios.map(
                (criterio, j) =>
                  j === indiceCriterio ? { ...criterio, ...cambios } : criterio
              )
            }
      )
    }))
  }

  function actualizarOpcion(
    indiceCategoria,
    indiceCriterio,
    indiceOpcion,
    cambios
  ) {
    const categoria = borrador.rubrica_categorias[indiceCategoria]
    const criterio = categoria.rubrica_criterios[indiceCriterio]
    actualizarCriterio(indiceCategoria, indiceCriterio, {
      rubrica_opciones: criterio.rubrica_opciones.map((opcion, indice) =>
        indice === indiceOpcion ? { ...opcion, ...cambios } : opcion
      )
    })
  }

  function agregarCriterio(indiceCategoria) {
    const categoria = borrador.rubrica_categorias[indiceCategoria]
    actualizarCategoria(indiceCategoria, {
      rubrica_criterios: [
        ...categoria.rubrica_criterios,
        {
          id: nuevaClave(),
          nombre: 'Nuevo criterio',
          observacion: '',
          orden: categoria.rubrica_criterios.length + 1,
          rubrica_opciones: [
            { id: nuevaClave(), etiqueta: 'Cumple', puntos: '10', orden: 0 },
            { id: nuevaClave(), etiqueta: 'No cumple', puntos: '0', orden: 1 }
          ]
        }
      ]
    })
  }

  function agregarOpcion(indiceCategoria, indiceCriterio) {
    const criterio =
      borrador.rubrica_categorias[indiceCategoria].rubrica_criterios[
        indiceCriterio
      ]
    actualizarCriterio(indiceCategoria, indiceCriterio, {
      rubrica_opciones: [
        ...criterio.rubrica_opciones,
        {
          id: nuevaClave(),
          etiqueta: 'Nueva opción',
          puntos: '0',
          orden: criterio.rubrica_opciones.length
        }
      ]
    })
  }

  async function guardar(evento) {
    evento.preventDefault()
    const mensaje = validarBorrador(borrador)
    if (mensaje) {
      setError(mensaje)
      return
    }
    setGuardando(true)
    setError('')
    try {
      if (correccionTextos) {
        await editarTextosRubrica(rubrica.id, borrador)
        notificar.exito('Textos de la rúbrica corregidos.')
      } else {
        await guardarRubrica({
          tipo: borrador.tipo,
          nombre: borrador.nombre,
          notaEspecial: borrador.nota_especial,
          categorias: borrador.rubrica_categorias
        })
        notificar.exito(`Versión ${siguienteVersion} guardada y activa.`)
      }
      await onGuardada()
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  function empezarDesdeCero() {
    if (
      !window.confirm(
        '¿Vaciar el borrador? Se borran el nombre, la nota especial y todas las categorías de este borrador. Las versiones guardadas y sus notas no cambian.'
      )
    )
      return
    setBorrador(actual => ({
      ...actual,
      nombre: '',
      nota_especial: '',
      rubrica_categorias: []
    }))
    setError('')
  }

  const entrada =
    'w-full rounded-sm border border-ink/20 bg-white px-3 py-2 text-sm text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/15 dark:border-white/20 dark:bg-slate-800 dark:text-slate-100'

  return (
    <form onSubmit={guardar} className="max-w-4xl">
      <button
        type="button"
        onClick={onCancelar}
        className="mb-4 inline-flex items-center gap-1 rounded-sm text-sm font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300"
      >
        <ArrowBackIcon style={{ width: '1rem', height: '1rem' }} />
        Volver a rúbricas
      </button>

      <div className="mb-5">
        <h2 className="text-[1.75rem]">
          {TITULO_EDITOR[rubrica.tipo]}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-ink-mid">
          {esPropia
            ? `Si solo corriges textos, se actualiza la versión ${rubrica.version}. Si cambias puntos, criterios u opciones, se guarda como versión ${siguienteVersion}.`
            : 'Se guarda como tu propia versión, a partir de la plantilla compartida.'}{' '}
          Los hemisemestres que ya tienen calificaciones conservan su rúbrica.
        </p>
      </div>

      {error && (
        <Aviso variant="red" dismissible>
          {error}
        </Aviso>
      )}

      <div className="mb-4 grid gap-4 rounded-DEFAULT border border-black/[0.11] bg-white p-5 shadow-card dark:border-white/10 sm:p-6">
        <Campo label="Nombre de la rúbrica">
          <Input
            value={borrador.nombre}
            onChange={e =>
              setBorrador(actual => ({ ...actual, nombre: e.target.value }))
            }
            maxLength={120}
            required
          />
        </Campo>
        <Campo
          label="Nota especial (opcional)"
          hint="Se muestra a quien califica, encima de los criterios."
        >
          <Textarea
            value={borrador.nota_especial}
            onChange={e =>
              setBorrador(actual => ({
                ...actual,
                nota_especial: e.target.value
              }))
            }
            rows={2}
            maxLength={1000}
          />
        </Campo>
      </div>

      <ol className="space-y-4">
        {borrador.rubrica_categorias.map((categoria, indiceCategoria) => (
          <li
            key={categoria.id}
            className="rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10"
          >
            <div className="flex items-end gap-3 border-b border-black/[0.07] px-5 py-4 dark:border-white/10 sm:px-6">
              <label className="min-w-0 flex-1">
                <span className="mb-1 block text-xs font-semibold text-ink-soft">
                  Categoría {indiceCategoria + 1}
                </span>
                <input
                  value={categoria.nombre}
                  onChange={e =>
                    actualizarCategoria(indiceCategoria, {
                      nombre: e.target.value
                    })
                  }
                  maxLength={120}
                  required
                  className={`${entrada} font-bold`}
                />
              </label>
              <p className="pb-2 text-sm font-bold tabular-nums text-ink-mid">
                {maximoCategoria(categoria)} pts
              </p>
              <BotonQuitar
                etiqueta={`Quitar la categoría ${categoria.nombre}`}
                className="mb-0.5"
                onClick={() =>
                  setBorrador(actual => ({
                    ...actual,
                    rubrica_categorias: actual.rubrica_categorias.filter(
                      (_, i) => i !== indiceCategoria
                    )
                  }))
                }
              />
            </div>

            <ol className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
              {categoria.rubrica_criterios.map((criterio, indiceCriterio) => (
                <li key={criterio.id} className="px-5 py-4 sm:px-6">
                  <div className="flex items-start gap-3">
                    <div className="grid min-w-0 flex-1 gap-2">
                      <input
                        value={criterio.nombre}
                        onChange={e =>
                          actualizarCriterio(indiceCategoria, indiceCriterio, {
                            nombre: e.target.value
                          })
                        }
                        maxLength={180}
                        required
                        aria-label="Nombre del criterio"
                        placeholder="Nombre del criterio"
                        className={`${entrada} font-semibold`}
                      />
                      <input
                        value={criterio.observacion}
                        onChange={e =>
                          actualizarCriterio(indiceCategoria, indiceCriterio, {
                            observacion: e.target.value
                          })
                        }
                        maxLength={500}
                        aria-label="Observación del criterio (opcional)"
                        placeholder="Observación para quien califica (opcional)"
                        className={`${entrada} text-xs`}
                      />
                    </div>
                    <BotonQuitar
                      etiqueta={`Quitar el criterio ${criterio.nombre}`}
                      onClick={() =>
                        actualizarCategoria(indiceCategoria, {
                          rubrica_criterios: categoria.rubrica_criterios.filter(
                            (_, i) => i !== indiceCriterio
                          )
                        })
                      }
                    />
                  </div>

                  <div className="mt-3 sm:pl-4">
                    <div className="mb-1 grid grid-cols-[minmax(0,1fr)_5.5rem_2rem] gap-2 text-xs font-semibold text-ink-soft">
                      <span>Opción</span>
                      <span>Puntos</span>
                    </div>
                    <div className="space-y-1.5">
                      {criterio.rubrica_opciones.map((opcion, indiceOpcion) => (
                        <div
                          key={opcion.id}
                          className="grid grid-cols-[minmax(0,1fr)_5.5rem_2rem] items-center gap-2"
                        >
                          <input
                            value={opcion.etiqueta}
                            onChange={e =>
                              actualizarOpcion(
                                indiceCategoria,
                                indiceCriterio,
                                indiceOpcion,
                                { etiqueta: e.target.value }
                              )
                            }
                            maxLength={160}
                            required
                            aria-label={`Opción ${indiceOpcion + 1} de ${criterio.nombre}`}
                            className={entrada}
                          />
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={opcion.puntos}
                            onChange={e =>
                              actualizarOpcion(
                                indiceCategoria,
                                indiceCriterio,
                                indiceOpcion,
                                { puntos: e.target.value }
                              )
                            }
                            required
                            aria-label={`Puntos de ${opcion.etiqueta}`}
                            className={`${entrada} tabular-nums`}
                          />
                          <BotonQuitar
                            etiqueta={`Quitar la opción ${opcion.etiqueta}`}
                            onClick={() =>
                              actualizarCriterio(
                                indiceCategoria,
                                indiceCriterio,
                                {
                                  rubrica_opciones:
                                    criterio.rubrica_opciones.filter(
                                      (_, i) => i !== indiceOpcion
                                    )
                                }
                              )
                            }
                          />
                        </div>
                      ))}
                    </div>
                    <BotonAgregar
                      className="mt-2"
                      onClick={() =>
                        agregarOpcion(indiceCategoria, indiceCriterio)
                      }
                    >
                      Opción
                    </BotonAgregar>
                  </div>
                </li>
              ))}
            </ol>

            <div className="border-t border-black/[0.07] px-5 py-3 dark:border-white/10 sm:px-6">
              <BotonAgregar onClick={() => agregarCriterio(indiceCategoria)}>
                Criterio en {categoria.nombre || 'esta categoría'}
              </BotonAgregar>
            </div>
          </li>
        ))}
      </ol>

      <button
        type="button"
        onClick={() =>
          setBorrador(actual => ({
            ...actual,
            rubrica_categorias: [...actual.rubrica_categorias, crearCategoria()]
          }))
        }
        className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-DEFAULT border-2 border-dashed border-black/15 py-4 text-sm font-semibold text-ink-mid transition-colors hover:border-gold/60 hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:border-white/15"
      >
        <AddIcon style={{ width: '1.1rem', height: '1.1rem' }} />
        Añadir categoría
      </button>

      <button
        type="button"
        onClick={empezarDesdeCero}
        className="mt-4 rounded-sm text-xs font-semibold text-ink-soft hover:text-sice-red hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sice-red/40"
      >
        Vaciar el borrador y empezar desde cero
      </button>

      {/* Barra de guardado */}
      <div className="sticky bottom-3 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-DEFAULT bg-sidebar px-5 py-3 text-white shadow-md dark:bg-[#1e3a5f]">
        <p className="text-sm">
          <span className="font-bold tabular-nums">
            {Number.isFinite(maximo) ? maximo : 0} pts
          </span>{' '}
          <span className="text-white/70">
            máximo.{' '}
            {correccionTextos
              ? `Corrige la versión ${rubrica.version}.`
              : `Se guardará como versión ${siguienteVersion}.`}
          </span>
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="custom"
            className="border border-white/20 text-white/85 hover:bg-white/10 hover:text-white"
            onClick={onCancelar}
            disabled={guardando}
          >
            Cancelar
          </Button>
          <Button type="submit" size="sm" disabled={guardando}>
            {guardando ? (
              <>
                <Spinner className="w-4 h-4" /> Guardando…
              </>
            ) : correccionTextos ? (
              'Guardar corrección'
            ) : (
              `Guardar versión ${siguienteVersion}`
            )}
          </Button>
        </div>
      </div>
    </form>
  )
}

function VistaRubrica({ rubrica }) {
  return (
    <div className="space-y-4">
      {rubrica.nota_especial && (
        <p className="text-xs italic text-ink-mid">{rubrica.nota_especial}</p>
      )}
      {rubrica.rubrica_categorias.map(categoria => (
        <section key={categoria.id}>
          <h5 className="mb-1.5 flex justify-between gap-3 text-sm font-bold">
            <span>{categoria.nombre}</span>
            <span className="tabular-nums text-ink-soft">
              {maximoCategoria(categoria)} pts
            </span>
          </h5>
          <ul className="divide-y divide-black/[0.06] rounded-sm border border-black/[0.08] bg-white dark:divide-white/[0.07] dark:border-white/10">
            {categoria.rubrica_criterios.map(criterio => (
              <li key={criterio.id} className="px-3 py-2.5">
                <p className="text-sm font-semibold">{criterio.nombre}</p>
                {criterio.observacion && (
                  <p className="mt-0.5 text-xs text-ink-soft">
                    {criterio.observacion}
                  </p>
                )}
                <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                  {criterio.rubrica_opciones.map(opcion => (
                    <li key={opcion.id} className="text-xs text-ink-mid">
                      {opcion.etiqueta}{' '}
                      <span className="font-semibold tabular-nums text-ink">
                        {opcion.puntos} pts
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function fechaCorta(fecha) {
  if (!fecha) return 'fecha no disponible'
  return new Intl.DateTimeFormat('es', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(new Date(fecha))
}

// Barra que muestra cómo se reparte la nota de un rol.
function BarraReparto({ docente, coevaluacion }) {
  return (
    <div
      className="flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"
      aria-hidden="true"
    >
      <div
        className="h-full bg-gold transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width: `${docente}%` }}
      />
      <div
        className="h-full bg-sice-green transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width: `${coevaluacion}%` }}
      />
    </div>
  )
}

const ROLES = [
  {
    id: 'expositor',
    titulo: 'Expositor',
    descripcion: 'Quien presenta el tema del grupo.',
    campoDocente: 'peso_docente_expositor',
    campoCoevaluacion: 'peso_coevaluacion_expositor',
    tipoDocente: 'CALIF_EXPOSITOR',
    tipoCoevaluacion: 'COEVAL_EXPOSITOR'
  },
  {
    id: 'evaluador',
    titulo: 'Evaluador',
    descripcion: 'Quien prepara y aplica el cuestionario del grupo.',
    campoDocente: 'peso_docente_evaluador',
    campoCoevaluacion: 'peso_coevaluacion_evaluador',
    tipoDocente: 'CALIF_EVALUADOR',
    tipoCoevaluacion: 'COEVAL_EVALUADOR'
  }
]

const CAMPOS_CONFIGURACION = [
  'usa_coevaluacion',
  'usa_evaluador',
  'peso_docente_expositor',
  'peso_coevaluacion_expositor',
  'peso_docente_evaluador',
  'peso_coevaluacion_evaluador'
]

function mismaConfiguracion(a, b) {
  if (!a || !b) return true
  return CAMPOS_CONFIGURACION.every(campo =>
    campo.startsWith('usa_')
      ? (a[campo] !== false) === (b[campo] !== false)
      : Number(a[campo]) === Number(b[campo])
  )
}

export default function Rubricas() {
  const { perfil } = useAuth()
  const [rubricas, setRubricas] = useState([])
  const [ponderaciones, setPonderaciones] = useState(PONDERACIONES_INICIALES)
  const [configuracionGuardada, setConfiguracionGuardada] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [errorPonderaciones, setErrorPonderaciones] = useState('')
  const [guardandoPonderaciones, setGuardandoPonderaciones] = useState(false)
  const [rubricaEditor, setRubricaEditor] = useState(null)
  // { tipo, modo: 'vista' | 'historial' | 'deshabilitar' }
  const [desplegado, setDesplegado] = useState(null)
  const [versionAbierta, setVersionAbierta] = useState(null)
  const [accionandoId, setAccionandoId] = useState(null)
  const [hemisemestres, setHemisemestres] = useState([])
  const [aplicandoId, setAplicandoId] = useState(null)
  const [confirmandoAplicar, setConfirmandoAplicar] = useState(null)

  useEffect(() => {
    if (!perfil?.id) return
    cargar()
  }, [perfil?.id])

  async function cargar() {
    setCargando(true)
    setError('')
    try {
      const [resultado, config, estados] = await Promise.all([
        obtenerRubricasGestion(perfil.id),
        obtenerConfiguracionNotasProfesor(perfil.id),
        obtenerHemisemestresConfiguracion(perfil.id)
      ])
      setRubricas(resultado)
      setPonderaciones(config)
      setConfiguracionGuardada(config)
      setHemisemestres(estados)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  const usaEvaluadorGuardado = configuracionGuardada?.usa_evaluador !== false
  const hayCambiosConfiguracion = !mismaConfiguracion(
    ponderaciones,
    configuracionGuardada
  )
  const errorValidacionPonderaciones = validarPonderaciones(ponderaciones)

  async function guardarPonderaciones() {
    setErrorPonderaciones('')
    const mensaje = validarPonderaciones(ponderaciones)
    if (mensaje) {
      setErrorPonderaciones(mensaje)
      return
    }
    if (
      usaEvaluadorGuardado &&
      ponderaciones.usa_evaluador === false &&
      !window.confirm(
        'Sin el rol evaluador, quienes hoy son evaluadores en hemisemestres sin calificaciones pasarán a ser expositores. Los hemisemestres ya fijos no cambian. ¿Continuar?'
      )
    )
      return

    setGuardandoPonderaciones(true)
    try {
      const { configuracion, hemisemestresActualizados } =
        await guardarConfiguracionNotasProfesor(perfil.id, ponderaciones)
      setPonderaciones(configuracion)
      setConfiguracionGuardada(configuracion)
      notificar.exito(
        hemisemestresActualizados > 0
          ? `Configuración guardada. Se aplicó a ${plural(hemisemestresActualizados, 'hemisemestre', 'hemisemestres')} sin calificaciones.`
          : 'Configuración guardada. Se usará en los próximos hemisemestres.'
      )
      setHemisemestres(await obtenerHemisemestresConfiguracion(perfil.id))
    } catch (e) {
      setErrorPonderaciones(e.message)
      notificar.error(e)
    } finally {
      setGuardandoPonderaciones(false)
    }
  }

  // Al escribir el peso docente se completa el de coevaluación (y al revés),
  // para que cada rol siempre sume 100%.
  function actualizarPonderacion(campoDocente, campoCoevaluacion, campo, valor) {
    const numero = Math.min(100, Math.max(0, Math.round(Number(valor) || 0)))
    const otro = campo === campoDocente ? campoCoevaluacion : campoDocente
    setPonderaciones(actual => ({
      ...actual,
      [campo]: numero,
      [otro]: 100 - numero
    }))
    setErrorPonderaciones('')
  }

  function cambiarUsoCoevaluacion(usa) {
    setPonderaciones(actual =>
      usa
        ? {
            ...actual,
            usa_coevaluacion: true,
            peso_docente_expositor: 70,
            peso_coevaluacion_expositor: 30,
            peso_docente_evaluador: 70,
            peso_coevaluacion_evaluador: 30
          }
        : {
            ...actual,
            usa_coevaluacion: false,
            peso_docente_expositor: 100,
            peso_coevaluacion_expositor: 0,
            peso_docente_evaluador: 100,
            peso_coevaluacion_evaluador: 0
          }
    )
    setErrorPonderaciones('')
  }

  async function aplicarHemisemestre(hemisemestre) {
    setAplicandoId(hemisemestre.hemisemestreId)
    setError('')
    try {
      await aplicarConfiguracionHemisemestre(hemisemestre.hemisemestreId)
      notificar.exito(`${hemisemestre.hemisemestreNombre} quedó fijo.`)
      setConfirmandoAplicar(null)
      setHemisemestres(await obtenerHemisemestresConfiguracion(perfil.id))
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setAplicandoId(null)
    }
  }

  const rubricasPorId = new Map(rubricas.map(rubrica => [rubrica.id, rubrica]))

  async function cambiarEstado(rubrica, activar) {
    setAccionandoId(rubrica.id)
    setError('')
    try {
      if (activar) {
        await activarRubrica(rubrica.id)
        notificar.exito(`Versión ${rubrica.version} activa de nuevo.`)
      } else {
        await deshabilitarRubrica(rubrica.id)
        notificar.exito('Tu versión quedó deshabilitada. Se usará la plantilla compartida.')
      }
      setDesplegado(null)
      setVersionAbierta(null)
      await cargar()
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setAccionandoId(null)
    }
  }

  function datosTipo(tipoId) {
    const tipo = TIPOS.find(t => t.id === tipoId)
    const versiones = rubricas
      .filter(
        rubrica => rubrica.tipo === tipoId && rubrica.profesor_id === perfil?.id
      )
      .sort((a, b) => b.version - a.version)
    const globales = rubricas.filter(
      rubrica => rubrica.tipo === tipoId && rubrica.profesor_id === null
    )
    const propia = versiones.find(rubrica => rubrica.activa)
    const efectiva = propia ?? globales.find(rubrica => rubrica.activa)
    const siguienteVersion = (versiones[0]?.version ?? 0) + 1
    return { ...tipo, efectiva, propia, versiones, siguienteVersion }
  }

  if (rubricaEditor) {
    const datos = datosTipo(rubricaEditor.tipo)
    return (
      <EditorRubrica
        key={`${rubricaEditor.tipo}-${rubricaEditor.id}`}
        rubrica={rubricaEditor}
        esPropia={rubricaEditor.profesor_id === perfil?.id}
        siguienteVersion={datos.siguienteVersion}
        onCancelar={() => setRubricaEditor(null)}
        onGuardada={async () => {
          setRubricaEditor(null)
          await cargar()
        }}
      />
    )
  }

  const rolesVisibles = ROLES.filter(
    rol => rol.id !== 'evaluador' || ponderaciones.usa_evaluador !== false
  )
  const usaCoevaluacion = Boolean(ponderaciones.usa_coevaluacion)
  const bloqueado = cargando || guardandoPonderaciones

  function filaRubrica({ tipoId, peso, fuente }) {
    const datos = datosTipo(tipoId)
    const abierto = desplegado?.tipo === tipoId ? desplegado.modo : null
    const alternar = modo =>
      setDesplegado(actual =>
        actual?.tipo === tipoId && actual.modo === modo
          ? null
          : { tipo: tipoId, modo }
      )

    const acciones = [
      datos.efectiva && {
        label: abierto === 'vista' ? 'Ocultar criterios' : 'Ver criterios',
        icon: <VisibilityIcon />,
        onClick: () => alternar('vista')
      },
      datos.versiones.length > 0 && {
        label: `Historial de versiones (${datos.versiones.length})`,
        icon: <HistoryIcon />,
        onClick: () => alternar('historial')
      },
      datos.propia && {
        label: 'Volver a la plantilla',
        descripcion: 'Deshabilita tu versión. No se borra ni cambia ninguna nota.',
        icon: <UndoIcon />,
        peligro: true,
        onClick: () => alternar('deshabilitar')
      }
    ].filter(Boolean)

    return (
      <li key={tipoId}>
        <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-start gap-x-4 gap-y-3 px-5 py-4 sm:grid-cols-[3.25rem_minmax(0,1fr)_auto] sm:items-center sm:px-6">
          <p
            className={`font-display text-xl font-extrabold tabular-nums ${
              fuente === 'docente'
                ? 'text-gold dark:text-blue-300'
                : 'text-sice-green dark:text-emerald-400'
            }`}
          >
            {peso}%
          </p>
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">
              {fuente === 'docente' ? 'Calificación docente' : 'Coevaluación'}
              <span className="font-normal text-ink-soft">
                {' '}
                ({datos.descripcion.toLowerCase()})
              </span>
            </p>
            {datos.efectiva ? (
              <p className="mt-0.5 text-sm text-ink-mid">
                {datos.efectiva.nombre}
                <span className="text-ink-soft">
                  {', '}
                  {plural(contarCriterios(datos.efectiva), 'criterio', 'criterios')},{' '}
                  {puntajeMaximo(datos.efectiva)} pts
                </span>
              </p>
            ) : (
              <p className="mt-0.5 text-sm text-sice-red">
                No hay una rúbrica activa para este tipo.
              </p>
            )}
            <p className="mt-0.5 text-xs text-ink-soft">
              {datos.propia
                ? `Tu versión ${datos.propia.version}, desde el ${fechaCorta(datos.propia.creado_en)}`
                : datos.versiones.length > 0
                  ? 'Plantilla compartida (tus versiones están deshabilitadas)'
                  : 'Plantilla compartida'}
            </p>
          </div>
          <div className="col-start-2 flex items-center gap-1 sm:col-start-3">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRubricaEditor(datos.efectiva)}
              disabled={!datos.efectiva}
            >
              {datos.propia ? 'Editar' : 'Personalizar'}
            </Button>
            {acciones.length > 0 && (
              <MenuAcciones
                etiqueta={`Más acciones de ${datos.nombre}`}
                items={acciones}
              />
            )}
          </div>
        </div>

        {abierto === 'vista' && datos.efectiva && (
          <div className="border-t border-black/[0.06] bg-surface/70 px-5 py-4 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
            <VistaRubrica rubrica={datos.efectiva} />
          </div>
        )}

        {abierto === 'deshabilitar' && datos.propia && (
          <div className="border-t border-sice-red/20 bg-sice-red-soft px-5 py-4 sm:px-6">
            <p className="text-sm font-semibold text-sice-red dark:text-red-200">
              ¿Volver a la plantilla compartida?
            </p>
            <p className="mt-1 text-sm text-ink-mid">
              Los hemisemestres sin calificaciones usarán la plantilla. Tu
              versión {datos.propia.version} se conserva y puedes reactivarla
              desde el historial.
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setDesplegado(null)}>
                Cancelar
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={accionandoId === datos.propia.id}
                onClick={() => cambiarEstado(datos.propia, false)}
              >
                {accionandoId === datos.propia.id
                  ? 'Cambiando…'
                  : 'Usar la plantilla'}
              </Button>
            </div>
          </div>
        )}

        {abierto === 'historial' && (
          <div className="border-t border-black/[0.06] bg-surface/70 px-5 py-4 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
            <ol className="space-y-2">
              {datos.versiones.map(version => (
                <li
                  key={version.id}
                  className="rounded-sm border border-black/[0.08] bg-white dark:border-white/10"
                >
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">
                        Versión {version.version}
                        {version.activa && (
                          <span className="ml-2 text-xs font-semibold text-sice-green dark:text-emerald-400">
                            En uso
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-ink-soft">
                        {fechaCorta(version.creado_en)}, {version.nombre}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setVersionAbierta(actual =>
                          actual === version.id ? null : version.id
                        )
                      }
                      aria-expanded={versionAbierta === version.id}
                      className="rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300"
                    >
                      {versionAbierta === version.id
                        ? 'Ocultar criterios'
                        : 'Ver criterios'}
                    </button>
                    {!version.activa && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={Boolean(accionandoId)}
                        onClick={() => cambiarEstado(version, true)}
                      >
                        {accionandoId === version.id
                          ? 'Activando…'
                          : 'Usar esta versión'}
                      </Button>
                    )}
                  </div>
                  {versionAbierta === version.id && (
                    <div className="border-t border-black/[0.06] p-3 dark:border-white/[0.07]">
                      <VistaRubrica rubrica={version} />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <h2 className="text-[1.75rem]">Gestionar rúbricas</h2>
        <p className="mt-1 max-w-prose text-sm text-ink-mid">
          Define con qué rúbricas y en qué proporción se calcula la nota de cada
          rol. Cada hemisemestre queda fijo con su primera calificación; los
          cambios solo afectan a los que aún no empiezan.
        </p>
      </div>

      {error && (
        <Aviso variant="red" dismissible>
          {error}
        </Aviso>
      )}

      {cargando ? (
        <div className="flex items-center justify-center gap-2 h-64 text-sm text-ink-soft">
          <Spinner className="w-4 h-4" /> Cargando rúbricas…
        </div>
      ) : (
        <>
          {/* Qué componentes tiene la nota */}
          <section
            aria-label="Componentes de la evaluación"
            className="mb-4 grid rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10 sm:grid-cols-2"
          >
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
              <div>
                <p className="text-sm font-semibold text-ink">Coevaluación</p>
                <p className="text-xs text-ink-soft">
                  {usaCoevaluacion
                    ? 'Los compañeros califican cada exposición.'
                    : 'Desactivada: la nota es 100% del docente.'}
                </p>
              </div>
              <Interruptor
                activo={usaCoevaluacion}
                onChange={cambiarUsoCoevaluacion}
                disabled={bloqueado}
                etiqueta={
                  usaCoevaluacion
                    ? 'Desactivar la coevaluación'
                    : 'Activar la coevaluación'
                }
              />
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-black/[0.07] px-5 py-3.5 dark:border-white/10 sm:border-l sm:border-t-0 sm:px-6">
              <div>
                <p className="text-sm font-semibold text-ink">Rol evaluador</p>
                <p className="text-xs text-ink-soft">
                  {ponderaciones.usa_evaluador !== false
                    ? 'Un integrante por grupo aplica el cuestionario.'
                    : 'Desactivado: todos los integrantes son expositores.'}
                </p>
              </div>
              <Interruptor
                activo={ponderaciones.usa_evaluador !== false}
                onChange={valor => {
                  setPonderaciones(actual => ({
                    ...actual,
                    usa_evaluador: valor
                  }))
                  setErrorPonderaciones('')
                }}
                disabled={bloqueado}
                etiqueta={
                  ponderaciones.usa_evaluador !== false
                    ? 'Desactivar el rol evaluador'
                    : 'Activar el rol evaluador'
                }
              />
            </div>
          </section>

          {errorPonderaciones && (
            <Aviso variant="red" dismissible>
              {errorPonderaciones}
            </Aviso>
          )}

          {/* Un bloque por rol: reparto de la nota y sus rúbricas */}
          <div className="space-y-4">
            {rolesVisibles.map(rol => {
              const docente = Number(ponderaciones[rol.campoDocente]) || 0
              const coevaluacion =
                Number(ponderaciones[rol.campoCoevaluacion]) || 0
              return (
                <section
                  key={rol.id}
                  aria-labelledby={`rol-${rol.id}`}
                  className="rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10"
                >
                  <div className="border-b border-black/[0.07] px-5 py-4 dark:border-white/10 sm:px-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h3 id={`rol-${rol.id}`} className="text-lg">
                        Nota del {rol.titulo.toLowerCase()}
                      </h3>
                      <p className="text-xs text-ink-soft">{rol.descripcion}</p>
                    </div>
                    {usaCoevaluacion && (
                      <div className="mt-3">
                        <BarraReparto
                          docente={docente}
                          coevaluacion={coevaluacion}
                        />
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                          {[
                            {
                              campo: rol.campoDocente,
                              texto: 'docente',
                              color: 'bg-gold'
                            },
                            {
                              campo: rol.campoCoevaluacion,
                              texto: 'coevaluación',
                              color: 'bg-sice-green'
                            }
                          ].map(({ campo, texto, color }) => (
                            <label
                              key={campo}
                              className="inline-flex items-center gap-2 text-ink-mid"
                            >
                              <span
                                aria-hidden="true"
                                className={`h-2.5 w-2.5 rounded-full ${color}`}
                              />
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="5"
                                value={ponderaciones[campo]}
                                onChange={evento =>
                                  actualizarPonderacion(
                                    rol.campoDocente,
                                    rol.campoCoevaluacion,
                                    campo,
                                    evento.target.value
                                  )
                                }
                                disabled={bloqueado}
                                aria-label={`Porcentaje de ${texto} en la nota del ${rol.titulo.toLowerCase()}`}
                                className="w-16 rounded-sm border border-ink/20 bg-white px-2 py-1 text-right text-sm font-semibold tabular-nums text-ink focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/15 dark:border-white/20 dark:bg-slate-800 dark:text-slate-100"
                              />
                              % {texto}
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <ul className="divide-y divide-black/[0.07] dark:divide-white/10">
                    {filaRubrica({
                      tipoId: rol.tipoDocente,
                      peso: usaCoevaluacion ? docente : 100,
                      fuente: 'docente'
                    })}
                    {usaCoevaluacion &&
                      filaRubrica({
                        tipoId: rol.tipoCoevaluacion,
                        peso: coevaluacion,
                        fuente: 'coevaluacion'
                      })}
                  </ul>
                </section>
              )
            })}
          </div>

          {/* Hemisemestres */}
          <section className="mt-8">
            <h3 className="text-lg">Hemisemestres</h3>
            <p className="mt-1 max-w-prose text-sm text-ink-mid">
              Los que todavía no tienen calificaciones siguen tu configuración
              actual. Puedes fijar uno antes, para que no cambie aunque edites
              tus rúbricas.
            </p>
            {hemisemestres.length === 0 ? (
              <p className="mt-3 text-sm text-ink-soft">
                Todavía no tienes paralelos.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-black/[0.07] rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:divide-white/10 dark:border-white/10">
                {hemisemestres.map(hemisemestre => {
                  const configuracion = hemisemestre.configuracion
                  const aplicada = Boolean(configuracion?.aplicada_en)
                  const confirmando =
                    confirmandoAplicar === hemisemestre.hemisemestreId
                  const tipos = configuracion
                    ? TIPOS.filter(
                        tipo =>
                          (configuracion.usa_coevaluacion ||
                            !tipo.id.startsWith('COEVAL_')) &&
                          (configuracion.usa_evaluador ||
                            !tipo.id.endsWith('_EVALUADOR'))
                      )
                    : []
                  return (
                    <li
                      key={hemisemestre.hemisemestreId}
                      className="px-5 py-3.5 sm:px-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink">
                            {hemisemestre.paraleloEtiqueta.replace(' · ', ', ')}
                            : {hemisemestre.hemisemestreNombre}
                          </p>
                          <p className="text-xs text-ink-soft">
                            Periodo {hemisemestre.periodoNombre}
                            {configuracion &&
                              (configuracion.usa_coevaluacion
                                ? `. Expositor ${configuracion.peso_docente_expositor}% docente y ${configuracion.peso_coevaluacion_expositor}% coevaluación${
                                    configuracion.usa_evaluador
                                      ? `; evaluador ${configuracion.peso_docente_evaluador}% y ${configuracion.peso_coevaluacion_evaluador}%`
                                      : ''
                                  }.`
                                : '. Sin coevaluación, 100% docente.')}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          {aplicada ? (
                            <p className="inline-flex items-center gap-1 text-xs font-semibold text-sice-green dark:text-emerald-400">
                              <LockIcon
                                style={{ width: '0.85rem', height: '0.85rem' }}
                              />
                              Fijo desde el {fechaCorta(configuracion.aplicada_en)}
                            </p>
                          ) : (
                            <>
                              <p className="text-xs font-semibold text-sice-amber dark:text-amber-300">
                                Sigue tu configuración
                              </p>
                              {configuracion && !confirmando && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={Boolean(aplicandoId)}
                                  onClick={() =>
                                    setConfirmandoAplicar(
                                      hemisemestre.hemisemestreId
                                    )
                                  }
                                >
                                  Fijar ahora
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {confirmando && (
                        <div className="mt-3 rounded-sm border border-gold/40 bg-gold-soft/50 px-4 py-3 dark:bg-blue-500/10">
                          <p className="text-sm text-ink-mid">
                            Sus rúbricas, porcentajes y roles quedarán fijos y
                            no cambiarán aunque edites tu configuración. No se
                            puede deshacer.
                          </p>
                          <div className="mt-2 flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmandoAplicar(null)}
                              disabled={Boolean(aplicandoId)}
                            >
                              Cancelar
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => aplicarHemisemestre(hemisemestre)}
                              disabled={Boolean(aplicandoId)}
                            >
                              {aplicandoId === hemisemestre.hemisemestreId
                                ? 'Fijando…'
                                : `Fijar ${hemisemestre.hemisemestreNombre}`}
                            </Button>
                          </div>
                        </div>
                      )}

                      {aplicada && tipos.length > 0 && (
                        <details className="group mt-1.5">
                          <summary className="inline-flex cursor-pointer list-none rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300 [&::-webkit-details-marker]:hidden">
                            <span className="group-open:hidden">
                              Ver rúbricas usadas
                            </span>
                            <span className="hidden group-open:inline">
                              Ocultar rúbricas usadas
                            </span>
                          </summary>
                          <ul className="mt-1.5 grid gap-1 text-xs text-ink-mid sm:grid-cols-2">
                            {tipos.map(tipo => {
                              const rubricaId =
                                configuracion[COLUMNA_RUBRICA_POR_TIPO[tipo.id]]
                              const rubrica = rubricasPorId.get(rubricaId)
                              return (
                                <li key={tipo.id}>
                                  {NOMBRE_TIPO[tipo.id]}:{' '}
                                  <span className="font-semibold text-ink">
                                    {!rubricaId
                                      ? 'sin rúbrica'
                                      : !rubrica
                                        ? 'rúbrica de otro profesor'
                                        : rubrica.profesor_id
                                          ? `tu versión ${rubrica.version}`
                                          : 'plantilla compartida'}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        </details>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Cambios de configuración sin guardar */}
      {hayCambiosConfiguracion && (
        <div
          role="status"
          className="sticky bottom-3 z-30 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-DEFAULT bg-sidebar px-5 py-3 text-white shadow-md dark:bg-[#1e3a5f]"
        >
          <p className="flex items-center gap-2.5 text-sm font-semibold">
            <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
            {errorValidacionPonderaciones || 'Cambios en la nota sin guardar'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="custom"
              className="border border-white/20 text-white/85 hover:bg-white/10 hover:text-white"
              onClick={() => {
                setPonderaciones(configuracionGuardada)
                setErrorPonderaciones('')
              }}
              disabled={guardandoPonderaciones}
            >
              Descartar
            </Button>
            <Button
              size="sm"
              onClick={guardarPonderaciones}
              disabled={
                guardandoPonderaciones || Boolean(errorValidacionPonderaciones)
              }
            >
              {guardandoPonderaciones ? (
                <>
                  <Spinner className="w-4 h-4" /> Guardando…
                </>
              ) : (
                'Guardar cambios'
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
