import { useEffect, useState } from 'react'
import { useParams, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  obtenerEvaluacionHemisemestre,
  leerRespuestas
} from '../../lib/rubricas.js'
import { guardarCoevaluacion, obtenerEstadoCoevaluacionGrupo } from '../../lib/data.js'
import RubricaForm, {
  contarRespondidos,
  irAlPrimerPendiente
} from '../../components/evaluacion/RubricaForm.jsx'
import BarraRubrica from '../../components/evaluacion/BarraRubrica.jsx'
import VolverLink from '../../components/shared/VolverLink.jsx'
import {
  Aviso,
  Button,
  Spinner,
  LoadingSkeleton
} from '../../components/ui/index.jsx'
import CheckIcon from '@mui/icons-material/Check'
import SendIcon from '@mui/icons-material/Send'
import { notificar } from '../../lib/notifications.js'

export default function CoevaluarForm() {
  const { grupoId } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const { perfil } = useAuth()

  const {
    grupoNumero,
    tema,
    hemisemestreId,
    hemisemestreNombre,
    miembros = []
  } = state ?? {}

  const [rubricaExp, setRubricaExp] = useState(null)
  const [rubricaEval, setRubricaEval] = useState(null)
  const [selecciones, setSelecciones] = useState({})
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [habilitado, setHabilitado] = useState(state?.coevaluacionHabilitada ?? true)
  const [error, setError] = useState('')
  const [exito, setExito] = useState(false)
  const [resaltarPendientes, setResaltarPendientes] = useState(false)

  useEffect(() => {
    cargar()
  }, [grupoId])

  async function cargar() {
    setCargando(true)
    try {
      if (!hemisemestreId || !grupoId) {
        throw new Error(
          'Faltan datos de navegación. Vuelve a la lista de coevaluaciones.'
        )
      }
      const [configuracion, estadoHabilitado] = await Promise.all([
        obtenerEvaluacionHemisemestre(hemisemestreId),
        obtenerEstadoCoevaluacionGrupo(grupoId, hemisemestreId)
      ])
      if (!configuracion.usaCoevaluacion) {
        throw new Error('Este hemisemestre no usa coevaluación.')
      }
      setRubricaExp(configuracion.rubricas.COEVAL_EXPOSITOR)
      setRubricaEval(configuracion.rubricas.COEVAL_EVALUADOR)
      setHabilitado(Boolean(estadoHabilitado))
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  async function handleEnviar() {
    if (!habilitado) {
      const mensaje = 'La coevaluación para este grupo aún no ha sido habilitada por el docente.'
      setError(mensaje)
      notificar.aviso(mensaje)
      return
    }
    const evaluaciones = miembros.map(miembro => {
      const rubrica =
        miembro.rolGrupo === 'evaluador' ? rubricaEval : rubricaExp
      const resultado = leerRespuestas(
        rubrica,
        selecciones[miembro.usuarioId] ?? new Map()
      )
      return {
        estudianteEvaluadoId: miembro.usuarioId,
        rubricaId: rubrica.id,
        respuestas: resultado.respuestas,
        puntaje: resultado.puntaje,
        completo: resultado.completo
      }
    })
    if (evaluaciones.some(evaluacion => !evaluacion.completo)) {
      setResaltarPendientes(true)
      notificar.aviso('Falta elegir un nivel en los criterios marcados.')
      irAlPrimerPendiente()
      return
    }
    setGuardando(true)
    setError('')
    try {
      await guardarCoevaluacion({
        evaluadorId: perfil.id,
        grupoId,
        hemisemestreId,
        evaluaciones
      })
      setExito(true)
      notificar.exito('Coevaluación enviada correctamente.')
      setTimeout(() => navigate('/estudiante/coevaluar'), 900)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  if (cargando)
    return (
      <LoadingSkeleton
        variant="coevaluar-form"
        roles={miembros.map(m => m.rolGrupo)}
      />
    )

  const rubricaDe = miembro =>
    miembro.rolGrupo === 'evaluador' ? rubricaEval : rubricaExp
  const conteos = miembros.map(miembro =>
    contarRespondidos(rubricaDe(miembro), selecciones[miembro.usuarioId])
  )
  const respondidos = conteos.reduce((a, c) => a + c.respondidos, 0)
  const total = conteos.reduce((a, c) => a + c.total, 0)

  return (
    <div>
      <VolverLink onClick={() => navigate(-1)} />

      <div className="mb-7">
        <h1 className="leading-tight">
          {grupoNumero != null ? `Coevaluar al grupo ${grupoNumero}` : 'Coevaluar'}
        </h1>
        {tema && (
          <p className="text-sm text-ink-mid mt-1 max-w-[70ch]">{tema}</p>
        )}
        <p className="text-sm text-ink-soft mt-3 max-w-[64ch] leading-relaxed">
          {hemisemestreNombre ? `${hemisemestreNombre}. ` : ''}
          Califica a cada integrante con la rúbrica de su rol y revisa tus
          respuestas antes de enviar.
        </p>
      </div>

      {!habilitado && (
        <Aviso variant="amber">
          El docente todavía no habilita la coevaluación del grupo{' '}
          {grupoNumero} porque no ha terminado su exposición.
        </Aviso>
      )}
      {error && <Aviso variant="red">{error}</Aviso>}
      {exito && <Aviso variant="green">Coevaluación enviada.</Aviso>}

      {miembros.map((miembro, i) => {
        const rubrica = rubricaDe(miembro)
        const seleccionadas = selecciones[miembro.usuarioId] ?? new Map()
        const { respondidos: hechos, total: deTotal } = conteos[i]
        const listo = deTotal > 0 && hechos === deTotal
        return (
          <section
            key={miembro.usuarioId}
            aria-labelledby={`miembro-${miembro.usuarioId}`}
            className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-5 py-6 md:px-7 mb-5"
          >
            <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-6">
              <div>
                <h2 id={`miembro-${miembro.usuarioId}`} className="text-lg">
                  {miembro.nombre}
                </h2>
                <p className="text-xs text-ink-soft mt-0.5">
                  {miembro.rolGrupo === 'evaluador' ? 'Evaluador' : 'Expositor'}
                  {miembro.lider ? ', líder del grupo' : ''}
                </p>
              </div>
              <p
                className={`text-sm whitespace-nowrap ${
                  listo
                    ? 'text-nota-pares dark:text-teal-300 font-semibold'
                    : 'text-ink-soft'
                }`}
              >
                {listo ? (
                  <span className="inline-flex items-center gap-1">
                    <CheckIcon className="w-4 h-4" /> Completo
                  </span>
                ) : (
                  `${hechos} de ${deTotal} criterios`
                )}
              </p>
            </header>
            {rubrica && (
              <RubricaForm
                rubrica={rubrica}
                seleccionadas={seleccionadas}
                resaltarPendientes={resaltarPendientes}
                onCambio={(critId, opId) =>
                  setSelecciones(prev => ({
                    ...prev,
                    [miembro.usuarioId]: new Map(
                      prev[miembro.usuarioId] ?? []
                    ).set(critId, opId)
                  }))
                }
                prefijo={`${miembro.usuarioId}_`}
              />
            )}
          </section>
        )
      })}

      <BarraRubrica respondidos={respondidos} total={total}>
        <Button
          onClick={handleEnviar}
          disabled={guardando || exito || !habilitado}
        >
          {guardando ? (
            <>
              <Spinner className="w-4 h-4" /> Enviando…
            </>
          ) : (
            <>
              <SendIcon className="w-4 h-4" /> Enviar coevaluación
            </>
          )}
        </Button>
      </BarraRubrica>
    </div>
  )
}
