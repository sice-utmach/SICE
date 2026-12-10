import { useEffect, useRef, useState } from 'react'
import { useOutletContext, Link } from 'react-router-dom'
import { obtenerReporteNotasHemisemestre } from '../../lib/data.js'
import { descargarReporteNotasExcel } from '../../lib/reportes.js'
import { Aviso, Button, Spinner } from '../../components/ui/index.jsx'
import DownloadIcon from '@mui/icons-material/Download'
import CheckIcon from '@mui/icons-material/Check'
import { notificar } from '../../lib/notifications.js'

const TIPOS_REPORTE = {
  primero: [1],
  segundo: [2],
  ambos: [1, 2]
}

const OPCIONES = [
  { valor: 'primero', texto: 'Primer hemisemestre' },
  { valor: 'segundo', texto: 'Segundo hemisemestre' },
  { valor: 'ambos', texto: 'Ambos hemisemestres' }
]

export default function Reportes() {
  const { contexto, hemisemestres } = useOutletContext()
  const [tipo, setTipo] = useState('ambos')
  const [procesando, setProcesando] = useState(false)
  const [tipoProcesamiento, setTipoProcesamiento] = useState(null)
  const [error, setError] = useState('')
  const [advertencia, setAdvertencia] = useState('')

  // Estado de cada hemisemestre: qué falta antes de poder descargar.
  const [estados, setEstados] = useState({}) // orden → resumen | null
  const [revisando, setRevisando] = useState(false)
  const revisionRef = useRef(0)

  useEffect(() => {
    setError('')
    setAdvertencia('')
    revisar()
  }, [contexto?.paraleloId, hemisemestres.length])

  async function revisar() {
    if (!contexto || hemisemestres.length === 0) return
    const version = ++revisionRef.current
    setRevisando(true)
    try {
      const resultados = await Promise.all(
        hemisemestres.map(hemi =>
          obtenerReporteNotasHemisemestre(contexto.paraleloId, hemi.id).then(
            reporte => [hemi.orden, reporte]
          )
        )
      )
      if (version === revisionRef.current)
        setEstados(Object.fromEntries(resultados))
    } catch {
      // Si la revisión falla, la descarga vuelve a validar al generar.
      if (version === revisionRef.current) setEstados({})
    } finally {
      if (version === revisionRef.current) setRevisando(false)
    }
  }

  async function generarReporte(forzado = false) {
    if (!contexto || hemisemestres.length < 2) {
      const mensaje = 'No hay un paralelo con sus dos hemisemestres disponibles.'
      setError(mensaje)
      notificar.aviso(mensaje)
      return
    }

    setProcesando(true)
    setTipoProcesamiento(forzado ? 'forzado' : 'normal')
    setError('')
    setAdvertencia('')
    try {
      const seleccionados = TIPOS_REPORTE[tipo]
      const reportes = await Promise.all(
        seleccionados.map(orden => {
          const hemi = hemisemestres.find(h => h.orden === orden)
          return obtenerReporteNotasHemisemestre(
            contexto.paraleloId,
            hemi.id
          ).then(reporte => ({ hemi, reporte }))
        })
      )

      const pendientes = reportes.flatMap(({ hemi, reporte }) => {
        const motivos = []
        if (reporte.totalEstudiantes === 0) {
          motivos.push('no hay estudiantes agrupados')
        }
        if (reporte.pendientesDocente.length > 0) {
          motivos.push(
            `${reporte.pendientesDocente.length} estudiante(s) sin calificación del docente`
          )
        }
        if (reporte.pendientesCoevaluacion.length > 0) {
          motivos.push(
            `${reporte.pendientesCoevaluacion.length} grupo(s) con coevaluaciones pendientes`
          )
        }
        return motivos.length > 0
          ? `${hemi.nombre}: ${motivos.join(' y ')}`
          : []
      })
      // Las coevaluaciones pendientes solo generan advertencia, no bloquean.
      const bloqueado = reportes.some(
        ({ reporte }) =>
          reporte.totalEstudiantes === 0 || reporte.pendientesDocente.length > 0
      )

      if (bloqueado && !forzado) {
        const mensaje = `No se puede generar el reporte porque aún no está completo: ${pendientes.join(
          '. '
        )}.`
        setError(mensaje)
        notificar.aviso(mensaje)
        return
      }

      const nombres = reportes.map(({ hemi }) => hemi.nombre)
      const estudiantes = new Map()
      reportes.forEach(({ hemi, reporte }) => {
        reporte.filas.forEach(fila => {
          const existente = estudiantes.get(fila.usuarioId) ?? {
            nombre: fila.nombre,
            grupoNumero: fila.grupoNumero,
            rol: fila.rol,
            notas: {}
          }
          existente.notas[hemi.nombre] = fila
          estudiantes.set(fila.usuarioId, existente)
        })
      })

      descargarReporteNotasExcel({
        filas: [...estudiantes.values()],
        nombreParalelo: contexto.etiqueta,
        nombrePeriodo: contexto.periodoNombre,
        nombresHemisemestres: nombres,
        ponderacionesPorHemisemestre: reportes.map(({ hemi, reporte }) => ({
          nombre: hemi.nombre,
          ...reporte.ponderaciones
        }))
      })
      if (pendientes.length > 0) {
        const mensaje = `Reporte generado con notas incompletas: ${pendientes.join(
          '. '
        )}. La coevaluación usa el promedio actual de las coevaluaciones recibidas; las notas sin datos aparecerán como "Pendiente".`
        setAdvertencia(mensaje)
        // notificar.aviso(mensaje)
      } else {
        notificar.exito('Reporte generado y descargado correctamente.')
      }
    } catch (e) {
      const mensaje = e.message ?? 'No se pudo generar el reporte.'
      setError(mensaje)
      notificar.error(mensaje)
    } finally {
      setProcesando(false)
      setTipoProcesamiento(null)
      revisar()
    }
  }

  const ordenesElegidos = TIPOS_REPORTE[tipo]
  const elegidos = ordenesElegidos.map(orden => estados[orden]).filter(Boolean)
  const revisado = elegidos.length === ordenesElegidos.length
  const bloqueado =
    revisado &&
    elegidos.some(
      r => r.totalEstudiantes === 0 || r.pendientesDocente.length > 0
    )

  return (
    <div className="max-w-4xl">
      <div className="mb-7">
        <h1>Reportes de notas</h1>
        <p className="text-sm text-ink-mid leading-relaxed mt-3 max-w-[64ch]">
          Descarga un Excel con el grupo, el rol, la calificación docente, la
          coevaluación y la nota final sobre 10 de cada estudiante.
        </p>
      </div>

      {error && <Aviso variant="red">{error}</Aviso>}
      {advertencia && <Aviso variant="amber">{advertencia}</Aviso>}

      {/* Estado de cada hemisemestre */}
      <section aria-labelledby="titulo-estado" className="mb-8">
        <h2 id="titulo-estado" className="text-base mb-3">
          Estado de las notas
        </h2>
        {hemisemestres.length === 0 ? (
          <p className="text-sm text-ink-soft">
            Este paralelo todavía no tiene hemisemestres.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {[...hemisemestres]
              .sort((a, b) => a.orden - b.orden)
              .map(hemi => (
                <EstadoHemisemestre
                  key={hemi.id}
                  hemi={hemi}
                  reporte={estados[hemi.orden]}
                  revisando={revisando}
                />
              ))}
          </div>
        )}
      </section>

      {/* Descarga */}
      <section
        aria-labelledby="titulo-descarga"
        className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-5 py-6 md:px-7"
      >
        <h2 id="titulo-descarga" className="text-base">
          Descargar reporte
        </h2>
        <div
          role="radiogroup"
          aria-labelledby="titulo-descarga"
          className="mt-4 inline-flex flex-wrap rounded-sm border border-ink/15 dark:border-white/15 p-0.5 bg-surface dark:bg-white/[0.04]"
        >
          {OPCIONES.map(op => {
            const activo = tipo === op.valor
            return (
              <button
                key={op.valor}
                type="button"
                role="radio"
                aria-checked={activo}
                onClick={() => setTipo(op.valor)}
                className={`px-3.5 py-1.5 text-sm font-semibold rounded-[4px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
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

        {bloqueado && (
          <p className="mt-4 text-sm text-sice-amber dark:text-amber-200 leading-relaxed max-w-[64ch]">
            Faltan calificaciones docentes en el reporte elegido. Puedes
            descargarlo de todos modos: esas notas aparecerán como
            &quot;Pendiente&quot;.
          </p>
        )}

        <div className="mt-5 flex flex-col sm:flex-row gap-2">
          <Button
            onClick={() => generarReporte(false)}
            disabled={procesando || !contexto || bloqueado}
            className="w-full sm:w-auto"
          >
            {procesando && tipoProcesamiento === 'normal' ? (
              <>
                <Spinner className="w-4 h-4" /> Generando…
              </>
            ) : (
              <>
                <DownloadIcon className="w-4 h-4" /> Descargar Excel
              </>
            )}
          </Button>
          {bloqueado && (
            <Button
              variant="outline"
              onClick={() => generarReporte(true)}
              disabled={procesando || !contexto}
              className="w-full sm:w-auto"
            >
              {procesando && tipoProcesamiento === 'forzado' ? (
                <>
                  <Spinner className="w-4 h-4" /> Generando…
                </>
              ) : (
                'Descargar de todos modos'
              )}
            </Button>
          )}
        </div>
      </section>
    </div>
  )
}

function EstadoHemisemestre({ hemi, reporte, revisando }) {
  if (!reporte) {
    return (
      <div className="rounded-DEFAULT border border-blue-900/[0.09] dark:border-white/10 bg-white dark:bg-slate-800 px-5 py-4">
        <p className="text-sm font-semibold text-ink">{hemi.nombre}</p>
        <p className="text-sm text-ink-soft mt-1 flex items-center gap-2">
          {revisando ? (
            <>
              <Spinner className="w-3.5 h-3.5" /> Revisando…
            </>
          ) : (
            'No se pudo revisar. Se validará al descargar.'
          )}
        </p>
      </div>
    )
  }

  const total = reporte.totalEstudiantes
  const faltanDocente = reporte.pendientesDocente
  const faltanCoev = reporte.pendientesCoevaluacion
  const listo = total > 0 && faltanDocente.length === 0
  const calificados = reporte.filas.length - faltanDocente.length

  return (
    <div
      className={`rounded-DEFAULT border bg-white dark:bg-slate-800 px-5 py-4 ${
        listo
          ? 'border-blue-900/[0.09] dark:border-white/10'
          : 'border-sice-amber/40 dark:border-amber-300/30'
      }`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-ink">{hemi.nombre}</p>
        {listo ? (
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-nota-pares dark:text-teal-300">
            <CheckIcon className="w-4 h-4" /> Listo
          </span>
        ) : (
          <span className="text-sm font-semibold text-sice-amber dark:text-amber-200">
            Incompleto
          </span>
        )}
      </div>

      {total === 0 ? (
        <p className="text-sm text-ink-soft mt-2">
          Todavía no hay estudiantes en grupos.
        </p>
      ) : (
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-mid">Calificación docente</dt>
            <dd className="whitespace-nowrap">
              <span className="font-cifra font-semibold text-lg text-ink tabular-nums">
                {calificados}
              </span>
              <span className="text-ink-soft"> de {reporte.filas.length}</span>
            </dd>
          </div>
          {reporte.usaCoevaluacion && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-mid">Coevaluación</dt>
              <dd className="text-ink-soft text-right">
                {faltanCoev.length === 0
                  ? 'Completa'
                  : `${faltanCoev.length} ${
                      faltanCoev.length === 1 ? 'grupo' : 'grupos'
                    } con pendientes`}
              </dd>
            </div>
          )}
        </dl>
      )}

      {faltanDocente.length > 0 && (
        <p className="text-xs text-ink-soft leading-relaxed mt-3">
          Sin calificar: {faltanDocente.slice(0, 4).join(', ')}
          {faltanDocente.length > 4 && ` y ${faltanDocente.length - 4} más`}.{' '}
          <Link
            to="/profesor/pendientes"
            className="font-semibold text-gold dark:text-gold-dim hover:underline"
          >
            Ver pendientes
          </Link>
        </p>
      )}
      {faltanCoev.length > 0 && (
        <p className="text-xs text-ink-soft leading-relaxed mt-2">
          La coevaluación usa el promedio de lo recibido hasta ahora.
        </p>
      )}
    </div>
  )
}
