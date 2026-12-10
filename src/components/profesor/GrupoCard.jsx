import { useCallback, useState } from 'react'
import DetalleCalificacionModal from '../evaluacion/DetalleCalificacionModal.jsx'
import EditIcon from '@mui/icons-material/Edit'
import LockIcon from '@mui/icons-material/Lock'
import LockOpenIcon from '@mui/icons-material/LockOpen'
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined'
import { Button, Interruptor, MenuAcciones } from '../ui/index.jsx'

// Estado de calificación docente de un integrante.
//   'calificado' → tiene nota con la rúbrica vigente de su rol
//   'previa'     → solo tiene una nota con la rúbrica de otro rol
//   'pendiente'  → sin nota
//   'no-aplica'  → su rol no lleva calificación docente (peso 0)
export function estadoCalificacion(nota) {
  if (nota && nota.pesoDocente === 0) return 'no-aplica'
  if (nota?.calificacionActual) return 'calificado'
  if (nota?.calificacionOtroRol || nota?.docenteAnterior != null)
    return 'previa'
  return 'pendiente'
}

const COLOR_SEGMENTO = {
  calificado: 'bg-sice-green',
  previa: 'bg-amber-400/80',
  pendiente: 'bg-slate-200 dark:bg-white/15',
  'no-aplica': 'bg-slate-200/60 dark:bg-white/[0.07]'
}

