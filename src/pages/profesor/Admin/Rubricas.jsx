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
  Badge,
  Button,
  Campo,
  Input,
  Panel,
  Spinner,
  Textarea
} from '../../../components/ui/index.jsx'
import { notificar } from '../../../lib/notifications.js'
import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import EditIcon from '@mui/icons-material/Edit'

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

const COLUMNA_RUBRICA_POR_TIPO = {
  CALIF_EXPOSITOR: 'rubrica_calif_expositor_id',
  CALIF_EVALUADOR: 'rubrica_calif_evaluador_id',
  COEVAL_EXPOSITOR: 'rubrica_coeval_expositor_id',
  COEVAL_EVALUADOR: 'rubrica_coeval_evaluador_id'
}

const PONDERACIONES_INICIALES = {
  usa_coevaluacion: true,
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

function EditorRubrica({ rubrica, esPropia, onCancelar, onGuardada }) {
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
        notificar.exito('Se corrigieron los textos de la rúbrica.')
      } else {
        await guardarRubrica({
          tipo: borrador.tipo,
          nombre: borrador.nombre,
          notaEspecial: borrador.nota_especial,
          categorias: borrador.rubrica_categorias
        })
        notificar.exito(
          'Se creó una nueva versión. Se usará en los hemisemestres que aún no tienen la configuración aplicada.'
        )
      }
      await onGuardada()
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  function limpiarBorrador() {
    if (
      !window.confirm(
        '¿Limpiar el nombre, la nota especial y todos los criterios del borrador? Las versiones guardadas y sus notas no se modificarán.'
      )
    ) {
      return
    }

    setBorrador(actual => ({
      ...actual,
      nombre: '',
      nota_especial: '',
      rubrica_categorias: []
    }))
    setError('')
  }

  return (
    <Panel>
      <form onSubmit={guardar} className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl">{rubrica.nombre}</h2>
            <p className="text-sm text-ink-soft mt-1">
              {esPropia
                ? 'Corregir solo textos (nombres, etiquetas u observaciones) actualiza esta misma versión. Cambiar puntos, criterios u opciones crea una versión nueva, que solo usarán los hemisemestres que aún no tienen la configuración aplicada.'
                : 'Se creará tu propia versión a partir de la plantilla. Solo la usarán los hemisemestres que aún no tienen la configuración aplicada.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="text-sice-red dark:border-red-300/30 dark:text-red-300 dark:hover:border-red-300/50 dark:hover:bg-red-400/10"
              onClick={limpiarBorrador}
            >
              Limpiar borrador
            </Button>
            <Badge variant={correccionTextos ? 'ok' : 'info'}>
              {correccionTextos ? 'Corrección de textos' : 'Nueva versión'}
            </Badge>
          </div>
        </div>

        {error && <Aviso variant="red">{error}</Aviso>}

        <div className="grid gap-4 md:grid-cols-2">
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
            label="Puntaje máximo"
            hint="La nota se calcula como porcentaje de este máximo."
          >
            <div className="rounded-sm border border-ink/15 bg-surface px-3 py-2.5 text-sm font-bold dark:border-white/10">
              {Number.isFinite(maximo) ? maximo : 0} pts
            </div>
          </Campo>
        </div>

        <Campo label="Nota especial (opcional)">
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

        <div className="space-y-4">
          {borrador.rubrica_categorias.map((categoria, indiceCategoria) => (
            <section
              key={categoria.id}
              className="rounded-sm border border-ink/15 p-4 md:p-5 dark:border-white/10"
            >
              <div className="flex items-start gap-2">
                <Campo
                  label={`Categoría ${indiceCategoria + 1}`}
                  className="flex-1"
                >
                  <Input
                    value={categoria.nombre}
                    onChange={e =>
                      actualizarCategoria(indiceCategoria, {
                        nombre: e.target.value
                      })
                    }
                    maxLength={120}
                    required
                  />
                </Campo>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-5 text-sice-red dark:text-red-300 dark:hover:bg-white/10 dark:hover:text-red-200"
                  aria-label={`Eliminar ${categoria.nombre}`}
                  onClick={() =>
                    setBorrador(actual => ({
                      ...actual,
                      rubrica_categorias: actual.rubrica_categorias.filter(
                        (_, i) => i !== indiceCategoria
                      )
                    }))
                  }
                >
                  <DeleteIcon className="w-4 h-4" />
                </Button>
              </div>

              <div className="mt-4 space-y-4">
                {categoria.rubrica_criterios.map((criterio, indiceCriterio) => (
                  <div
                    key={criterio.id}
                    className="rounded-sm border border-black/10 bg-surface/60 p-3 md:p-4 dark:border-white/10 dark:bg-slate-700/40"
                  >
                    <div className="flex items-start gap-2">
                      <div className="grid flex-1 gap-3 md:grid-cols-2">
                        <Campo label="Criterio">
                          <Input
                            value={criterio.nombre}
                            onChange={e =>
                              actualizarCriterio(
                                indiceCategoria,
                                indiceCriterio,
                                { nombre: e.target.value }
                              )
                            }
                            maxLength={180}
                            required
                          />
                        </Campo>
                        <Campo label="Observación (opcional)">
                          <Input
                            value={criterio.observacion}
                            onChange={e =>
                              actualizarCriterio(
                                indiceCategoria,
                                indiceCriterio,
                                { observacion: e.target.value }
                              )
                            }
                            maxLength={500}
                          />
                        </Campo>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-5 text-sice-red dark:text-red-300 dark:hover:bg-white/10 dark:hover:text-red-200"
                        aria-label={`Eliminar ${criterio.nombre}`}
                        onClick={() =>
                          actualizarCategoria(indiceCategoria, {
                            rubrica_criterios:
                              categoria.rubrica_criterios.filter(
                                (_, i) => i !== indiceCriterio
                              )
                          })
                        }
                      >
                        <DeleteIcon className="w-4 h-4" />
                      </Button>
                    </div>

                    <div className="mt-3 space-y-2">
                      {criterio.rubrica_opciones.map((opcion, indiceOpcion) => (
                        <div
                          key={opcion.id}
                          className="grid grid-cols-[1fr_6rem_auto] items-end gap-2"
                        >
                          <Campo
                            label={indiceOpcion === 0 ? 'Opción' : undefined}
                          >
                            <Input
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
                            />
                          </Campo>
                          <Campo
                            label={indiceOpcion === 0 ? 'Puntos' : undefined}
                          >
                            <Input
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
                            />
                          </Campo>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="mb-0.5 text-sice-red dark:text-red-300 dark:hover:bg-white/10 dark:hover:text-red-200"
                            aria-label={`Eliminar opción ${opcion.etiqueta}`}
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
                          >
                            <DeleteIcon className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3 dark:hover:border-blue-300/50 dark:hover:bg-blue-400/10"
                      onClick={() =>
                        agregarOpcion(indiceCategoria, indiceCriterio)
                      }
                    >
                      <AddIcon className="w-4 h-4" /> Añadir opción
                    </Button>
                  </div>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 dark:hover:border-blue-300/50 dark:hover:bg-blue-400/10"
                onClick={() => agregarCriterio(indiceCategoria)}
              >
                <AddIcon className="w-4 h-4" /> Añadir criterio
              </Button>
            </section>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="dark:hover:border-blue-300/50 dark:hover:bg-blue-400/10"
            onClick={() =>
              setBorrador(actual => ({
                ...actual,
                rubrica_categorias: [
                  ...actual.rubrica_categorias,
                  crearCategoria()
                ]
              }))
            }
          >
            <AddIcon className="w-4 h-4" /> Añadir categoría
          </Button>
          <div className="ml-auto flex gap-2">
            <Button
              type="button"
              variant="ghost"
              className="dark:hover:bg-white/10 dark:hover:text-white"
              onClick={onCancelar}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando ? (
                <>
                  <Spinner className="w-4 h-4" /> Guardando…
                </>
              ) : (
                correccionTextos ? 'Guardar corrección' : 'Guardar nueva versión'
              )}
            </Button>
          </div>
        </div>
      </form>
    </Panel>
  )
}

function VistaRubrica({ rubrica }) {
  return (
    <div className="mt-3 space-y-3 rounded-sm border border-black/10 bg-surface/60 p-3 dark:border-white/10 dark:bg-slate-700/40">
      {rubrica.rubrica_categorias.map(categoria => (
        <section key={categoria.id}>
          <h4 className="text-sm font-bold">{categoria.nombre}</h4>
          <div className="mt-2 space-y-2">
            {categoria.rubrica_criterios.map(criterio => (
              <div
                key={criterio.id}
                className="rounded-sm border border-black/10 bg-white p-3 dark:border-white/10 dark:bg-slate-800"
              >
                <p className="text-sm font-semibold">{criterio.nombre}</p>
                {criterio.observacion && (
                  <p className="mt-1 text-xs text-ink-soft">
                    {criterio.observacion}
                  </p>
                )}
                <ul className="mt-2 space-y-1">
                  {criterio.rubrica_opciones.map(opcion => (
                    <li
                      key={opcion.id}
                      className="flex justify-between gap-3 text-xs"
                    >
                      <span>{opcion.etiqueta}</span>
                      <span className="font-semibold whitespace-nowrap">
                        {opcion.puntos} pts
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function fechaVersion(creadoEn) {
  if (!creadoEn) return 'Fecha no disponible'
  return new Intl.DateTimeFormat('es', {
    dateStyle: 'medium'
  }).format(new Date(creadoEn))
}

export default function Rubricas() {
  const { perfil } = useAuth()
  const [rubricas, setRubricas] = useState([])
  const [ponderaciones, setPonderaciones] = useState(PONDERACIONES_INICIALES)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [errorPonderaciones, setErrorPonderaciones] = useState('')
  const [guardandoPonderaciones, setGuardandoPonderaciones] = useState(false)
  const [rubricaEditor, setRubricaEditor] = useState(null)
  const [historialesAbiertos, setHistorialesAbiertos] = useState({})
  const [versionAbierta, setVersionAbierta] = useState(null)
  const [confirmacionDeshabilitar, setConfirmacionDeshabilitar] = useState(null)
  const [accionandoId, setAccionandoId] = useState(null)
  const [hemisemestres, setHemisemestres] = useState([])
  const [aplicandoId, setAplicandoId] = useState(null)
  const [usaEvaluadorGuardado, setUsaEvaluadorGuardado] = useState(true)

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
      setUsaEvaluadorGuardado(config.usa_evaluador !== false)
      setHemisemestres(estados)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  async function guardarPonderaciones(evento) {
    evento.preventDefault()
    setErrorPonderaciones('')
    const mensaje = validarPonderaciones(ponderaciones)
    if (mensaje) {
      setErrorPonderaciones(mensaje)
      return
    }
    if (
      usaEvaluadorGuardado &&
      !ponderaciones.usa_evaluador &&
      !window.confirm(
        'Sin el rol evaluador, los estudiantes que hoy son evaluadores en hemisemestres sin evaluaciones pasarán a ser expositores. Los hemisemestres ya aplicados no cambian. ¿Continuar?'
      )
    )
      return

    setGuardandoPonderaciones(true)
    try {
      const { configuracion, hemisemestresActualizados } =
        await guardarConfiguracionNotasProfesor(perfil.id, ponderaciones)
      setPonderaciones(configuracion)
      setUsaEvaluadorGuardado(configuracion.usa_evaluador !== false)
      notificar.exito(
        hemisemestresActualizados > 0
          ? `Configuración guardada. Se aplicó a ${hemisemestresActualizados} hemisemestre(s) sin evaluaciones.`
          : 'Configuración guardada. Se usará en los próximos hemisemestres; los que ya tienen la configuración aplicada no cambian.'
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
    if (
      !window.confirm(
        `¿Aplicar la configuración a ${hemisemestre.hemisemestreNombre} de ${hemisemestre.paraleloEtiqueta}? Sus rúbricas, ponderaciones, coevaluación y uso del rol evaluador quedarán fijos y ya no cambiarán aunque edites tus rúbricas.`
      )
    )
      return
    setAplicandoId(hemisemestre.hemisemestreId)
    setError('')
    try {
      await aplicarConfiguracionHemisemestre(hemisemestre.hemisemestreId)
      notificar.exito('Configuración aplicada. Ya no cambiará.')
      setHemisemestres(await obtenerHemisemestresConfiguracion(perfil.id))
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setAplicandoId(null)
    }
  }

  const errorValidacionPonderaciones = validarPonderaciones(ponderaciones)
  const rubricasPorId = new Map(rubricas.map(rubrica => [rubrica.id, rubrica]))

  async function cambiarEstado(rubrica, activar) {
    setAccionandoId(rubrica.id)
    setError('')
    try {
      if (activar) {
        await activarRubrica(rubrica.id)
        notificar.exito(`Se reactivó la versión ${rubrica.version}.`)
      } else {
        await deshabilitarRubrica(rubrica.id)
        notificar.exito(
          'Rúbrica deshabilitada. Las evaluaciones nuevas usarán la plantilla compartida.'
        )
      }
      setConfirmacionDeshabilitar(null)
      setVersionAbierta(null)
      await cargar()
      notificar.info(
        'El cambio solo afecta a los hemisemestres que aún no tienen la configuración aplicada.'
      )
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setAccionandoId(null)
    }
  }

  // Solo se muestran las rúbricas que la configuración usa.
  const tarjetas = TIPOS.filter(
    tipo =>
      (ponderaciones.usa_coevaluacion || !tipo.id.startsWith('COEVAL_')) &&
      (ponderaciones.usa_evaluador !== false || !tipo.id.endsWith('_EVALUADOR'))
  ).map(tipo => {
    const propias = rubricas
      .filter(
        rubrica =>
          rubrica.tipo === tipo.id && rubrica.profesor_id === perfil?.id
      )
      .sort((a, b) => b.version - a.version)
    const globales = rubricas.filter(
      rubrica => rubrica.tipo === tipo.id && rubrica.profesor_id === null
    )
    const propia = propias.find(rubrica => rubrica.activa)
    const efectiva = propia ?? globales.find(rubrica => rubrica.activa)
    return { ...tipo, efectiva, propia, versiones: propias }
  })

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-semibold text-sice-green dark:text-emerald-300 mb-1.5">
          Gestión docente
        </p>
        <h1>Rúbricas</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Edita tus rúbricas y crea nuevas versiones. Las versiones anteriores
          y las notas asociadas se conservan y pueden consultarse o reactivarse.
        </p>
      </div>

      {error && <Aviso variant="red">{error}</Aviso>}

      <Panel className="mb-5">
        <form onSubmit={guardarPonderaciones} className="space-y-4">
          <div>
            <h2 className="text-lg">Coevaluación y ponderación de la nota</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Esta configuración, junto con tus rúbricas activas, se usa en los
              hemisemestres que aún no tienen la configuración aplicada. Un
              hemisemestre queda fijo cuando lo aplicas o con su primera
              evaluación.
            </p>
          </div>
          {errorPonderaciones && (
            <Aviso variant="red">{errorPonderaciones}</Aviso>
          )}
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-1 accent-sice-green w-4 h-4"
              checked={Boolean(ponderaciones.usa_coevaluacion)}
              onChange={evento => cambiarUsoCoevaluacion(evento.target.checked)}
              disabled={cargando || guardandoPonderaciones}
            />
            <span>
              <span className="font-semibold">Usar coevaluación</span>
              <span className="block text-ink-soft">
                Si la desactivas, los estudiantes no coevalúan y la nota
                depende solo de la calificación docente (100%).
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-1 accent-sice-green w-4 h-4"
              checked={ponderaciones.usa_evaluador !== false}
              onChange={evento => {
                setPonderaciones(actual => ({
                  ...actual,
                  usa_evaluador: evento.target.checked
                }))
                setErrorPonderaciones('')
              }}
              disabled={cargando || guardandoPonderaciones}
            />
            <span>
              <span className="font-semibold">Usar rol evaluador</span>
              <span className="block text-ink-soft">
                Si lo desactivas, todos los integrantes de los grupos son
                expositores y no se usan las rúbricas de evaluador.
              </span>
            </span>
          </label>
          {ponderaciones.usa_coevaluacion && (
            <div className="grid gap-4 md:grid-cols-2">
              {[
                {
                  titulo: 'Expositor',
                  campoDocente: 'peso_docente_expositor',
                  campoCoevaluacion: 'peso_coevaluacion_expositor'
                },
                {
                  titulo: 'Evaluador',
                  campoDocente: 'peso_docente_evaluador',
                  campoCoevaluacion: 'peso_coevaluacion_evaluador'
                }
              ]
                .filter(
                  rol =>
                    rol.titulo !== 'Evaluador' ||
                    ponderaciones.usa_evaluador !== false
                )
                .map(rol => (
                <section
                  key={rol.titulo}
                  className="rounded-sm border border-black/10 p-4 dark:border-white/10"
                >
                  <h3 className="mb-3 text-sm font-bold">{rol.titulo}</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      {
                        campo: rol.campoDocente,
                        label: 'Calificación docente (%)'
                      },
                      {
                        campo: rol.campoCoevaluacion,
                        label: 'Coevaluación (%)'
                      }
                    ].map(({ campo, label }) => (
                      <Campo key={campo} label={label}>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="1"
                          value={ponderaciones[campo]}
                          onChange={evento =>
                            actualizarPonderacion(
                              rol.campoDocente,
                              rol.campoCoevaluacion,
                              campo,
                              evento.target.value
                            )
                          }
                          disabled={cargando || guardandoPonderaciones}
                          required
                        />
                      </Campo>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={
                cargando ||
                guardandoPonderaciones ||
                Boolean(errorValidacionPonderaciones)
              }
            >
              {guardandoPonderaciones ? 'Guardando…' : 'Guardar configuración'}
            </Button>
          </div>
        </form>
      </Panel>

      <Panel className="mb-5">
        <h2 className="text-lg">Hemisemestres</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Mientras un hemisemestre no esté aplicado, toma tu configuración y
          tus rúbricas activas. Al aplicarlo (o con su primera evaluación),
          queda fijo: así todos los estudiantes se evalúan con las mismas
          rúbricas y ponderaciones.
        </p>
        {hemisemestres.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">
            Todavía no tienes paralelos.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {hemisemestres.map(hemisemestre => {
              const configuracion = hemisemestre.configuracion
              const aplicada = Boolean(configuracion?.aplicada_en)
              return (
                <div
                  key={hemisemestre.hemisemestreId}
                  className="rounded-sm border border-black/10 p-3 dark:border-white/10"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        {hemisemestre.paraleloEtiqueta} ·{' '}
                        {hemisemestre.hemisemestreNombre}
                      </p>
                      <p className="text-xs text-ink-soft">
                        {hemisemestre.periodoNombre}
                        {configuracion &&
                          (configuracion.usa_coevaluacion
                            ? ` · Expositor ${configuracion.peso_docente_expositor}/${configuracion.peso_coevaluacion_expositor}%${
                                configuracion.usa_evaluador
                                  ? ` · Evaluador ${configuracion.peso_docente_evaluador}/${configuracion.peso_coevaluacion_evaluador}%`
                                  : ''
                              } (docente/coevaluación)`
                            : ' · Sin coevaluación (docente 100%)')}
                        {configuracion &&
                          !configuracion.usa_evaluador &&
                          ' · Sin rol evaluador'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={aplicada ? 'ok' : 'pending'}>
                        {aplicada
                          ? `Aplicada · ${fechaVersion(configuracion.aplicada_en)}`
                          : 'Editable'}
                      </Badge>
                      {!aplicada && configuracion && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={Boolean(aplicandoId)}
                          onClick={() => aplicarHemisemestre(hemisemestre)}
                        >
                          {aplicandoId === hemisemestre.hemisemestreId
                            ? 'Aplicando…'
                            : 'Aplicar'}
                        </Button>
                      )}
                    </div>
                  </div>
                  {configuracion && (
                    <ul className="mt-2 grid gap-1 text-xs text-ink-soft sm:grid-cols-2">
                      {TIPOS.filter(
                        tipo =>
                          (configuracion.usa_coevaluacion ||
                            !tipo.id.startsWith('COEVAL_')) &&
                          (configuracion.usa_evaluador ||
                            !tipo.id.endsWith('_EVALUADOR'))
                      ).map(tipo => {
                        const rubricaId =
                          configuracion[COLUMNA_RUBRICA_POR_TIPO[tipo.id]]
                        const rubrica = rubricasPorId.get(rubricaId)
                        return (
                          <li key={tipo.id}>
                            {NOMBRE_TIPO[tipo.id]}:{' '}
                            <span className="font-semibold">
                              {!rubricaId
                                ? 'sin rúbrica'
                                : !rubrica
                                  ? 'rúbrica de otro profesor'
                                  : rubrica.profesor_id
                                    ? `versión ${rubrica.version}`
                                    : 'plantilla compartida'}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      {rubricaEditor && (
        <EditorRubrica
          key={`${rubricaEditor.tipo}-${rubricaEditor.id}`}
          rubrica={rubricaEditor}
          esPropia={rubricaEditor.profesor_id === perfil?.id}
          onCancelar={() => setRubricaEditor(null)}
          onGuardada={async () => {
            setRubricaEditor(null)
            await cargar()
          }}
        />
      )}

      {cargando ? (
        <div className="flex items-center justify-center gap-2 h-64 text-sm text-ink-soft">
          <Spinner /> Cargando rúbricas…
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {tarjetas.map(tarjeta => (
            <Panel key={tarjeta.id} className="mb-0 flex h-full flex-col">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg">{tarjeta.nombre}</h2>
                  <p className="mt-1 text-sm text-ink-soft">
                    {tarjeta.descripcion}
                  </p>
                </div>
                <Badge
                  variant={
                    tarjeta.propia
                      ? 'ok'
                      : tarjeta.versiones.length > 0
                        ? 'pending'
                        : 'info'
                  }
                >
                  {tarjeta.propia
                    ? `Versión ${tarjeta.propia.version} activa`
                    : tarjeta.versiones.length > 0
                      ? 'Deshabilitada · usa plantilla'
                      : 'Plantilla compartida'}
                </Badge>
              </div>

              <div className="my-2">
                <p className="text-sm font-semibold">
                  {tarjeta.efectiva?.nombre ?? 'No hay una rúbrica activa'}
                </p>
                {tarjeta.efectiva && (
                  <p className="mt-1 text-xs text-ink-soft">
                    {tarjeta.efectiva.rubrica_categorias.length} categorías ·{' '}
                    {puntajeMaximo(tarjeta.efectiva)} pts máximo
                    {tarjeta.versiones.length > 1 &&
                      ` · ${tarjeta.versiones.length} versiones propias`}
                  </p>
                )}
              </div>

              <Button
                className={`w-full ${
                  tarjeta.propia
                    ? 'dark:hover:border-blue-300/50 dark:hover:bg-blue-400/10'
                    : ''
                }`}
                variant={tarjeta.propia ? 'outline' : 'primary'}
                onClick={() => setRubricaEditor(tarjeta.efectiva)}
                disabled={!tarjeta.efectiva || Boolean(rubricaEditor)}
              >
                {tarjeta.propia ? (
                  <>
                    <EditIcon className="w-4 h-4" /> Editar mi rúbrica
                  </>
                ) : (
                  <>
                    <EditIcon className="w-4 h-4" />{' '}
                    {tarjeta.versiones.length > 0
                      ? 'Crear nueva versión desde la plantilla'
                      : 'Personalizar plantilla'}
                  </>
                )}
              </Button>

              {tarjeta.propia && (
                <Button
                  variant="ghost"
                  className="mt-2 text-sice-red dark:text-red-300 dark:hover:bg-white/10 dark:hover:text-red-200"
                  disabled={Boolean(accionandoId)}
                  onClick={() =>
                    setConfirmacionDeshabilitar(tarjeta.propia.id)
                  }
                >
                  Deshabilitar rúbrica activa
                </Button>
              )}

              {confirmacionDeshabilitar === tarjeta.propia?.id && (
                <div className="mt-2 rounded-sm border border-amber-700/20 bg-sice-amber-soft p-3 text-sm text-sice-amber dark:border-amber-300/20 dark:bg-amber-950/40 dark:text-amber-200">
                  <p>
                    Las evaluaciones nuevas usarán la plantilla compartida. La
                    versión y sus notas no se eliminarán.
                  </p>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="dark:hover:bg-white/10 dark:hover:text-white"
                      onClick={() => setConfirmacionDeshabilitar(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={accionandoId === tarjeta.propia.id}
                      onClick={() => cambiarEstado(tarjeta.propia, false)}
                    >
                      {accionandoId === tarjeta.propia.id
                        ? 'Deshabilitando…'
                        : 'Confirmar'}
                    </Button>
                  </div>
                </div>
              )}

              {tarjeta.versiones.length > 0 && (
                <div className="mt-3 border-t border-black/10 pt-3 dark:border-white/10">
                  <button
                    type="button"
                    className="text-sm font-semibold text-gold hover:underline dark:text-gold-dim"
                    aria-expanded={Boolean(historialesAbiertos[tarjeta.id])}
                    onClick={() =>
                      setHistorialesAbiertos(actual => ({
                        ...actual,
                        [tarjeta.id]: !actual[tarjeta.id]
                      }))
                    }
                  >
                    {historialesAbiertos[tarjeta.id]
                      ? 'Ocultar historial'
                      : `Ver historial (${tarjeta.versiones.length})`}
                  </button>

                  {historialesAbiertos[tarjeta.id] && (
                    <div className="mt-3 space-y-3">
                      {tarjeta.versiones.map(version => (
                        <div
                          key={version.id}
                          className="rounded-sm border border-black/10 p-3 dark:border-white/10"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold">
                                Versión {version.version}
                              </p>
                              <p className="text-xs text-ink-soft">
                                {fechaVersion(version.creado_en)} ·{' '}
                                {version.nombre}
                              </p>
                            </div>
                            <Badge variant={version.activa ? 'ok' : 'pending'}>
                              {version.activa ? 'Activa' : 'Inactiva'}
                            </Badge>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="dark:hover:border-blue-300/50 dark:hover:bg-blue-400/10"
                              onClick={() =>
                                setVersionAbierta(actual =>
                                  actual === version.id ? null : version.id
                                )
                              }
                              aria-expanded={versionAbierta === version.id}
                            >
                              {versionAbierta === version.id
                                ? 'Ocultar rúbrica'
                                : 'Consultar rúbrica'}
                            </Button>
                            {!version.activa && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={Boolean(accionandoId)}
                                className="dark:hover:border-blue-300/50 dark:hover:bg-blue-400/10"
                                onClick={() => cambiarEstado(version, true)}
                              >
                                {accionandoId === version.id
                                  ? 'Reactivando…'
                                  : 'Reactivar versión'}
                              </Button>
                            )}
                          </div>
                          {versionAbierta === version.id && (
                            <VistaRubrica rubrica={version} />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Panel>
          ))}
        </div>
      )}
    </div>
  )
}
