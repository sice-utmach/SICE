import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import confetti from 'canvas-confetti'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  obtenerCalificacionesDocente,
  obtenerPromedioCoeval,
  obtenerBloqueosCoevaluacionEstudiante
} from '../../lib/data.js'
import {
  obtenerEvaluacionHemisemestre,
  evaluacionDeRol,
  obtenerRubricaPorId,
  puntajeMaximo
} from '../../lib/rubricas.js'
import TarjetaNotaHemisemestre from '../../components/estudiante/TarjetaNotaHemisemestre.jsx'
import { Aviso, LoadingSkeleton } from '../../components/ui/index.jsx'
import { useRealtimeRefresh } from '../../lib/realtime.js'
import { notificar } from '../../lib/notifications.js'

export default function Notas() {
  const { perfil } = useAuth()
  const { contexto, hemisemestres } = useOutletContext()

  const [bloques, setBloques] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const realtimeSubscriptions = useMemo(
    () => [
      {
        event: '*',
        schema: 'public',
        table: 'calificaciones_docente',
        filter: `estudiante_id=eq.${perfil?.id}`
      },
      {
        event: '*',
        schema: 'public',
        table: 'coevaluaciones',
        filter: `estudiante_evaluado_id=eq.${perfil?.id}`
      },
      {
        event: '*',
        schema: 'public',
        table: 'grupo_miembros',
        filter: `usuario_id=eq.${perfil?.id}`
      }
    ],
    [perfil?.id]
  )

  useEffect(() => {
    if (!contexto || hemisemestres.length === 0) {
      setCargando(false)
      return
    }
    cargar()
  }, [contexto?.paraleloId, hemisemestres.length])

  useEffect(() => {
    if (!perfil?.id) return

    const claveCelebracion = `sice:notas:nota-maxima-celebrada:${perfil.id}`
    if (sessionStorage.getItem(claveCelebracion)) return

    for (const { califDoc, rubricaDoc } of bloques) {
      if (!califDoc || !rubricaDoc) continue

      const maxDoc = puntajeMaximo(rubricaDoc)
      if (Number(califDoc.puntaje) !== maxDoc) continue

      sessionStorage.setItem(claveCelebracion, '1')
      confetti({
        particleCount: 140,
        spread: 75,
        origin: { y: 0.6 }
      })
      break
    }
  }, [bloques, perfil?.id])

  useRealtimeRefresh({
    subscriptions: realtimeSubscriptions,
    enabled: Boolean(perfil?.id && contexto?.paraleloId),
    onChange: ({ silent } = {}) => cargar(silent)
  })

  async function cargar(silenciosa = false) {
    if (!silenciosa) setCargando(true)
    setError('')
    try {
      const bloqueos = await obtenerBloqueosCoevaluacionEstudiante(
        perfil.id,
        hemisemestres.map(hs => hs.id)
      )

      const bs = await Promise.all(
        hemisemestres.map(async hs => {
          // Grupo y rol pueden ser distintos en cada hemisemestre. Las
          // rúbricas y los pesos son los configurados para ese hemisemestre.
          const membresia = contexto.membresias?.[hs.id]
          const esEvaluador = membresia?.rolGrupo === 'evaluador'
          const configuracion = await obtenerEvaluacionHemisemestre(hs.id)
          const ponderaciones = configuracion.ponderaciones
          const {
            rubricaDocente: rubricaEsperada,
            rubricaCoevaluacion: rubricaCoev
          } = evaluacionDeRol(configuracion, membresia?.rolGrupo)
          const maxCoev = rubricaCoev ? puntajeMaximo(rubricaCoev) : 0

          const [calificacionesDoc, coeval] = await Promise.all([
            obtenerCalificacionesDocente(perfil.id, hs.id),
            membresia?.grupoId && rubricaCoev
              ? obtenerPromedioCoeval(
                  membresia.grupoId,
                  hs.id,
                  rubricaCoev.id,
                  perfil.id
                )
              : null
          ])

          // Cuenta la calificación hecha con la rúbrica del hemisemestre; si
          // el rol cambió, se muestra la del rol anterior.
          const califDoc =
            calificacionesDoc.find(
              calificacion =>
                calificacion.rubrica_id === rubricaEsperada.id
            ) ??
            calificacionesDoc.find(
              calificacion =>
                calificacion.rubricas?.tipo &&
                calificacion.rubricas.tipo !== rubricaEsperada.tipo
            ) ??
            null
          const rubricaDoc = califDoc
            ? califDoc.rubrica_id === rubricaEsperada.id
              ? rubricaEsperada
              : await obtenerRubricaPorId(califDoc.rubrica_id)
            : rubricaEsperada
          const maxDoc = puntajeMaximo(rubricaDoc)
          const esEvaluadorDocente =
            rubricaDoc.tipo === 'CALIF_EVALUADOR'
          const pesoDocente = esEvaluadorDocente
            ? ponderaciones.peso_docente_evaluador
            : ponderaciones.peso_docente_expositor
          const pesoCoev = esEvaluador
            ? ponderaciones.peso_coevaluacion_evaluador
            : ponderaciones.peso_coevaluacion_expositor
          const calificacionRolAnterior =
            Boolean(califDoc) && rubricaDoc.tipo !== rubricaEsperada.tipo
          const docSobre100 = califDoc
            ? maxDoc > 0
              ? (califDoc.puntaje / maxDoc) * 100
              : null
            : null

          // Si el docente bloqueó su coevaluación, el componente vale 0.
          const coevBloqueada = bloqueos.has(hs.id)
          const coevSobre100 = pesoCoev === 0 || coevBloqueada
            ? 0
            : coeval
              ? maxCoev > 0
                ? (coeval.promedio / maxCoev) * 100
                : null
              : null

          // Aplicar la ponderación correspondiente a cada componente
          const docPonderado =
            pesoDocente === 0
              ? 0
              : docSobre100 !== null
                ? (docSobre100 * pesoDocente) / 100
                : null

          const coevPonderado =
            pesoCoev === 0
              ? 0
              : coevSobre100 !== null
                ? (coevSobre100 * pesoCoev) / 100
                : null

          // Convertir la suma ponderada a una nota sobre 10
          const final =
            docPonderado !== null || coevPonderado !== null
              ? ((docPonderado ?? 0) + (coevPonderado ?? 0)) / 10
              : null

          return {
            hs,
            docPonderado,
            coevPonderado,
            final,
            incompleto: docPonderado === null || coevPonderado === null,
            coevBloqueada,
            pesoDocente,
            pesoCoev,
            comentario: califDoc?.comentario ?? null,
            califDoc,
            rubricaDoc,
            calificacionRolAnterior
          }
        })
      )

      setBloques(bs)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  if (cargando)
    return <LoadingSkeleton variant="notas" cantidad={hemisemestres.length} />
  if (error) return <Aviso variant="red">{error}</Aviso>

  return (
    <div>
      <div className="mb-7">
        <h1>Mis notas</h1>
        {contexto?.etiqueta && (
          <p className="text-sm text-ink-soft mt-1">{contexto.etiqueta}</p>
        )}
        <p className="text-sm text-ink-mid leading-relaxed mt-3 max-w-[64ch]">
          La nota de cada hemisemestre suma la calificación del docente y el
          promedio de la coevaluación de tus compañeros, con el peso que fijó
          el docente.
        </p>
      </div>

      {bloques.map(({ hs, ...bloque }) => (
        <TarjetaNotaHemisemestre key={hs.id} hs={hs} {...bloque} />
      ))}
    </div>
  )
}
