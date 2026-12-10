import { useEffect, useState, useRef } from 'react'
import { useOutletContext, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  obtenerGruposConDetalle,
  obtenerEvaluadosPorGrupo,
  miembrosCoevaluables
} from '../../lib/data.js'
import { obtenerEvaluacionHemisemestre } from '../../lib/rubricas.js'
import { Aviso, Button, LoadingSkeleton } from '../../components/ui/index.jsx'
import RefreshIcon from '@mui/icons-material/Refresh'
import TarjetaCoevaluacion from '../../components/estudiante/TarjetaCoevaluacion.jsx'
import { notificar } from '../../lib/notifications.js'

export default function Coevaluar() {
  const { perfil } = useAuth()
  const { contexto, hemisemestreActivo } = useOutletContext()
  const navigate = useNavigate()

  const [grupos, setGrupos] = useState([])
  const [estados, setEstados] = useState([]) // bool[] paralelo a grupos
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [actualizando, setActualizando] = useState(false)
  const [usaCoevaluacion, setUsaCoevaluacion] = useState(true)
  const cargarVersionRef = useRef(0)

  useEffect(() => {
    if (!contexto || !hemisemestreActivo) {
      setCargando(false)
      return
    }
    cargar()
  }, [contexto?.paraleloId, hemisemestreActivo?.id])

  async function cargar(silenciosa = false) {
    const version = ++cargarVersionRef.current
    if (!silenciosa) setCargando(true)
    setError('')
    try {
      const [todos, evaluadosPorGrupo, configuracion] = await Promise.all([
        obtenerGruposConDetalle(contexto.paraleloId, hemisemestreActivo.id),
        obtenerEvaluadosPorGrupo(perfil.id, hemisemestreActivo.id),
        obtenerEvaluacionHemisemestre(hemisemestreActivo.id)
      ])
      if (version !== cargarVersionRef.current) return
      setUsaCoevaluacion(configuracion.usaCoevaluacion)
      if (!configuracion.usaCoevaluacion) {
        setGrupos([])
        setEstados([])
        return
      }
      const rubricasPorTipo = {
        COEVAL_EXPOSITOR: configuracion.rubricas.COEVAL_EXPOSITOR.id,
        COEVAL_EVALUADOR: configuracion.rubricas.COEVAL_EVALUADOR?.id
      }
      // Solo se coevalúa a los integrantes no bloqueados por el docente. Una
      // evaluación cuenta como hecha para el rol/rúbrica actual del integrante.
      const otros = todos
        .filter(g => g.id !== contexto.grupoId)
        .map(g => {
          const miembros = miembrosCoevaluables(g)
          const evaluados = evaluadosPorGrupo.get(g.id) ?? new Map()
          return {
            ...g,
            miembros,
            pendientes: miembros.filter(m => {
              const tipoRubrica =
                m.rolGrupo === 'evaluador'
                  ? 'COEVAL_EVALUADOR'
                  : 'COEVAL_EXPOSITOR'
              return !evaluados
                .get(m.usuarioId)
                ?.has(rubricasPorTipo[tipoRubrica])
            })
          }
        })
        .filter(g => g.miembros.length > 0)
      const checks = otros.map(g => g.pendientes.length === 0)
      if (version !== cargarVersionRef.current) return
      setGrupos(otros)
      setEstados(checks)
    } catch (e) {
      if (version === cargarVersionRef.current) {
        setError(e.message)
        notificar.error(e)
      }
    } finally {
      if (version === cargarVersionRef.current) setCargando(false)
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

  if (cargando) return <LoadingSkeleton variant="coevaluar" />
  if (!usaCoevaluacion)
    return (
      <div>
        <Cabecera hemisemestre={hemisemestreActivo} />
        <p className="text-sm text-ink-mid leading-relaxed max-w-[64ch]">
          Tu docente no usa coevaluación en este hemisemestre. Tu nota depende
          solo de la calificación docente.
        </p>
      </div>
    )

  const conEstado = grupos.map((g, i) => ({ grupo: g, hecho: estados[i] }))
  const disponibles = conEstado.filter(
    ({ grupo, hecho }) => !hecho && grupo.coevaluacionHabilitada
  )
  const noExpuestos = conEstado.filter(
    ({ grupo, hecho }) => !hecho && !grupo.coevaluacionHabilitada
  )
  const hechos = conEstado.filter(({ hecho }) => hecho)

  const irACoevaluar = g =>
    navigate(`/estudiante/coevaluar/${g.id}`, {
      state: {
        grupoNumero: g.numero,
        tema: g.tema,
        hemisemestreId: hemisemestreActivo.id,
        hemisemestreNombre: hemisemestreActivo.nombre,
        miembros: g.pendientes,
        coevaluacionHabilitada: g.coevaluacionHabilitada
      }
    })

  const secciones = [
    {
      clave: 'disponibles',
      titulo: 'Por coevaluar',
      filas: disponibles,
      vacio:
        hechos.length > 0 && noExpuestos.length === 0
          ? 'Coevaluaste a todos los grupos de este hemisemestre.'
          : 'Ningún grupo está listo para coevaluar. El docente habilita cada grupo cuando termina su exposición.'
    },
    {
      clave: 'esperando',
      titulo: 'Aún no exponen',
      filas: noExpuestos
    },
    { clave: 'hechos', titulo: 'Ya coevaluados', filas: hechos }
  ]

  return (
    <div>
      <Cabecera
        hemisemestre={hemisemestreActivo}
        accion={
          <Button
            size="sm"
            variant="outline"
            onClick={handleActualizarManual}
            disabled={cargando || actualizando}
            title="Actualizar la lista de grupos habilitados"
          >
            <RefreshIcon
              className={`w-4 h-4 ${actualizando ? 'animate-spin' : ''}`}
            />
            Actualizar
          </Button>
        }
      />

      {error && <Aviso variant="red">{error}</Aviso>}

      {grupos.length === 0 ? (
        <p className="text-sm text-ink-soft">
          No hay otros grupos en este hemisemestre todavía.
        </p>
      ) : (
        <>
          <ProgresoCoevaluacion
            filas={conEstado}
            hechos={hechos.length}
          />

          {secciones.map(({ clave, titulo, filas, vacio }) =>
            filas.length === 0 && !vacio ? null : (
              <section
                key={clave}
                aria-labelledby={`seccion-${clave}`}
                className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-5 py-5 md:px-7 md:py-6 mb-5"
              >
                <h2
                  id={`seccion-${clave}`}
                  className="text-base flex items-baseline gap-2 mb-4"
                >
                  {titulo}
                  <span className="font-cifra font-semibold text-lg text-ink-soft tabular-nums">
                    {filas.length}
                  </span>
                </h2>
                {filas.length === 0 ? (
                  <p className="text-sm text-ink-soft leading-relaxed max-w-[64ch]">
                    {vacio}
                  </p>
                ) : (
                  <ul className="divide-y divide-black/[0.07] dark:divide-white/10">
                    {filas.map(({ grupo, hecho }) => (
                      <TarjetaCoevaluacion
                        key={grupo.id}
                        grupo={grupo}
                        realizada={hecho}
                        onCoevaluar={() => irACoevaluar(grupo)}
                      />
                    ))}
                  </ul>
                )}
              </section>
            )
          )}
        </>
      )}
    </div>
  )
}

function Cabecera({ hemisemestre, accion }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 mb-7">
      <div>
        <h1>Coevaluar</h1>
        {hemisemestre?.nombre && (
          <p className="text-sm text-ink-soft mt-1">{hemisemestre.nombre}</p>
        )}
        <p className="text-sm text-ink-mid leading-relaxed mt-3 max-w-[64ch]">
          Califica a los integrantes de los demás grupos después de su
          exposición. No puedes coevaluar a tu propio grupo.
        </p>
      </div>
      {accion}
    </div>
  )
}

// Un tramo por grupo, en orden: lleno si ya lo coevaluaste, azul si está
// listo, rayado si todavía no expone.
function ProgresoCoevaluacion({ filas, hechos }) {
  const ordenadas = [...filas].sort((a, b) => a.grupo.numero - b.grupo.numero)
  return (
    <div className="mb-8">
      <p className="text-base text-ink mb-3">
        Coevaluaste a{' '}
        <span className="font-cifra font-semibold text-[1.75rem] leading-none tabular-nums">
          {hechos}
        </span>{' '}
        de{' '}
        <span className="font-cifra font-semibold text-[1.75rem] leading-none tabular-nums">
          {filas.length}
        </span>{' '}
        {filas.length === 1 ? 'grupo' : 'grupos'}
      </p>
      <div aria-hidden="true" className="flex gap-[3px]">
        {ordenadas.map(({ grupo, hecho }) => {
          const listo = !hecho && grupo.coevaluacionHabilitada
          return (
            <div key={grupo.id} className="flex-1 min-w-0">
              <div
                className={`h-4 rounded-[3px] ${
                  hecho
                    ? 'bg-nota-pares dark:bg-teal-400'
                    : listo
                      ? 'bg-nota-docente dark:bg-blue-400'
                      : 'riel-pendiente text-ink/25 dark:text-white/25'
                }`}
              />
              <span className="block mt-1 text-center font-cifra text-[0.8rem] font-medium text-ink-soft tabular-nums">
                {grupo.numero}
              </span>
            </div>
          )
        })}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft">
        <li className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[2px] bg-nota-pares dark:bg-teal-400" />
          Coevaluado
        </li>
        <li className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[2px] bg-nota-docente dark:bg-blue-400" />
          Listo para coevaluar
        </li>
        <li className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[2px] riel-pendiente text-ink/30 dark:text-white/30" />
          Aún no expone
        </li>
      </ul>
    </div>
  )
}
