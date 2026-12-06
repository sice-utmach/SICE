import { Interruptor } from '../ui/index.jsx'

// Resumen del hemisemestre en la página de Grupos: avance de calificación
// y los tres interruptores que el docente usa durante las exposiciones.
export default function PanelSesion({
  calificados,
  totalEvaluables,
  usaCoevaluacion,
  totalGrupos,
  gruposCoevaluacion,
  guardandoCoevaluacion,
  onToggleTodas,
  autoevaluacionHabilitada,
  guardandoAutoevaluacion,
  onCambiarAutoevaluacion,
  usaAsignacionAutonoma,
  asignacionAbierta,
  guardandoAsignacion,
  onCambiarAsignacion
}) {
  const faltan = totalEvaluables - calificados
  const porcentaje =
    totalEvaluables > 0 ? Math.round((calificados / totalEvaluables) * 100) : 0
  const todasHabilitadas = gruposCoevaluacion === totalGrupos

  return (
    <section
      aria-label="Estado del hemisemestre"
      className="mb-6 rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10"
    >
      <div className="px-5 pb-4 pt-4 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-sm text-ink-mid">
            <span className="font-display text-xl font-extrabold text-ink tabular-nums dark:text-slate-100">
              {calificados}
            </span>{' '}
            de <span className="tabular-nums">{totalEvaluables}</span>{' '}
            estudiantes calificados
          </p>
          <p
            className={`text-xs font-semibold ${
              faltan === 0
                ? 'text-sice-green dark:text-emerald-400'
                : 'text-ink-soft'
            }`}
          >
            {totalEvaluables === 0
              ? 'Sin estudiantes por calificar'
              : faltan === 0
                ? 'Calificación completa'
                : `Faltan ${faltan}`}
          </p>
        </div>
        <div
          className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={porcentaje}
          aria-label="Avance de calificación"
        >
          <div
            className="h-full rounded-full bg-sice-green transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${porcentaje}%` }}
          />
        </div>
      </div>

      <div className="grid border-t border-black/[0.07] dark:border-white/10 sm:grid-flow-col sm:auto-cols-fr">
        {usaCoevaluacion && (
          <Control
            titulo="Coevaluación"
            estado={`Abierta en ${gruposCoevaluacion} de ${totalGrupos} grupos`}
          >
            <button
              type="button"
              onClick={() => onToggleTodas(!todasHabilitadas)}
              disabled={guardandoCoevaluacion || totalGrupos === 0}
              className="rounded-sm px-1 text-xs font-semibold text-gold underline-offset-2 hover:underline disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300"
            >
              {todasHabilitadas ? 'Cerrar todas' : 'Abrir todas'}
            </button>
          </Control>
        )}

        <Control
          titulo="Autoevaluación"
          estado={
            guardandoAutoevaluacion
              ? 'Guardando…'
              : autoevaluacionHabilitada
                ? 'Abierta para los estudiantes'
                : 'Cerrada'
          }
        >
          <Interruptor
            activo={autoevaluacionHabilitada}
            onChange={onCambiarAutoevaluacion}
            disabled={guardandoAutoevaluacion}
            etiqueta={
              autoevaluacionHabilitada
                ? 'Cerrar la autoevaluación'
                : 'Abrir la autoevaluación'
            }
          />
        </Control>

        {usaAsignacionAutonoma && (
          <Control
            titulo="Elección de grupo"
            estado={
              guardandoAsignacion
                ? 'Guardando…'
                : asignacionAbierta
                  ? 'Los estudiantes pueden unirse a grupos'
                  : 'Cerrada, los grupos están fijos'
            }
          >
            <Interruptor
              activo={asignacionAbierta}
              onChange={onCambiarAsignacion}
              disabled={guardandoAsignacion}
              etiqueta={
                asignacionAbierta
                  ? 'Cerrar la elección de grupo'
                  : 'Reabrir la elección de grupo'
              }
            />
          </Control>
        )}
      </div>
    </section>
  )
}

function Control({ titulo, estado, children }) {
  return (
    <div className="flex items-center justify-between gap-4 border-black/[0.07] px-5 py-3 [&:not(:first-child)]:border-t sm:px-6 sm:[&:not(:first-child)]:border-l sm:[&:not(:first-child)]:border-t-0 dark:border-white/10">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{titulo}</p>
        <p className="text-xs text-ink-soft">{estado}</p>
      </div>
      {children}
    </div>
  )
}
