import { useState, useEffect } from 'react'
import { supabase } from '../../../lib/supabase.js'
import { matricularEstudiantes } from '../../../lib/data.js'
import {
  descargarCredencialesExcel,
  descargarTexto,
  importarEstudiantes
} from '../../../lib/importarEstudiantes.js'
import { Button, Aviso, Spinner } from '../../../components/ui/index.jsx'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import DownloadIcon from '@mui/icons-material/Download'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import { notificar } from '../../../lib/notifications.js'
import ZonaArchivo from '../../../components/shared/ZonaArchivo.jsx'

function normalizarCuentas(data) {
  const filas = Array.isArray(data)
    ? data
    : (data?.creados ??
      data?.creadas ??
      data?.cuentas ??
      data?.credenciales ??
      data?.resultados ??
      data?.usuarios_creados ??
      data?.usuarios ??
      data?.created ??
      data?.data ??
      data?.personas ??
      [])

  return filas.map(f => {
    const usuario = f.usuario ?? f.user ?? f.cuenta ?? {}
    return {
      ...f,
      id: f.id ?? f.usuario_id ?? usuario.id ?? usuario.usuario_id,
      nombre_completo:
        f.nombre_completo ?? f.nombre ?? usuario.nombre_completo ?? '',
      email: f.email ?? f.correo ?? usuario.email ?? usuario.correo ?? '',
      password:
        f.password ?? f.contrasena ?? f.temp_password ?? usuario.password ?? ''
    }
  })
}

