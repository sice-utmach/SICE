import { useState } from 'react'
import { Button, Interruptor } from '../ui/index.jsx'

// Tarjeta de un grupo en "Mi grupo". Muestra los lugares del grupo como
// casillas (ocupadas por integrante, vacías por lugar libre). Los controles
// de rol y liderazgo se abren solo en el grupo que el estudiante elige, o
// siempre en su grupo actual mientras la asignación esté abierta.

const rolTexto = rol => (rol === 'evaluador' ? 'Evaluador' : 'Expositor')

function Lugares({ miembros, maximo, usuarioId }) {
  const libres = Math.max((maximo ?? 0) - miembros.length, 0)
  return (
    <ul className="flex flex-col gap-1">
      {miembros.map(m => {
        const yo = m.usuarioId === usuarioId
        return (
          <li
            key={m.usuarioId}
            className={`flex items-baseline gap-3 rounded-sm px-3 py-2 text-sm ${
              yo
                ? 'bg-gold-soft text-ink dark:bg-blue-400/15'
                : 'bg-surface dark:bg-white/[0.04]'
            }`}
          >
            <span className="flex-1 min-w-0 break-words">
              {m.nombre}
              {yo && <span className="text-ink-soft"> (tú)</span>}
            </span>
            <span className="flex-shrink-0 text-xs text-ink-soft whitespace-nowrap">
              {rolTexto(m.rolGrupo)}
              {m.lider && (
                <span className="font-semibold text-sice-amber dark:text-amber-200">
                  , líder
                </span>
              )}
            </span>
          </li>
        )
      })}
      {Array.from({ length: libres }, (_, i) => (
        <li
          key={`libre-${i}`}
          aria-hidden="true"
          className="h-9 rounded-sm border border-dashed border-ink/15 dark:border-white/15"
        />
      ))}
    </ul>
  )
}

function SelectorRol({ valor, onCambio, evaluadorOcupado, permiteEvaluador }) {
  const opciones = [
    { valor: 'expositor', texto: 'Expositor', disponible: true },
    {
      valor: 'evaluador',
      texto: 'Evaluador',
      disponible: permiteEvaluador && !evaluadorOcupado
    }
  ]
  return (
    <div
      role="radiogroup"
      aria-label="Tu rol en el grupo"
      className="inline-flex rounded-sm border border-ink/15 dark:border-white/15 p-0.5 bg-surface dark:bg-white/[0.04]"
    >
      {opciones.map(op => {
        const activo = valor === op.valor
        return (
          <button
            key={op.valor}
            type="button"
            role="radio"
            aria-checked={activo}
            disabled={!op.disponible}
            onClick={() => onCambio(op.valor)}
            className={`px-3.5 py-1.5 text-sm font-semibold rounded-[4px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-40 disabled:cursor-not-allowed ${
              activo
                ? 'bg-white text-ink shadow-sm dark:bg-slate-600'
                : 'text-ink-soft hover:text-ink'
            }`}
          >
            {op.texto}
          </button>
        )
      })}
    </div>
  )
}

