import { useEffect, useMemo, useRef, useState } from 'react'
import {
  obtenerEstudiantesSinGrupo,
  obtenerGruposBase,
  eliminarGrupo,
  agregarIntegranteGrupo,
  moverIntegrante,
  actualizarTemaGrupo,
  actualizarRolesGrupo,
  etiquetaHemisemestre,
  obtenerUsoEvaluador
} from '../../../lib/data.js'
import {
  Button,
  Aviso,
  Spinner,
  Input,
  Select,
  MenuAcciones
} from '../../../components/ui/index.jsx'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import EditIcon from '@mui/icons-material/Edit'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import PersonAddIcon from '@mui/icons-material/PersonAdd'
import DeleteIcon from '@mui/icons-material/Delete'
import SaveIcon from '@mui/icons-material/Save'
import RefreshIcon from '@mui/icons-material/Refresh'
import { useRealtimeRefresh } from '../../../lib/realtime.js'
import BuilderNuevoGrupo from '../../../components/profesor/admin/BuilderNuevoGrupo.jsx'
import { notificar } from '../../../lib/notifications.js'

// Firma comparable de la composición de un grupo (integrantes, rol y líder).
function firmaMiembros(miembros) {
  return (miembros ?? [])
    .map(m => `${m.usuarioId}:${m.rolGrupo}:${m.lider ? 1 : 0}`)
    .sort()
    .join('|')
}

function mismosIntegrantes(a, b) {
  const idsA = new Set((a ?? []).map(m => m.usuarioId))
  const idsB = new Set((b ?? []).map(m => m.usuarioId))
  return idsA.size === idsB.size && [...idsA].every(id => idsB.has(id))
}

