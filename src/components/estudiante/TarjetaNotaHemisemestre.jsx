import { useState } from 'react'
import RubricaForm from '../evaluacion/RubricaForm.jsx'
import { Badge } from '../ui/index.jsx'
import { puntajeMaximo } from '../../lib/rubricas.js'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'

// Tarjeta de nota de un hemisemestre. La nota se dibuja como una escala de
// 0 a 10 dividida en tramos: cada componente (docente, coevaluación) ocupa
// el ancho de su peso y se llena hasta lo obtenido. Lo que falta del tramo
// son puntos no obtenidos; un tramo rayado es una calificación pendiente.

const COLORES = {
  docente: {
    relleno: 'bg-nota-docente dark:bg-blue-400',
    muestra: 'bg-nota-docente dark:bg-blue-400'
  },
  coevaluacion: {
    relleno: 'bg-nota-pares dark:bg-teal-400',
    muestra: 'bg-nota-pares dark:bg-teal-400'
  }
}

// 7 → "7", 7.5 → "7.5"
const sobreDiez = puntos => {
  const n = puntos / 10
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

function Escala({ partes }) {
  return (
    <div aria-hidden="true" className="min-w-0">
      {/* Marcas 0–10 */}
      <div className="relative h-5 font-cifra text-[0.8rem] font-medium text-ink-soft tabular-nums">
        {Array.from({ length: 11 }, (_, i) => (
          <span
            key={i}
            className={`absolute top-0 leading-none ${
              i === 0 ? '' : i === 10 ? '-translate-x-full' : '-translate-x-1/2'
            }`}
            style={{ left: `${i * 10}%` }}
          >
            {i}
          </span>
        ))}
      </div>
      <div className="relative h-1.5 mb-1">
        {Array.from({ length: 11 }, (_, i) => (
          <span
            key={i}
            className={`absolute bottom-0 w-px bg-ink/25 dark:bg-white/25 ${
              i % 5 === 0 ? 'h-1.5' : 'h-1'
            } ${i === 10 ? '-translate-x-full' : ''}`}
            style={{ left: `${i * 10}%` }}
          />
        ))}
      </div>

      {/* Tramos */}
      <div className="flex h-4">
        {partes.map((parte, i) => {
          const pendiente = parte.valor === null
          const proporcion = pendiente
            ? 0
            : Math.min(Math.max(parte.valor / parte.peso, 0), 1)
          return (
            <div
              key={parte.clave}
              className={i < partes.length - 1 ? 'pr-[3px]' : ''}
              style={{ width: `${parte.peso}%` }}
            >
              <div
                className={`relative h-full overflow-hidden rounded-[3px] ${
                  pendiente
                    ? 'riel-pendiente text-ink/25 dark:text-white/25'
                    : 'bg-nota-riel dark:bg-[#2A3E5C]'
                } ${
                  parte.bloqueada
                    ? 'ring-1 ring-inset ring-sice-red/60 dark:ring-red-300/60'
                    : ''
                }`}
              >
                {!pendiente && proporcion > 0 && (
                  <div
                    className={`relleno-nota absolute inset-y-0 left-0 ${COLORES[parte.clave].relleno}`}
                    style={{
                      width: `${proporcion * 100}%`,
                      animationDelay: `${i * 140}ms`
                    }}
                  />
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function ValorParte({ parte }) {
  if (parte.valor === null)
    return <span className="text-sm text-ink-soft">Pendiente</span>
  return (
    <>
      <span
        className={`font-cifra text-lg font-semibold tabular-nums ${
          parte.bloqueada ? 'text-sice-red dark:text-red-300' : 'text-ink'
        }`}
      >
        {(parte.valor / 10).toFixed(1)}
      </span>
      <span className="text-sm text-ink-soft"> de {sobreDiez(parte.peso)}</span>
    </>
  )
}

// En pantallas anchas cada dato queda debajo de su tramo; si algún tramo es
// demasiado angosto para su texto, se usa la lista apilada.
function Leyenda({ partes }) {
  const alineable = partes.every(parte => parte.peso >= 25)
  return (
    <dl
      className={`mt-3 grid gap-y-2 ${
        alineable ? 'md:flex md:gap-0' : 'sm:grid-cols-2 sm:gap-x-8'
      }`}
    >
      {partes.map((parte, i) => (
        <div
          key={parte.clave}
          className={`flex items-baseline gap-2.5 min-w-0 ${
            alineable
              ? `md:flex-col md:items-start md:gap-0.5 ${i < partes.length - 1 ? 'md:pr-4' : ''}`
              : ''
          }`}
          style={alineable ? { flexBasis: `${parte.peso}%` } : undefined}
        >
          <dt className="flex items-baseline gap-2 min-w-0 text-sm text-ink-mid">
            <span
              className={`w-2.5 h-2.5 rounded-[2px] flex-shrink-0 translate-y-px ${COLORES[parte.clave].muestra}`}
            />
            <span className="truncate">{parte.nombre}</span>
          </dt>
          <dd
            className={`ml-auto flex-shrink-0 whitespace-nowrap ${
              alineable ? 'md:ml-[1.125rem]' : ''
            }`}
          >
            <ValorParte parte={parte} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default function TarjetaNotaHemisemestre({
  hs,
  docPonderado,
  coevPonderado,
  final,
  incompleto,
  coevBloqueada,
  pesoDocente,
  pesoCoev,
  comentario,
  califDoc,
  rubricaDoc,
  calificacionRolAnterior
}) {
  const [rubricaAbierta, setRubricaAbierta] = useState(false)

  const sinCalificar = docPonderado === null && coevPonderado === null
  const rolAnterior =
    rubricaDoc?.tipo === 'CALIF_EVALUADOR' ? 'evaluador' : 'expositor'

  const partes = [
    {
      clave: 'docente',
      nombre: calificacionRolAnterior
        ? `Docente, rol de ${rolAnterior}`
        : 'Calificación docente',
      peso: pesoDocente,
      valor: docPonderado
    },
    {
      clave: 'coevaluacion',
      nombre: 'Coevaluación',
      peso: pesoCoev,
      valor: coevPonderado,
      bloqueada: coevBloqueada
    }
  ].filter(parte => parte.peso > 0)

  const sinPeso = [
    pesoDocente === 0 && 'la calificación docente',
    pesoCoev === 0 && 'la coevaluación'
  ].filter(Boolean)

  const idRubrica = `rubrica-${hs.id}`

  return (
    <section
      aria-labelledby={`nota-${hs.id}`}
      className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-5 py-5 md:px-7 md:py-6 mb-5"
    >
      <header className="flex items-center justify-between gap-3 mb-5">
        <h2 id={`nota-${hs.id}`} className="text-lg">
          {hs.nombre}
        </h2>
        {!sinCalificar && (
          <Badge variant={incompleto ? 'pending' : 'ok'}>
            {incompleto ? 'Provisional' : 'Nota final'}
          </Badge>
        )}
      </header>

      <div className="grid gap-5 md:grid-cols-[minmax(7.5rem,auto)_1fr] md:gap-10">
        <p className="leading-none whitespace-nowrap md:pt-1">
          {final !== null ? (
            <span className="font-cifra font-semibold text-[4.5rem] tracking-[-0.01em] tabular-nums text-ink">
              {final.toFixed(1)}
            </span>
          ) : (
            <span className="font-cifra font-semibold text-[2.25rem] text-ink-soft">
              Sin nota
            </span>
          )}
          {final !== null && (
            <span className="text-base text-ink-soft ml-1.5">de 10</span>
          )}
        </p>
        <div className="min-w-0 md:self-start md:pt-3">
          <Escala partes={partes} />
          {sinCalificar ? (
            <p className="text-sm text-ink-soft leading-relaxed mt-4 max-w-[62ch]">
              Todavía no tienes calificaciones en este hemisemestre. Tu nota
              aparece aquí cuando el docente califica tu exposición y tus
              compañeros te coevalúan.
            </p>
          ) : (
            <Leyenda partes={partes} />
          )}
        </div>
      </div>

      {/* Notas sobre la composición */}
      {(coevBloqueada || calificacionRolAnterior || sinPeso.length > 0 ||
        (incompleto && !sinCalificar)) && (
        <div className="mt-4 space-y-1.5 text-xs leading-relaxed max-w-[70ch]">
          {incompleto && !sinCalificar && (
            <p className="text-sice-amber dark:text-amber-200">
              La nota cambiará cuando lleguen las calificaciones pendientes.
            </p>
          )}
          {coevBloqueada && (
            <p className="text-sice-red dark:text-red-300">
              El docente bloqueó tu coevaluación porque no presentaste con tu
              grupo. Este componente cuenta como 0.
            </p>
          )}
          {calificacionRolAnterior && (
            <p className="text-sice-amber dark:text-amber-200">
              El docente te calificó con la rúbrica de tu rol anterior ({rolAnterior}).
              Si cambiaste de rol, pregúntale si debe actualizarla.
            </p>
          )}
          {sinPeso.length > 0 && (
            <p className="text-ink-soft">
              En este hemisemestre {sinPeso.join(' y ')} no cuenta para la nota.
            </p>
          )}
        </div>
      )}

      {comentario && (
        <figure className="mt-6 border-l-[3px] border-nota-docente dark:border-blue-400 pl-4">
          <figcaption className="text-xs font-semibold text-ink-soft mb-1">
            Retroalimentación del docente
          </figcaption>
          <blockquote className="text-sm text-ink-mid leading-relaxed max-w-[68ch] whitespace-pre-line">
            {comentario}
          </blockquote>
        </figure>
      )}

      {califDoc && rubricaDoc && (
        <div className="mt-5 pt-4 border-t border-black/[0.07] dark:border-white/10">
          <button
            type="button"
            onClick={() => setRubricaAbierta(v => !v)}
            aria-expanded={rubricaAbierta}
            aria-controls={idRubrica}
            className="group -mx-2 px-2 py-1.5 rounded-sm inline-flex items-center gap-2 text-sm font-semibold text-gold dark:text-gold-dim hover:bg-gold-soft/60 dark:hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            {rubricaAbierta ? 'Ocultar rúbrica' : 'Ver rúbrica calificada'}
            <span className="font-normal text-ink-soft">
              {califDoc.puntaje} de {puntajeMaximo(rubricaDoc)} pts
            </span>
            <ExpandMoreIcon
              className={`w-5 h-5 transition-transform duration-200 motion-reduce:transition-none ${
                rubricaAbierta ? 'rotate-180' : ''
              }`}
            />
          </button>

          {rubricaAbierta && (
            <div id={idRubrica} className="mt-4">
              <p className="text-sm font-semibold text-ink mb-1">
                {rubricaDoc.nombre}
              </p>
              {rubricaDoc.nota_especial && (
                <p className="text-xs text-ink-soft leading-relaxed mb-4 max-w-[70ch]">
                  {rubricaDoc.nota_especial}
                </p>
              )}
              <div className="mt-4">
                <RubricaForm
                  rubrica={rubricaDoc}
                  seleccionadas={califDoc.respuestas}
                  soloLectura
                />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
