import { useEffect, useState } from 'react'
import { useAuth } from '../../../context/AuthContext.jsx'
import {
  obtenerPeriodos,
  crearPeriodo,
  eliminarPeriodo,
  obtenerMaterias,
  obtenerParalelosProfesor,
  upsertParalelo,
  eliminarParalelo,
  obtenerHemisemestres
} from '../../../lib/data.js'
import {
  Campo,
  Select,
  Input,
  Button,
  Aviso,
  Spinner
} from '../../../components/ui/index.jsx'
import AddIcon from '@mui/icons-material/Add'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import { notificar } from '../../../lib/notifications.js'

export function SelectorParalelo({ paralelos, value, onChange }) {
  return (
    <Campo label="Materia - paralelo">
      <Select value={value ?? ''} onChange={e => onChange(e.target.value)}>
        {paralelos.map(p => (
          <option key={p.id ?? p.paraleloId} value={p.id ?? p.paraleloId}>
            {p.etiqueta ??
              `${p.materiaNombre} - Paralelo ${p.codigo} · ${p.periodoNombre}`}
          </option>
        ))}
      </Select>
    </Campo>
  )
}

export default function StepParalelo({
  onAvanzar,
  onParaleloSeleccionado,
  onParalelosCargados,
  paraleloInicialId
}) {
  const { perfil } = useAuth()

  const [periodos, setPeriodos] = useState([])
  const [materias, setMaterias] = useState([])
  const [paralelos, setParalelos] = useState([])
  const [paraleloSeleccionado, setParaleloSeleccionado] = useState('')
  const [modoNuevo, setModoNuevo] = useState(false)
  const [periodoId, setPeriodoId] = useState('')
  const [nuevoPeriodo, setNuevoPeriodo] = useState('')
  const [mostrarNuevo, setMostrarNuevo] = useState(false)
  const [materiaId, setMateriaId] = useState('')
  const [codigo, setCodigo] = useState('A')
  const [habilitarTodos, setHabilitarTodos] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    cargarDatos()
  }, [])

  async function cargarDatos() {
    try {
      const [ps, ms, paralelosProfesor] = await Promise.all([
        obtenerPeriodos(),
        obtenerMaterias(),
        obtenerParalelosProfesor(perfil.id)
      ])
      setPeriodos(ps)
      setMaterias(ms)
      setParalelos(paralelosProfesor)
      onParalelosCargados(paralelosProfesor)
      setModoNuevo(paralelosProfesor.length === 0)
      if (paralelosProfesor.length > 0) {
        const primero =
          paralelosProfesor.find(p => p.id === paraleloInicialId) ??
          paralelosProfesor[0]
        setParaleloSeleccionado(primero.id)
        const hs = await obtenerHemisemestres(primero.id)
        onParaleloSeleccionado({ paraleloId: primero.id, hemisemestres: hs })
      } else {
        setParaleloSeleccionado('')
        onParaleloSeleccionado({ paraleloId: null, hemisemestres: [] })
      }
      if (ps.length > 0) setPeriodoId(ps[0].id)
      if (ms.length > 0) setMateriaId(ms[0].id)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  async function handleCrearPeriodo() {
    if (!nuevoPeriodo.trim()) return
    setGuardando(true)
    try {
      const nuevo = await crearPeriodo(nuevoPeriodo.trim())
      setPeriodos(prev => [nuevo, ...prev])
      setPeriodoId(nuevo.id)
      setNuevoPeriodo('')
      setMostrarNuevo(false)
      notificar.exito('Periodo creado correctamente.')
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  async function handleEliminarPeriodo() {
    const periodo = periodos.find(p => p.id === periodoId)
    if (!periodo) return
    if (
      !window.confirm(
        `¿Eliminar el periodo "${periodo.nombre}"? También se eliminarán sus paralelos y toda la información asociada.`
      )
    )
      return

    setGuardando(true)
    setError('')
    try {
      await eliminarPeriodo(periodo.id)
      await cargarDatos()
      notificar.exito('Periodo eliminado correctamente.')
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  async function handleEliminarParalelo() {
    const paralelo = paralelos.find(p => p.id === paraleloSeleccionado)
    if (!paralelo) return
    if (
      !window.confirm(
        `¿Eliminar ${paralelo.materiaNombre} - Paralelo ${paralelo.codigo}? También se eliminarán matrículas, grupos y calificaciones asociadas.`
      )
    )
      return

    setGuardando(true)
    setError('')
    try {
      await eliminarParalelo(paralelo.id)
      await cargarDatos()
      notificar.exito('Paralelo eliminado correctamente.')
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  async function handleAvanzar(e) {
    e.preventDefault()
    if (!modoNuevo && paraleloSeleccionado) {
      setGuardando(true)
      setError('')
      try {
        const hs = await obtenerHemisemestres(paraleloSeleccionado)
        onAvanzar({ paraleloId: paraleloSeleccionado, hemisemestres: hs })
        notificar.exito('Paralelo seleccionado correctamente.')
      } catch (e) {
        setError(e.message)
        notificar.error(e)
      } finally {
        setGuardando(false)
      }
      return
    }
    if (!periodoId || !materiaId || !codigo) {
      const mensaje = 'Completa todos los campos.'
      setError(mensaje)
      notificar.aviso(mensaje)
      return
    }
    setGuardando(true)
    setError('')
    try {
      const codigos = habilitarTodos ? ['A', 'B', 'C'] : [codigo]
      const paralelosCreados = await Promise.all(
        codigos.map(codigoParalelo =>
          upsertParalelo({
            materiaId,
            periodoId,
            codigo: codigoParalelo,
            profesorId: perfil.id
          })
        )
      )
      const paralelosVisibles = paralelosCreados.map((paralelo, indice) => ({
        id: paralelo.id,
        codigo: codigos[indice],
        materiaNombre: materias.find(m => m.id === materiaId)?.nombre ?? '—',
        periodoNombre: periodos.find(p => p.id === periodoId)?.nombre ?? '—'
      }))
      setParaleloSeleccionado(paralelosVisibles[0].id)
      setParalelos(prev => [
        ...paralelosVisibles,
        ...prev.filter(p => !paralelosVisibles.some(nuevo => nuevo.id === p.id))
      ])
      onParalelosCargados(prev => [
        ...paralelosVisibles,
        ...prev.filter(p => !paralelosVisibles.some(nuevo => nuevo.id === p.id))
      ])
      // Leer los hemisemestres que creó el trigger
      const paraleloInicial = paralelosCreados[0]
      const hs = await obtenerHemisemestres(paraleloInicial.id)
      onAvanzar({ paraleloId: paraleloInicial.id, hemisemestres: hs })
      notificar.exito('Paralelo creado y activado correctamente.')
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setGuardando(false)
    }
  }

  function seleccionarParalelo(id) {
    setParaleloSeleccionado(id)
    obtenerHemisemestres(id)
      .then(hemisemestres =>
        onParaleloSeleccionado({ paraleloId: id, hemisemestres })
      )
      .catch(e => {
        setError(e.message)
        notificar.error(e)
      })
  }

  if (cargando)
    return (
      <div className="flex items-center justify-center gap-2 h-64 text-sm text-ink-soft">
        <Spinner className="w-4 h-4" /> Cargando…
      </div>
    )

  const paraleloElegido = paralelos.find(p => p.id === paraleloSeleccionado)
  const periodoElegido = periodos.find(p => p.id === periodoId)
  const valorCodigo = habilitarTodos ? 'todos' : codigo

  return (
    <form
      onSubmit={handleAvanzar}
      className="rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10"
    >
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        {paralelos.length > 0 && (
          <div
            role="radiogroup"
            aria-label="Qué materia-paralelo configurar"
            className="inline-flex self-start rounded-sm border border-black/10 bg-surface p-0.5 dark:border-white/10"
          >
            {[
              { nuevo: false, label: 'Usar uno existente' },
              { nuevo: true, label: 'Crear uno nuevo' }
            ].map(opcion => (
              <button
                key={opcion.label}
                type="button"
                role="radio"
                aria-checked={modoNuevo === opcion.nuevo}
                onClick={() => {
                  setModoNuevo(opcion.nuevo)
                  setError('')
                }}
                className={`rounded-[4px] px-3.5 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 ${
                  modoNuevo === opcion.nuevo
                    ? 'bg-white text-ink shadow-sm dark:bg-white/10'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                {opcion.label}
              </button>
            ))}
          </div>
        )}

        {error && (
          <Aviso variant="red" dismissible>
            {error}
          </Aviso>
        )}

        {!modoNuevo && paralelos.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-xs font-semibold text-ink-mid">
              Tus materias-paralelo
            </legend>
            <div className="flex max-h-80 flex-col gap-1.5 overflow-y-auto pr-1">
              {paralelos.map(p => {
                const elegido = p.id === paraleloSeleccionado
                return (
                  <label
                    key={p.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-sm border px-3.5 py-2.5 transition-colors ${
                      elegido
                        ? 'border-gold bg-gold-soft/60 dark:bg-blue-500/10'
                        : 'border-black/10 hover:border-black/25 dark:border-white/10 dark:hover:border-white/25'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paralelo"
                      value={p.id}
                      checked={elegido}
                      onChange={() => seleccionarParalelo(p.id)}
                      className="accent-gold"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink">
                        {p.materiaNombre}, paralelo {p.codigo}
                      </span>
                      <span className="block text-xs text-ink-soft">
                        Periodo {p.periodoNombre}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            {paraleloElegido && (
              <button
                type="button"
                onClick={handleEliminarParalelo}
                disabled={guardando}
                className="mt-3 rounded-sm text-xs font-semibold text-sice-red hover:underline disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sice-red/40 dark:text-red-300"
              >
                Eliminar {paraleloElegido.materiaNombre}, paralelo{' '}
                {paraleloElegido.codigo}
              </button>
            )}
          </fieldset>
        )}

        {modoNuevo && (
          <>
            <div>
              <Campo label="Periodo académico">
                {mostrarNuevo ? (
                  <div className="flex gap-2">
                    <Input
                      autoFocus
                      value={nuevoPeriodo}
                      onChange={e => setNuevoPeriodo(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleCrearPeriodo()
                        }
                      }}
                      placeholder="Por ejemplo, 2026-2"
                      aria-label="Nombre del nuevo periodo"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      onClick={handleCrearPeriodo}
                      disabled={guardando || !nuevoPeriodo.trim()}
                    >
                      Crear periodo
                    </Button>
                  </div>
                ) : (
                  <Select
                    value={periodoId}
                    onChange={e => setPeriodoId(e.target.value)}
                  >
                    {periodos.length === 0 && (
                      <option value="">No hay periodos todavía</option>
                    )}
                    {periodos.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                      </option>
                    ))}
                  </Select>
                )}
              </Campo>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300"
                  onClick={() => setMostrarNuevo(v => !v)}
                >
                  {mostrarNuevo ? (
                    'Elegir un periodo existente'
                  ) : (
                    <>
                      <AddIcon style={{ width: '0.9rem', height: '0.9rem' }} />
                      Nuevo periodo
                    </>
                  )}
                </button>
                {!mostrarNuevo && periodoElegido && (
                  <button
                    type="button"
                    onClick={handleEliminarPeriodo}
                    disabled={guardando}
                    className="rounded-sm text-xs font-semibold text-sice-red hover:underline disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sice-red/40 dark:text-red-300"
                  >
                    Eliminar el periodo {periodoElegido.nombre}
                  </button>
                )}
              </div>
            </div>

            <Campo label="Materia">
              <Select
                value={materiaId}
                onChange={e => setMateriaId(e.target.value)}
              >
                {materias.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.nombre} ({m.semestre})
                  </option>
                ))}
              </Select>
            </Campo>

            <fieldset>
              <legend className="mb-1.5 text-xs font-semibold text-ink-mid">
                Paralelo
              </legend>
              <div className="inline-flex rounded-sm border border-ink/20 dark:border-white/20">
                {['A', 'B', 'C', 'todos'].map(valor => {
                  const elegido = valorCodigo === valor
                  return (
                    <label
                      key={valor}
                      className={`cursor-pointer border-ink/20 px-4 py-2 text-sm font-semibold transition-colors [&:not(:first-child)]:border-l focus-within:ring-2 focus-within:ring-gold/50 dark:border-white/20 ${
                        elegido
                          ? 'bg-sidebar text-white dark:bg-blue-500/30'
                          : 'text-ink-mid hover:bg-surface'
                      }`}
                    >
                      <input
                        type="radio"
                        name="codigo"
                        value={valor}
                        checked={elegido}
                        onChange={() => {
                          if (valor === 'todos') {
                            setHabilitarTodos(true)
                          } else {
                            setHabilitarTodos(false)
                            setCodigo(valor)
                          }
                        }}
                        className="sr-only"
                      />
                      {valor === 'todos' ? 'Los tres' : valor}
                    </label>
                  )
                })}
              </div>
              <p className="mt-2 text-xs text-ink-soft">
                {habilitarTodos
                  ? 'Se crearán los paralelos A, B y C de esta materia.'
                  : 'Si el paralelo ya existe en este periodo, se usará el existente.'}{' '}
                Los hemisemestres se crean solos.
              </p>
            </fieldset>
          </>
        )}
      </div>

      <div className="flex justify-end border-t border-black/[0.07] px-5 py-4 dark:border-white/10 sm:px-6">
        <Button
          type="submit"
          disabled={guardando || (!modoNuevo && !paraleloSeleccionado)}
        >
          {guardando ? (
            <>
              <Spinner className="w-4 h-4" />
              {modoNuevo ? 'Creando…' : 'Abriendo…'}
            </>
          ) : (
            <>
              {modoNuevo
                ? habilitarTodos
                  ? 'Crear los paralelos y continuar'
                  : 'Crear paralelo y continuar'
                : 'Continuar con estudiantes'}
              <ArrowForwardIcon style={{ width: '1rem', height: '1rem' }} />
            </>
          )}
        </Button>
      </div>
    </form>
  )
}
