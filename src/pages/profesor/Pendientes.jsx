import { useEffect, useMemo, useState } from 'react'
import { useOutletContext, useNavigate } from 'react-router-dom'
import {
  obtenerGruposConDetalle,
  obtenerPendientesDocente
} from '../../lib/data.js'
import {
  obtenerEvaluacionHemisemestre,
  evaluacionDeRol
} from '../../lib/rubricas.js'
import {
  Aviso,
  Button,
  LoadingSkeleton
} from '../../components/ui/index.jsx'
import { useRealtimeRefresh } from '../../lib/realtime.js'
import { notificar } from '../../lib/notifications.js'

export default function Pendientes() {
  const { contexto, hemisemestreActivo } = useOutletContext()
  const navigate = useNavigate()

  const [pendientes, setPendientes] = useState([])
  const [grupos, setGrupos] = useState([])
  const [configuracion, setConfiguracion] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const realtimeSubscriptions = useMemo(
    () => [
      { event: '*', schema: 'public', table: 'grupo_miembros' },
      { event: '*', schema: 'public', table: 'calificaciones_docente' },
      { event: '*', schema: 'public', table: 'coevaluaciones' }
    ],
    []
  )

  useEffect(() => {
    if (!contexto || !hemisemestreActivo) {
      setCargando(false)
      return
    }
    cargar()
  }, [contexto?.paraleloId, hemisemestreActivo?.id])

  useRealtimeRefresh({
    subscriptions: realtimeSubscriptions,
    enabled: Boolean(contexto?.paraleloId && hemisemestreActivo?.id),
    onChange: ({ silent } = {}) => cargar(silent)
  })

  async function cargar(silenciosa = false) {
    if (!silenciosa) setCargando(true)
    setError('')
    try {
      const grupos = await obtenerGruposConDetalle(
        contexto.paraleloId,
        hemisemestreActivo.id
      )
      const configuracion = await obtenerEvaluacionHemisemestre(
        hemisemestreActivo.id
      )
      const ps = await obtenerPendientesDocente(
        grupos,
        hemisemestreActivo.id,
        configuracion
      )
      setGrupos(grupos)
      setConfiguracion(configuracion)
      setPendientes(ps)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  if (cargando) return <LoadingSkeleton variant="pendientes" />
  if (error) return <Aviso variant="red">{error}</Aviso>

  // Por grupo: integrantes que el docente califica y cuántos faltan.
  const resumen = grupos
    .map(grupo => {
      const calificables = grupo.miembros.filter(
        m => evaluacionDeRol(configuracion, m.rolGrupo).pesoDocente !== 0
      )
      const faltan = pendientes.filter(p => p.grupoId === grupo.id)
      return {
        grupo,
        total: calificables.length,
        calificados: calificables.length - faltan.length,
        faltan
      }
    })
    .filter(r => r.total > 0)
    .sort((a, b) => a.grupo.numero - b.grupo.numero)

  const total = resumen.reduce((a, r) => a + r.total, 0)
  const calificados = resumen.reduce((a, r) => a + r.calificados, 0)
  const conPendientes = resumen.filter(r => r.faltan.length > 0)
  const completos = resumen.filter(r => r.faltan.length === 0)

  function calificar(p, grupo) {
    navigate(`/profesor/calificar/${p.usuarioId}`, {
      state: {
        nombreEstudiante: p.nombre,
        grupoId: p.grupoId,
        grupoNumero: p.grupoNumero,
        tema: grupo.tema,
        rolGrupo: p.rolGrupo,
        hemisemestreId: hemisemestreActivo.id,
        hemisemestreNombre: hemisemestreActivo.nombre,
        paraleloId: contexto.paraleloId
      }
    })
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-7">
        <h1>Pendientes</h1>
        {hemisemestreActivo?.nombre && (
          <p className="text-sm text-ink-soft mt-1">
            {hemisemestreActivo.nombre}
          </p>
        )}
      </div>

      {total === 0 ? (
        <p className="text-sm text-ink-soft">
          Todavía no hay estudiantes en grupos en este hemisemestre.
        </p>
      ) : (
        <>
          {/* Avance: un tramo por grupo, lleno según lo calificado */}
          <div className="mb-8">
            <p className="text-base text-ink mb-3">
              Calificaste a{' '}
              <span className="font-cifra font-semibold text-[1.75rem] leading-none tabular-nums">
                {calificados}
              </span>{' '}
              de{' '}
              <span className="font-cifra font-semibold text-[1.75rem] leading-none tabular-nums">
                {total}
              </span>{' '}
              {total === 1 ? 'estudiante' : 'estudiantes'}
            </p>
            {/* <div aria-hidden="true" className="flex gap-[3px]">
              {resumen.map(({ grupo, total: t, calificados: c }) => (
                <div key={grupo.id} className="flex-1 min-w-0">
                  <div className="relative h-4 rounded-[3px] overflow-hidden bg-nota-riel dark:bg-[#2A3E5C]">
                    <div
                      className="absolute inset-y-0 left-0 bg-nota-docente dark:bg-blue-400"
                      style={{ width: `${(c / t) * 100}%` }}
                    />
                  </div>
                  <span className="block mt-1 text-center font-cifra text-[0.8rem] font-medium text-ink-soft tabular-nums">
                    {grupo.numero}
                  </span>
                </div>
              ))}
            </div> */}
          </div>

          {conPendientes.length === 0 ? (
            <div className="border-l-[3px] border-nota-pares dark:border-teal-400 pl-4 py-1 text-sm text-ink">
              Calificaste a todos los estudiantes de este hemisemestre.
            </div>
          ) : (
            conPendientes.map(({ grupo, total: t, calificados: c, faltan }) => (
              <section
                key={grupo.id}
                aria-labelledby={`grupo-${grupo.id}`}
                className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-5 py-5 md:px-7 mb-4"
              >
                <header className="flex items-start gap-4 mb-3">
                  <span
                    aria-hidden="true"
                    className="font-cifra font-semibold text-[2.25rem] leading-[0.85] tabular-nums text-ink/80 dark:text-white/80 w-9 flex-shrink-0"
                  >
                    {grupo.numero}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2
                      id={`grupo-${grupo.id}`}
                      className="text-sm font-semibold leading-snug break-words"
                    >
                      <span className="sr-only">Grupo {grupo.numero}: </span>
                      {grupo.tema}
                    </h2>
                    <p className="text-xs text-ink-soft mt-1">
                      {c} de {t} calificados
                    </p>
                  </div>
                </header>
                <ul className="divide-y divide-black/[0.07] dark:divide-white/10 sm:pl-[3.25rem]">
                  {faltan.map(p => (
                    <li
                      key={p.usuarioId}
                      className="flex items-center gap-3 py-2.5 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-ink break-words">
                          {p.nombre}
                        </p>
                        <p className="text-xs text-ink-soft">
                          {p.rolGrupo === 'evaluador' ? 'Evaluador' : 'Expositor'}
                          {p.lider ? ', líder' : ''}
                        </p>
                      </div>
                      <Button size="sm" onClick={() => calificar(p, grupo)}>
                        Calificar
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}

          {completos.length > 0 && conPendientes.length > 0 && (
            <p className="mt-6 text-sm text-ink-soft">
              {completos.length === 1 ? 'Grupo completo: ' : 'Grupos completos: '}
              {completos.map(r => r.grupo.numero).join(', ')}.
            </p>
          )}
        </>
      )}
    </div>
  )
}