export default function GrupoCard({
  grupo,
  miembrosVisibles,
  mapaCalif,
  mapaNotas,
  onCalificar,
  onVerAutoevaluacion,
  onToggleCheck,
  disabledCoevaluacion = false,
  onToggleBloqueo,
  bloqueoEnCurso,
  esModificado,
  usaCoevaluacion = true
}) {
  const [detalle, setDetalle] = useState(null)
  const cerrarDetalle = useCallback(() => setDetalle(null), [])

  const estados = grupo.miembros.map(m => ({
    miembro: m,
    estado: estadoCalificacion(mapaNotas.get(m.usuarioId))
  }))
  const evaluables = estados.filter(e => e.estado !== 'no-aplica')
  const calificados = evaluables.filter(e => e.estado === 'calificado').length
  const completo = evaluables.length > 0 && calificados === evaluables.length
  const visibles = miembrosVisibles ?? grupo.miembros

  return (
    <li className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 px-4 py-5 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-x-5 sm:px-6">
      {/* Número de grupo: indica el orden de exposición y se vuelve verde
          cuando todos los integrantes tienen nota. */}
      <p
        aria-hidden="true"
        className={`font-display text-[2.25rem] font-extrabold leading-[0.9] tracking-[-0.04em] tabular-nums sm:text-5xl ${
          completo
            ? 'text-sice-green dark:text-emerald-400'
            : 'text-ink dark:text-slate-100'
        }`}
      >
        {grupo.numero}
      </p>

      <div className="min-w-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-base leading-snug sm:text-[1.0625rem]">
              <span className="sr-only">Grupo {grupo.numero}: </span>
              {grupo.tema}
            </h2>
            <div className="mt-2 flex items-center gap-2.5">
              <div
                className="flex gap-1"
                role="img"
                aria-label={`${calificados} de ${evaluables.length} integrantes calificados`}
              >
                {estados.map(({ miembro, estado }) => (
                  <span
                    key={miembro.usuarioId}
                    className={`h-1.5 w-5 rounded-full ${COLOR_SEGMENTO[estado]}`}
                  />
                ))}
              </div>
              <p className="text-xs text-ink-soft tabular-nums">
                {completo
                  ? 'Todos calificados'
                  : `${calificados} de ${evaluables.length} calificados`}
              </p>
            </div>
          </div>

          {usaCoevaluacion && (
            <div className="flex flex-shrink-0 items-center gap-2.5">
              <span className="text-xs font-semibold text-ink-mid">
                Coevaluación
                {esModificado && (
                  <span
                    className="ml-1.5 inline-block h-2 w-2 rounded-full bg-amber-500 align-middle"
                    title="Cambio sin guardar"
                  >
                    <span className="sr-only">(sin guardar)</span>
                  </span>
                )}
              </span>
              <Interruptor
                activo={grupo.coevaluacionHabilitada}
                onChange={valor => onToggleCheck(grupo.id, valor)}
                disabled={disabledCoevaluacion}
                etiqueta={
                  grupo.coevaluacionHabilitada
                    ? `Cerrar la coevaluación del grupo ${grupo.numero}`
                    : `Abrir la coevaluación del grupo ${grupo.numero} tras su exposición`
                }
              />
            </div>
          )}
        </div>

        <ul className="mt-4 divide-y divide-black/[0.06] border-y border-black/[0.06] dark:divide-white/[0.07] dark:border-white/[0.07]">
          {visibles.map(m => {
            const nota = mapaNotas.get(m.usuarioId)
            const estado = estadoCalificacion(nota)
            const califPrevia =
              nota?.calificacionOtroRol ?? mapaCalif.get(m.usuarioId)?.[0]
            const coevaluado = nota?.coevaluado === true
            const bloqueado = Boolean(m.coevaluacionBloqueada)
            const cambiandoBloqueo = Boolean(bloqueoEnCurso?.(m.usuarioId))
            const rol = m.rolGrupo === 'evaluador' ? 'Evaluador' : 'Expositor'

            const acciones = [
              {
                label: 'Ver detalles',
                descripcion: 'Desglose de la nota docente, coevaluación y autoevaluación.',
                icon: <VisibilityIcon />,
                onClick: () =>
                  setDetalle({
                    nombre: m.nombre,
                    nota,
                    usuarioId: m.usuarioId,
                    rolGrupo: m.rolGrupo,
                    lider: Boolean(m.lider),
                    bloqueado
                  })
              }
            ]
            if (usaCoevaluacion) {
              acciones.push(
                bloqueado
                  ? {
                      label: 'Desbloquear coevaluación',
                      descripcion:
                        'Sus compañeros podrán volver a coevaluarlo.',
                      icon: <LockOpenIcon />,
                      disabled: cambiandoBloqueo,
                      onClick: () => onToggleBloqueo(m)
                    }
                  : {
                      label: 'Bloquear coevaluación',
                      descripcion:
                        'Para quien no expuso con su grupo. Nadie podrá coevaluarlo y ese componente contará 0.',
                      icon: <LockIcon />,
                      peligro: true,
                      disabled: cambiandoBloqueo,
                      onClick: () => onToggleBloqueo(m)
                    }
              )
            }

            return (
              <li
                key={m.usuarioId}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_5.5rem_auto]"
              >
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <p className="text-sm font-semibold leading-snug break-words">
                    {m.nombre}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-soft">
                    <span>
                      {rol}
                      {m.lider ? ', líder' : ''}
                    </span>
                    {bloqueado && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-sice-red dark:text-red-300">
                        <LockIcon style={{ width: '0.8rem', height: '0.8rem' }} />
                        Coevaluación bloqueada
                      </span>
                    )}
                    {!bloqueado && coevaluado && (
                      <span className="font-semibold text-gold dark:text-blue-300">
                        Coevaluado por todos
                      </span>
                    )}
                  </p>
                </div>

                <p className="col-start-1 row-start-2 text-sm tabular-nums sm:col-start-2 sm:row-start-1 sm:text-right">
                  {estado === 'calificado' && (
                    <span className="font-bold text-ink dark:text-slate-100">
                      {nota.calificacionActual.puntaje}
                      <span className="ml-0.5 text-xs font-medium text-ink-soft">
                        pts
                      </span>
                    </span>
                  )}
                  {estado === 'previa' && califPrevia && (
                    <span
                      className="font-semibold text-sice-amber dark:text-amber-300"
                      title="Nota registrada con la rúbrica de otro rol. Califícalo de nuevo con la rúbrica de su rol actual."
                    >
                      {califPrevia.puntaje}
                      <span className="ml-0.5 text-xs font-medium">
                        pts, previa
                      </span>
                    </span>
                  )}
                  {estado === 'pendiente' && (
                    <span className="text-ink-soft" aria-label="Sin nota">
                      —
                    </span>
                  )}
                  {estado === 'no-aplica' && (
                    <span className="text-xs text-ink-soft">No aplica</span>
                  )}
                </p>

                <div className="col-start-2 row-start-2 flex items-center justify-end gap-1 sm:col-start-3 sm:row-start-1">
                  {estado === 'calificado' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        onCalificar(m.usuarioId, m.nombre, m.rolGrupo)
                      }
                      aria-label={`Editar la calificación de ${m.nombre}`}
                    >
                      <EditIcon style={{ width: '0.95rem', height: '0.95rem' }} />
                      Editar
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        onCalificar(m.usuarioId, m.nombre, m.rolGrupo)
                      }
                      aria-label={`Calificar a ${m.nombre}`}
                    >
                      Calificar
                    </Button>
                  )}
                  <MenuAcciones
                    etiqueta={`Más acciones para ${m.nombre}`}
                    items={acciones}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      {detalle && (
        <DetalleCalificacionModal
          grupo={grupo}
          detalle={detalle}
          onCerrar={cerrarDetalle}
          onVerAutoevaluacion={onVerAutoevaluacion}
          onCalificar={onCalificar}
        />
      )}
    </li>
  )
}
