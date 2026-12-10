// Rúbrica de evaluación: categorías → criterios → niveles (opciones).
// Cada criterio se muestra como una lista vertical de niveles con su puntaje.

function obtenerOpcionSeleccionadaId(seleccionadas, criterioId) {
  if (!seleccionadas) return undefined
  if (seleccionadas instanceof Map) {
    return seleccionadas.get(criterioId)
  }
  return seleccionadas[criterioId] ?? seleccionadas[String(criterioId)]
}

const maximoCriterio = crit =>
  Math.max(...crit.rubrica_opciones.map(o => Number(o.puntos)), 0)

function Nivel({ op, marcada, soloLectura, nombre, onElegir }) {
  const forma = 'flex-row items-baseline gap-3 px-3 py-2.5'

  const puntos = (
    <span
      className="font-cifra font-semibold tabular-nums leading-none flex-shrink-0 text-[1.2rem] w-7"
    >
      {Number(op.puntos)}
    </span>
  )
  const etiqueta = (
    <span className="text-sm leading-snug break-words">
      {op.etiqueta}
    </span>
  )

  if (soloLectura) {
    return (
      <div
        className={`flex rounded-sm border ${forma} ${
          marcada
            ? 'bg-gold-soft border-gold/50 text-ink dark:bg-blue-400/15 dark:border-blue-400/50 [&>span:first-child]:text-gold dark:[&>span:first-child]:text-blue-300'
            : 'border-black/[0.06] dark:border-white/[0.06] text-ink-soft opacity-60'
        }`}
      >
        {puntos}
        {etiqueta}
        {marcada && <span className="sr-only">(nivel elegido)</span>}
      </div>
    )
  }

  return (
    <label
      className={`flex cursor-pointer rounded-sm border transition-colors duration-150 motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold/60 has-[:focus-visible]:ring-offset-1 dark:has-[:focus-visible]:ring-offset-slate-800 ${forma} ${
        marcada
          ? 'bg-gold border-gold text-white dark:bg-blue-500 dark:border-blue-500'
          : 'bg-white dark:bg-white/[0.03] border-ink/15 dark:border-white/15 text-ink hover:border-gold/60 hover:bg-gold-soft/40 dark:hover:bg-white/[0.06]'
      }`}
    >
      <input
        type="radio"
        name={nombre}
        value={op.id}
        checked={marcada}
        onChange={onElegir}
        className="sr-only"
      />
      {puntos}
      {etiqueta}
    </label>
  )
}

// seleccionadas: Map<criterioId, opcionId> | Object { [criterioId]: opcionId }
// onCambio: (criterioId, opcionId) => void
// resaltarPendientes: marca los criterios sin responder (tras intentar guardar)
export default function RubricaForm({
  rubrica,
  seleccionadas,
  onCambio,
  prefijo = '',
  soloLectura = false,
  resaltarPendientes = false
}) {
  return (
    <div className="space-y-8">
      {rubrica.rubrica_categorias.map(cat => {
        const pesoCat = cat.rubrica_criterios.reduce(
          (a, c) => a + maximoCriterio(c),
          0
        )
        const puntajeCat = cat.rubrica_criterios.reduce((a, c) => {
          const opId = obtenerOpcionSeleccionadaId(seleccionadas, c.id)
          const op = c.rubrica_opciones.find(o => o.id === opId)
          return a + (op ? Number(op.puntos) : 0)
        }, 0)

        return (
          <section key={cat.id}>
            <div className="flex justify-between items-baseline gap-3 pb-2 mb-5 border-b border-ink/15 dark:border-white/15">
              <h3 className="text-base">{cat.nombre}</h3>
              <span className="text-sm text-ink-soft whitespace-nowrap">
                <span className="font-cifra font-semibold text-lg text-ink tabular-nums">
                  {puntajeCat}
                </span>{' '}
                de {pesoCat} pts
              </span>
            </div>

            <div className="space-y-6">
              {cat.rubrica_criterios.map(crit => {
                const opSeleccionadaId = obtenerOpcionSeleccionadaId(
                  seleccionadas,
                  crit.id
                )
                const opSeleccionada = crit.rubrica_opciones.find(
                  o => o.id === opSeleccionadaId
                )
                const pendiente =
                  resaltarPendientes && !soloLectura && !opSeleccionada
                const opciones = crit.rubrica_opciones
                const idNombre = `${prefijo}crit_${crit.id}_nombre`

                return (
                  <div
                    key={crit.id}
                    data-criterio-pendiente={pendiente ? '' : undefined}
                    className={
                      pendiente
                        ? '-mx-3 px-3 py-3 rounded-sm border-l-[3px] border-sice-amber/70 bg-sice-amber-soft/60 dark:border-amber-300/70 dark:bg-amber-300/[0.07] scroll-mt-6'
                        : 'scroll-mt-6'
                    }
                  >
                    <div className="flex justify-between items-baseline gap-3 mb-1">
                      <p
                        id={idNombre}
                        className="text-sm font-semibold text-ink"
                      >
                        {crit.nombre}
                      </p>
                      {pendiente && (
                        <span className="text-xs font-semibold text-sice-amber dark:text-amber-200 whitespace-nowrap">
                          Sin responder
                        </span>
                      )}
                    </div>
                    {crit.observacion && (
                      <p className="text-xs text-ink-soft leading-relaxed max-w-[75ch]">
                        {crit.observacion}
                      </p>
                    )}
                    <div
                      role={soloLectura ? undefined : 'radiogroup'}
                      aria-labelledby={soloLectura ? undefined : idNombre}
                      className="mt-2.5 flex flex-col gap-1.5"
                    >
                      {opciones.map(op => (
                        <Nivel
                          key={op.id}
                          op={op}
                          marcada={opSeleccionadaId === op.id}
                          soloLectura={soloLectura}
                          nombre={`${prefijo}crit_${crit.id}`}
                          onElegir={() => onCambio && onCambio(crit.id, op.id)}
                        />
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export function calcularPuntaje(rubrica, seleccionadas) {
  let total = 0
  rubrica.rubrica_categorias.forEach(cat =>
    cat.rubrica_criterios.forEach(crit => {
      const opcionId = obtenerOpcionSeleccionadaId(seleccionadas, crit.id)
      if (!opcionId) return
      const op = crit.rubrica_opciones.find(o => o.id === opcionId)
      if (op) total += Number(op.puntos)
    })
  )
  return total
}

// { respondidos, total } de criterios de una rúbrica.
export function contarRespondidos(rubrica, seleccionadas) {
  let respondidos = 0
  let total = 0
  rubrica?.rubrica_categorias.forEach(cat =>
    cat.rubrica_criterios.forEach(crit => {
      total++
      const opcionId = obtenerOpcionSeleccionadaId(seleccionadas, crit.id)
      if (opcionId && crit.rubrica_opciones.some(o => o.id === opcionId))
        respondidos++
    })
  )
  return { respondidos, total }
}

// Lleva la vista al primer criterio sin responder.
export function irAlPrimerPendiente() {
  requestAnimationFrame(() => {
    const reducir = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches
    document
      .querySelector('[data-criterio-pendiente]')
      ?.scrollIntoView({ behavior: reducir ? 'auto' : 'smooth', block: 'center' })
  })
}
