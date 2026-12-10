import { useEffect, useState } from 'react'
import { useParams, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  obtenerEvaluacionHemisemestre,
  evaluacionDeRol,
  puntajeMaximo,
  leerRespuestas
} from '../../lib/rubricas.js'
import {
  obtenerCalificacionDocente,
  obtenerCalificacionesDocente,
  guardarCalificacionDocente
} from '../../lib/data.js'
import RubricaForm, {
  calcularPuntaje,
  contarRespondidos,
  irAlPrimerPendiente
} from '../../components/evaluacion/RubricaForm.jsx'
import BarraRubrica from '../../components/evaluacion/BarraRubrica.jsx'
import {
  Aviso,
  Button,
  Campo,
  Textarea,
  Spinner,
  LoadingSkeleton
} from '../../components/ui/index.jsx'
import SaveIcon from '@mui/icons-material/Save'
import VolverLink from '../../components/shared/VolverLink.jsx'
import { notificar } from '../../lib/notifications.js'

export default function Calificar() {
  const { estudianteId } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const { perfil } = useAuth()

  // state viene de navigate(..., { state: { grupoId, grupoNumero, tema, rolGrupo,
  //   hemisemestreId, hemisemestreNombre, paraleloId } })
  const {
    grupoId,
    grupoNumero,
    tema,
    rolGrupo,
    hemisemestreId,
    hemisemestreNombre
  } = state ?? {}

  const [rubrica, setRubrica] = useState(null)
  const [seleccionadas, setSeleccionadas] = useState(new Map()) // criterioId → opcionId
  const [comentario, setComentario] = useState('')
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [exito, setExito] = useState(false)
  const [calificacionRolAnterior, setCalificacionRolAnterior] =
    useState(null)
  const [configuracionAplicada, setConfiguracionAplicada] = useState(true)
  const [resaltarPendientes, setResaltarPendientes] = useState(false)

  // Nombre del estudiante — lo recuperamos del state o lo mostramos como ID
  const nombreEstudiante = state?.nombreEstudiante ?? estudianteId

  useEffect(() => {
    if (!rolGrupo || !hemisemestreId) {
      setError('Faltan datos de navegación. Vuelve a la lista de grupos.')
      setCargando(false)
      return
    }
    cargar()
  }, [estudianteId, hemisemestreId, rolGrupo])

  async function cargar() {
    setCargando(true)
    setError('')
    setCalificacionRolAnterior(null)
    try {
      const configuracion = await obtenerEvaluacionHemisemestre(hemisemestreId)
      const r = evaluacionDeRol(configuracion, rolGrupo).rubricaDocente
      setRubrica(r)
      setConfiguracionAplicada(Boolean(configuracion.aplicadaEn))

      const existente = await obtenerCalificacionDocente(
        estudianteId,
        hemisemestreId,
        r.id
      )
      const calificaciones = await obtenerCalificacionesDocente(
        estudianteId,
        hemisemestreId
      )
      for (const calificacion of calificaciones) {
        if (calificacion.rubrica_id === r.id) continue
        if (calificacion.rubricas?.tipo !== r.tipo) {
          setCalificacionRolAnterior({
            ...calificacion,
            tipo: calificacion.rubricas?.tipo
          })
          break
        }
      }
      if (existente) {
        // Reconstruir el Map desde el JSONB { criterioId: opcionId }
        const m = new Map(Object.entries(existente.respuestas))
        setSeleccionadas(m)
        setComentario(existente.comentario ?? '')
      }
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  async function handleGuardar() {
    if (!rubrica) return
    const { respuestas, completo, puntaje } = leerRespuestas(
      rubrica,
      seleccionadas
    )
    if (!completo) {
      const mensaje = 'Falta elegir un nivel en los criterios marcados.'
      setResaltarPendientes(true)
      notificar.aviso(mensaje)
      irAlPrimerPendiente()
      return
    }

    setGuardando(true)
    setError('')
    try {
      await guardarCalificacionDocente({
        profesorId: perfil.id,
        estudianteId,
        grupoId,
        hemisemestreId,
        rubricaId: rubrica.id,
        respuestas,
        puntaje,
        comentario: comentario.trim() || null
      })
      setExito(true)
      notificar.exito('Calificación guardada correctamente.')
      setTimeout(() => navigate(-1), 900)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  if (cargando) return <LoadingSkeleton variant="calificar" rol={rolGrupo} />
  if (error && !rubrica) return <Aviso variant="red">{error}</Aviso>

  const max = rubrica ? puntajeMaximo(rubrica) : 0
  const pts = rubrica ? calcularPuntaje(rubrica, seleccionadas) : 0

  const { respondidos, total } = contarRespondidos(rubrica, seleccionadas)
  const rolTexto = rolGrupo === 'evaluador' ? 'evaluador' : 'expositor'

  return (
    <div>
      <VolverLink onClick={() => navigate(-1)} />

      <div className="mb-6">
        <h1 className="leading-tight">{nombreEstudiante}</h1>
        <p className="text-sm text-ink-soft mt-1">
          {[
            grupoNumero != null && `Grupo ${grupoNumero}`,
            rolGrupo && rolTexto,
            hemisemestreNombre
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
        {tema && (
          <p className="text-sm text-ink-mid mt-1 max-w-[70ch]">{tema}</p>
        )}
      </div>

      {error && <Aviso variant="red">{error}</Aviso>}
      {calificacionRolAnterior && (
        <Aviso variant="amber">
          Este estudiante ya tiene una calificación como{' '}
          {calificacionRolAnterior.tipo === 'CALIF_EVALUADOR'
            ? 'evaluador'
            : 'expositor'}{' '}
          ({calificacionRolAnterior.puntaje} pts). Esa nota se conserva con su
          rúbrica; esta calificación se guarda aparte para el rol actual.
        </Aviso>
      )}
      {!configuracionAplicada && !exito && (
        <Aviso>
          Es la primera calificación del hemisemestre. Al guardarla, las
          rúbricas, las ponderaciones y la coevaluación de este hemisemestre
          quedan fijas.
        </Aviso>
      )}
      {exito && <Aviso variant="green">Calificación guardada.</Aviso>}

      <div className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-5 py-6 md:px-7 mb-5">
        {rubrica && (
          <RubricaForm
            rubrica={rubrica}
            seleccionadas={seleccionadas}
            resaltarPendientes={resaltarPendientes}
            onCambio={(critId, opId) =>
              setSeleccionadas(prev => new Map(prev).set(critId, opId))
            }
          />
        )}

        <div className="mt-8 pt-6 border-t border-black/[0.08] dark:border-white/10">
          <Campo label="Retroalimentación para el estudiante">
            <Textarea
              value={comentario}
              onChange={e => setComentario(e.target.value)}
              placeholder="Fortalezas, aspectos a mejorar, observaciones generales…"
              rows={3}
            />
          </Campo>
        </div>
      </div>

      <BarraRubrica
        respondidos={respondidos}
        total={total}
        puntaje={pts}
        maximo={max}
      >
        <Button onClick={handleGuardar} disabled={guardando || exito}>
          {guardando ? (
            <>
              <Spinner className="w-4 h-4" /> Guardando…
            </>
          ) : (
            <>
              <SaveIcon className="w-4 h-4" /> Guardar calificación
            </>
          )}
        </Button>
      </BarraRubrica>
    </div>
  )
}
