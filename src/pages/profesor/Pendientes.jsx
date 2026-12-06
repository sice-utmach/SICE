import { useEffect, useMemo, useState } from 'react'
import { useOutletContext, useNavigate } from 'react-router-dom'
import {
  obtenerGruposConDetalle,
  obtenerPendientesDocente
} from '../../lib/data.js'
import { obtenerEvaluacionHemisemestre } from '../../lib/rubricas.js'
import {
  Aviso,
  Button,
  LoadingSkeleton,
  Tabla,
  FilaTabla,
  CeldaTabla
} from '../../components/ui/index.jsx'
import { useRealtimeRefresh } from '../../lib/realtime.js'
import CabeceraPagina from '../../components/shared/CabeceraPagina.jsx'
import { notificar } from '../../lib/notifications.js'

export default function Pendientes() {
  const { contexto, hemisemestreActivo } = useOutletContext()
  const navigate = useNavigate()

  const [pendientes, setPendientes] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const realtimeSubscriptions = useMemo(
    () => [
      { event: '*', schema: 'public', table: 'grupo_miembros' },
      { event: '*', schema: 'public', table: 'calificaciones_docente' },
      { event: '*', schema: 'public', table: 'coevaluaciones' }
    ],
    []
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

  async function cargar(silenciosa = false) {
    if (!silenciosa) setCargando(true)
    setError('')
    try {
      const grupos = await obtenerGruposConDetalle(
        contexto.paraleloId,
        hemisemestreActivo.id
      )
      const configuracion = await obtenerEvaluacionHemisemestre(
        hemisemestreActivo.id
      )
      const ps = await obtenerPendientesDocente(
        grupos,
        hemisemestreActivo.id,
        configuracion
      )
      setPendientes(ps)
    } catch (e) {
      setError(e.message)
      notificar.error(e)
    } finally {
      setCargando(false)
    }
  }

  if (cargando) return <LoadingSkeleton variant="pendientes" />
  if (error) return <Aviso variant="red">{error}</Aviso>

  return (
    <div>
      <CabeceraPagina
        eyebrow={`${hemisemestreActivo?.nombre} · ${contexto?.etiqueta}`}
        titulo="Pendientes"
        descripcion={
          pendientes.length > 0
            ? `${pendientes.length} estudiante${pendientes.length !== 1 ? 's' : ''} sin calificar.`
            : ''
        }
      />

      {pendientes.length === 0 ? (
        <Aviso variant="green">
          Sin calificaciones pendientes en este hemisemestre.
        </Aviso>
      ) : (
        <Tabla headers={['Grupo', 'Estudiante', 'Rol', '']}>
          {pendientes.map(p => (
            <FilaTabla key={p.usuarioId}>
              <CeldaTabla>Grupo {p.grupoNumero}</CeldaTabla>
              <CeldaTabla className="font-medium">{p.nombre}</CeldaTabla>
              <CeldaTabla className="capitalize">{p.rolGrupo}</CeldaTabla>
              <CeldaTabla>
                <Button
                  size="sm"
                  onClick={() =>
                    navigate(`/profesor/calificar/${p.usuarioId}`, {
                      state: {
                        nombreEstudiante: p.nombre,
                        grupoId: p.grupoId,
                        grupoNumero: p.grupoNumero,
                        rolGrupo: p.rolGrupo,
                        hemisemestreId: hemisemestreActivo.id,
                        hemisemestreNombre: hemisemestreActivo.nombre,
                        paraleloId: contexto.paraleloId
                      }
                    })
                  }
                >
                  Calificar
                </Button>
              </CeldaTabla>
            </FilaTabla>
          ))}
        </Tabla>
      )}
    </div>
  )
}
