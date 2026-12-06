import { useEffect, useState } from 'react'
import { crearGrupo, etiquetaHemisemestre } from '../../../lib/data.js'
import {
  Button,
  Spinner,
  Input,
  Select
} from '../../ui/index.jsx'
import AddIcon from '@mui/icons-material/Add'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'

export default function BuilderNuevoGrupo({
  sinGrupo,
  sinGrupoOtroHemi = [],
  hemiActual,
  otroHemi,
  siguienteNumero,
  paraleloId,
  hemisemestres,
  permiteEvaluador = () => true,
  onOperacionInicio,
  onOperacionFin,
  onCreado,
  onError
}) {
  const [seleccionados, setSeleccionados] = useState(new Map())
  const [temas, setTemas] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [liderActual, setLiderActual] = useState(null)
  const [desplegado, setDesplegado] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  // Por defecto los integrantes se crean iguales en ambos hemisemestres.
  const [crearEnAmbos, setCrearEnAmbos] = useState(true)

  const idsSinGrupoOtroHemi = new Set(sinGrupoOtroHemi.map(e => e.usuarioId))
  const replicableEnOtroHemi =
    Boolean(otroHemi) &&
    [...seleccionados.keys()].every(uid => idsSinGrupoOtroHemi.has(uid))
  const aplicarEnAmbos = replicableEnOtroHemi && crearEnAmbos
  const evaluadorDisponible = permiteEvaluador(aplicarEnAmbos)

  useEffect(() => {
    setSeleccionados(prev => {
      const uidsDisponibles = new Set(sinGrupo.map(est => est.usuarioId))
      let modificado = false
      const nuevo = new Map()
      for (const [uid, m] of prev.entries()) {
        if (uidsDisponibles.has(uid)) {
          nuevo.set(uid, m)
        } else {
          modificado = true
        }
      }
      if (liderActual && !uidsDisponibles.has(liderActual)) {
        setLiderActual(null)
      }
      return modificado ? nuevo : prev
    })
  }, [sinGrupo, liderActual])

  function toggleEstudiante(uid) {
    setSeleccionados(prev => {
      const nuevo = new Map(prev)
      if (nuevo.has(uid)) {
        nuevo.delete(uid)
        if (liderActual === uid) setLiderActual(null)
      } else {
        nuevo.set(uid, { rolGrupo: 'expositor', lider: false })
      }
      return nuevo
    })
  }

  function cambiarRol(uid, rolGrupo) {
    setSeleccionados(prev => {
      const nuevo = new Map(prev)
      const m = nuevo.get(uid)
      if (m) nuevo.set(uid, { ...m, rolGrupo })
      return nuevo
    })
  }

  async function handleCrear() {
    if (seleccionados.size === 0) {
      onError('Selecciona al menos un integrante.')
      return
    }
    if (hemisemestres.some(h => !String(temas[h.id] ?? '').trim())) {
      onError('Escribe el tema de cada hemisemestre.')
      return
    }
    if (liderActual === null) {
      onError('Todos los grupos deben tener un líder.')
      return
    }
    const miembros = Array.from(seleccionados.entries()).map(
      ([usuarioId, m]) => ({
        usuarioId,
        rolGrupo: m.rolGrupo,
        lider: usuarioId === liderActual
      })
    )
    setGuardando(true)
    onOperacionInicio?.()
    try {
      await crearGrupo({
        paraleloId,
        numero: siguienteNumero,
        maxIntegrantes: 10,
        temas: Object.fromEntries(
          hemisemestres.map(h => [h.id, temas[h.id].trim()])
        ),
        hemisemestres,
        hemisemestresMiembros:
          aplicarEnAmbos || !hemiActual ? hemisemestres : [hemiActual],
        miembros
      })
      setSeleccionados(new Map())
      setTemas({})
      setLiderActual(null)
      await onCreado?.()
    } catch (e) {
      onError(e.message)
    } finally {
      setGuardando(false)
      onOperacionFin?.()
    }
  }

  const consulta = busqueda.trim().toLowerCase()
  const visibles = consulta
    ? sinGrupo.filter(
        est =>
          seleccionados.has(est.usuarioId) ||
          est.nombre.toLowerCase().includes(consulta)
      )
    : sinGrupo
  const faltaLider = seleccionados.size > 0 && liderActual === null

  return (
    <section className="rounded-DEFAULT border border-gold/40 bg-white shadow-card dark:border-blue-400/30">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 rounded-t-DEFAULT px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 sm:px-6"
        onClick={() => setDesplegado(prev => !prev)}
        aria-expanded={desplegado}
      >
        <span>
          <span className="block text-base font-extrabold text-ink">
            Nuevo grupo {siguienteNumero}
          </span>
          <span className="block text-xs text-ink-soft">
            {seleccionados.size > 0
              ? `${seleccionados.size} de ${sinGrupo.length} estudiantes sin grupo seleccionados`
              : `${sinGrupo.length} ${sinGrupo.length === 1 ? 'estudiante' : 'estudiantes'} sin grupo`}
          </span>
        </span>
        <ExpandMoreIcon
          aria-hidden="true"
          className={`text-ink-soft transition-transform motion-reduce:transition-none ${
            desplegado ? 'rotate-180' : ''
          }`}
        />
      </button>

      {desplegado && (
        <div className="border-t border-black/[0.07] px-5 pb-5 pt-4 dark:border-white/10 sm:px-6">
          <fieldset className="mb-5">
            <legend className="mb-2 text-xs font-semibold text-ink-mid">
              Integrantes, rol y líder
            </legend>
            {sinGrupo.length > 8 && (
              <Input
                type="search"
                value={busqueda}
                onChange={e => setBusqueda(e.target.value)}
                placeholder="Buscar estudiante"
                aria-label="Buscar estudiante sin grupo"
                className="mb-2"
              />
            )}
            <div className="flex max-h-72 flex-col gap-1 overflow-y-auto pr-1">
              {visibles.map(est => {
                const selec = seleccionados.get(est.usuarioId)
                return (
                  <div
                    key={est.usuarioId}
                    className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-sm border px-3 py-2 transition-colors ${
                      selec
                        ? 'border-gold/50 bg-gold-soft/60 dark:bg-blue-500/10'
                        : 'border-transparent hover:bg-surface dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        checked={!!selec}
                        onChange={() => toggleEstudiante(est.usuarioId)}
                        className="h-4 w-4 flex-shrink-0 accent-gold"
                      />
                      <span className="min-w-0 text-sm font-medium break-words">
                        {est.nombre}
                      </span>
                    </label>

                    {selec && (
                      <div className="flex items-center gap-3 pl-7 sm:pl-0">
                        <Select
                          value={selec.rolGrupo}
                          onChange={e =>
                            cambiarRol(est.usuarioId, e.target.value)
                          }
                          aria-label={`Rol de ${est.nombre}`}
                          className="w-32 py-1.5 text-xs"
                        >
                          <option value="expositor">Expositor</option>
                          {evaluadorDisponible && (
                            <option value="evaluador">Evaluador</option>
                          )}
                        </Select>
                        <label className="flex flex-shrink-0 cursor-pointer items-center gap-1.5 text-xs font-semibold text-ink-mid">
                          <input
                            type="radio"
                            name="lider-nuevo"
                            checked={liderActual === est.usuarioId}
                            onChange={() => setLiderActual(est.usuarioId)}
                            className="accent-gold"
                          />
                          Líder
                        </label>
                      </div>
                    )}
                  </div>
                )
              })}
              {visibles.length === 0 && (
                <p className="px-3 py-2 text-sm text-ink-soft">
                  Ningún estudiante coincide con «{busqueda.trim()}».
                </p>
              )}
            </div>
          </fieldset>

          <fieldset className="mb-5">
            <legend className="mb-2 text-xs font-semibold text-ink-mid">
              Tema en cada hemisemestre
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {hemisemestres.map(h => (
                <label key={h.id} className="block">
                  <span className="mb-1 block text-xs text-ink-soft">
                    {h.nombre}
                  </span>
                  <Input
                    value={temas[h.id] ?? ''}
                    onChange={e =>
                      setTemas(prev => ({ ...prev, [h.id]: e.target.value }))
                    }
                    placeholder="Tema de la exposición"
                  />
                </label>
              ))}
            </div>
          </fieldset>

          {otroHemi && (
            <div className="mb-5">
              <label
                className={`inline-flex items-center gap-2 text-sm font-semibold ${
                  replicableEnOtroHemi
                    ? 'cursor-pointer text-ink-mid'
                    : 'cursor-not-allowed text-ink-soft opacity-70'
                }`}
              >
                <input
                  type="checkbox"
                  checked={aplicarEnAmbos}
                  disabled={!replicableEnOtroHemi}
                  onChange={e => setCrearEnAmbos(e.target.checked)}
                  className="h-4 w-4 accent-gold"
                />
                Mismos integrantes y roles en {etiquetaHemisemestre(otroHemi)}
              </label>
              {!replicableEnOtroHemi && seleccionados.size > 0 && (
                <p className="mt-1 text-xs text-ink-soft">
                  Algún estudiante seleccionado ya tiene grupo en{' '}
                  {etiquetaHemisemestre(otroHemi)}; los integrantes solo se
                  asignarán en {etiquetaHemisemestre(hemiActual)}.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            {faltaLider && (
              <p className="text-xs text-sice-amber dark:text-amber-300">
                Marca quién es el líder.
              </p>
            )}
            <Button
              onClick={handleCrear}
              disabled={guardando || seleccionados.size === 0}
            >
              {guardando ? (
                <>
                  <Spinner className="w-4 h-4" /> Creando…
                </>
              ) : (
                <>
                  <AddIcon style={{ width: '1rem', height: '1rem' }} /> Crear
                  grupo {siguienteNumero}
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
