import { useEffect, useId, useState } from 'react'
import {
  obtenerEstudiantesAdministrables,
  restablecerPasswordEstudiante
} from '../../lib/auth.js'
import { Aviso, Button, Input, Spinner } from '../../components/ui/index.jsx'
import ResultadoPassword from '../../components/profesor/ResultadoPassword.jsx'
import SearchIcon from '@mui/icons-material/Search'
import LockResetIcon from '@mui/icons-material/LockReset'
import { notificar } from '../../lib/notifications.js'

export default function Estudiantes() {
  const idBusqueda = useId()
  const [busqueda, setBusqueda] = useState('')
  const [buscado, setBuscado] = useState('')
  const [estudiantes, setEstudiantes] = useState([])
  const [cargando, setCargando] = useState(true)
  const [confirmandoId, setConfirmandoId] = useState(null)
  const [procesandoId, setProcesandoId] = useState(null)
  const [error, setError] = useState('')
  const [resultado, setResultado] = useState(null) // { para, datos }
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    cargarEstudiantes()
  }, [])

  async function cargarEstudiantes(termino = busqueda) {
    setCargando(true)
    setError('')
    setConfirmandoId(null)
    try {
      setEstudiantes(await obtenerEstudiantesAdministrables(termino))
      setBuscado(termino.trim())
    } catch (e) {
      const mensaje = e.message ?? 'No se pudieron cargar los estudiantes.'
      setError(mensaje)
      notificar.error(mensaje)
    } finally {
      setCargando(false)
    }
  }

  async function restablecer(estudiante) {
    setConfirmandoId(null)
    setProcesandoId(estudiante.id)
    setResultado(null)
    setError('')
    setCopiado(false)
    try {
      const datos = await restablecerPasswordEstudiante(estudiante.id)
      setResultado({ para: estudiante.id, datos })
      notificar.exito('Contraseña restablecida.')
    } catch (e) {
      const mensaje = e.message ?? 'No se pudo restablecer la contraseña.'
      setError(mensaje)
      notificar.error(mensaje)
    } finally {
      setProcesandoId(null)
    }
  }

  async function copiarPassword() {
    if (!resultado?.datos?.password_temporal) return
    await navigator.clipboard.writeText(resultado.datos.password_temporal)
    setCopiado(true)
    notificar.info('Contraseña copiada.')
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-7">
        <h1>Contraseñas de estudiantes</h1>
        <p className="text-sm text-ink-mid leading-relaxed mt-3 max-w-[64ch]">
          Si un estudiante olvidó su contraseña, búscalo y restablécela. SICE
          crea una contraseña temporal para que se la entregues; luego el
          estudiante puede cambiarla desde Mi cuenta.
        </p>
      </div>

      {error && <Aviso variant="red">{error}</Aviso>}

      <form
        role="search"
        className="flex gap-2 mb-6"
        onSubmit={event => {
          event.preventDefault()
          cargarEstudiantes()
        }}
      >
        <label htmlFor={idBusqueda} className="sr-only">
          Buscar por nombre o correo
        </label>
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-soft pointer-events-none" />
          <Input
            id={idBusqueda}
            type="search"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            placeholder="Nombre o correo del estudiante"
            className="pl-10"
          />
        </div>
        <Button type="submit" disabled={cargando}>
          Buscar
        </Button>
      </form>

      <section
        aria-labelledby="titulo-lista"
        className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card overflow-hidden"
      >
        <div className="px-5 md:px-7 py-4 border-b border-black/[0.07] dark:border-white/10 flex items-baseline justify-between gap-3">
          <h2 id="titulo-lista" className="text-base">
            {buscado ? `Resultados para "${buscado}"` : 'Estudiantes'}
          </h2>
          {!cargando && (
            <span className="text-sm text-ink-soft whitespace-nowrap">
              <span className="font-cifra font-semibold text-lg text-ink tabular-nums">
                {estudiantes.length}
              </span>{' '}
              {estudiantes.length === 1 ? 'estudiante' : 'estudiantes'}
            </span>
          )}
        </div>

        {cargando ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-soft">
            <Spinner className="w-4 h-4" /> Cargando estudiantes…
          </div>
        ) : estudiantes.length === 0 ? (
          <p className="px-5 md:px-7 py-10 text-sm text-ink-soft">
            {buscado
              ? `Ningún estudiante coincide con "${buscado}". Revisa el nombre o prueba con el correo.`
              : 'Todavía no hay estudiantes registrados.'}
          </p>
        ) : (
          <ul className="divide-y divide-black/[0.07] dark:divide-white/10">
            {estudiantes.map(estudiante => {
              const confirmando = confirmandoId === estudiante.id
              const procesando = procesandoId === estudiante.id
              return (
                <li key={estudiante.id} className="px-5 md:px-7 py-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-ink break-words">
                        {estudiante.nombre_completo}
                      </p>
                      <p className="text-xs text-ink-soft break-all">
                        {estudiante.email}
                      </p>
                    </div>

                    {confirmando ? (
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        <span className="w-full sm:w-auto text-sm text-ink-mid">
                          ¿Restablecer su contraseña?
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => restablecer(estudiante)}
                        >
                          Restablecer
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmandoId(null)}
                        >
                          Cancelar
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="self-start sm:self-auto"
                        disabled={procesandoId !== null}
                        onClick={() => setConfirmandoId(estudiante.id)}
                      >
                        {procesando ? (
                          <>
                            <Spinner className="w-4 h-4" /> Restableciendo…
                          </>
                        ) : (
                          <>
                            <LockResetIcon className="w-4 h-4" /> Restablecer
                            contraseña
                          </>
                        )}
                      </Button>
                    )}
                  </div>

                  {resultado?.para === estudiante.id && (
                    <ResultadoPassword
                      resultado={resultado.datos}
                      copiada={copiado}
                      onCopiar={copiarPassword}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
