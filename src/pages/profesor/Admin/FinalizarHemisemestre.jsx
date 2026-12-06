import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Aviso, Button, Spinner } from '../../../components/ui/index.jsx'
import CheckIcon from '@mui/icons-material/Check'
import {
  finalizarHemisemestre,
  obtenerEstadoAsignacion,
  obtenerEstadoAutoevaluacion,
  obtenerEstudiantesSinGrupo,
  obtenerGruposConDetalle,
  obtenerMapaCalificacionesDocente
} from '../../../lib/data.js'
import {
  evaluacionDeRol,
  obtenerEvaluacionHemisemestre
} from '../../../lib/rubricas.js'
import { notificar } from '../../../lib/notifications.js'
import { useRealtimeRefresh } from '../../../lib/realtime.js'

// Cuenta cuántos integrantes con calificación docente ya tienen nota con la
// rúbrica vigente de su rol. Devuelve null si no se pudo calcular.
async function contarCalificaciones(grupos, hemisemestreId) {
  const configuracion = await obtenerEvaluacionHemisemestre(hemisemestreId)
  const miembros = grupos.flatMap(g => g.miembros)
  const mapa = await obtenerMapaCalificacionesDocente(
    miembros.map(m => m.usuarioId),
    hemisemestreId
  )
  let total = 0
  let calificados = 0
  for (const m of miembros) {
    const { rubricaDocente, pesoDocente } = evaluacionDeRol(
      configuracion,
      m.rolGrupo
    )
    if (pesoDocente === 0) continue
    total += 1
    if ((mapa.get(m.usuarioId) ?? []).some(c => c.rubrica_id === rubricaDocente?.id))
      calificados += 1
  }
  return { total, calificados }
}

