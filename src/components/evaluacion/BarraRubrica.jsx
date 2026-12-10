// Barra fija al pie de los formularios de rúbrica: cuántos criterios van
// respondidos (línea superior y texto), el puntaje si corresponde, y las
// acciones (children).
export default function BarraRubrica({
  respondidos,
  total,
  puntaje,
  maximo,
  children,
  className = ''
}) {
  const proporcion = total > 0 ? Math.min(respondidos / total, 1) : 0
  const faltan = Math.max(total - respondidos, 0)

  return (
    <div
      className={`sticky bottom-0 z-10 bg-sidebar rounded-sm shadow-md overflow-hidden ${className}`}
    >
      <div
        className="h-1 bg-white/10"
        role="progressbar"
        aria-label="Criterios respondidos"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={respondidos}
      >
        <div
          className="h-full bg-gold-dim transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${proporcion * 100}%` }}
        />
      </div>
      <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex items-baseline gap-x-4 gap-y-1 flex-wrap text-white">
          {puntaje !== undefined && (
            <p className="whitespace-nowrap">
              <span className="font-cifra font-semibold text-[1.75rem] leading-none tabular-nums">
                {puntaje}
              </span>
              <span className="text-sm text-white/60"> de {maximo} pts</span>
            </p>
          )}
          <p className="text-xs text-white/70" aria-live="polite">
            {faltan === 0
              ? 'Respondiste todos los criterios'
              : `${respondidos} de ${total} criterios respondidos`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 ml-auto">{children}</div>
      </div>
    </div>
  )
}
