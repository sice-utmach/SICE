import { useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext, useNavigate } from 'react-router-dom'
import {
  obtenerGruposConDetalle,
  obtenerMapaCalificacionesDocente,
  obtenerPromedioCoeval,
  obtenerEstadoAsignacion,
  finalizarAsignacion,
  reabrirAsignacion,
  guardarEstadosCoevaluacion,
  actualizarBloqueoCoevaluacionEstudiante,
  obtenerEstadoAutoevaluacion,
  configurarAutoevaluacion,
  obtenerMapaAutoevaluaciones
} from '../../lib/data.js'
import {
  obtenerEvaluacionHemisemestre,
  evaluacionDeRol,
  puntajeMaximo
} from '../../lib/rubricas.js'
import { Aviso, LoadingSkeleton } from '../../components/ui/index.jsx'
import SearchIcon from '@mui/icons-material/Search'
import CloseIcon from '@mui/icons-material/Close'
import { useRealtimeRefresh } from '../../lib/realtime.js'
import GrupoCard, {
  estadoCalificacion
} from '../../components/profesor/GrupoCard.jsx'
import ControlCoevaluacion from '../../components/profesor/ControlCoevaluacion.jsx'
import PanelSesion from '../../components/profesor/PanelSesion.jsx'

// Búsqueda sin distinguir mayúsculas ni tildes.
const normalizar = texto =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const FILTROS = [
  { id: 'todos', label: 'Todos' },
  { id: 'pendientes', label: 'Por calificar' },
  { id: 'calificados', label: 'Calificados' }
]
import { notificar } from '../../lib/notifications.js'

