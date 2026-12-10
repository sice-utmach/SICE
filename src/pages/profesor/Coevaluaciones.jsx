import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { obtenerResumenCoevaluacionEstudiantes } from '../../lib/data.js'
import {
  Aviso,
  Interruptor,
  LoadingSkeleton
} from '../../components/ui/index.jsx'
import CheckIcon from '@mui/icons-material/Check'
import { useRealtimeRefresh } from '../../lib/realtime.js'
import { notificar } from '../../lib/notifications.js'

export default function Coevaluaciones() {
  const { contexto, hemisemestreActivo } = useOutletContext()
  const [estudiantes, setEstudiantes] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [soloFaltan, setSoloFaltan] = useState(false)

  const realtimeSubscriptions = useMemo(
    () => [
      { event: '*', schema: 'public', table: 'coevaluaciones' },
      { event: '*', schema: 'public', table: 'grupo_temas' },
      { event: '*', schema: 'public', table: 'grupo_miembros' },
      { event: '*', schema: 'public', table: 'matriculas' }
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
      const resumen = await obtenerResumenCoevaluacionEstudiantes(
        contexto.paraleloId,
        hemisemestreActivo.id
      )
      setEstudiantes(resumen)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  if (cargando) return <LoadingSkeleton variant="coevaluaciones" />
  if (!contexto) {
    return (
      <Aviso>
        No hay paralelo activo. Ve a Administración para configurar uno.
      </Aviso>
    )
  }

  const hayGruposActivos = estudiantes.some(e => e.gruposActivos.length > 0)
  const completaron = estudiantes.filter(e => e.terminado).length
  const filas = soloFaltan
    ? estudiantes.filter(e => !e.terminado)
    : estudiantes

  return (
    <div className="max-w-4xl">
      <div className="mb-7">
        <h1>Seguimiento de coevaluaciones</h1>
        {hemisemestreActivo?.nombre && (
          <p className="text-sm text-ink-soft mt-1">
            {hemisemestreActivo.nombre}
          </p>
        )}
        <p className="text-sm text-ink-mid leading-relaxed mt-3 max-w-[64ch]">
          Cada estudiante debe coevaluar a todos los grupos que habilitaste,
          excepto al suyo.
        </p>
      </div>

      {error && <Aviso variant="red">{error}</Aviso>}

      {estudiantes.length === 0 ? (
        <p className="text-sm text-ink-soft">
          No hay estudiantes matriculados en este paralelo.
        </p>
      ) : !hayGruposActivos ? (
        <p className="text-sm text-ink-soft max-w-[64ch] leading-relaxed">
          Ningún grupo tiene la coevaluación habilitada todavía. Habilítala
          desde Grupos y temas cuando un grupo termine de exponer.
        </p>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <div className="min-w-[16rem] flex-1 max-w-xl">
              <p className="text-base text-ink mb-3">
                <span className="font-cifra font-semibold text-[1.75rem] leading-none tabular-nums">
                  {completaron}
                </span>{' '}
                de{' '}
                <span className="font-cifra font-semibold text-[1.75rem] leading-none tabular-nums">
                  {estudiantes.length}
                </span>{' '}
                estudiantes completaron
              </p>
              <div
                aria-hidden="true"
                className="h-4 rounded-[3px] overflow-hidden bg-nota-riel dark:bg-[#2A3E5C]"
              >
                <div
                  className="h-full bg-nota-pares dark:bg-teal-400"
                  style={{
                    width: `${(completaron / estudiantes.length) * 100}%`
                  }}
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2.5 text-sm text-ink-mid cursor-pointer">
              <Interruptor
                activo={soloFaltan}
                onChange={setSoloFaltan}
                etiqueta="Mostrar solo los pendientes por coevaluar"
              />
              Solo los pendientes
            </label>
          </div>

          {filas.length === 0 ? (
            <div className="border-l-[3px] border-nota-pares dark:border-teal-400 pl-4 py-1 text-sm text-ink">
              Todos los estudiantes coevaluaron a los grupos habilitados.
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <caption className="sr-only">
                  Estado de la coevaluación de cada estudiante
                </caption>
                <thead>
                  <tr className="border-b border-black/[0.08] dark:border-white/10 text-left text-xs text-ink-soft">
                    <th scope="col" className="font-semibold px-5 md:px-6 py-3">
                      Estudiante
                    </th>
                    <th scope="col" className="font-semibold px-3 py-3 w-20">
                      Grupo
                    </th>
                    <th scope="col" className="font-semibold px-5 md:px-6 py-3">
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
                  {filas.map(e => {
                    const faltan = [...e.gruposPendientes].sort(
                      (a, b) => a.numero - b.numero
                    )
                    return (
                      <tr
                        key={e.usuarioId}
                        className="hover:bg-surface/70 dark:hover:bg-white/[0.03]"
                      >
                        <th
                          scope="row"
                          className="text-left font-normal text-ink px-5 md:px-6 py-3"
                        >
                          {e.nombre}
                        </th>
                        <td className="px-3 py-3">
                          {e.grupoNumero ? (
                            <span className="font-cifra font-semibold text-base text-ink tabular-nums">
                              {e.grupoNumero}
                            </span>
                          ) : (
                            <span className="text-xs text-ink-soft">
                              Sin grupo
                            </span>
                          )}
                        </td>
                        <td className="px-5 md:px-6 py-3">
                          {e.terminado ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-nota-pares dark:text-teal-300">
                              <CheckIcon className="w-4 h-4" /> Completo
                            </span>
                          ) : (
                            <span className="inline-flex flex-wrap items-baseline gap-x-1.5 font-semibold text-sice-amber dark:text-amber-200">
                              {faltan.length === 1 ? 'Falta el grupo' : 'Faltan los grupos'}
                              {faltan.map((g, i) => (
                                <span
                                  key={g.grupoId}
                                  title={g.tema}
                                  className="font-cifra text-base tabular-nums"
                                >
                                  {g.numero}
                                  {i < faltan.length - 1 ? ',' : ''}
                                </span>
                              ))}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
