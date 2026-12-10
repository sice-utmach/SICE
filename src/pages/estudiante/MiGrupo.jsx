import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  asignarEstudianteGrupo,
  etiquetaHemisemestre,
  obtenerGruposConDetalle,
  obtenerCalificacionesDocente,
  obtenerUsoEvaluador
} from '../../lib/data.js'
import {
  Aviso,
  Interruptor,
  LoadingSkeleton
} from '../../components/ui/index.jsx'
import { notificar } from '../../lib/notifications.js'
import { useRealtimeRefresh } from '../../lib/realtime.js'
import TarjetaAsignacionGrupo from '../../components/estudiante/TarjetaAsignacionGrupo.jsx'

export default function MiGrupo() {
  const { perfil } = useAuth()
  const { contexto, hemisemestreActivo, hemisemestres, recargarContexto } =
    useOutletContext()
  const [grupos, setGrupos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [grupoGuardandoId, setGrupoGuardandoId] = useState(null)
  const [error, setError] = useState('')
  const [exito, setExito] = useState('')
  const [borradores, setBorradores] = useState({})
  // hemisemestreId → si usa el rol evaluador.
  const [usoEvaluador, setUsoEvaluador] = useState(new Map())

  // Por defecto la elección se aplica en ambos hemisemestres, salvo que el
  // estudiante ya tenga asignaciones distintas en cada uno.
  const otroHemi = (hemisemestres ?? []).find(
    h => h.id !== hemisemestreActivo?.id
  )
  const puedeAplicarAmbos = otroHemi?.estado_asignacion !== 'finalizada'
  const membresiaOtroHemi = otroHemi
    ? contexto?.membresias?.[otroHemi.id]
    : null
  const asignacionCompartida = mismaMembresia(
    contexto?.membresias?.[hemisemestreActivo?.id],
    membresiaOtroHemi
  )
  const [aplicarAmbos, setAplicarAmbos] = useState(asignacionCompartida)
  useEffect(() => {
    setAplicarAmbos(asignacionCompartida)
  }, [hemisemestreActivo?.id, asignacionCompartida])

  const realtimeSubscriptions = useMemo(
    () => [
      { event: '*', schema: 'public', table: 'grupo_miembros' },
      { event: '*', schema: 'public', table: 'grupos' },
      { event: '*', schema: 'public', table: 'grupo_temas' },
      {
        event: '*',
        schema: 'public',
        table: 'hemisemestres',
        filter: `paralelo_id=eq.${contexto?.paraleloId}`
      }
    ],
    [contexto?.paraleloId]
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
    onChange: ({ silent } = {}) =>
      Promise.all([cargar(silent), recargarContexto?.(false)])
  })

  async function cargar(silenciosa = false) {
    if (!silenciosa) setCargando(true)
    setError('')
    try {
      const [nuevosGrupos, uso] = await Promise.all([
        obtenerGruposConDetalle(contexto.paraleloId, hemisemestreActivo.id),
        obtenerUsoEvaluador((hemisemestres ?? []).map(h => h.id))
      ])
      setGrupos(nuevosGrupos)
      setUsoEvaluador(uso)
      setBorradores(
        Object.fromEntries(
          nuevosGrupos.map(grupo => {
            const miembro = grupo.miembros.find(m => m.usuarioId === perfil?.id)
            return [
              grupo.id,
              {
                rol: miembro?.rolGrupo ?? 'expositor',
                lider: miembro?.lider ?? false
              }
            ]
          })
        )
      )
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  const miGrupo = useMemo(
    () =>
      grupos.find(g => g.miembros.some(m => m.usuarioId === perfil?.id)) ??
      null,
    [grupos, perfil?.id]
  )
  const abierta = hemisemestreActivo?.estado_asignacion !== 'finalizada'
  // El rol evaluador solo se ofrece si todos los hemisemestres destino lo usan.
  const hemisDestinoVista =
    (aplicarAmbos && puedeAplicarAmbos) || !otroHemi
      ? hemisemestres ?? []
      : [hemisemestreActivo]
  const permiteEvaluador = hemisDestinoVista.every(
    h => !h || usoEvaluador.get(h.id) !== false
  )

  async function guardarAsignacion(grupoId) {
    const borrador = borradores[grupoId] ?? {
      rol: 'expositor',
      lider: false
    }
    setGrupoGuardandoId(grupoId)
    setError('')
    setExito('')
    try {
      const hemisemestresDestino =
        (aplicarAmbos && puedeAplicarAmbos) || !otroHemi
          ? hemisemestres ?? []
          : [hemisemestreActivo]
      const rolesCalificados = []
      for (const hemi of hemisemestresDestino) {
        const membresia = contexto.membresias?.[hemi.id]
        if (membresia?.rolGrupo === borrador.rol) continue
        const calificaciones = await obtenerCalificacionesDocente(
          perfil.id,
          hemi.id
        )
        if (calificaciones.length > 0) rolesCalificados.push(hemi.nombre)
      }

      if (
        rolesCalificados.length > 0 &&
        !window.confirm(
          `Ya tienes una calificación docente en ${rolesCalificados.join(', ')}. ` +
            'El cambio de rol conservará esa nota con su rúbrica original y el docente será avisado. ¿Deseas continuar?'
        )
      ) {
        return
      }

      await asignarEstudianteGrupo({
        paraleloId: contexto.paraleloId,
        grupoId,
        rolGrupo: borrador.rol,
        lider: borrador.lider,
        hemisemestreId:
          (aplicarAmbos && puedeAplicarAmbos) || !otroHemi
            ? null
            : hemisemestreActivo.id
      })
      await Promise.all([cargar(true), recargarContexto?.(false)])
      setExito('Tu asignación se guardó correctamente.')
      notificar.exito('Tu asignación se guardó correctamente.')
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGrupoGuardandoId(null)
    }
  }

  function actualizarBorrador(grupoId, cambios) {
    setBorradores(prev => ({
      ...prev,
      [grupoId]: {
        ...(prev[grupoId] ?? { rol: 'expositor', lider: false }),
        ...cambios
      }
    }))
  }

  if (cargando)
    return (
      <LoadingSkeleton
        variant="mi-grupo"
        conAsignacion={Boolean(contexto?.grupoId)}
        abierta={abierta}
        conAplicarAmbos={abierta && Boolean(otroHemi) && puedeAplicarAmbos}
      />
    )
  if (error && grupos.length === 0) return <Aviso variant="red">{error}</Aviso>
  if (!contexto)
    return (
      <Aviso>
        Todavía no estás matriculado en ningún paralelo. Consulta con tu
        profesor.
      </Aviso>
    )

  const yo = miGrupo ? miembroActual(miGrupo, perfil?.id) : null
  const grupoOtroHemi = membresiaOtroHemi
    ? grupos.find(g => g.id === membresiaOtroHemi.grupoId)
    : null

  return (
    <div>
      <div className="mb-7">
        <h1>Mi grupo</h1>
        <p className="text-sm text-ink-soft mt-1">
          {[hemisemestreActivo?.nombre, contexto.etiqueta]
            .filter(Boolean)
            .join(', ')}
        </p>
        <p className="text-sm text-ink-mid leading-relaxed mt-3 max-w-[64ch]">
          {abierta
            ? 'Elige un grupo, tu rol y si serás su líder. Puedes cambiar tu elección mientras el docente mantenga abierta la asignación.'
            : 'El docente cerró la asignación de grupos de este hemisemestre. Ya no puedes cambiar de grupo ni de rol.'}
        </p>
      </div>

      {error && <Aviso variant="red">{error}</Aviso>}
      {exito && (
        <Aviso variant="green" dismissible>
          {exito}
        </Aviso>
      )}

      {/* Asignación actual */}
      <section
        aria-label="Tu asignación actual"
        className="mb-8 flex items-center gap-5 border-l-[3px] border-gold dark:border-blue-400 pl-5 py-1"
      >
        {miGrupo ? (
          <>
            <span
              aria-hidden="true"
              className="font-cifra font-semibold text-[4rem] leading-[0.8] tabular-nums text-gold dark:text-blue-400"
            >
              {miGrupo.numero}
            </span>
            <div className="min-w-0">
              <p className="text-base text-ink leading-snug">
                Estás en el <strong>grupo {miGrupo.numero}</strong> como{' '}
                <strong>{rolTexto(yo?.rolGrupo)}</strong>
                {yo?.lider && (
                  <>
                    {' '}
                    y eres su <strong>líder</strong>
                  </>
                )}
                .
              </p>
              <p className="text-sm text-ink-soft mt-0.5 break-words">
                {miGrupo.tema}
              </p>
              {otroHemi && !asignacionCompartida && (
                <p className="text-xs text-ink-soft mt-2">
                  {membresiaOtroHemi
                    ? `En ${etiquetaHemisemestre(otroHemi)} estás en el grupo ${
                        grupoOtroHemi?.numero ?? '?'
                      } como ${rolTexto(membresiaOtroHemi.rolGrupo)}${
                        membresiaOtroHemi.lider ? ' y líder' : ''
                      }.`
                    : `En ${etiquetaHemisemestre(otroHemi)} todavía no tienes grupo.`}
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="text-base text-ink leading-snug">
            {abierta
              ? 'Todavía no tienes grupo en este hemisemestre. Elige uno de la lista.'
              : 'No tienes grupo en este hemisemestre y la asignación está cerrada. Consulta con tu docente.'}
          </p>
        )}
      </section>

      {abierta && otroHemi && puedeAplicarAmbos && (
        <label className="flex items-center gap-3 mb-5 cursor-pointer text-sm text-ink-mid">
          <Interruptor
            activo={aplicarAmbos}
            onChange={setAplicarAmbos}
            etiqueta={`Aplicar mi elección también en ${etiquetaHemisemestre(otroHemi)}`}
          />
          Aplicar mi elección también en {etiquetaHemisemestre(otroHemi)}
        </label>
      )}
      {abierta && otroHemi && !puedeAplicarAmbos && (
        <p className="mb-5 text-xs text-ink-soft">
          La asignación de {etiquetaHemisemestre(otroHemi)} ya está cerrada;
          los cambios se aplicarán solo a{' '}
          {etiquetaHemisemestre(hemisemestreActivo)}.
        </p>
      )}

      {grupos.length === 0 ? (
        <p className="text-sm text-ink-soft">
          El docente todavía no ha creado grupos en este hemisemestre.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {grupos.map(grupo => {
            const borrador = borradores[grupo.id] ?? {
              rol: 'expositor',
              lider: false
            }
            const soyMiembro = grupo.miembros.some(
              m => m.usuarioId === perfil?.id
            )
            return (
              <TarjetaAsignacionGrupo
                key={grupo.id}
                grupo={grupo}
                borrador={borrador}
                abierta={abierta}
                soyMiembro={soyMiembro}
                usuarioId={perfil?.id}
                guardando={grupoGuardandoId !== null}
                onActualizar={cambios => actualizarBorrador(grupo.id, cambios)}
                onGuardar={() => guardarAsignacion(grupo.id)}
                permiteEvaluador={permiteEvaluador}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

const rolTexto = rol => (rol === 'evaluador' ? 'evaluador' : 'expositor')

function miembroActual(grupo, usuarioId) {
  return grupo.miembros.find(m => m.usuarioId === usuarioId)
}

function mismaMembresia(a, b) {
  if (!a && !b) return true
  if (!a || !b) return false
  return (
    a.grupoId === b.grupoId &&
    a.rolGrupo === b.rolGrupo &&
    Boolean(a.lider) === Boolean(b.lider)
  )
}