export default function StepGrupos({
  paraleloId,
  paralelos,
  hemisemestres,
  hemisemestreActivo,
  onRetroceder
}) {
  const [sinGrupoPorHemi, setSinGrupoPorHemi] = useState(new Map())
  const [gruposBase, setGruposBase] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [modoEditar, setModoEditar] = useState(null) // grupoId del grupo en edición de tema
  const [modoEditarRoles, setModoEditarRoles] = useState(null)
  const [modoMover, setModoMover] = useState(null) // { usuarioId, grupoOrigenId }
  const [modoAgregar, setModoAgregar] = useState(null)
  const [actualizando, setActualizando] = useState(false)
  // hemisemestreId → si usa el rol evaluador (configuración del hemisemestre).
  const [usoEvaluador, setUsoEvaluador] = useState(new Map())
  const cargarVersionRef = useRef(0)
  const operacionEnProgresoRef = useRef(false)
  const paraleloActual = paralelos.find(
    p => (p.id ?? p.paraleloId) === paraleloId
  )
  const catalogoFijo = [
    'Sistemas Digitales',
    'Plataformas de Hardware'
  ].includes(paraleloActual?.materiaNombre)

  // Hemisemestre en edición: el seleccionado en el sidebar de la Shell. Si
  // Admin trabaja con otro paralelo, se usa el hemi del mismo orden.
  const hemiActual =
    hemisemestres.find(h => h.id === hemisemestreActivo?.id) ??
    hemisemestres.find(h => h.orden === hemisemestreActivo?.orden) ??
    hemisemestres[0] ??
    null
  const otroHemi = hemisemestres.find(h => h.id !== hemiActual?.id) ?? null
  const claveHemisemestres = hemisemestres.map(h => h.id).join(',')

  const sinGrupo = sinGrupoPorHemi.get(hemiActual?.id) ?? []
  const sinGrupoOtroHemi = otroHemi
    ? (sinGrupoPorHemi.get(otroHemi.id) ?? [])
    : []

  // Vista del hemisemestre activo: `miembros` es la membresía de ese hemi.
  const grupos = useMemo(
    () =>
      gruposBase.map(g => {
        const miembros = g.miembrosPorHemi?.[hemiActual?.id] ?? []
        const miembrosOtroHemi = otroHemi
          ? (g.miembrosPorHemi?.[otroHemi.id] ?? [])
          : null
        return {
          ...g,
          miembros,
          miembrosOtroHemi,
          sincronizado:
            !otroHemi ||
            firmaMiembros(miembros) === firmaMiembros(miembrosOtroHemi)
        }
      }),
    [gruposBase, hemiActual?.id, otroHemi?.id]
  )

  function hemisDestino(aplicarAmbos) {
    return aplicarAmbos && otroHemi ? [hemiActual, otroHemi] : [hemiActual]
  }

  // El rol evaluador solo se ofrece si todos los hemisemestres afectados lo usan.
  function permiteEvaluador(aplicarAmbos) {
    return hemisDestino(aplicarAmbos).every(
      h => !h || usoEvaluador.get(h.id) !== false
    )
  }

  const siguienteNumero = useMemo(() => {
    if (grupos.length === 0) return 1
    const nums = grupos
      .map(g => Number(g.numero))
      .filter(n => Number.isInteger(n) && n > 0)
    return nums.length > 0 ? Math.max(...nums) + 1 : 1
  }, [grupos])

  const realtimeSubscriptions = useMemo(
    () => [
      {
        event: '*',
        schema: 'public',
        table: 'matriculas',
        filter: paraleloId ? `paralelo_id=eq.${paraleloId}` : undefined
      },
      {
        event: '*',
        schema: 'public',
        table: 'grupos',
        filter: paraleloId ? `paralelo_id=eq.${paraleloId}` : undefined
      },
      { event: '*', schema: 'public', table: 'grupo_miembros' },
      { event: '*', schema: 'public', table: 'grupo_temas' }
    ],
    [paraleloId]
  )

  useEffect(() => {
    cargar()
  }, [paraleloId, claveHemisemestres])

  // Los paneles abiertos corresponden a un hemisemestre concreto.
  useEffect(() => {
    setModoEditarRoles(null)
    setModoMover(null)
    setModoAgregar(null)
  }, [hemiActual?.id])

  const hayFormularioAbierto = Boolean(
    modoEditar || modoEditarRoles || modoMover || modoAgregar
  )

  useRealtimeRefresh({
    subscriptions: realtimeSubscriptions,
    // En pausa mientras hay un formulario abierto, para no perder lo escrito.
    enabled: Boolean(paraleloId && !hayFormularioAbierto),
    debounceMs: 500,
    onChange: ({ silent } = {}) => {
      if (operacionEnProgresoRef.current) return
      cargar(silent)
    }
  })

  async function cargar(silenciosa = false) {
    const version = ++cargarVersionRef.current
    if (!silenciosa) setCargando(true)
    setError('')
    try {
      const [sg, gs, uso] = await Promise.all([
        obtenerEstudiantesSinGrupo(paraleloId, hemisemestres),
        obtenerGruposBase(paraleloId),
        obtenerUsoEvaluador(hemisemestres.map(h => h.id))
      ])
      if (version !== cargarVersionRef.current) return
      setUsoEvaluador(uso)

      // Deduplicar grupos defensivamente por id y ordenar por número
      const mapaGrupos = new Map()
      for (const g of gs) {
        if (!mapaGrupos.has(g.id)) {
          mapaGrupos.set(g.id, g)
        }
      }
      const gruposFinales = [...mapaGrupos.values()].sort(
        (a, b) => a.numero - b.numero
      )

      // Garantizar consistencia: ningún estudiante asignado a un grupo en un
      // hemisemestre debe aparecer como sin grupo en ese hemisemestre.
      const sinGrupoFinal = new Map(
        hemisemestres.map(h => {
          const idsConGrupo = new Set(
            gruposFinales.flatMap(g =>
              (g.miembrosPorHemi?.[h.id] ?? []).map(m => m.usuarioId)
            )
          )
          return [
            h.id,
            (sg.get(h.id) ?? []).filter(
              est => !idsConGrupo.has(est.usuarioId)
            )
          ]
        })
      )

      setSinGrupoPorHemi(sinGrupoFinal)
      setGruposBase(gruposFinales)
    } catch (e) {
      if (version === cargarVersionRef.current) {
        setError(e.message)
        notificar.error(e)
      }
    } finally {
      if (version === cargarVersionRef.current) {
        setCargando(false)
      }
    }
  }

  async function handleActualizarManual() {
    setActualizando(true)
    try {
      await cargar(true)
    } finally {
      setActualizando(false)
    }
  }

  if (cargando)
    return (
      <div className="flex items-center justify-center gap-2 h-64 text-sm text-ink-soft">
        <Spinner className="w-4 h-4" /> Cargando…
      </div>
    )

  const totalAsignados = grupos.reduce((t, g) => t + g.miembros.length, 0)

  return (
    <div className="flex flex-col gap-4">
      {/* Resumen del hemisemestre que se está editando */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3>Grupos de {hemiActual?.nombre ?? 'este hemisemestre'}</h3>
          <p className="mt-1 text-sm text-ink-mid">
            <span className="tabular-nums">{grupos.length}</span>{' '}
            {grupos.length === 1 ? 'grupo' : 'grupos'} con{' '}
            <span className="tabular-nums">{totalAsignados}</span>{' '}
            {totalAsignados === 1 ? 'estudiante' : 'estudiantes'}.{' '}
            {sinGrupo.length > 0 ? (
              <strong className="font-semibold text-sice-amber dark:text-amber-300">
                {sinGrupo.length === 1
                  ? 'Falta 1 estudiante por asignar.'
                  : `Faltan ${sinGrupo.length} estudiantes por asignar.`}
              </strong>
            ) : (
              grupos.length > 0 && (
                <strong className="font-semibold text-sice-green dark:text-emerald-400">
                  Todos los matriculados tienen grupo.
                </strong>
              )
            )}
          </p>
          {otroHemi && (
            <p className="mt-1 max-w-prose text-xs text-ink-soft">
              Los cambios se aplican a {etiquetaHemisemestre(hemiActual)}. Para
              ver {etiquetaHemisemestre(otroHemi)}, cámbialo en el menú lateral.
            </p>
          )}
          {catalogoFijo && (
            <p className="mt-1 max-w-prose text-xs text-ink-soft">
              Esta materia usa siete grupos con temas fijos. Los estudiantes
              eligen su grupo desde «Mi grupo» mientras la elección esté
              abierta.
            </p>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={handleActualizarManual}
          disabled={cargando || actualizando}
          title="Volver a cargar grupos y estudiantes sin grupo"
          className="self-start shrink-0"
        >
          <RefreshIcon
            className={actualizando ? 'animate-spin' : ''}
            style={{ width: '1rem', height: '1rem' }}
          />
          Actualizar
        </Button>
      </div>

      {error && (
        <Aviso variant="red" dismissible>
          {error}
        </Aviso>
      )}

      {/* Builder: crear nuevo grupo */}
      {!catalogoFijo && sinGrupo.length > 0 && (
        <BuilderNuevoGrupo
          sinGrupo={sinGrupo}
          sinGrupoOtroHemi={sinGrupoOtroHemi}
          hemiActual={hemiActual}
          otroHemi={otroHemi}
          siguienteNumero={siguienteNumero}
          paraleloId={paraleloId}
          hemisemestres={hemisemestres}
          permiteEvaluador={permiteEvaluador}
          onOperacionInicio={() => {
            operacionEnProgresoRef.current = true
          }}
          onOperacionFin={() => {
            operacionEnProgresoRef.current = false
          }}
          onCreado={() => cargar(true)}
          onError={mensaje => {
            setError(mensaje)
            notificar.error(mensaje)
          }}
        />
      )}

      {grupos.length === 0 && sinGrupo.length === 0 && (
        <div className="rounded-DEFAULT border border-dashed border-black/15 px-6 py-10 text-center">
          <p className="text-sm font-semibold text-ink">
            Este paralelo todavía no tiene estudiantes matriculados.
          </p>
          <button
            type="button"
            onClick={onRetroceder}
            className="mt-2 rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300"
          >
            Importar estudiantes
          </button>
        </div>
      )}

      {/* Lista de grupos existentes */}
      {grupos.length > 0 && (
        <ol className="divide-y divide-black/[0.07] rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:divide-white/10 dark:border-white/10">
          {grupos.map(g => (
            <TarjetaGrupo
              key={g.id}
              grupo={g}
              grupos={grupos}
              estudiantesDisponibles={sinGrupo}
              estudiantesDisponiblesOtroHemi={sinGrupoOtroHemi}
              hemisemestres={hemisemestres}
              hemiActual={hemiActual}
              otroHemi={otroHemi}
              modoEditar={modoEditar === g.id}
              modoEditarRoles={modoEditarRoles === g.id}
              modoAgregar={modoAgregar === g.id}
              modoMover={modoMover?.grupoOrigenId === g.id ? modoMover : null}
              catalogoFijo={catalogoFijo}
              permiteEvaluador={permiteEvaluador}
              onEditarTema={() => setModoEditar(g.id)}
              onCerrarEditar={() => setModoEditar(null)}
              onEditarRoles={() => setModoEditarRoles(g.id)}
              onCerrarEditarRoles={() => setModoEditarRoles(null)}
              onIniciarAgregar={() => setModoAgregar(g.id)}
              onCerrarAgregar={() => setModoAgregar(null)}
              onDeshacer={async () => {
                operacionEnProgresoRef.current = true
                try {
                  await eliminarGrupo(g.id)
                  await cargar(true)
                  notificar.exito(`Grupo ${g.numero} deshecho correctamente.`)
                } catch (e) {
                  setError(e.message)
                  notificar.error(e)
                } finally {
                  operacionEnProgresoRef.current = false
                }
              }}
              onAgregar={async (usuarioId, rolGrupo, aplicarAmbos) => {
                operacionEnProgresoRef.current = true
                try {
                  await agregarIntegranteGrupo({
                    grupoId: g.id,
                    usuarioId,
                    rolGrupo,
                    hemisemestres: hemisDestino(aplicarAmbos)
                  })
                  setModoAgregar(null)
                  await cargar(true)
                } catch (e) {
                  setError(e.message)
                  notificar.error(e)
                } finally {
                  operacionEnProgresoRef.current = false
                }
              }}
              onIniciarMover={usuarioId =>
                setModoMover({ usuarioId, grupoOrigenId: g.id })
              }
              onCancelarMover={() => setModoMover(null)}
              onMoverA={async (
                grupoDestinoId,
                rolGrupo,
                nuevoLiderOrigenId,
                nuevoEvaluadorOrigenId,
                aplicarAmbos
              ) => {
                operacionEnProgresoRef.current = true
                try {
                  await moverIntegrante({
                    usuarioId: modoMover.usuarioId,
                    grupoOrigenId: modoMover.grupoOrigenId,
                    grupoDestinoId,
                    rolGrupo,
                    nuevoLiderOrigenId,
                    nuevoEvaluadorOrigenId,
                    hemisemestres: hemisDestino(aplicarAmbos)
                  })
                  setModoMover(null)
                  await cargar(true)
                } catch (e) {
                  setError(e.message)
                  notificar.error(e)
                } finally {
                  operacionEnProgresoRef.current = false
                }
              }}
              onTemaGuardado={() => cargar(true)}
              onError={mensaje => {
                setError(mensaje)
                notificar.error(mensaje)
              }}
            />
          ))}
        </ol>
      )}

      <div className="flex justify-start">
        <Button variant="ghost" onClick={onRetroceder}>
          <ArrowBackIcon style={{ width: '1rem', height: '1rem' }} />
          Estudiantes
        </Button>
      </div>
    </div>
  )
}

// Casilla "Aplicar también en Hemi N". Si la operación no puede replicarse
// en el otro hemisemestre, se muestra deshabilitada con el motivo.
function CheckOtroHemi({ otroHemi, checked, onChange, disponible, motivo }) {
  if (!otroHemi) return null
  return (
    <div className="mt-3">
      <label
        className={`inline-flex items-center gap-2 text-xs font-semibold ${
          disponible
            ? 'text-ink-mid cursor-pointer'
            : 'text-ink-soft opacity-70 cursor-not-allowed'
        }`}
      >
        <input
          type="checkbox"
          checked={disponible && checked}
          disabled={!disponible}
          onChange={e => onChange(e.target.checked)}
          className="w-3.5 h-3.5 accent-gold"
        />
        Aplicar también en {etiquetaHemisemestre(otroHemi)}
      </label>
      {!disponible && motivo && (
        <p className="text-xs text-ink-soft mt-1">{motivo}</p>
      )}
    </div>
  )
}

// ---- Tarjeta de grupo existente (editar tema / mover integrante) ----
function TarjetaGrupo({
  grupo,
  grupos,
  estudiantesDisponibles,
  estudiantesDisponiblesOtroHemi,
  hemisemestres,
  hemiActual,
  otroHemi,
  modoEditar,
  modoEditarRoles,
  modoMover,
  modoAgregar,
  catalogoFijo,
  permiteEvaluador = () => true,
  onEditarTema,
  onCerrarEditar,
  onEditarRoles,
  onCerrarEditarRoles,
  onIniciarAgregar,
  onCerrarAgregar,
  onDeshacer,
  onAgregar,
  onIniciarMover,
  onCancelarMover,
  onMoverA,
  onTemaGuardado,
  onError
}) {
  const [temas, setTemas] = useState(
    // Inicializa con el primer miembro de grupo_temas si lo hay
    // (en StepGrupos no lo traemos; se edita por separado)
    {}
  )
  const [guardandoTema, setGuardandoTema] = useState(false)
  const [roles, setRoles] = useState({})
  const [guardandoRoles, setGuardandoRoles] = useState(false)
  const [errorRoles, setErrorRoles] = useState('')
  const [estudianteAgregar, setEstudianteAgregar] = useState('')
  const [rolAgregar, setRolAgregar] = useState('expositor')
  const [guardandoAgregar, setGuardandoAgregar] = useState(false)
  const [errorAgregar, setErrorAgregar] = useState('')
  const [confirmandoDeshacer, setConfirmandoDeshacer] = useState(false)
  const [guardandoDeshacer, setGuardandoDeshacer] = useState(false)
  // "Aplicar también en el otro hemi": por defecto activo si el grupo
  // sigue siendo igual en ambos hemisemestres.
  const [rolesAmbos, setRolesAmbos] = useState(grupo.sincronizado)
  const [agregarAmbos, setAgregarAmbos] = useState(grupo.sincronizado)
  const [moverAmbos, setMoverAmbos] = useState(grupo.sincronizado)

  // Para el diálogo de mover
  const [grupoDestino, setGrupoDestino] = useState('')
  const [rolDestino, setRolDestino] = useState('expositor')
  const [nuevoLiderOrigenId, setNuevoLiderOrigenId] = useState('')
  const [nuevoEvaluadorOrigenId, setNuevoEvaluadorOrigenId] = useState('')
  const [errorMovimiento, setErrorMovimiento] = useState('')

  useEffect(() => {
    setGrupoDestino('')
    setRolDestino('expositor')
    setNuevoLiderOrigenId('')
    setNuevoEvaluadorOrigenId('')
    setErrorMovimiento('')
    setMoverAmbos(grupo.sincronizado)
  }, [modoMover?.usuarioId])

  useEffect(() => {
    if (modoAgregar) {
      setEstudianteAgregar('')
      setRolAgregar('expositor')
      setErrorAgregar('')
      setAgregarAmbos(grupo.sincronizado)
    }
  }, [modoAgregar])

  useEffect(() => {
    if (modoEditarRoles) {
      setRoles(
        Object.fromEntries(
          grupo.miembros.map(m => [
            m.usuarioId,
            { rolGrupo: m.rolGrupo, lider: m.lider }
          ])
        )
      )
      setErrorRoles('')
    }
  }, [modoEditarRoles, grupo.miembros])

  useEffect(() => {
    if (modoEditarRoles) setRolesAmbos(grupo.sincronizado)
  }, [modoEditarRoles])

  const nombreHemiActual = etiquetaHemisemestre(hemiActual)
  const nombreOtroHemi = otroHemi ? etiquetaHemisemestre(otroHemi) : ''

  // Roles: replicables solo si los integrantes son los mismos en ambos hemis.
  const rolesReplicables =
    Boolean(otroHemi) &&
    mismosIntegrantes(grupo.miembros, grupo.miembrosOtroHemi)
  const aplicarRolesAmbos = rolesReplicables && rolesAmbos

  // Añadir: replicable si el estudiante tampoco tiene grupo en el otro hemi.
  const agregarReplicable =
    Boolean(otroHemi) &&
    (!estudianteAgregar ||
      estudiantesDisponiblesOtroHemi.some(
        e => e.usuarioId === estudianteAgregar
      ))
  const aplicarAgregarAmbos =
    agregarReplicable && agregarAmbos && Boolean(estudianteAgregar)

  // Mover: replicable si el estudiante está en este mismo grupo en el otro hemi.
  const miembroMover = grupo.miembros.find(
    m => m.usuarioId === modoMover?.usuarioId
  )
  const miembroMoverOtroHemi = (grupo.miembrosOtroHemi ?? []).find(
    m => m.usuarioId === modoMover?.usuarioId
  )
  const moverReplicable = Boolean(otroHemi && miembroMoverOtroHemi)
  const aplicarMoverAmbos = moverReplicable && moverAmbos
  const evaluadorEnRoles = permiteEvaluador(aplicarRolesAmbos)
  const evaluadorAlAgregar = permiteEvaluador(aplicarAgregarAmbos)
  const evaluadorAlMover = permiteEvaluador(aplicarMoverAmbos)
  const requiereNuevoLider =
    miembroMover?.lider === true ||
    (aplicarMoverAmbos && miembroMoverOtroHemi?.lider === true)
  const mueveEvaluador =
    miembroMover?.rolGrupo === 'evaluador' ||
    (aplicarMoverAmbos && miembroMoverOtroHemi?.rolGrupo === 'evaluador')
  // Si se aplica en ambos, el reemplazo debe estar en el grupo en ambos hemis.
  const miembrosOrigenDisponibles = grupo.miembros.filter(
    m =>
      m.usuarioId !== modoMover?.usuarioId &&
      (!aplicarMoverAmbos ||
        (grupo.miembrosOtroHemi ?? []).some(o => o.usuarioId === m.usuarioId))
  )

  async function handleGuardarTemas() {
    setGuardandoTema(true)
    try {
      await Promise.all(
        hemisemestres.map(h =>
          temas[h.id] !== undefined
            ? actualizarTemaGrupo(grupo.id, h.id, temas[h.id])
            : Promise.resolve()
        )
      )
      onCerrarEditar()
      onTemaGuardado()
      notificar.exito('Temas del grupo guardados.')
    } catch (e) {
      onError(e.message)
      notificar.error(e)
    } finally {
      setGuardandoTema(false)
    }
  }

  async function handleGuardarRoles() {
    setGuardandoRoles(true)
    setErrorRoles('')
    try {
      await actualizarRolesGrupo(
        grupo.id,
        aplicarRolesAmbos ? [hemiActual, otroHemi] : [hemiActual],
        grupo.miembros.map(m => ({
          usuarioId: m.usuarioId,
          rolGrupo: roles[m.usuarioId]?.rolGrupo ?? m.rolGrupo,
          lider: roles[m.usuarioId]?.lider ?? m.lider
        }))
      )
      onCerrarEditarRoles()
      onTemaGuardado()
      notificar.exito(
        aplicarRolesAmbos || !otroHemi
          ? 'Roles del grupo actualizados.'
          : `Roles del grupo actualizados solo en ${nombreHemiActual}.`
      )
    } catch (e) {
      setErrorRoles(e.message)
      notificar.error(e)
    } finally {
      setGuardandoRoles(false)
    }
  }

  async function handleAgregar() {
    if (!estudianteAgregar) {
      const mensaje = 'Selecciona un estudiante.'
      setErrorAgregar(mensaje)
      notificar.aviso(mensaje)
      return
    }
    setGuardandoAgregar(true)
    setErrorAgregar('')
    try {
      await onAgregar(estudianteAgregar, rolAgregar, aplicarAgregarAmbos)
    } catch (e) {
      setErrorAgregar(e.message)
      notificar.error(e)
    } finally {
      setGuardandoAgregar(false)
    }
  }

  async function handleDeshacer() {
    setGuardandoDeshacer(true)
    try {
      await onDeshacer()
      notificar.exito(`Grupo ${grupo.numero} deshecho correctamente.`)
    } catch (e) {
      notificar.error(e)
    } finally {
      setGuardandoDeshacer(false)
      setConfirmandoDeshacer(false)
    }
  }

  const gruposDestino = grupos.filter(g => g.id !== grupo.id)
  const grupoDestinoSeleccionado = gruposDestino.find(
    g => g.id === grupoDestino
  )
  // Validación del destino en cada hemisemestre afectado.
  const miembrosDestinoPorHemi = grupoDestinoSeleccionado
    ? [
        { etiqueta: nombreHemiActual, miembros: grupoDestinoSeleccionado.miembros },
        ...(aplicarMoverAmbos
          ? [
              {
                etiqueta: nombreOtroHemi,
                miembros: grupoDestinoSeleccionado.miembrosOtroHemi ?? []
              }
            ]
          : [])
      ]
    : []
  const destinoConVariosEvaluadores = miembrosDestinoPorHemi.find(
    d =>
      d.miembros.filter(m => m.rolGrupo === 'evaluador').length +
        (rolDestino === 'evaluador' ? 1 : 0) >
      1
  )
  const destinoSinLiderUnico = miembrosDestinoPorHemi.find(
    d => d.miembros.filter(m => m.lider).length !== 1
  )
  const sufijoDestino = d =>
    aplicarMoverAmbos && d ? ` (${d.etiqueta})` : ''

  function confirmarMovimiento() {
    if (!grupoDestino) {
      setErrorMovimiento('Selecciona un grupo destino.')
      return
    }
    if (requiereNuevoLider && !nuevoLiderOrigenId) {
      setErrorMovimiento('Selecciona el nuevo líder del grupo de origen.')
      return
    }
    if (destinoSinLiderUnico) {
      setErrorMovimiento(
        `El grupo destino debe tener exactamente un líder${sufijoDestino(destinoSinLiderUnico)}.`
      )
      return
    }
    if (destinoConVariosEvaluadores) {
      setErrorMovimiento(
        `El grupo destino solo puede tener un evaluador${sufijoDestino(destinoConVariosEvaluadores)}.`
      )
      return
    }

    setErrorMovimiento('')
    onMoverA(
      grupoDestino,
      rolDestino,
      nuevoLiderOrigenId,
      nuevoEvaluadorOrigenId,
      aplicarMoverAmbos
    )
  }

  const acciones = [
    ...(estudiantesDisponibles.length > 0
      ? [
          {
            label: 'Añadir integrante',
            descripcion: `Elige entre los ${estudiantesDisponibles.length} estudiantes sin grupo.`,
            icon: <PersonAddIcon />,
            onClick: onIniciarAgregar
          }
        ]
      : []),
    {
      label: 'Cambiar roles y líder',
      icon: <EditIcon />,
      onClick: onEditarRoles
    },
    ...(!catalogoFijo
      ? [
          {
            label: 'Editar temas',
            icon: <EditIcon />,
            onClick: onEditarTema
          },
          {
            label: 'Deshacer grupo',
            descripcion:
              'Sus integrantes vuelven a quedar sin grupo en todos los hemisemestres.',
            icon: <DeleteIcon />,
            peligro: true,
            onClick: () => setConfirmandoDeshacer(true)
          }
        ]
      : [])
  ]

  const panel =
    'mb-4 rounded-sm border border-black/10 bg-surface p-4 dark:border-white/10 dark:bg-white/[0.03]'

  return (
    <li className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 px-4 py-5 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-x-5 sm:px-6">
      <p
        aria-hidden="true"
        className="font-display text-[2.25rem] font-extrabold leading-[0.9] tracking-[-0.04em] text-ink tabular-nums dark:text-slate-100 sm:text-5xl"
      >
        {grupo.numero}
      </p>
      <div className="min-w-0">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-base">Grupo {grupo.numero}</h4>
          <p className="mt-0.5 text-xs text-ink-soft">
            {grupo.miembros.length}{' '}
            {grupo.miembros.length === 1 ? 'integrante' : 'integrantes'}
            {otroHemi && !grupo.sincronizado && (
              <span
                className="ml-2 font-semibold text-sice-amber dark:text-amber-300"
                title={`Integrantes, roles o líder difieren entre ${nombreHemiActual} y ${nombreOtroHemi}`}
              >
                Distinto en {nombreOtroHemi}
              </span>
            )}
          </p>
        </div>
        <MenuAcciones
          etiqueta={`Acciones del grupo ${grupo.numero}`}
          items={acciones}
        />
      </div>

      {confirmandoDeshacer && (
        <div className="mb-4 rounded-sm border border-sice-red/25 bg-sice-red-soft p-4">
          <p className="text-sm font-semibold text-sice-red mb-1">
            ¿Deshacer el Grupo {grupo.numero}?
          </p>
          <p className="text-xs text-ink-mid leading-relaxed">
            El grupo se elimina en todos los hemisemestres. Sus estudiantes
            volverán a la lista de estudiantes sin grupo y se eliminarán sus
            temas, calificaciones y coevaluaciones asociadas.
          </p>
          <div className="flex gap-2 mt-3 justify-end">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setConfirmandoDeshacer(false)}
              disabled={guardandoDeshacer}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={handleDeshacer}
              disabled={guardandoDeshacer}
            >
              {guardandoDeshacer ? (
                <>
                  <Spinner className="w-4 h-4" /> Deshaciendo…
                </>
              ) : (
                <>
                  <DeleteIcon className="w-4 h-4" /> Confirmar
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {modoAgregar && (
        <div className={panel}>
          <p className="text-xs font-semibold text-ink-mid mb-3">
            Añadir estudiante al grupo en {nombreHemiActual}
          </p>
          {errorAgregar && <Aviso variant="red">{errorAgregar}</Aviso>}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="text-xs text-ink-soft block mb-1">
                Estudiante
              </label>
              <Select
                value={estudianteAgregar}
                onChange={e => {
                  setEstudianteAgregar(e.target.value)
                  setErrorAgregar('')
                }}
              >
                <option value="">— Seleccionar —</option>
                {estudiantesDisponibles.map(est => (
                  <option key={est.usuarioId} value={est.usuarioId}>
                    {est.nombre}
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:w-36">
              <label className="text-xs text-ink-soft block mb-1">Rol</label>
              <Select
                value={rolAgregar}
                onChange={e => setRolAgregar(e.target.value)}
              >
                <option value="expositor">Expositor</option>
                {evaluadorAlAgregar && <option value="evaluador">Evaluador</option>}
              </Select>
            </div>
            <div className="flex gap-2 sm:pb-0">
              <Button
                size="sm"
                variant="outline"
                onClick={onCerrarAgregar}
                disabled={guardandoAgregar}
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleAgregar}
                disabled={guardandoAgregar || !estudianteAgregar}
              >
                {guardandoAgregar ? (
                  <>
                    <Spinner className="w-4 h-4" /> Añadiendo…
                  </>
                ) : (
                  <>
                    <PersonAddIcon className="w-4 h-4" /> Añadir
                  </>
                )}
              </Button>
            </div>
          </div>
          <CheckOtroHemi
            otroHemi={otroHemi}
            checked={agregarAmbos}
            onChange={setAgregarAmbos}
            disponible={agregarReplicable}
            motivo={`El estudiante ya tiene grupo en ${nombreOtroHemi}; solo se añadirá en ${nombreHemiActual}.`}
          />
        </div>
      )}

      {/* Edición de temas */}
      {modoEditar && (
        <div className={panel}>
          <p className="text-xs font-semibold text-ink-mid mb-3">
            Temas por hemisemestre
          </p>
          <div className="flex flex-col gap-3">
            {hemisemestres.map((h, idx) => (
              <div key={h.id}>
                <label className="text-xs text-ink-soft block mb-1">
                  {h.orden === 1 ? 'Hemi 1' : 'Hemi 2'} — {h.nombre}
                </label>
                <Input
                  value={temas[h.id] ?? ''}
                  onChange={e =>
                    setTemas(prev => ({ ...prev, [h.id]: e.target.value }))
                  }
                  placeholder="Tema de este hemisemestre"
                />
              </div>
            ))}
          </div>
          <div className="flex gap-2 mt-3 justify-end">
            <Button size="sm" variant="outline" onClick={onCerrarEditar}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleGuardarTemas}
              disabled={guardandoTema}
            >
              {guardandoTema ? (
                'Guardando…'
              ) : (
                <>
                  <SaveIcon className="w-4 h-4" /> Guardar temas
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {modoEditarRoles && (
        <div className={panel}>
          <p className="text-xs font-semibold text-ink-mid mb-3">
            Roles y líder del grupo en {nombreHemiActual}
          </p>
          {errorRoles && <Aviso variant="red">{errorRoles}</Aviso>}
          <div className="flex flex-col gap-1.5">
            {grupo.miembros.map(m => (
              <div
                key={m.usuarioId}
                className="flex flex-wrap items-center gap-3 bg-white dark:bg-slate-700 rounded-sm px-3 py-2"
              >
                <span className="min-w-0 flex-1 text-sm font-medium break-words">
                  {m.nombre}
                </span>
                <Select
                  value={roles[m.usuarioId]?.rolGrupo ?? m.rolGrupo}
                  onChange={e =>
                    setRoles(prev => ({
                      ...prev,
                      [m.usuarioId]: {
                        ...prev[m.usuarioId],
                        rolGrupo: e.target.value
                      }
                    }))
                  }
                  className="w-32 text-xs py-1.5"
                >
                  <option value="expositor">Expositor</option>
                  {evaluadorEnRoles && <option value="evaluador">Evaluador</option>}
                </Select>
                <label className="flex items-center gap-1 text-xs text-ink-mid">
                  <input
                    type="radio"
                    name={`lider-${grupo.id}`}
                    checked={roles[m.usuarioId]?.lider ?? m.lider}
                    onChange={() =>
                      setRoles(prev => ({
                        ...prev,
                        ...Object.fromEntries(
                          grupo.miembros.map(miembro => [
                            miembro.usuarioId,
                            {
                              ...prev[miembro.usuarioId],
                              lider: miembro.usuarioId === m.usuarioId
                            }
                          ])
                        )
                      }))
                    }
                    className="accent-gold"
                  />
                  Líder
                </label>
              </div>
            ))}
          </div>
          <CheckOtroHemi
            otroHemi={otroHemi}
            checked={rolesAmbos}
            onChange={setRolesAmbos}
            disponible={rolesReplicables}
            motivo={`Los integrantes del grupo son distintos en ${nombreOtroHemi}; los roles solo se cambiarán en ${nombreHemiActual}.`}
          />
          <div className="flex gap-2 mt-3 justify-end">
            <Button size="sm" variant="outline" onClick={onCerrarEditarRoles}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleGuardarRoles}
              disabled={guardandoRoles}
            >
              {guardandoRoles ? 'Guardando…' : 'Guardar roles'}
            </Button>
          </div>
        </div>
      )}

      {/* Lista de miembros */}
      <ul className="divide-y divide-black/[0.06] border-y border-black/[0.06] dark:divide-white/[0.07] dark:border-white/[0.07]">
        {grupo.miembros.map(m => (
          <li
            key={m.usuarioId}
            className={`flex items-center gap-3 py-2 ${
              modoMover?.usuarioId === m.usuarioId
                ? '-mx-2 rounded-sm bg-gold-soft/60 px-2 dark:bg-blue-500/10'
                : ''
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-snug break-words">
                {m.nombre}
              </p>
              <p className="text-xs text-ink-soft">
                {m.rolGrupo === 'evaluador' ? 'Evaluador' : 'Expositor'}
                {m.lider ? ', líder' : ''}
              </p>
            </div>
            {gruposDestino.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onIniciarMover(m.usuarioId)}
                aria-label={`Mover a ${m.nombre} a otro grupo`}
              >
                <SwapHorizIcon style={{ width: '1rem', height: '1rem' }} />
                Mover
              </Button>
            )}
          </li>
        ))}
      </ul>

      {/* Panel de mover integrante */}
      {modoMover && (
        <div className={`${panel} mb-0 mt-3`}>
          <p className="text-xs font-semibold text-ink-mid mb-3">
            Mover <strong>{miembroMover?.nombre}</strong> a otro grupo en{' '}
            {nombreHemiActual}
          </p>
          {errorMovimiento && <Aviso variant="red">{errorMovimiento}</Aviso>}
          <div className="flex flex-col gap-3">
            <div>
              <label className="text-xs text-ink-soft block mb-1">
                Grupo destino
              </label>
              <Select
                value={grupoDestino}
                onChange={e => {
                  setGrupoDestino(e.target.value)
                  setErrorMovimiento('')
                }}
              >
                <option value="">— Seleccionar —</option>
                {gruposDestino.map(gd => (
                  <option key={gd.id} value={gd.id}>
                    Grupo {gd.numero}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="text-xs text-ink-soft block mb-1">
                Nuevo rol
              </label>
              <Select
                value={rolDestino}
                onChange={e => {
                  setRolDestino(e.target.value)
                  setErrorMovimiento('')
                }}
              >
                <option value="expositor">Expositor</option>
                {evaluadorAlMover && <option value="evaluador">Evaluador</option>}
              </Select>
            </div>
            {requiereNuevoLider && (
              <div>
                <label className="text-xs text-ink-soft block mb-1">
                  Nuevo líder del grupo de origen
                </label>
                <Select
                  value={nuevoLiderOrigenId}
                  onChange={e => {
                    setNuevoLiderOrigenId(e.target.value)
                    setErrorMovimiento('')
                  }}
                >
                  <option value="">— Seleccionar —</option>
                  {miembrosOrigenDisponibles.map(m => (
                    <option key={m.usuarioId} value={m.usuarioId}>
                      {m.nombre}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {mueveEvaluador && (
              <div>
                <label className="text-xs text-ink-soft block mb-1">
                  Nuevo evaluador del grupo de origen
                </label>
                <Select
                  value={nuevoEvaluadorOrigenId}
                  onChange={e => {
                    setNuevoEvaluadorOrigenId(e.target.value)
                    setErrorMovimiento('')
                  }}
                >
                  <option value="">— Ninguno —</option>
                  {miembrosOrigenDisponibles.map(m => (
                    <option key={m.usuarioId} value={m.usuarioId}>
                      {m.nombre}
                    </option>
                  ))}
                </Select>
                <p className="text-xs text-ink-soft mt-1">
                  Es opcional; los grupos no están obligados a tener un
                  evaluador.
                </p>
              </div>
            )}
            {grupoDestino && destinoConVariosEvaluadores && (
              <p className="text-xs text-red-700">
                El grupo destino solo puede tener un evaluador
                {sufijoDestino(destinoConVariosEvaluadores)}.
              </p>
            )}
          </div>
          <CheckOtroHemi
            otroHemi={otroHemi}
            checked={moverAmbos}
            onChange={valor => {
              setMoverAmbos(valor)
              setNuevoLiderOrigenId('')
              setNuevoEvaluadorOrigenId('')
              setErrorMovimiento('')
            }}
            disponible={moverReplicable}
            motivo={`En ${nombreOtroHemi} el estudiante pertenece a otro grupo; solo se moverá en ${nombreHemiActual}.`}
          />
          <div className="flex gap-2 mt-3 justify-end">
            <Button size="sm" variant="outline" onClick={onCancelarMover}>
              Cancelar
            </Button>
            <Button size="sm" onClick={confirmarMovimiento}>
              Confirmar
            </Button>
          </div>
        </div>
      )}
      </div>
    </li>
  )
}
