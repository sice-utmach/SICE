import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import CloseIcon from '@mui/icons-material/Close'
import EditIcon from '@mui/icons-material/Edit'
import LockIcon from '@mui/icons-material/Lock'
import { Button } from '../ui/index.jsx'
import { puntajeMaximo } from '../../lib/rubricas.js'

const uno = n => Number(n).toFixed(1)

const fechaCorta = fecha =>
  fecha
    ? new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(
        new Date(fecha)
      )
    : null

// Desglose de la nota de un integrante: nota final, cuánto aporta cada
// componente y cómo se compara con su autoevaluación.
export default function DetalleCalificacionModal({
  grupo,
  onCerrar,
  detalle,
  onVerAutoevaluacion,
  onCalificar
}) {
  const dialogoRef = useRef(null)
  const nota = detalle.nota ?? {}
  const idTitulo = `detalle-${detalle.usuarioId}`

  // Foco, Escape, bloqueo del scroll de fondo y retorno del foco al cerrar.
  useEffect(() => {
    const anterior = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogoRef.current?.focus()

    function alTeclear(e) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCerrar()
        return
      }
      if (e.key !== 'Tab' || !dialogoRef.current) return
      const enfocables = dialogoRef.current.querySelectorAll(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      )
      if (enfocables.length === 0) return
      const primero = enfocables[0]
      const ultimo = enfocables[enfocables.length - 1]
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primero.focus()
      }
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.body.style.overflow = overflow
      anterior?.focus?.()
    }
  }, [onCerrar])

  const pesoDocente = nota.pesoDocente ?? 70
  const pesoCoev = nota.pesoCoev ?? 30
  const aporteDocente =
    pesoDocente === 0
      ? 0
      : nota.docente == null
        ? null
        : (nota.docente * pesoDocente) / 100
  const aporteCoev =
    pesoCoev === 0
      ? 0
      : nota.coevaluacion == null
        ? null
        : (nota.coevaluacion * pesoCoev) / 100
  const final = nota.final ?? null
  const calificado = Boolean(nota.calificacionActual)

  // Puntos reales de la calificación docente vigente.
  const califActual = nota.calificacionActual
  const maxDocente =
    califActual?.rubricas?.rubrica_categorias?.length > 0
      ? puntajeMaximo(califActual.rubricas)
      : null
  const califPrevia = nota.calificacionOtroRol

  const faltantes = [
    pesoDocente > 0 && aporteDocente == null && 'la calificación docente',
    pesoCoev > 0 && aporteCoev == null && 'la coevaluación'
  ].filter(Boolean)

  const rol = detalle.rolGrupo === 'evaluador' ? 'evaluador' : 'expositor'
  const auto = nota.autoevaluacion ?? null
  const diferencia = auto != null && final != null ? auto - final : null

  let estadoCoev
  if (pesoCoev === 0) estadoCoev = 'No cuenta en este hemisemestre.'
  else if (detalle.bloqueado)
    estadoCoev = 'Bloqueada por el docente: cuenta 0.'
  else if (nota.coevaluado) estadoCoev = 'Completa: lo evaluaron todos sus compañeros.'
  else if (nota.coevaluacion != null)
    estadoCoev = 'En curso: faltan compañeros por evaluarlo.'
  else estadoCoev = 'Nadie lo ha coevaluado todavía.'

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/45 backdrop-blur-[2px] sm:items-center sm:px-4"
      role="presentation"
      onClick={onCerrar}
    >
      <div
        ref={dialogoRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
        className="modal-entrar focus:outline-none flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[14px] bg-white shadow-md dark:bg-[#18263d] sm:max-w-lg sm:rounded-DEFAULT"
      >
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-5 sm:px-6">
          <div className="min-w-0">
            <h3 id={idTitulo} className="text-lg leading-snug break-words">
              {detalle.nombre}
            </h3>
            <p className="mt-0.5 text-sm text-ink-soft">
              Grupo {grupo.numero}, {rol}
              {detalle.lider ? ' y líder' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="-mr-1.5 inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-sm text-ink-soft transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:hover:bg-white/10"
          >
            <CloseIcon style={{ width: '1.25rem', height: '1.25rem' }} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 pb-5 sm:px-6">
          {/* Nota final y su composición */}
          <section aria-label="Nota final" className="rounded-sm bg-surface px-4 py-4 dark:bg-white/[0.04]">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-semibold text-ink-mid">Nota final</p>
              {final != null ? (
                <p className="font-display text-[2.5rem] font-extrabold leading-none tracking-tight tabular-nums text-ink dark:text-slate-100">
                  {uno(final)}
                  <span className="ml-1 text-base font-semibold text-ink-soft">
                    / 100
                  </span>
                </p>
              ) : (
                <p className="text-sm font-semibold text-sice-amber dark:text-amber-300">
                  Incompleta
                </p>
              )}
            </div>

            <div
              className="mt-3 flex h-2.5 gap-1.5"
              role="img"
              aria-label={`Aporte docente ${
                aporteDocente != null ? uno(aporteDocente) : 'pendiente'
              } de ${pesoDocente}; aporte de coevaluación ${
                aporteCoev != null ? uno(aporteCoev) : 'pendiente'
              } de ${pesoCoev}.`}
            >
              {/* Una pista por componente, proporcional a su peso: el espacio
                  entre ambas marca dónde termina uno y empieza el otro. */}
              {[
                { peso: pesoDocente, aporte: aporteDocente, color: 'bg-gold' },
                { peso: pesoCoev, aporte: aporteCoev, color: 'bg-sice-green' }
              ]
                .filter(parte => parte.peso > 0)
                .map(parte => (
                  <div
                    key={parte.color}
                    className="h-full min-w-0 basis-0 overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/10"
                    style={{ flexGrow: parte.peso }}
                  >
                    <div
                      className={`h-full rounded-full ${parte.color}`}
                      style={{
                        width: `${
                          parte.aporte != null
                            ? (parte.aporte / parte.peso) * 100
                            : 0
                        }%`
                      }}
                    />
                  </div>
                ))}
            </div>

            {faltantes.length > 0 && (
              <p className="mt-2.5 text-xs text-ink-mid">
                Falta {faltantes.join(' y ')} para calcularla.
              </p>
            )}
          </section>

          {/* Componentes */}
          <ul className="mt-2 divide-y divide-black/[0.07] dark:divide-white/10">
            <Componente
              color="bg-gold"
              titulo="Calificación docente"
              peso={pesoDocente}
              aporte={aporteDocente}
              detalle={
                pesoDocente === 0
                  ? 'No cuenta para este rol.'
                  : calificado
                    ? [
                        maxDocente
                          ? `${califActual.puntaje} de ${maxDocente} pts (${uno(nota.docente)}%)`
                          : `${califActual.puntaje} pts`,
                        fechaCorta(califActual.actualizado_en) &&
                          `calificado el ${fechaCorta(califActual.actualizado_en)}`
                      ]
                        .filter(Boolean)
                        .join(', ')
                    : 'Sin calificar.'
              }
              nota={
                !calificado && califPrevia
                  ? `Tiene ${califPrevia.puntaje} pts con la rúbrica de ${
                      califPrevia.rubricas?.tipo === 'CALIF_EVALUADOR'
                        ? 'evaluador'
                        : 'expositor'
                    }, su rol anterior. Esa nota no cuenta: califícalo con la rúbrica de ${rol}.`
                  : null
              }
            />
            <Componente
              color="bg-sice-green"
              titulo="Coevaluación"
              peso={pesoCoev}
              aporte={aporteCoev}
              detalle={
                nota.coevaluacion != null && pesoCoev > 0 && !detalle.bloqueado
                  ? `Promedio de sus compañeros: ${uno(nota.coevaluacion)}%. ${estadoCoev}`
                  : estadoCoev
              }
              bloqueado={detalle.bloqueado && pesoCoev > 0}
            />
          </ul>

          {/* Autoevaluación: no cuenta en la nota, se compara con ella */}
          <section className="mt-2 rounded-sm border border-black/[0.08] px-4 py-3.5 dark:border-white/10">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-ink">Autoevaluación</p>
                <p className="text-xs text-ink-soft">No cuenta en la nota final.</p>
              </div>
              <p className="text-lg font-bold tabular-nums text-ink">
                {auto != null ? uno(auto) : '—'}
              </p>
            </div>
            <p className="mt-1.5 text-sm text-ink-mid">
              {auto == null
                ? 'Todavía no se ha autoevaluado.'
                : diferencia == null
                  ? 'Se podrá comparar cuando su nota final esté completa.'
                  : Math.abs(diferencia) < 0.05
                    ? 'Coincide con su nota final.'
                    : `Se puso ${uno(Math.abs(diferencia))} ${
                        diferencia > 0 ? 'más' : 'menos'
                      } que su nota final.`}
            </p>
            {auto != null && (
              <button
                type="button"
                onClick={() =>
                  onVerAutoevaluacion(
                    detalle.usuarioId,
                    detalle.nombre,
                    detalle.rolGrupo
                  )
                }
                className="mt-2 rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300"
              >
                Ver sus respuestas
              </button>
            )}
          </section>
        </div>

        {/* Acciones */}
        {onCalificar && pesoDocente > 0 && (
          <div className="flex justify-end gap-2 border-t border-black/[0.07] px-5 py-3.5 dark:border-white/10 sm:px-6">
            <Button variant="ghost" onClick={onCerrar}>
              Cerrar
            </Button>
            <Button
              variant={calificado ? 'outline' : 'primary'}
              onClick={() =>
                onCalificar(detalle.usuarioId, detalle.nombre, detalle.rolGrupo)
              }
            >
              {calificado ? (
                <>
                  <EditIcon style={{ width: '1rem', height: '1rem' }} />
                  Editar calificación
                </>
              ) : (
                'Calificar'
              )}
            </Button>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

// Fila de un componente de la nota: cuánto pesa, cuánto aporta y por qué.
function Componente({ color, titulo, peso, aporte, detalle, nota, bloqueado }) {
  const noCuenta = peso === 0
  return (
    <li className={`py-3.5 ${noCuenta ? 'opacity-60' : ''}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${color}`} />
          {titulo}
          <span className="font-normal text-ink-soft">{peso}%</span>
          {bloqueado && (
            <LockIcon
              aria-label="Bloqueada"
              className="text-sice-red dark:text-red-300"
              style={{ width: '0.9rem', height: '0.9rem' }}
            />
          )}
        </p>
        <p className="text-sm tabular-nums">
          {noCuenta ? (
            <span className="text-ink-soft">—</span>
          ) : aporte != null ? (
            <>
              <span className="font-bold text-ink">{uno(aporte)}</span>
              <span className="text-ink-soft"> de {peso}</span>
            </>
          ) : (
            <span className="font-semibold text-sice-amber dark:text-amber-300">
              Pendiente
            </span>
          )}
        </p>
      </div>
      <p
        className={`mt-0.5 pl-[1.125rem] text-xs ${
          bloqueado ? 'text-sice-red dark:text-red-300' : 'text-ink-soft'
        }`}
      >
        {detalle}
      </p>
      {nota && (
        <p className="ml-[1.125rem] mt-2 rounded-sm bg-sice-amber-soft px-3 py-2 text-xs text-sice-amber dark:text-amber-200">
          {nota}
        </p>
      )}
    </li>
  )
}