export default function TarjetaAsignacionGrupo({
  grupo,
  borrador,
  abierta,
  soyMiembro,
  usuarioId,
  guardando,
  onActualizar,
  onGuardar,
  permiteEvaluador = true
}) {
  const [eligiendo, setEligiendo] = useState(false)
  const otros = grupo.miembros.filter(m => m.usuarioId !== usuarioId)
  const yo = grupo.miembros.find(m => m.usuarioId === usuarioId)
  const evaluadorActual = otros.find(m => m.rolGrupo === 'evaluador')
  const liderActual = otros.find(m => m.lider)
  const mostrarControles = abierta && (soyMiembro || eligiendo)
  const sinCambios =
    soyMiembro &&
    yo?.rolGrupo === borrador.rol &&
    Boolean(yo?.lider) === Boolean(borrador.lider)
  const lleno =
    grupo.maxIntegrantes != null &&
    !soyMiembro &&
    grupo.miembros.length >= grupo.maxIntegrantes

  const avisos = []
  if (!permiteEvaluador)
    avisos.push('El rol de evaluador no se usa en este hemisemestre.')
  else if (evaluadorActual)
    avisos.push(`${evaluadorActual.nombre} ya es el evaluador de este grupo.`)
  if (borrador.lider && liderActual)
    avisos.push(`Reemplazarás a ${liderActual.nombre} como líder.`)

  return (
    <section
      aria-labelledby={`grupo-${grupo.id}`}
      className={`bg-white dark:bg-slate-800 rounded-DEFAULT shadow-card p-5 md:p-6 flex flex-col h-full border ${
        soyMiembro
          ? 'border-gold/50 ring-1 ring-gold/30 dark:border-blue-400/50 dark:ring-blue-400/20'
          : 'border-blue-900/[0.09] dark:border-white/10'
      }`}
    >
      <header className="flex items-start gap-4 mb-4">
        <span
          aria-hidden="true"
          className={`font-cifra font-semibold text-[2.75rem] leading-[0.8] tabular-nums ${
            soyMiembro
              ? 'text-gold dark:text-blue-400'
              : 'text-ink/80 dark:text-white/80'
          }`}
        >
          {grupo.numero}
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={`grupo-${grupo.id}`} className="sr-only">
            Grupo {grupo.numero}
          </h3>
          <p className="text-base font-semibold text-ink leading-snug break-words">
            {grupo.tema}
          </p>
          <p className="text-xs text-ink-soft mt-1">
            {grupo.maxIntegrantes != null
              ? `${grupo.miembros.length} de ${grupo.maxIntegrantes} lugares ocupados`
              : `${grupo.miembros.length} integrantes`}
            {soyMiembro && ', incluido tú'}
          </p>
        </div>
      </header>

      {grupo.miembros.length === 0 && !grupo.maxIntegrantes ? (
        <p className="text-sm text-ink-soft mb-4">Aún no hay integrantes.</p>
      ) : (
        <div className="mb-4">
          <Lugares
            miembros={grupo.miembros}
            maximo={grupo.maxIntegrantes}
            usuarioId={usuarioId}
          />
        </div>
      )}

      {abierta && (
        <div className="mt-auto pt-4 border-t border-black/[0.07] dark:border-white/10">
          {!mostrarControles ? (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => setEligiendo(true)}
              disabled={guardando}
            >
              Elegir el grupo {grupo.numero}
            </Button>
          ) : (
            <div className="flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SelectorRol
                  valor={borrador.rol}
                  onCambio={rol => onActualizar({ rol })}
                  evaluadorOcupado={Boolean(evaluadorActual)}
                  permiteEvaluador={permiteEvaluador}
                />
                <label className="inline-flex items-center gap-2.5 text-sm text-ink-mid cursor-pointer">
                  <Interruptor
                    activo={borrador.lider}
                    onChange={lider => onActualizar({ lider })}
                    etiqueta="Ser líder del grupo"
                  />
                  Ser líder
                </label>
              </div>

              {(avisos.length > 0 || lleno) && (
                <div className="space-y-1 text-xs leading-relaxed text-ink-soft">
                  {lleno && (
                    <p className="text-sice-amber dark:text-amber-200">
                      Este grupo ya ocupa todos sus lugares.
                    </p>
                  )}
                  {avisos.map(aviso => (
                    <p key={aviso}>{aviso}</p>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  className="flex-1"
                  onClick={onGuardar}
                  disabled={guardando || sinCambios}
                >
                  {guardando
                    ? 'Guardando…'
                    : soyMiembro
                      ? 'Guardar cambios'
                      : `Unirme al grupo ${grupo.numero}`}
                </Button>
                {!soyMiembro && (
                  <Button
                    variant="ghost"
                    onClick={() => setEligiendo(false)}
                    disabled={guardando}
                  >
                    Cancelar
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
