import { Button } from '../ui/index.jsx'

// Fila de un grupo en la página Coevaluar. `realizada`: ya coevaluó a todos
// los integrantes coevaluables. Si el grupo no está habilitado, todavía no
// expone. Si faltan algunos integrantes (p. ej. uno desbloqueado después por
// el docente), la coevaluación es parcial.
export default function TarjetaCoevaluacion({ grupo, realizada, onCoevaluar }) {
  const integrantes = grupo.miembros.map(m => m.nombre).join(', ')
  const pendientes = grupo.pendientes ?? grupo.miembros
  const parcial =
    pendientes.length > 0 && pendientes.length < grupo.miembros.length
  const esperando = !realizada && !grupo.coevaluacionHabilitada

  return (
    <li className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start gap-4 min-w-0 flex-1">
        <span
          aria-hidden="true"
          className={`font-cifra font-semibold text-[2.25rem] leading-[0.85] tabular-nums w-9 flex-shrink-0 ${
            esperando
              ? 'text-ink-soft/60 dark:text-white/30'
              : 'text-ink/80 dark:text-white/80'
          }`}
        >
          {grupo.numero}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink leading-snug break-words">
            <span className="sr-only">Grupo {grupo.numero}: </span>
            {grupo.tema}
          </h3>
          <p className="text-xs text-ink-soft mt-1 leading-relaxed">
            {integrantes || 'Sin integrantes'}
          </p>
          {parcial && !realizada && (
            <p className="text-xs text-sice-amber dark:text-amber-200 mt-1 leading-relaxed">
              Te falta coevaluar a {pendientes.map(m => m.nombre).join(', ')}.
            </p>
          )}
        </div>
      </div>

      {!realizada && !esperando && (
        <div className="flex-shrink-0 pl-[3.25rem] sm:pl-0">
          <Button onClick={onCoevaluar} className="w-full sm:w-auto">
            {parcial
              ? pendientes.length === 1
                ? 'Coevaluar al integrante pendiente'
                : `Coevaluar a ${pendientes.length} pendientes`
              : `Coevaluar al grupo ${grupo.numero}`}
          </Button>
        </div>
      )}
    </li>
  )
}
