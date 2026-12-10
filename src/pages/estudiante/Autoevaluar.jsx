import { useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  guardarAutoevaluaciones,
  obtenerAutoevaluaciones,
  obtenerEstadoAutoevaluacion
} from '../../lib/data.js'
import {
  leerRespuestas,
  obtenerEvaluacionHemisemestre,
  evaluacionDeRol
} from '../../lib/rubricas.js'
import { notificar } from '../../lib/notifications.js'
import RubricaForm, {
  contarRespondidos,
  irAlPrimerPendiente
} from '../../components/evaluacion/RubricaForm.jsx'
import BarraRubrica from '../../components/evaluacion/BarraRubrica.jsx'
import {
  Aviso,
  Button,
  Spinner,
  LoadingSkeleton
} from '../../components/ui/index.jsx'
import SaveIcon from '@mui/icons-material/Save'
import EditIcon from '@mui/icons-material/Edit'
import { useRealtimeRefresh } from '../../lib/realtime.js'

export default function Autoevaluar() {
  const { perfil } = useAuth()
  const { contexto, hemisemestreActivo } = useOutletContext()
  const [rubricas, setRubricas] = useState([])
  const [selecciones, setSelecciones] = useState({})
  const [seleccionesGuardadas, setSeleccionesGuardadas] = useState({})
  const [habilitada, setHabilitada] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [exito, setExito] = useState(false)
  const [editando, setEditando] = useState(false)
  const [resaltarPendientes, setResaltarPendientes] = useState(false)
  const cargarVersionRef = useRef(0)
  // Contadores para que las recargas silenciosas no pisen lo que el
  // estudiante marcó sin guardar ni lo que acaba de guardar.
  const edicionRef = useRef(0)
  const edicionGuardadaRef = useRef(0)
  const guardadosRef = useRef(0)
  const hemisemestreIdRef = useRef(null)
  hemisemestreIdRef.current = hemisemestreActivo?.id


  function getEvaluaciones() {
    return rubricas.map(rubrica => {
      const resultado = leerRespuestas(
        rubrica,
        selecciones[rubrica.id] ?? new Map()
      )
      return { rubricaId: rubrica.id, ...resultado }
    })
  }

  const evaluaciones = getEvaluaciones()

  const realtimeSubscriptions = useMemo(
    () => [
      {
        event: '*',
        schema: 'public',
        table: 'configuracion_autoevaluacion',
        filter: `paralelo_id=eq.${contexto?.paraleloId}`
      },
      {
        event: '*',
        schema: 'public',
        table: 'autoevaluaciones',
        filter: `estudiante_id=eq.${perfil?.id}`
      }
    ],
    [contexto?.paraleloId, perfil?.id]
  )

  useEffect(() => {
    if (!contexto?.paraleloId || !hemisemestreActivo?.id || !perfil?.id) {
      setCargando(false)
      return
    }
    cargar()
  }, [
    contexto?.paraleloId,
    hemisemestreActivo?.id,
    perfil?.id,
    contexto?.rolGrupo
  ])

  useRealtimeRefresh({
    subscriptions: realtimeSubscriptions,
    enabled: Boolean(
      perfil?.id && contexto?.paraleloId && hemisemestreActivo?.id
    ),
    onChange: ({ silent } = {}) => cargar(silent)
  })

  async function cargar(silenciosa = false) {
    const version = ++cargarVersionRef.current
    const guardadosAlIniciar = guardadosRef.current
    if (!silenciosa) {
      setCargando(true)
      setError('')
      setEditando(false)
      edicionGuardadaRef.current = edicionRef.current
    }
    try {
      const configuracion = await obtenerEvaluacionHemisemestre(
        hemisemestreActivo.id
      )
      const { rubricaDocente, rubricaCoevaluacion } = evaluacionDeRol(
        configuracion,
        contexto.rolGrupo
      )
      const rs = [rubricaDocente, rubricaCoevaluacion].filter(Boolean)
      const [estado, respuestas] = await Promise.all([
        obtenerEstadoAutoevaluacion(contexto.paraleloId, hemisemestreActivo.id),
        obtenerAutoevaluaciones(
          perfil.id,
          hemisemestreActivo.id,
          rs.map(r => r.id)
        )
      ])
      if (version !== cargarVersionRef.current) return
      setRubricas(rs)
      setHabilitada(estado)
      // Se guardó mientras se consultaba: estas respuestas ya son viejas.
      if (silenciosa && guardadosAlIniciar !== guardadosRef.current) return

      const guardadas = Object.fromEntries(
        respuestas.map(r => [
          r.rubrica_id,
          new Map(Object.entries(r.respuestas ?? {}))
        ])
      )
      setSeleccionesGuardadas(guardadas)
      if (silenciosa && edicionRef.current !== edicionGuardadaRef.current)
        return

      setSelecciones(guardadas)
      setExito(respuestas.length === rs.length)
    } catch (e) {
      if (version === cargarVersionRef.current) {
        setError(e.message)
        notificar.error(e)
      }
    } finally {
      if (version === cargarVersionRef.current) setCargando(false)
    }
  }

  async function handleEnviar() {
    if (evaluaciones.some(e => !e.completo)) {
      setResaltarPendientes(true)
      notificar.aviso('Falta elegir un nivel en los criterios marcados.')
      irAlPrimerPendiente()
      return
    }
    const hemisemestreId = hemisemestreActivo.id
    const edicionEnviada = edicionRef.current
    setGuardando(true)
    setError('')
    setExito(false)
    try {
      await guardarAutoevaluaciones(perfil.id, hemisemestreId, evaluaciones)
      notificar.exito('Tu autoevaluación fue guardada correctamente.')
      // Cambió de hemisemestre mientras se guardaba: ya no es esta pantalla.
      if (hemisemestreIdRef.current !== hemisemestreId) return
      guardadosRef.current++
      edicionGuardadaRef.current = edicionEnviada
      // Si siguió marcando mientras se guardaba, continúa en edición.
      if (edicionRef.current === edicionEnviada) {
        setExito(true)
        setEditando(false)
        setResaltarPendientes(false)
      }
      setSeleccionesGuardadas(
        Object.fromEntries(
          evaluaciones.map(e => [
            e.rubricaId,
            new Map(selecciones[e.rubricaId] ?? [])
          ])
        )
      )
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  const conteo = rubricas.reduce(
    (acc, rubrica) => {
      const c = contarRespondidos(rubrica, selecciones[rubrica.id])
      return {
        respondidos: acc.respondidos + c.respondidos,
        total: acc.total + c.total
      }
    },
    { respondidos: 0, total: 0 }
  )

  function cancelarEdicion() {
    setSelecciones(seleccionesGuardadas)
    edicionGuardadaRef.current = edicionRef.current
    setEditando(false)
    setExito(true)
    setError('')
    setResaltarPendientes(false)
  }

  if (cargando)
    return <LoadingSkeleton variant="autoevaluar" rol={contexto?.rolGrupo} />
  if (!contexto)
    return <Aviso>No tienes un paralelo activo para autoevaluarte.</Aviso>

  const soloLectura = !habilitada || (exito && !editando)

  return (
    <div>
      <div className="mb-7">
        <h1>Mi autoevaluación</h1>
        {hemisemestreActivo?.nombre && (
          <p className="text-sm text-ink-soft mt-1">
            {hemisemestreActivo.nombre}
          </p>
        )}
        <p className="text-sm text-ink-mid leading-relaxed mt-3 max-w-[64ch]">
          Califícate con las mismas rúbricas que usan el docente y tus
          compañeros. Tu autoevaluación sirve como evidencia de aprendizaje y
          no cambia tu nota.
        </p>
      </div>

      {!habilitada && (
        <Aviso variant="amber">
          El docente todavía no habilita la autoevaluación. Podrás completarla
          cuando lo haga.
        </Aviso>
      )}
      {error && <Aviso variant="red">{error}</Aviso>}

      {exito && !editando && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-l-[3px] border-nota-pares dark:border-teal-400 pl-4 py-1">
          <p className="text-sm text-ink">
            Guardaste tu autoevaluación.
            {habilitada && (
              <span className="text-ink-soft">
                {' '}
                Puedes editarla mientras siga habilitada.
              </span>
            )}
          </p>
          {habilitada && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditando(true)}
            >
              <EditIcon className="w-4 h-4" /> Editar
            </Button>
          )}
        </div>
      )}

      {rubricas.map(rubrica => (
        <section
          key={rubrica.id}
          aria-labelledby={`rubrica-${rubrica.id}`}
          className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-5 py-6 md:px-7 mb-5"
        >
          <header className="mb-6">
            <h2 id={`rubrica-${rubrica.id}`} className="text-lg">
              {rubrica.tipo?.startsWith('COEVAL')
                ? 'Lo que califican tus compañeros'
                : 'Lo que califica el docente'}
            </h2>
            <p className="text-xs text-ink-soft mt-0.5">{rubrica.nombre}</p>
          </header>
          <RubricaForm
            rubrica={rubrica}
            seleccionadas={selecciones[rubrica.id] ?? new Map()}
            soloLectura={soloLectura}
            resaltarPendientes={resaltarPendientes}
            prefijo={`${rubrica.id}_`}
            onCambio={(criterioId, opcionId) => {
              const actual = new Map(selecciones[rubrica.id] ?? [])
              actual.set(criterioId, opcionId)
              edicionRef.current++
              setSelecciones(prev => ({ ...prev, [rubrica.id]: actual }))
              setExito(false)
              setEditando(true)
            }}
          />
        </section>
      ))}

      {habilitada && (!exito || editando) && (
        <BarraRubrica respondidos={conteo.respondidos} total={conteo.total}>
          {editando && seleccionesGuardadasCompletas(seleccionesGuardadas, rubricas) && (
            <Button
              variant="ghost"
              className="text-white/80 hover:text-white hover:bg-white/10"
              onClick={cancelarEdicion}
              disabled={guardando}
            >
              Cancelar
            </Button>
          )}
          <Button onClick={handleEnviar} disabled={guardando}>
            {guardando ? (
              <>
                <Spinner className="w-4 h-4" /> Guardando…
              </>
            ) : (
              <>
                <SaveIcon className="w-4 h-4" /> Guardar autoevaluación
              </>
            )}
          </Button>
        </BarraRubrica>
      )}
    </div>
  )
}

// Hay una autoevaluación guardada completa a la que se puede volver.
function seleccionesGuardadasCompletas(guardadas, rubricas) {
  return (
    rubricas.length > 0 &&
    rubricas.every(rubrica => (guardadas[rubrica.id]?.size ?? 0) > 0)
  )
}