export default function FinalizarHemisemestre() {
  const { contexto, hemisemestreActivo } = useOutletContext()
  const [grupos, setGrupos] = useState([])
  const [estadoAsignacion, setEstadoAsignacion] = useState('abierta')
  const [autoevaluacionHabilitada, setAutoevaluacionHabilitada] =
    useState(false)
  const [calificaciones, setCalificaciones] = useState(null)
  const [sinGrupo, setSinGrupo] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [confirmando, setConfirmando] = useState(false)
  const [finalizando, setFinalizando] = useState(false)
  const [recienFinalizado, setRecienFinalizado] = useState(false)
  const [error, setError] = useState('')

  const paraleloId = contexto?.paraleloId
  const hemisemestreId = hemisemestreActivo?.id
  const suscripciones = useMemo(
    () => [
      { event: '*', schema: 'public', table: 'grupo_temas' },
      { event: '*', schema: 'public', table: 'grupo_miembros' },
      { event: '*', schema: 'public', table: 'calificaciones_docente' },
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
    setConfirmando(false)
    setRecienFinalizado(false)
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

      // La revisión previa es informativa: si falla, no bloquea el cierre.
      const [conteo, sinGrupoPorHemi] = await Promise.allSettled([
        contarCalificaciones(nuevosGrupos, hemisemestreId),
        obtenerEstudiantesSinGrupo(paraleloId, [hemisemestreActivo])
      ])
      setCalificaciones(conteo.status === 'fulfilled' ? conteo.value : null)
      setSinGrupo(
        sinGrupoPorHemi.status === 'fulfilled'
          ? (sinGrupoPorHemi.value.get(hemisemestreId) ?? []).length
          : null
      )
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

  async function finalizar() {
    setFinalizando(true)
    setError('')
    try {
      await finalizarHemisemestre(paraleloId, hemisemestreId)
      await cargar(true)
      setConfirmando(false)
      setRecienFinalizado(true)
      notificar.exito(`${hemisemestreActivo.nombre} finalizado.`)
    } catch (e) {
      setError(
        `No se finalizó ${hemisemestreActivo.nombre} y no se cambió nada: ${e.message}`
      )
      notificar.error(e)
    } finally {
      setFinalizando(false)
    }
  }

  if (!contexto || !hemisemestreActivo) {
    return (
      <Aviso>
        Elige un paralelo y un hemisemestre en el menú lateral para revisar su
        estado.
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
      siCerrada: 'Cerrada.',
      alCerrar: 'la elección de grupo'
    },
    {
      nombre: 'Coevaluación',
      abierta: totalCoevaluacionesHabilitadas > 0,
      siAbierta: `Abierta en ${totalCoevaluacionesHabilitadas} ${
        totalCoevaluacionesHabilitadas === 1 ? 'grupo' : 'grupos'
      }. Se cerrará en todos.`,
      siCerrada: 'Cerrada en todos los grupos.',
      alCerrar: `la coevaluación de ${totalCoevaluacionesHabilitadas} ${
        totalCoevaluacionesHabilitadas === 1 ? 'grupo' : 'grupos'
      }`
    },
    {
      nombre: 'Autoevaluación',
      abierta: autoevaluacionHabilitada,
      siAbierta: 'Abierta. Se cerrará para los estudiantes.',
      siCerrada: 'Cerrada.',
      alCerrar: 'la autoevaluación'
    }
  ]
  const porCerrar = etapas.filter(e => e.abierta).map(e => e.alCerrar)

  const faltanNotas = calificaciones
    ? calificaciones.total - calificaciones.calificados
    : null
  const revision = [
    calificaciones && {
      nombre: 'Calificaciones docentes',
      listo: faltanNotas === 0,
      texto:
        calificaciones.total === 0
          ? 'No hay estudiantes en grupos todavía.'
          : faltanNotas === 0
            ? `Los ${calificaciones.total} estudiantes tienen nota.`
            : `${calificaciones.calificados} de ${calificaciones.total} tienen nota. ${
                faltanNotas === 1 ? 'Falta 1.' : `Faltan ${faltanNotas}.`
              }`,
      accion: faltanNotas > 0 && { to: '/profesor/pendientes', texto: 'Ver pendientes' }
    },
    sinGrupo !== null && {
      nombre: 'Estudiantes sin grupo',
      listo: sinGrupo === 0,
      texto:
        sinGrupo === 0
          ? 'Todos los matriculados tienen grupo.'
          : sinGrupo === 1
            ? '1 estudiante matriculado no tiene grupo en este hemisemestre.'
            : `${sinGrupo} estudiantes matriculados no tienen grupo en este hemisemestre.`,
      accion: sinGrupo > 0 && {
        to: '/profesor/admin/crear-materia-paralelo',
        texto: 'Asignarlos'
      }
    }
  ].filter(Boolean)
  const avisosRevision = revision.filter(r => !r.listo).length

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h2 className="text-[1.75rem]">
          Finalizar {hemisemestreActivo.nombre}
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          {contexto.etiqueta}. Para finalizar otro hemisemestre, cámbialo en el
          menú lateral.
        </p>
      </div>

      {error && (
        <Aviso variant="red" dismissible>
          {error}
        </Aviso>
      )}

      {/* Estado final tras finalizar en esta visita */}
      {!hayPendientes && recienFinalizado && (
        <section className="mb-5 rounded-DEFAULT border border-sice-green/30 bg-sice-green-soft px-5 py-4 sm:px-6">
          <p className="font-bold text-sice-green dark:text-emerald-300">
            {hemisemestreActivo.nombre} quedó finalizado.
          </p>
          <p className="mt-1 text-sm text-ink-mid">
            Los estudiantes ya no pueden cambiar de grupo, coevaluar ni
            autoevaluarse. Puedes seguir calificando y generar el reporte de
            notas.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              to="/profesor/reportes"
              className="inline-flex items-center rounded-sm bg-gold px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 focus-visible:ring-offset-1"
            >
              Ir a reportes de notas
            </Link>
            <Link
              to="/profesor/grupos"
              className="inline-flex items-center rounded-sm border border-ink/20 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
            >
              Ver grupos
            </Link>
          </div>
        </section>
      )}

      {/* Qué se cerrará */}
      <section className="mb-5 rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10">
        <h3 className="border-b border-black/[0.07] px-5 py-3 text-sm dark:border-white/10 sm:px-6">
          {hayPendientes ? 'Qué se cerrará' : 'Etapas del hemisemestre'}
        </h3>
        <ul className="divide-y divide-black/[0.07] dark:divide-white/10">
          {etapas.map(etapa => (
            <li
              key={etapa.nombre}
              className="flex items-start gap-3.5 px-5 py-3.5 sm:px-6"
            >
              <MarcaEstado listo={!etapa.abierta} />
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
      </section>

      {/* Revisión previa: informa, no bloquea */}
      {revision.length > 0 && (
        <section className="mb-5 rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10">
          <div className="border-b border-black/[0.07] px-5 py-3 dark:border-white/10 sm:px-6">
            <h3 className="text-sm">Antes de cerrar, revisa</h3>
            <p className="text-xs text-ink-soft">
              {avisosRevision === 0
                ? 'Todo en orden.'
                : 'No impide finalizar, pero conviene resolverlo.'}
            </p>
          </div>
          <ul className="divide-y divide-black/[0.07] dark:divide-white/10">
            {revision.map(item => (
              <li
                key={item.nombre}
                className="flex items-start gap-3.5 px-5 py-3.5 sm:px-6"
              >
                <MarcaEstado listo={item.listo} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">
                    {item.nombre}
                  </p>
                  <p className="text-sm text-ink-mid">{item.texto}</p>
                </div>
                {item.accion && (
                  <Link
                    to={item.accion.to}
                    className="mt-0.5 flex-shrink-0 rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300"
                  >
                    {item.accion.texto}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Acción */}
      {hayPendientes ? (
        <section
          className={`rounded-DEFAULT border px-5 py-4 sm:px-6 ${
            confirmando
              ? 'border-gold/50 bg-gold-soft/50 dark:bg-blue-500/10'
              : 'border-black/[0.11] bg-white shadow-card dark:border-white/10'
          }`}
        >
          {confirmando ? (
            <>
              <p className="text-sm font-bold text-ink">
                ¿Finalizar {hemisemestreActivo.nombre}?
              </p>
              <p className="mt-1 text-sm text-ink-mid">
                Se cerrará {unirLista(porCerrar)}.
                {faltanNotas > 0 &&
                  ` Los ${faltanNotas} estudiantes sin nota podrán seguir siendo calificados.`}{' '}
                Si algo no se puede cerrar, no se cambia nada.
              </p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button
                  variant="ghost"
                  onClick={() => setConfirmando(false)}
                  disabled={finalizando}
                >
                  Cancelar
                </Button>
                <Button onClick={finalizar} disabled={finalizando} autoFocus>
                  {finalizando ? (
                    <>
                      <Spinner className="w-4 h-4" /> Finalizando…
                    </>
                  ) : (
                    'Sí, finalizar'
                  )}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-ink-soft sm:max-w-sm">
                Podrás seguir calificando, y cualquier etapa se puede reabrir
                después desde Grupos.
              </p>
              <Button onClick={() => setConfirmando(true)}>
                Finalizar hemisemestre
              </Button>
            </div>
          )}
        </section>
      ) : (
        !recienFinalizado && (
          <p className="text-sm font-semibold text-sice-green dark:text-emerald-400">
            {hemisemestreActivo.nombre} ya está finalizado. Si necesitas
            reabrir una etapa, hazlo desde{' '}
            <Link to="/profesor/grupos" className="underline">
              Grupos
            </Link>
            .
          </p>
        )
      )}
    </div>
  )
}

// "a", "a y b", "a, b y c"
function unirLista(items) {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

function MarcaEstado({ listo }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${
        listo
          ? 'border-sice-green bg-sice-green text-white'
          : 'border-amber-500 bg-transparent'
      }`}
    >
      {listo && <CheckIcon style={{ width: '0.9rem', height: '0.9rem' }} />}
    </span>
  )
}
