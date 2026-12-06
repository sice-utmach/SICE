import CheckIcon from '@mui/icons-material/Check'

// pasos: [{ nombre, detalle? }] o lista de nombres.
export default function IndicadorPasos({
  pasos,
  pasoActual,
  puedeNavegar,
  onSeleccionar
}) {
  const lista = pasos.map(p => (typeof p === 'string' ? { nombre: p } : p))

  return (
    <nav aria-label="Pasos" className="mb-6">
      <ol className="grid grid-cols-3 gap-2 sm:gap-3">
        {lista.map((paso, indice) => {
          const hecho = indice < pasoActual
          const actual = indice === pasoActual
          const habilitado = puedeNavegar(indice)
          return (
            <li key={paso.nombre}>
              <button
                type="button"
                onClick={() => onSeleccionar(indice)}
                disabled={!habilitado}
                aria-current={actual ? 'step' : undefined}
                className={`group flex w-full flex-col gap-2 rounded-sm pt-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 disabled:cursor-not-allowed ${
                  !habilitado ? 'opacity-50' : ''
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1 w-full rounded-full transition-colors ${
                    hecho
                      ? 'bg-sice-green dark:bg-emerald-500'
                      : actual
                        ? 'bg-gold'
                        : 'bg-black/10 dark:bg-white/15'
                  }`}
                />
                <span className="flex items-center gap-2">
                  <span
                    className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                      hecho
                        ? 'bg-sice-green text-white dark:bg-emerald-500'
                        : actual
                          ? 'bg-gold text-white'
                          : 'bg-black/[0.07] text-ink-soft dark:bg-white/10'
                    }`}
                  >
                    {hecho ? (
                      <CheckIcon style={{ width: '0.8rem', height: '0.8rem' }} />
                    ) : (
                      indice + 1
                    )}
                  </span>
                  <span
                    className={`truncate text-sm font-semibold ${
                      actual ? 'text-ink' : 'text-ink-soft group-hover:text-ink'
                    }`}
                  >
                    {paso.nombre}
                  </span>
                </span>
                {paso.detalle && (
                  <span className="hidden pl-7 text-xs text-ink-soft sm:block">
                    {paso.detalle}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
