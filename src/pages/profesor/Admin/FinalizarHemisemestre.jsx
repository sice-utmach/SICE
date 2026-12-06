import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Aviso, Button, Spinner } from '../../../components/ui/index.jsx'
import CheckIcon from '@mui/icons-material/Check'
import {
  finalizarHemisemestre,
  obtenerEstadoAsignacion,
  obtenerEstadoAutoevaluacion,
  obtenerGruposConDetalle
} from '../../../lib/data.js'
import { notificar } from '../../../lib/notifications.js'
import { useRealtimeRefresh } from '../../../lib/realtime.js'

export default function FinalizarHemisemestre() {
  const { contexto, hemisemestreActivo } = useOutletContext()
  const [grupos, setGrupos] = useState([])
  const [estadoAsignacion, setEstadoAsignacion] = useState('abierta')
  const [autoevaluacionHabilitada, setAutoevaluacionHabilitada] =
    useState(false)
  const [cargando, setCargando] = useState(true)
  const [finalizando, setFinalizando] = useState(false)
  const [error, setError] = useState('')

  const paraleloId = contexto?.paraleloId
  const hemisemestreId = hemisemestreActivo?.id
  const suscripciones = useMemo(
    () => [
      { event: '*', schema: 'public', table: 'grupo_temas' },
      {
        event: '*',
        schema: 'public',
        table: 'configuracion_autoevaluacion',
        filter: `paralelo_id=eq.${paraleloId}`
      },
      {
        event: '*',
        schema: 'public',
        table: 'hemisemestres',
        filter: `paralelo_id=eq.${paraleloId}`
      }
    ],
    [paraleloId]
  )

  useEffect(() => {
    if (!paraleloId || !hemisemestreId) {
      setCargando(false)
      return
    }
    cargar()
  }, [paraleloId, hemisemestreId])

  useRealtimeRefresh({
    subscriptions: suscripciones,
    enabled: Boolean(paraleloId && hemisemestreId),
    onChange: ({ silent } = {}) => cargar(silent)
  })

  async function cargar(silenciosa = false) {
    if (!silenciosa) setCargando(true)
    setError('')
    try {
      const [nuevosGrupos, estado, estadoAuto] = await Promise.all([
        obtenerGruposConDetalle(paraleloId, hemisemestreId),
        obtenerEstadoAsignacion(paraleloId, hemisemestreId),
        obtenerEstadoAutoevaluacion(paraleloId, hemisemestreId)
      ])
      setGrupos(nuevosGrupos)
      setEstadoAsignacion(estado)
      setAutoevaluacionHabilitada(estadoAuto)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  const totalCoevaluacionesHabilitadas = grupos.filter(
    grupo => grupo.coevaluacionHabilitada
  ).length
  const hayPendientes =
    estadoAsignacion !== 'finalizada' ||
    totalCoevaluacionesHabilitadas > 0 ||
    autoevaluacionHabilitada

  async function confirmarFinalizacion() {
    const pendientes = []
    const cerradas = []

    if (estadoAsignacion === 'finalizada') {
      cerradas.push('asignación')
    } else {
      pendientes.push('cerrar asignación')
    }
    if (totalCoevaluacionesHabilitadas > 0) {
      pendientes.push(
        `deshabilitar coevaluaciones de ${totalCoevaluacionesHabilitadas} grupo(s)`
      )
    } else {
      cerradas.push('coevaluaciones')
    }
    if (autoevaluacionHabilitada) {
      pendientes.push('deshabilitar autoevaluación')
    } else {
      cerradas.push('autoevaluación')
    }

    const resumen = [
      `Se finalizará ${hemisemestreActivo.nombre}.`,
      '',
      ...pendientes.map(accion => `• ${accion}`),
      ...(cerradas.length ? ['', `Ya cerradas: ${cerradas.join(', ')}.`] : []),
      '',
      'La operación se aplicará de forma atómica. ¿Deseas continuar?'
    ].join('\n')
    if (!window.confirm(resumen)) return

    setFinalizando(true)
    setError('')
    try {
      await finalizarHemisemestre(paraleloId, hemisemestreId)
      await cargar(true)
      notificar.exito(
        `${hemisemestreActivo.nombre} fue finalizado correctamente.`
      )
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setFinalizando(false)
    }
  }

  if (!contexto || !hemisemestreActivo) {
    return (
      <Aviso>
        Selecciona un paralelo y un hemisemestre para revisar su estado.
      </Aviso>
    )
  }

  if (cargando)
    return (
      <div className="flex items-center justify-center gap-2 h-64 text-sm text-ink-soft">
        <Spinner className="w-4 h-4" /> Cargando…
      </div>
    )

  const etapas = [
    {
      nombre: 'Elección de grupo',
      abierta: estadoAsignacion !== 'finalizada',
      siAbierta: 'Abierta. Se cerrará y los grupos quedarán fijos.',
      siCerrada: 'Cerrada.'
    },
    {
      nombre: 'Coevaluación',
      abierta: totalCoevaluacionesHabilitadas > 0,
      siAbierta: `Abierta en ${totalCoevaluacionesHabilitadas} ${
        totalCoevaluacionesHabilitadas === 1 ? 'grupo' : 'grupos'
      }. Se cerrará en todos.`,
      siCerrada: 'Cerrada en todos los grupos.'
    },
    {
      nombre: 'Autoevaluación',
      abierta: autoevaluacionHabilitada,
      siAbierta: 'Abierta. Se cerrará para los estudiantes.',
      siCerrada: 'Cerrada.'
    }
  ]

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h2>Finalizar {hemisemestreActivo.nombre}</h2>
        <p className="mt-1 text-sm text-ink-soft">{contexto.etiqueta}</p>
      </div>

      {error && (
        <Aviso variant="red" dismissible>
          {error}
        </Aviso>
      )}

      <section className="rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10">
        <ul className="divide-y divide-black/[0.07] dark:divide-white/10">
          {etapas.map(etapa => (
            <li
              key={etapa.nombre}
              className="flex items-start gap-3.5 px-5 py-4 sm:px-6"
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${
                  etapa.abierta
                    ? 'border-amber-500 bg-transparent'
                    : 'border-sice-green bg-sice-green text-white'
                }`}
              >
                {!etapa.abierta && (
                  <CheckIcon style={{ width: '0.9rem', height: '0.9rem' }} />
                )}
              </span>
              <div>
                <p className="text-sm font-semibold text-ink">
                  {etapa.nombre}
                </p>
                <p
                  className={`text-sm ${
                    etapa.abierta
                      ? 'text-sice-amber dark:text-amber-300'
                      : 'text-ink-soft'
                  }`}
                >
                  {etapa.abierta ? etapa.siAbierta : etapa.siCerrada}
                </p>
              </div>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-3 border-t border-black/[0.07] bg-surface/70 px-5 py-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          {hayPendientes ? (
            <>
              <p className="text-xs leading-relaxed text-ink-soft sm:max-w-sm">
                Solo afecta a {hemisemestreActivo.nombre}. Si una etapa no se
                puede cerrar, no se aplica ningún cambio.
              </p>
              <Button onClick={confirmarFinalizacion} disabled={finalizando}>
                {finalizando ? (
                  <>
                    <Spinner className="w-4 h-4" /> Finalizando…
                  </>
                ) : (
                  'Finalizar hemisemestre'
                )}
              </Button>
            </>
          ) : (
            <p className="text-sm font-semibold text-sice-green dark:text-emerald-400">
              {hemisemestreActivo.nombre} está finalizado. No queda nada por
              cerrar.
            </p>
          )}
        </div>
      </section>
    </div>
  )
}