export default function Grupos() {
  const { contexto, hemisemestreActivo } = useOutletContext()
  const navigate = useNavigate()

  const [grupos, setGrupos] = useState([])
  const [mapaCalif, setMapaCalif] = useState(new Map())
  const [mapaNotas, setMapaNotas] = useState(new Map())
  const [configuracionHemisemestre, setConfiguracionHemisemestre] =
    useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [estadoAsignacion, setEstadoAsignacion] = useState('abierta')
  const [guardandoEstado, setGuardandoEstado] = useState(false)
  const [guardandoCoeval, setGuardandoCoeval] = useState(false)
  const [estadosGuardados, setEstadosGuardados] = useState(new Map())
  // Copia síncrona de estadosGuardados para las recargas silenciosas.
  const estadosGuardadosRef = useRef(new Map())
  const [mensajeExito, setMensajeExito] = useState('')
  const [autoevaluacionHabilitada, setAutoevaluacionHabilitada] =
    useState(false)
  const [guardandoAutoevaluacion, setGuardandoAutoevaluacion] = useState(false)
  const [bloqueosEnCurso, setBloqueosEnCurso] = useState(new Set())
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const usaAsignacionAutonoma = [
    'Sistemas Digitales',
    'Plataformas de Hardware'
  ].includes(contexto?.materiaNombre)

  const realtimeSubscriptions = useMemo(
    () => [
      { event: '*', schema: 'public', table: 'grupo_miembros' },
      { event: '*', schema: 'public', table: 'grupo_temas' },
      { event: '*', schema: 'public', table: 'calificaciones_docente' },
      { event: '*', schema: 'public', table: 'coevaluaciones' },
      {
        event: '*',
        schema: 'public',
        table: 'configuracion_autoevaluacion',
        filter: `paralelo_id=eq.${contexto?.paraleloId}`
      },
      {
        event: '*',
        schema: 'public',
        table: 'paralelos',
        filter: `id=eq.${contexto?.paraleloId}`
      },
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
    onChange: ({ silent } = {}) => cargar(silent)
  })

  function fijarEstadosGuardados(mapa) {
    estadosGuardadosRef.current = mapa
    setEstadosGuardados(mapa)
  }

  async function cargar(silenciosa = false) {
    if (!silenciosa) setCargando(true)
    setError('')
    try {
      const [gs, estado, estadoAuto] = await Promise.all([
        obtenerGruposConDetalle(contexto.paraleloId, hemisemestreActivo.id),
        obtenerEstadoAsignacion(contexto.paraleloId, hemisemestreActivo.id),
        obtenerEstadoAutoevaluacion(contexto.paraleloId, hemisemestreActivo.id)
      ])
      // Conserva los grupos visibles aunque falle una consulta secundaria,
      // como calificaciones o promedios. En recargas silenciosas (realtime o
      // tras bloquear a un estudiante) se mantienen los cambios de
      // habilitación de grupos que el docente aún no ha guardado.
      const guardadosPrevios = estadosGuardadosRef.current
      setGrupos(prev => {
        if (!silenciosa) return gs
        const pendientes = new Map(
          prev
            .filter(
              g =>
                guardadosPrevios.has(g.id) &&
                Boolean(guardadosPrevios.get(g.id)) !==
                  Boolean(g.coevaluacionHabilitada)
            )
            .map(g => [g.id, g.coevaluacionHabilitada])
        )
        return gs.map(g =>
          pendientes.has(g.id)
            ? { ...g, coevaluacionHabilitada: pendientes.get(g.id) }
            : g
        )
      })
      fijarEstadosGuardados(
        new Map(gs.map(g => [g.id, Boolean(g.coevaluacionHabilitada)]))
      )
      setEstadoAsignacion(estado)
      setAutoevaluacionHabilitada(estadoAuto)
      const ids = gs.flatMap(g => g.miembros.map(m => m.usuarioId))
      const [mapa, configuracion] = await Promise.all([
        obtenerMapaCalificacionesDocente(ids, hemisemestreActivo.id),
        obtenerEvaluacionHemisemestre(hemisemestreActivo.id)
      ])
      setConfiguracionHemisemestre(configuracion)
      const ponderaciones = configuracion.ponderaciones
      const rubricaIds = Object.values(configuracion.rubricas)
        .filter(Boolean)
        .map(rubrica => rubrica.id)
      const mapaAutoevaluaciones = await obtenerMapaAutoevaluaciones(
        ids,
        hemisemestreActivo.id,
        rubricaIds
      )
      const promediosPorEstudiante = new Map(
        await Promise.all(
          gs.flatMap(g =>
            g.miembros.map(async miembro => {
              const { rubricaCoevaluacion } = evaluacionDeRol(
                configuracion,
                miembro.rolGrupo
              )
              return [
                miembro.usuarioId,
                rubricaCoevaluacion
                  ? await obtenerPromedioCoeval(
                      g.id,
                      hemisemestreActivo.id,
                      rubricaCoevaluacion.id,
                      miembro.usuarioId
                    )
                  : null
              ]
            })
          )
        )
      )
      const notas = new Map()
      const totalEstudiantes = gs.reduce(
        (total, grupo) => total + grupo.miembros.length,
        0
      )
      gs.forEach(g => {
        const coevaluacionesEsperadas = totalEstudiantes - g.miembros.length
        g.miembros.forEach(m => {
          const calificaciones = mapa.get(m.usuarioId) ?? []
          const esEvaluador = m.rolGrupo === 'evaluador'
          const tipoRubricaDocente = esEvaluador
            ? 'CALIF_EVALUADOR'
            : 'CALIF_EXPOSITOR'
          const {
            rubricaDocente: rubricaDocenteActual,
            rubricaCoevaluacion,
            pesoDocente,
            pesoCoevaluacion: pesoCoev
          } = evaluacionDeRol(configuracion, m.rolGrupo)
          const califActual = calificaciones.find(
            c => c.rubrica_id === rubricaDocenteActual.id
          )
          const califOtroRol = calificaciones.find(
            c => c.rubricas?.tipo && c.rubricas.tipo !== tipoRubricaDocente
          )
          const calif = califActual ?? calificaciones[0]
          const maxDoc =
            calif?.rubricas?.rubrica_categorias?.length > 0
              ? puntajeMaximo(calif.rubricas)
              : puntajeMaximo(rubricaDocenteActual)
          const maxCoev = rubricaCoevaluacion
            ? puntajeMaximo(rubricaCoevaluacion)
            : 0
          const promedio = promediosPorEstudiante.get(m.usuarioId)
          const autoevaluaciones = mapaAutoevaluaciones.get(m.usuarioId) ?? []
          const rubricaAutoDocente = rubricaDocenteActual
          const rubricaAutoCoev = rubricaCoevaluacion
          const autoDocente = autoevaluaciones.find(
            a => a.rubrica_id === rubricaAutoDocente.id
          )
          const autoCoev = rubricaAutoCoev
            ? autoevaluaciones.find(a => a.rubrica_id === rubricaAutoCoev.id)
            : null
          const autoDocentePonderado =
            pesoDocente === 0
              ? 0
              : autoDocente && puntajeMaximo(rubricaAutoDocente) > 0
                ? (Number(autoDocente.puntaje) /
                    puntajeMaximo(rubricaAutoDocente)) *
                  pesoDocente
                : null
          const autoCoevPonderado =
            pesoCoev === 0
              ? 0
              : autoCoev && puntajeMaximo(rubricaAutoCoev) > 0
                ? (Number(autoCoev.puntaje) /
                    puntajeMaximo(rubricaAutoCoev)) *
                  pesoCoev
                : null
          const autoevaluacion =
            autoDocentePonderado !== null && autoCoevPonderado !== null
              ? autoDocentePonderado + autoCoevPonderado
              : null
          const docente = califActual
            ? maxDoc > 0
              ? (califActual.puntaje / maxDoc) * 100
              : null
            : null
          const docenteAnterior = !califActual && calif
            ? maxDoc > 0
              ? (calif.puntaje / maxDoc) * 100
              : null
            : null
          const rubricaAnteriorEsEvaluador =
            calif?.rubricas?.tipo === 'CALIF_EVALUADOR'
          const pesoDocenteAnterior = rubricaAnteriorEsEvaluador
            ? ponderaciones.peso_docente_evaluador
            : ponderaciones.peso_docente_expositor
          // Coevaluación bloqueada por el docente: el componente vale 0.
          const coevaluacion =
            pesoCoev === 0 || m.coevaluacionBloqueada
            ? 0
              : promedio && maxCoev > 0
                ? (promedio.promedio / maxCoev) * 100
                : null
          const docentePonderado =
            pesoDocente === 0
              ? 0
              : docente !== null
                ? (docente * pesoDocente) / 100
                : null
          const coevaluacionPonderada =
            pesoCoev === 0
              ? 0
              : coevaluacion !== null
                ? (coevaluacion * pesoCoev) / 100
                : null
          notas.set(m.usuarioId, {
            docente,
            docenteAnterior,
            pesoDocente,
            pesoDocenteAnterior,
            pesoCoev,
            calificacionActual: califActual ?? null,
            calificacionOtroRol: califOtroRol ?? null,
            coevaluacion,
            coevaluado:
              !m.coevaluacionBloqueada &&
              promedio !== null &&
              promedio.cantidad >= coevaluacionesEsperadas,
            final:
              docentePonderado !== null && coevaluacionPonderada !== null
                ? docentePonderado + coevaluacionPonderada
                : null,
            autoevaluacion
          })
        })
      })
      setMapaCalif(mapa)
      setMapaNotas(notas)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  async function cambiarEstadoAsignacion() {
    setGuardandoEstado(true)
    setError('')
    try {
      const estadoNuevo =
        estadoAsignacion === 'finalizada' ? 'abierta' : 'finalizada'
      if (estadoNuevo === 'finalizada') {
        await finalizarAsignacion(contexto.paraleloId, hemisemestreActivo.id)
      } else {
        await reabrirAsignacion(contexto.paraleloId, hemisemestreActivo.id)
      }
      setEstadoAsignacion(estadoNuevo)
      notificar.exito(
        estadoNuevo === 'finalizada'
          ? `La asignación de ${hemisemestreActivo.nombre} fue finalizada.`
          : `La asignación de ${hemisemestreActivo.nombre} fue reabierta.`
      )
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardandoEstado(false)
    }
  }

  function handleToggleCheck(grupoId, habilitada) {
    setMensajeExito('')
    setError('')
    setGrupos(prev =>
      prev.map(g =>
        g.id === grupoId ? { ...g, coevaluacionHabilitada: habilitada } : g
      )
    )
  }

  async function handleToggleBloqueo(grupoId, miembro) {
    const bloqueada = !miembro.coevaluacionBloqueada
    const clave = `${grupoId}:${miembro.usuarioId}`
    setError('')
    setMensajeExito('')
    setBloqueosEnCurso(prev => new Set(prev).add(clave))
    try {
      await actualizarBloqueoCoevaluacionEstudiante({
        grupoId,
        usuarioId: miembro.usuarioId,
        hemisemestreId: hemisemestreActivo.id,
        bloqueada
      })
      setGrupos(prev =>
        prev.map(g =>
          g.id === grupoId
            ? {
                ...g,
                miembros: g.miembros.map(m =>
                  m.usuarioId === miembro.usuarioId
                    ? { ...m, coevaluacionBloqueada: bloqueada }
                    : m
                )
              }
            : g
        )
      )
      notificar.exito(
        bloqueada
          ? `Coevaluación bloqueada para ${miembro.nombre}.`
          : `Coevaluación desbloqueada para ${miembro.nombre}.`
      )
      await cargar(true)
    } catch (e) {
      const mensaje = `Error al cambiar la coevaluación del estudiante: ${e.message}`
      setError(mensaje)
      notificar.error(mensaje)
    } finally {
      setBloqueosEnCurso(prev => {
        const siguiente = new Set(prev)
        siguiente.delete(clave)
        return siguiente
      })
    }
  }

  function handleToggleTodas(habilitar) {
    setMensajeExito('')
    setError('')
    setGrupos(prev =>
      prev.map(g => ({ ...g, coevaluacionHabilitada: habilitar }))
    )
  }

  function handleDescartarCambios() {
    setGrupos(prev =>
      prev.map(g => ({
        ...g,
        coevaluacionHabilitada: Boolean(estadosGuardados.get(g.id))
      }))
    )
    setError('')
    setMensajeExito('')
  }

  async function handleGuardarCoeval() {
    const hayCambios = grupos.some(
      g =>
        Boolean(estadosGuardados.get(g.id)) !==
        Boolean(g.coevaluacionHabilitada)
    )
    if (!hayCambios) return
    setGuardandoCoeval(true)
    setError('')
    setMensajeExito('')
    try {
      await guardarEstadosCoevaluacion(grupos, hemisemestreActivo.id)
      fijarEstadosGuardados(
        new Map(grupos.map(g => [g.id, Boolean(g.coevaluacionHabilitada)]))
      )
      setMensajeExito('Se guardaron correctamente los cambios de coevaluación.')
      notificar.exito('Cambios de coevaluación guardados.')
    } catch (e) {
      const mensaje = `Error al guardar coevaluaciones: ${e.message}`
      setError(mensaje)
      notificar.error(mensaje)
    } finally {
      setGuardandoCoeval(false)
    }
  }

  async function cambiarAutoevaluacion() {
    const nuevoEstado = !autoevaluacionHabilitada
    setGuardandoAutoevaluacion(true)
    setError('')
    setMensajeExito('')
    try {
      await configurarAutoevaluacion(
        contexto.paraleloId,
        hemisemestreActivo.id,
        nuevoEstado
      )
      setAutoevaluacionHabilitada(nuevoEstado)
      setMensajeExito(
        nuevoEstado
          ? 'La autoevaluación quedó habilitada para los estudiantes.'
          : 'La autoevaluación quedó cerrada.'
      )
      notificar.exito(
        nuevoEstado
          ? 'La autoevaluación quedó habilitada.'
          : 'La autoevaluación quedó cerrada.'
      )
    } catch (e) {
      const mensaje = `Error al cambiar autoevaluación: ${e.message}`
      setError(mensaje)
      notificar.error(mensaje)
    } finally {
      setGuardandoAutoevaluacion(false)
    }
  }

  if (cargando)
    return (
      <LoadingSkeleton
        variant="grupos"
        asignacionAutonoma={usaAsignacionAutonoma}
      />
    )
  if (error && grupos.length === 0) return <Aviso variant="red">{error}</Aviso>
  if (!contexto)
    return (
      <Aviso>
        No hay paralelo activo. Ve a Administración para configurar uno.
      </Aviso>
    )

  const usaCoevaluacion = configuracionHemisemestre?.usaCoevaluacion ?? true
  const estadosMiembros = grupos.flatMap(g =>
    g.miembros.map(m => estadoCalificacion(mapaNotas.get(m.usuarioId)))
  )
  const totalEvaluables = estadosMiembros.filter(e => e !== 'no-aplica').length
  const totalCalificados = estadosMiembros.filter(
    e => e === 'calificado'
  ).length
  const totalPendientes = totalEvaluables - totalCalificados
  const totalHabilitados = grupos.filter(g => g.coevaluacionHabilitada).length
  const gruposModificados = grupos.filter(
    g =>
      Boolean(estadosGuardados.get(g.id)) !== Boolean(g.coevaluacionHabilitada)
  ).length

  // Filtro y búsqueda: un grupo se muestra si su número o tema coincide
  // (con todos sus integrantes) o si alguno de sus integrantes coincide.
  const consulta = normalizar(busqueda.trim())
  const pasaFiltro = m => {
    const estado = estadoCalificacion(mapaNotas.get(m.usuarioId))
    if (filtro === 'pendientes')
      return estado === 'pendiente' || estado === 'previa'
    if (filtro === 'calificados') return estado === 'calificado'
    return true
  }
  const gruposVisibles = grupos
    .map(g => {
      const coincideGrupo =
        !consulta ||
        String(g.numero) === consulta ||
        normalizar(g.tema).includes(consulta)
      const miembros = g.miembros.filter(
        m =>
          pasaFiltro(m) &&
          (coincideGrupo || normalizar(m.nombre).includes(consulta))
      )
      return { grupo: g, miembros }
    })
    .filter(({ miembros }) => miembros.length > 0)
  const hayFiltro = Boolean(consulta) || filtro !== 'todos'
  const conteoFiltro = {
    todos: null,
    pendientes: totalPendientes,
    calificados: totalCalificados
  }

  function limpiarFiltros() {
    setBusqueda('')
    setFiltro('todos')
  }

  return (
    <div className={gruposModificados > 0 ? 'pb-20 md:pb-0' : ''}>
      {/* Encabezado */}
      <header className="mb-6">
        <h1>Grupos y temas</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {contexto.etiqueta}, {hemisemestreActivo?.nombre}
        </p>
        <details className="group mt-2 max-w-2xl text-sm">
          <summary className="inline-flex cursor-pointer list-none items-center rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">¿Cómo funciona esta página?</span>
            <span className="hidden group-open:inline">Ocultar ayuda</span>
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-mid">
            <li>Pulsa Calificar junto a un integrante para registrar su nota.</li>
            {usaCoevaluacion && (
              <>
                <li>
                  Abre la coevaluación de cada grupo cuando termine de
                  exponer y guarda los cambios.
                </li>
                <li>
                  Si alguien no expuso con su grupo, bloquea su coevaluación
                  desde el menú ⋯ de su fila.
                </li>
              </>
            )}
            {configuracionHemisemestre && (
              <li>
                {configuracionHemisemestre.aplicadaEn
                  ? 'Las rúbricas y ponderaciones de este hemisemestre ya están fijas.'
                  : 'Las rúbricas y ponderaciones quedan fijas con la primera calificación. Puedes revisarlas en Administración, Gestionar rúbricas.'}
              </li>
            )}
            {!usaAsignacionAutonoma && (
              <li>
                En esta materia los estudiantes no eligen grupo; los arma el
                docente desde Administración.
              </li>
            )}
          </ul>
        </details>
      </header>

      {error && (
        <Aviso variant="red" dismissible>
          {error}
        </Aviso>
      )}

      {mensajeExito && (
        <Aviso variant="green" dismissible>
          {mensajeExito}
        </Aviso>
      )}

      <PanelSesion
        calificados={totalCalificados}
        totalEvaluables={totalEvaluables}
        usaCoevaluacion={usaCoevaluacion}
        totalGrupos={grupos.length}
        gruposCoevaluacion={totalHabilitados}
        guardandoCoevaluacion={guardandoCoeval}
        onToggleTodas={handleToggleTodas}
        autoevaluacionHabilitada={autoevaluacionHabilitada}
        guardandoAutoevaluacion={guardandoAutoevaluacion}
        onCambiarAutoevaluacion={cambiarAutoevaluacion}
        usaAsignacionAutonoma={usaAsignacionAutonoma}
        asignacionAbierta={estadoAsignacion !== 'finalizada'}
        guardandoAsignacion={guardandoEstado}
        onCambiarAsignacion={cambiarEstadoAsignacion}
      />

      {usaCoevaluacion && (
        <ControlCoevaluacion
          cantidadCambios={gruposModificados}
          guardando={guardandoCoeval}
          onDescartar={handleDescartarCambios}
          onGuardar={handleGuardarCoeval}
        />
      )}

      {grupos.length === 0 ? (
        <Aviso>
          Este hemisemestre todavía no tiene grupos.{' '}
          <button
            className="underline font-semibold"
            onClick={() =>
              navigate('/profesor/admin/crear-materia-paralelo')
            }
          >
            Armar los grupos
          </button>
        </Aviso>
      ) : (
        <>
          {/* Búsqueda y filtro */}
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="relative block w-full sm:max-w-xs">
              <span className="sr-only">Buscar estudiante, tema o grupo</span>
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft"
                style={{ width: '1.1rem', height: '1.1rem' }}
              />
              <input
                type="search"
                value={busqueda}
                onChange={e => setBusqueda(e.target.value)}
                placeholder="Buscar estudiante, tema o grupo"
                className="w-full rounded-sm border border-ink/20 bg-white py-2 pl-9 pr-3 text-sm text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/15 dark:border-white/20 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>

            <div
              role="group"
              aria-label="Filtrar integrantes"
              className="inline-flex self-start rounded-sm border border-black/10 bg-white p-0.5 dark:border-white/10 sm:self-auto"
            >
              {FILTROS.map(f => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filtro === f.id}
                  onClick={() => setFiltro(f.id)}
                  className={`rounded-[4px] px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 ${
                    filtro === f.id
                      ? 'bg-sidebar text-white dark:bg-blue-500/30'
                      : 'text-ink-mid hover:bg-surface hover:text-ink dark:hover:bg-white/5'
                  }`}
                >
                  {f.label}
                  {conteoFiltro[f.id] !== null && (
                    <span
                      className={`ml-1.5 tabular-nums ${
                        filtro === f.id ? 'text-white/70' : 'text-ink-soft'
                      }`}
                    >
                      {conteoFiltro[f.id]}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {gruposVisibles.length === 0 ? (
            <div className="rounded-DEFAULT border border-dashed border-black/15 px-6 py-10 text-center">
              <p className="text-sm font-semibold text-ink">
                {filtro === 'pendientes' && !consulta
                  ? 'Todos los estudiantes tienen nota.'
                  : consulta
                    ? `Ningún estudiante, tema o grupo coincide con “${busqueda.trim()}”.`
                    : 'Ningún estudiante coincide con el filtro.'}
              </p>
              <button
                type="button"
                onClick={limpiarFiltros}
                className="mt-2 inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300"
              >
                <CloseIcon style={{ width: '0.9rem', height: '0.9rem' }} />
                Ver todos los grupos
              </button>
            </div>
          ) : (
            <ol className="divide-y divide-black/[0.07] rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:divide-white/10 dark:border-white/10">
              {gruposVisibles.map(({ grupo: g, miembros }) => (
                <GrupoCard
                  key={g.id}
                  grupo={g}
                  miembrosVisibles={hayFiltro ? miembros : undefined}
                  mapaCalif={mapaCalif}
                  mapaNotas={mapaNotas}
                  esModificado={
                    Boolean(estadosGuardados.get(g.id)) !==
                    Boolean(g.coevaluacionHabilitada)
                  }
                  disabledCoevaluacion={guardandoCoeval}
                  usaCoevaluacion={usaCoevaluacion}
                  onToggleCheck={handleToggleCheck}
                  onToggleBloqueo={miembro => handleToggleBloqueo(g.id, miembro)}
                  bloqueoEnCurso={usuarioId =>
                    bloqueosEnCurso.has(`${g.id}:${usuarioId}`)
                  }
                  onCalificar={(personaId, nombreEstudiante, rolGrupo) =>
                    navigate(`/profesor/calificar/${personaId}`, {
                      state: {
                        nombreEstudiante,
                        grupoId: g.id,
                        grupoNumero: g.numero,
                        tema: g.tema,
                        rolGrupo,
                        hemisemestreId: hemisemestreActivo.id,
                        hemisemestreNombre: hemisemestreActivo.nombre,
                        paraleloId: contexto.paraleloId
                      }
                    })
                  }
                  onVerAutoevaluacion={(personaId, nombreEstudiante, rolGrupo) =>
                    navigate(`/profesor/autoevaluacion/${personaId}`, {
                      state: {
                        estudianteId: personaId,
                        nombreEstudiante,
                        grupoNumero: g.numero,
                        rolGrupo,
                        hemisemestreId: hemisemestreActivo.id,
                        hemisemestreNombre: hemisemestreActivo.nombre
                      }
                    })
                  }
                />
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  )
}