export default function StepEstudiantes({
  paraleloId,
  onAvanzar,
  onRetroceder
}) {
  const [archivo, setArchivo] = useState(null)
  const [importacion, setImportacion] = useState(null)
  const [procesando, setProcesando] = useState(false)
  const [resultado, setResultado] = useState(null) // { creados, errores, credenciales }
  const [error, setError] = useState('')

  async function seleccionarArchivo(nuevoArchivo) {
    setArchivo(nuevoArchivo)
    setImportacion(null)
    setError('')
    if (!nuevoArchivo) return

    try {
      setImportacion(await importarEstudiantes(nuevoArchivo))
    } catch (e) {
      const mensaje = e.message ?? String(e)
      setError(mensaje)
      notificar.error(mensaje)
    }
  }

  async function handleProcesar() {
    if (!archivo) {
      const mensaje = 'Selecciona un archivo Excel o CSV.'
      setError(mensaje)
      notificar.aviso(mensaje)
      return
    }
    if (!importacion) {
      const mensaje = 'El archivo no se pudo importar.'
      setError(mensaje)
      notificar.error(mensaje)
      return
    }
    if (importacion.errores.length > 0) {
      const mensaje = 'Corrige las filas reportadas antes de crear las cuentas.'
      setError(mensaje)
      notificar.aviso(mensaje)
      return
    }
    setError('')
    setProcesando(true)
    setResultado(null)

    try {
      const estudiantes = importacion.registros

      // Llamar a la Edge Function
      const { data, error: fnErr } = await supabase.functions.invoke(
        'crear-cuentas-estudiantes',
        { body: { personas: estudiantes } }
      )
      if (fnErr) throw fnErr

      // La función puede devolver la lista bajo distintos nombres según su versión.
      const creados = normalizarCuentas(data)
      const errores = data?.errores ?? []

      if (creados.length === 0 && errores.length === 0)
        throw new Error(
          `La función respondió sin cuentas creadas ni errores. Claves recibidas: ${
            data && typeof data === 'object'
              ? Object.keys(data).join(', ')
              : typeof data
          }.`
        )

      // Matricular en el paralelo
      const ids = creados.map(c => c.id).filter(Boolean)
      if (creados.length > 0 && ids.length !== creados.length)
        throw new Error(
          'La Edge Function creó cuentas, pero no devolvió sus IDs de usuario; no se pueden matricular.'
        )
      if (ids.length > 0) await matricularEstudiantes(paraleloId, ids)

      const res = { creados: creados.length, errores, credenciales: creados }
      setResultado(res)
      notificar.exito(
        `${creados.length} cuenta${creados.length !== 1 ? 's' : ''} procesada${
          creados.length !== 1 ? 's' : ''
        }.`
      )

      // Descarga automática del Excel de credenciales
      if (creados.length > 0) descargarCredencialesExcel(creados)
    } catch (e) {
      let mensaje = e.message ?? String(e)
      if (e?.context instanceof Response) {
        const respuesta = await e.context
          .clone()
          .json()
          .catch(() => null)
        mensaje = respuesta?.error ?? respuesta?.message ?? mensaje
      }
      setError(mensaje)
      notificar.error(mensaje)
    } finally {
      setProcesando(false)
    }
  }

  const contenedor =
    'rounded-DEFAULT border border-black/[0.11] bg-white shadow-card dark:border-white/10'
  const pie =
    'flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.07] px-5 py-4 dark:border-white/10 sm:px-6'
  const enlace =
    'inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-blue-300'
  const listos = importacion?.registros.length ?? 0
  const conErrores = importacion?.errores.length ?? 0

  if (resultado) {
    return (
      <section className={contenedor}>
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <CheckCircleIcon
              className="mt-0.5 flex-shrink-0 text-sice-green dark:text-emerald-400"
              style={{ width: '1.5rem', height: '1.5rem' }}
            />
            <div>
              <p className="text-base font-bold text-ink">
                {resultado.creados}{' '}
                {resultado.creados === 1
                  ? 'estudiante matriculado'
                  : 'estudiantes matriculados'}
              </p>
              <p className="mt-0.5 text-sm text-ink-mid">
                Se descargó <strong>credenciales_estudiantes.xlsx</strong> con
                el correo y la contraseña de cada cuenta. Entrégalo a tus
                estudiantes.
              </p>
              <button
                type="button"
                className={`${enlace} mt-2`}
                onClick={() =>
                  descargarCredencialesExcel(resultado.credenciales)
                }
              >
                <DownloadIcon style={{ width: '0.95rem', height: '0.95rem' }} />
                Descargar las credenciales otra vez
              </button>
            </div>
          </div>

          {resultado.errores.length > 0 && (
            <Aviso variant="amber">
              <span>
                {resultado.errores.length === 1
                  ? 'No se pudo crear 1 cuenta:'
                  : `No se pudieron crear ${resultado.errores.length} cuentas:`}
                <ul className="mt-1.5 list-disc pl-5 text-xs">
                  {resultado.errores.map((e, i) => (
                    <li key={i}>
                      {e.email}: {e.mensaje}
                    </li>
                  ))}
                </ul>
              </span>
            </Aviso>
          )}
        </div>
        <div className={pie}>
          <Button variant="ghost" onClick={onRetroceder}>
            <ArrowBackIcon style={{ width: '1rem', height: '1rem' }} />
            Paralelo
          </Button>
          <Button onClick={() => onAvanzar({})}>
            Continuar con grupos
            <ArrowForwardIcon style={{ width: '1rem', height: '1rem' }} />
          </Button>
        </div>
      </section>
    )
  }

  return (
    <section className={contenedor}>
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <div>
          <h3>Importa la lista de estudiantes</h3>
          <p className="mt-1 max-w-prose text-sm text-ink-mid">
            Sube un Excel o CSV con dos columnas. Se crea una cuenta por
            estudiante, se matricula en este paralelo y recibes un archivo con
            sus credenciales para repartir.
          </p>
        </div>

        <figure>
          <figcaption className="mb-1.5 text-xs font-semibold text-ink-mid">
            Formato esperado
          </figcaption>
          <div className="overflow-x-auto rounded-sm border border-black/10 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface dark:bg-white/[0.04]">
                <tr>
                  <th className="px-3 py-1.5 font-mono font-semibold text-ink">
                    nombre_completo
                  </th>
                  <th className="px-3 py-1.5 font-mono font-semibold text-ink">
                    correo
                  </th>
                </tr>
              </thead>
              <tbody className="text-ink-mid">
                <tr className="border-t border-black/[0.06] dark:border-white/[0.07]">
                  <td className="px-3 py-1.5">Malla Cordova Wagner</td>
                  <td className="px-3 py-1.5">wmalla@utmach.edu.ec</td>
                </tr>
                <tr className="border-t border-black/[0.06] dark:border-white/[0.07]">
                  <td className="px-3 py-1.5">Pérez López Ana</td>
                  <td className="px-3 py-1.5">aperez@utmach.edu.ec</td>
                </tr>
              </tbody>
            </table>
          </div>
        </figure>

        {error && (
          <Aviso variant="red" dismissible>
            {error}
          </Aviso>
        )}

        <ZonaArchivo
          key={paraleloId}
          archivo={archivo}
          onArchivo={seleccionarArchivo}
          onRechazado={mensaje => {
            setError(mensaje)
            notificar.aviso(mensaje)
          }}
        />

        {archivo && importacion && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-ink-mid">
              <strong className="font-semibold text-ink tabular-nums">
                {listos}
              </strong>{' '}
              {listos === 1 ? 'estudiante listo' : 'estudiantes listos'} para
              importar
              {conErrores > 0 && (
                <>
                  ,{' '}
                  <strong className="font-semibold text-sice-amber dark:text-amber-300">
                    {conErrores} {conErrores === 1 ? 'fila' : 'filas'} con
                    problemas
                  </strong>
                </>
              )}
              .
            </p>
            {conErrores > 0 && (
              <div className="rounded-sm border border-sice-amber/25 bg-sice-amber-soft px-4 py-3 text-xs text-sice-amber dark:text-amber-200">
                <p className="mb-1.5 font-semibold">
                  Corrige estas filas en el archivo y vuelve a subirlo:
                </p>
                <ul className="max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5">
                  {importacion.errores.map((detalle, indice) => (
                    <li key={indice}>
                      Fila {detalle.fila}
                      {detalle.email ? ` (${detalle.email})` : ''}:{' '}
                      {detalle.mensaje}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              type="button"
              className={`${enlace} self-start`}
              onClick={() =>
                descargarTexto('estudiantes-normalizados.csv', importacion.csv)
              }
            >
              <DownloadIcon style={{ width: '0.95rem', height: '0.95rem' }} />
              Descargar el CSV normalizado
            </button>
          </div>
        )}
      </div>

      <div className={pie}>
        <Button variant="ghost" onClick={onRetroceder}>
          <ArrowBackIcon style={{ width: '1rem', height: '1rem' }} />
          Paralelo
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onAvanzar({})}
            className="rounded-sm px-1 text-sm font-semibold text-ink-mid hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
            title="Para paralelos que ya tienen estudiantes matriculados"
          >
            Continuar sin importar
          </button>
          <Button
            onClick={handleProcesar}
            disabled={procesando || !archivo || conErrores > 0}
          >
            {procesando ? (
              <>
                <Spinner className="w-4 h-4" /> Creando cuentas…
              </>
            ) : listos > 0 ? (
              `Crear ${listos} ${listos === 1 ? 'cuenta' : 'cuentas'} y matricular`
            ) : (
              'Crear cuentas y matricular'
            )}
          </Button>
        </div>
      </div>
    </section>
  )
}
