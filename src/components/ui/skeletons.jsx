import Skeleton from 'react-loading-skeleton'
import 'react-loading-skeleton/dist/skeleton.css'
// Importación circular intencional: solo se usan al renderizar, y reutilizar
// los contenedores reales evita que los skeletons se desfasen de la UI.
import { Panel, Spinner, Tabla, FilaTabla, CeldaTabla } from './index.jsx'

// ============================================================
// Primitivas
// ============================================================
// Los textos se simulan con las mismas clases tipográficas que la UI (así
// ocupan su interlineado real) y los demás elementos con clases de Tailwind.

const rango = n => Array.from({ length: n }, (_, i) => i)

// Contenedores de página que no tienen componente propio en la UI
const TARJETA =
  'bg-white dark:bg-slate-800 border border-black/[0.11] dark:border-white/10 rounded-DEFAULT shadow-card'

// Colores para skeletons sobre fondos oscuros (barras de acción)
const SOBRE_OSCURO = {
  baseColor: '#2d394d',
  highlightColor: '#414c5e'
}

// Rectángulo cuyo tamaño se define con clases (w-*, h-*)
function Bloque({ className = '', radio = '6px', ...props }) {
  return (
    <Skeleton
      inline
      height="100%"
      borderRadius={radio}
      style={{ display: 'block' }}
      containerClassName={`block max-w-full flex-shrink-0 ${className}`}
      {...props}
    />
  )
}

// Alturas reales de Button: los íconos de MUI miden 24px y lo agrandan
function Boton({
  className = 'w-32',
  size = 'md',
  icono = false,
  borde = true,
  ...props
}) {
  const alturas = {
    sm: icono ? (borde ? 'h-[38px]' : 'h-9') : borde ? 'h-[30px]' : 'h-7',
    md: icono ? 'h-[46px]' : 'h-[42px]'
  }
  return <Bloque className={`${alturas[size]} ${className}`} {...props} />
}

function Etiqueta({ className = 'w-20' }) {
  return <Bloque className={`h-6 ${className}`} radio="9999px" />
}

// Línea de texto: la altura la determina el tamaño de letra de `className`
function Linea({ className = 'text-sm', ancho = '100%', ...props }) {
  return (
    <div className={className}>
      <Skeleton
        inline
        width={ancho}
        borderRadius="4px"
        style={{ maxWidth: '100%', verticalAlign: 'middle', top: '-1px' }}
        {...props}
      />
    </div>
  )
}

// Párrafo con un número de líneas por pantalla: [móvil, md, lg]
function Parrafo({ className = 'text-sm', lineas = [1, 1, 1], ancho }) {
  const [movil, md, lg] = lineas
  const anchos = ['100%', '92%', '97%', '88%']
  return (
    <div className={className}>
      {rango(Math.max(...lineas)).map(i => (
        <Linea
          key={i}
          ancho={ancho ?? anchos[i % anchos.length]}
          className={`${i < movil ? 'block' : 'hidden'} ${
            i < md ? 'md:block' : 'md:hidden'
          } ${i < lg ? 'lg:block' : 'lg:hidden'}`}
        />
      ))}
    </div>
  )
}

// Equivalente a <Campo> con un Input o Select
function CampoSkeleton({
  className = '',
  ancho = '8rem',
  altura = 'h-[42px]',
  pista = false
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <Linea className="text-xs" ancho={ancho} />
      <Bloque className={`w-full ${altura}`} />
      {pista && <Linea className="text-xs" ancho="9rem" />}
    </div>
  )
}

// Equivalente a <VolverLink>
function VolverSkeleton() {
  return (
    <div className="h-6 mb-4 flex items-center">
      <Bloque className="w-[69px] h-4" radio="4px" />
    </div>
  )
}

// Equivalente a <CabeceraPagina>
function CabeceraSkeleton({
  className = 'mb-7',
  anchoEyebrow = '16rem',
  anchoTitulo = '18rem',
  lineasTitulo = [1, 1, 1],
  interlineado = 'leading-[1.2]',
  anchoDescripcion,
  lineas = [2, 1, 1],
  children
}) {
  return (
    <div className={className}>
      <Linea className="text-xs mb-1.5" ancho={anchoEyebrow} />
      <Parrafo
        className={`text-[1.75rem] ${interlineado}`}
        lineas={lineasTitulo}
        ancho={anchoTitulo}
      />
      {lineas && (
        <Parrafo
          className="text-sm mt-1"
          lineas={lineas}
          ancho={anchoDescripcion}
        />
      )}
      {children}
    </div>
  )
}

function StatsSkeleton({
  etiquetas,
  className = 'grid-cols-2 md:grid-cols-4 mb-6'
}) {
  return (
    <div className={`grid gap-3 ${className}`}>
      {etiquetas.map((lineas, i) => (
        <div
          key={i}
          className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-4 py-3.5"
        >
          <Bloque className="w-10 h-[30px] mb-1.5" />
          <Parrafo className="text-xs" lineas={lineas} ancho="75%" />
        </div>
      ))}
    </div>
  )
}

// ---- Rúbricas ----
// Forma aproximada de cada rúbrica (ver schemas/seed_rubricas.sql): por
// criterio, líneas de la observación en [móvil, md, lg], nº de opciones y
// cuántas de ellas (las primeras) son largas y se parten bajo `lg`.
const RUBRICAS = {
  CALIF_EXPOSITOR: [
    [
      { obs: [8, 5, 3], opciones: 4 },
      { obs: [1, 1, 1], opciones: 4, largas: 2 }
    ],
    [
      { obs: [9, 7, 3], opciones: 4 },
      { obs: [2, 1, 1], opciones: 4 },
      { obs: [2, 1, 1], opciones: 3 }
    ]
  ],
  CALIF_EVALUADOR: [
    [
      { obs: [8, 5, 3], opciones: 4 },
      { obs: [3, 2, 1], opciones: 4, largas: 2 }
    ],
    [
      { obs: [9, 7, 3], opciones: 4 },
      { obs: [9, 7, 3], opciones: 4 }
    ]
  ],
  COEVAL_EXPOSITOR: [
    [
      { obs: [4, 3, 2], opciones: 3 },
      { obs: [5, 3, 2], opciones: 3 }
    ]
  ],
  COEVAL_EVALUADOR: [
    [
      { obs: [5, 4, 2], opciones: 3 },
      { obs: [7, 5, 3], opciones: 3 }
    ]
  ]
}

function tipoRubrica(prefijo, rol) {
  return `${prefijo}_${rol === 'evaluador' ? 'EVALUADOR' : 'EXPOSITOR'}`
}

// Equivalente a <RubricaForm>
function RubricaSkeleton({ tipo }) {
  return (
    <div className="space-y-8">
      {RUBRICAS[tipo].map((criterios, c) => (
        <div key={c}>
          <div className="flex justify-between items-center pb-2 mb-5 border-b border-black/15 dark:border-white/15">
            <Linea className="text-base" ancho="9rem" />
            <Linea className="text-lg" ancho="5rem" />
          </div>
          <div className="space-y-6">
            {criterios.map(({ obs, opciones, largas = 0 }, i) => (
              <div key={i}>
                <Linea className="text-sm mb-1" ancho="16rem" />
                <Parrafo className="text-xs leading-relaxed" lineas={obs} />
                <div className="mt-2.5 flex flex-col gap-1.5">
                  {rango(opciones).map(o => (
                    <Bloque
                      key={o}
                      className={`w-full ${o < largas ? 'h-[44px]' : 'h-[42px]'}`}
                      radio="6px"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// Barra inferior fija de los formularios de rúbrica (BarraRubrica)
function BarraAccionSkeleton({ className = '', anchoBoton, children }) {
  return (
    <div
      className={`sticky bottom-0 bg-sidebar rounded-sm shadow-md overflow-hidden ${className}`}
    >
      <div className="h-1 bg-white/10" />
      <div className="px-5 py-3 flex flex-wrap justify-between items-center gap-4">
        {children}
        <Boton icono className={`ml-auto ${anchoBoton}`} {...SOBRE_OSCURO} />
      </div>
    </div>
  )
}

// ============================================================
// Profesor
// ============================================================

export function GruposSkeleton({ asignacionAutonoma = true }) {
  const controles = asignacionAutonoma ? 3 : 2
  return (
    <div role="status" aria-label="Cargando grupos y temas">
      <div className="mb-6">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="14rem" />
        <Linea className="text-sm mt-1" ancho="12rem" />
        <Linea className="text-xs mt-2" ancho="11rem" />
      </div>

      {/* PanelSesion */}
      <div className={`${TARJETA} mb-6`}>
        <div className="px-5 pb-4 pt-4 sm:px-6">
          <div className="flex items-baseline justify-between gap-4">
            <Linea className="text-xl" ancho="15rem" />
            <Linea className="text-xs" ancho="3.5rem" />
          </div>
          <Bloque className="mt-2.5 h-2 w-full" radio="9999px" />
        </div>
        <div className="grid border-t border-black/[0.07] dark:border-white/10 sm:grid-flow-col sm:auto-cols-fr">
          {rango(controles).map(i => (
            <div
              key={i}
              className="flex items-center justify-between gap-4 px-5 py-3 sm:px-6"
            >
              <div>
                <Linea className="text-sm" ancho="6.5rem" />
                <Linea className="text-xs" ancho="9rem" />
              </div>
              <Bloque className="h-6 w-11" radio="9999px" />
            </div>
          ))}
        </div>
      </div>

      {/* Búsqueda y filtro */}
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Bloque className="h-[38px] w-full sm:max-w-xs" />
        <Bloque className="h-[34px] w-[17rem]" />
      </div>

      {/* Lista de grupos */}
      <div className={TARJETA}>
        {rango(3).map(g => (
          <div
            key={g}
            className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 border-b border-black/[0.07] px-4 py-5 last:border-0 dark:border-white/10 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-x-5 sm:px-6"
          >
            <Bloque className="h-9 w-9 sm:h-12 sm:w-11" />
            <div className="min-w-0">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex-1">
                  <Linea className="text-[1.0625rem] leading-snug" ancho="70%" />
                  <Bloque className="mt-2 h-1.5 w-[6.5rem]" radio="9999px" />
                </div>
                <Bloque className="h-6 w-[8.5rem]" radio="9999px" />
              </div>
              <div className="mt-4 flex flex-col">
                {rango(4).map(m => (
                  <div
                    key={m}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <Linea className="text-sm" ancho="11rem" />
                      <Linea className="text-xs mt-0.5" ancho="5rem" />
                    </div>
                    <div className="flex items-center gap-3">
                      <Linea className="hidden text-sm sm:block" ancho="3rem" />
                      <Boton size="sm" className="w-[74px]" />
                      <Bloque className="h-8 w-8" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function PendientesSkeleton() {
  return (
    <div className="max-w-4xl" role="status" aria-label="Cargando pendientes">
      <div className="mb-7">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="10rem" />
        <Linea className="text-sm mt-1" ancho="9rem" />
      </div>
      <div className="mb-8">
        <Linea className="text-[1.75rem] leading-none mb-3" ancho="16rem" />
        <Bloque className="w-full h-4" radio="3px" />
        <Linea className="text-xs mt-1" ancho="100%" />
      </div>
      {rango(3).map(g => (
        <div key={g} className={`${TARJETA} px-5 py-5 md:px-7 mb-4`}>
          <div className="flex items-start gap-4 mb-3">
            <Bloque className="w-6 h-8 flex-shrink-0" radio="4px" />
            <div className="flex-1 min-w-0">
              <Linea className="text-sm" ancho="16rem" />
              <Linea className="text-xs mt-1" ancho="7rem" />
            </div>
          </div>
          <div className="sm:pl-[3.25rem] divide-y divide-black/[0.07] dark:divide-white/10">
            {rango(2).map(f => (
              <div key={f} className="flex items-center gap-3 py-2.5 last:pb-0">
                <div className="flex-1 min-w-0">
                  <Linea className="text-sm" ancho="12rem" />
                  <Linea className="text-xs" ancho="5rem" />
                </div>
                <Boton size="sm" className="w-[78px]" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function CalificarSkeleton({ rol }) {
  return (
    <div role="status" aria-label="Cargando rúbrica de calificación">
      <VolverSkeleton />
      <div className="mb-6">
        <Linea className="text-[1.75rem] leading-tight" ancho="16rem" />
        <Linea className="text-sm mt-1" ancho="14rem" />
        <Linea className="text-sm mt-1" ancho="20rem" />
      </div>
      <div className={`${TARJETA} px-5 py-6 md:px-7 mb-5`}>
        <RubricaSkeleton tipo={tipoRubrica('CALIF', rol)} />
        <div className="mt-8 pt-6 border-t border-black/[0.08] dark:border-white/10">
          <CampoSkeleton ancho="13rem" altura="h-[90px]" />
        </div>
      </div>
      <BarraAccionSkeleton anchoBoton="w-[190px]">
        <Bloque className="w-[220px] h-7" radio="4px" {...SOBRE_OSCURO} />
      </BarraAccionSkeleton>
    </div>
  )
}

// Detalle de autoevaluación que consulta el profesor (solo lectura)
export function AutoevaluacionSkeleton({ rol }) {
  return (
    <div role="status" aria-label="Cargando autoevaluación">
      <VolverSkeleton />
      <CabeceraSkeleton
        className="mb-6"
        anchoDescripcion="11rem"
        lineas={[1, 1, 1]}
      />
      {['CALIF', 'COEVAL'].map(prefijo => (
        <div
          key={prefijo}
          className="bg-white dark:bg-slate-800 rounded-DEFAULT shadow-card p-5 md:p-6 mb-4"
        >
          <RubricaSkeleton tipo={tipoRubrica(prefijo, rol)} />
        </div>
      ))}
    </div>
  )
}

export function CoevaluacionesSkeleton({ filas = 8 }) {
  return (
    <div className="max-w-4xl" role="status" aria-label="Cargando seguimiento de coevaluaciones">
      <div className="mb-7">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="22rem" />
        <Linea className="text-sm mt-1" ancho="9rem" />
        <Parrafo
          className="text-sm leading-relaxed mt-3 max-w-[64ch]"
          lineas={[2, 1, 1]}
        />
      </div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-[16rem] flex-1 max-w-xl">
          <Linea className="text-[1.75rem] leading-none mb-3" ancho="18rem" />
          <Bloque className="w-full h-4" radio="3px" />
        </div>
        <Linea className="text-sm" ancho="11rem" />
      </div>
      <div className={`${TARJETA} overflow-hidden`}>
        <div className="flex gap-6 px-5 md:px-6 py-3 border-b border-black/[0.08] dark:border-white/10">
          <Linea className="text-xs flex-1" ancho="5rem" />
          <Linea className="text-xs w-20" ancho="3rem" />
          <Linea className="text-xs flex-1" ancho="3rem" />
        </div>
        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
          {rango(filas).map(i => (
            <div key={i} className="flex items-center gap-6 px-5 md:px-6 py-3">
              <Linea className="text-sm flex-1" ancho="12rem" />
              <Linea className="text-base w-20" ancho="1rem" />
              <Linea className="text-sm flex-1" ancho="7rem" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function EstudiantesSkeleton() {
  return (
    <div className="max-w-4xl" role="status" aria-label="Cargando estudiantes">
      <div className="mb-7">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="20rem" />
        <Parrafo
          className="text-sm leading-relaxed mt-3 max-w-[64ch]"
          lineas={[4, 2, 2]}
        />
      </div>
      <div className="flex gap-2 mb-6">
        <Bloque className="flex-1 h-[42px]" radio="6px" />
        <Boton className="w-[84px]" />
      </div>
      <div className={`${TARJETA} overflow-hidden`}>
        <div className="px-5 md:px-7 py-4 border-b border-black/[0.07] dark:border-white/10 flex items-center justify-between">
          <Linea className="text-base" ancho="7rem" />
          <Linea className="text-lg" ancho="6rem" />
        </div>
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-soft">
          <Spinner className="w-4 h-4" /> Cargando estudiantes…
        </div>
      </div>
    </div>
  )
}

export function ReportesSkeleton() {
  return (
    <div className="max-w-4xl" role="status" aria-label="Cargando reportes">
      <div className="mb-7">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="14rem" />
        <Parrafo
          className="text-sm leading-relaxed mt-3 max-w-[64ch]"
          lineas={[3, 2, 2]}
        />
      </div>
      <Linea className="text-base mb-3" ancho="9rem" />
      <div className="grid gap-3 sm:grid-cols-2 mb-8">
        {rango(2).map(i => (
          <div key={i} className={`${TARJETA} px-5 py-4`}>
            <Linea className="text-sm" ancho="10rem" />
            <Linea className="text-sm mt-3" ancho="100%" />
            <Linea className="text-sm mt-2" ancho="100%" />
          </div>
        ))}
      </div>
      <div className={`${TARJETA} px-5 py-6 md:px-7`}>
        <Linea className="text-base" ancho="9rem" />
        <Bloque className="mt-4 w-full max-w-[30rem] h-[38px]" radio="6px" />
        <Boton icono className="mt-5 w-full sm:w-[170px]" />
      </div>
    </div>
  )
}

// ---- Administración ----

export function AdminInicioSkeleton() {
  return (
    <div role="status" aria-label="Cargando administración">
      <div className="mb-8">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="13rem" />
        <Linea className="text-sm mt-1" ancho="20rem" />
      </div>
      <div className="flex max-w-3xl flex-col gap-3">
        {rango(3).map(i => (
          <div
            key={i}
            className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 p-1"
          >
            <Bloque className="mt-2 h-9 w-9" radio="9999px" />
            <div className="py-2">
              <Linea className="text-lg" ancho="12rem" />
              <Parrafo className="mt-0.5 text-sm" lineas={[2, 1, 1]} ancho="85%" />
              <Linea className="mt-2 text-xs" ancho="14rem" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// Las funciones de administración cargan con este mismo spinner; se repite
// aquí para que no haya un salto al pasar del Shell a la página.
function CargandoAdmin() {
  return (
    <div className="flex items-center justify-center gap-2 h-64 text-sm text-ink-soft">
      <Spinner className="w-4 h-4" /> Cargando…
    </div>
  )
}

// Equivalente al contenido de StepParalelo
export function AdminParaleloSkeleton() {
  return (
    <Panel>
      <Linea className="text-[1.05rem] leading-[1.2] mb-5" ancho="18rem" />
      <div className="flex flex-col gap-5">
        <div className="flex items-end gap-2">
          <CampoSkeleton className="flex-1" altura="h-[43px]" />
          <Boton size="sm" icono className="w-[108px]" />
        </div>
        <div className="h-6 flex items-center">
          <Bloque className="w-[190px] h-3" radio="4px" />
        </div>
        <div className="flex justify-end">
          <Boton icono className="w-[127px]" />
        </div>
      </div>
    </Panel>
  )
}

// Equivalente al contenido de StepGrupos
export function AdminGruposSkeleton() {
  return (
    <div
      className="flex flex-col gap-4"
      role="status"
      aria-label="Cargando grupos"
    >
      <Panel>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <CampoSkeleton className="flex-1" altura="h-[43px]" />
          <Boton
            size="sm"
            icono
            className="w-[117px] self-start sm:self-end"
          />
        </div>
      </Panel>
      <div>
        <div className="-mx-5 px-5 py-3 mb-3 border-b border-black/[0.08] dark:border-white/10 sm:-mx-10 sm:px-10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Linea className="text-[1.05rem] leading-[1.2]" ancho="13rem" />
            <Linea className="text-sm" ancho="7.5rem" />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {rango(4).map(g => (
            <div key={g} className={`${TARJETA} p-4`}>
              <Linea className="text-xs mb-3" ancho="3.5rem" />
              {/* Contenedor de acciones, vacío fuera del modo edición */}
              <div className="flex flex-col gap-1.5">
                {rango(4).map(m => (
                  <div
                    key={m}
                    className="flex flex-wrap items-center gap-2 bg-surface rounded-sm px-3 py-2"
                  >
                    <Linea
                      className="w-full min-w-0 text-sm sm:w-auto sm:flex-1 sm:min-w-[140px]"
                      ancho="10rem"
                    />
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      <Etiqueta className="w-[75px]" />
                      {m === 0 && <Etiqueta className="w-[49px]" />}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function AdminCrearSkeleton() {
  return (
    <div role="status" aria-label="Cargando administración" className="max-w-4xl">
      <VolverSkeleton />
      <div className="mb-6">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="15rem" />
        <Parrafo className="text-sm mt-1" lineas={[2, 1, 1]} ancho="26rem" />
      </div>
      {/* IndicadorPasos */}
      <div className="mb-6 grid grid-cols-3 gap-2 sm:gap-3">
        {rango(3).map(i => (
          <div key={i} className="flex flex-col gap-2">
            <Bloque className="h-1 w-full" radio="9999px" />
            <div className="flex items-center gap-2">
              <Bloque className="h-5 w-5" radio="50%" />
              <Bloque className="h-3.5 w-20" radio="4px" />
            </div>
            <Linea className="hidden text-xs pl-7 sm:block" ancho="9rem" />
          </div>
        ))}
      </div>
      <CargandoAdmin />
    </div>
  )
}

export function AdminFinalizarSkeleton() {
  return (
    <div role="status" aria-label="Cargando estado del hemisemestre">
      <VolverSkeleton />
      <CargandoAdmin />
    </div>
  )
}

// ============================================================
// Estudiante
// ============================================================

function CabeceraEstudianteSkeleton({ anchoTitulo = '9rem', lineas = [3, 2, 2] }) {
  return (
    <>
      <Linea className="text-[1.75rem] leading-[1.2]" ancho={anchoTitulo} />
      <Linea className="text-sm mt-1" ancho="14rem" />
      <Parrafo
        className="text-sm leading-relaxed mt-3 max-w-[64ch]"
        lineas={lineas}
      />
    </>
  )
}

export function MiGrupoSkeleton({
  conAsignacion = true,
  abierta = true,
  conAplicarAmbos = true
}) {
  return (
    <div role="status" aria-label="Cargando asignación de grupos">
      <div className="mb-7">
        <CabeceraEstudianteSkeleton />
      </div>

      <div className="mb-8 flex items-center gap-5 border-l-[3px] border-black/10 dark:border-white/15 pl-5 py-1">
        {conAsignacion && <Bloque className="w-8 h-[3.2rem]" radio="4px" />}
        <div className="flex-1 min-w-0">
          <Linea className="text-base" ancho="20rem" />
          {conAsignacion && <Linea className="text-sm mt-0.5" ancho="14rem" />}
        </div>
      </div>

      {conAplicarAmbos && (
        <div className="flex items-center gap-3 mb-5">
          <Bloque className="w-11 h-6" radio="999px" />
          <Linea className="text-sm" ancho="250px" />
        </div>
      )}

      {/* TarjetaAsignacionGrupo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {rango(4).map(g => (
          <div key={g} className={`${TARJETA} p-5 md:p-6 flex flex-col h-full`}>
            <div className="flex items-start gap-4 mb-4">
              <Bloque className="w-6 h-[2.2rem]" radio="4px" />
              <div className="flex-1 min-w-0">
                <Linea className="text-base leading-snug" ancho="80%" />
                <Linea className="text-xs mt-1" ancho="9rem" />
              </div>
            </div>
            <div className="flex flex-col gap-1 mb-4">
              {rango(4).map(m => (
                <Bloque key={m} className="w-full h-9" radio="6px" />
              ))}
            </div>
            {abierta && (
              <div className="mt-auto pt-4 border-t border-black/[0.07] dark:border-white/10">
                <Boton className="w-full" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export function CoevaluarSkeleton() {
  return (
    <div role="status" aria-label="Cargando coevaluación">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-7">
        <div className="w-[618px] max-w-full">
          <CabeceraEstudianteSkeleton anchoTitulo="10rem" lineas={[3, 2, 2]} />
        </div>
        <Boton size="sm" icono className="w-[117px]" />
      </div>

      <div className="mb-8">
        <Linea className="text-[1.75rem] leading-none mb-3" ancho="14rem" />
        <Bloque className="w-full h-4" radio="3px" />
        <Linea className="text-xs mt-6" ancho="20rem" />
      </div>

      {rango(2).map(s => (
        <div key={s} className={`${TARJETA} px-5 py-5 md:px-7 md:py-6 mb-5`}>
          <Linea className="text-base mb-4" ancho="9rem" />
          <div className="divide-y divide-black/[0.07] dark:divide-white/10">
            {rango(2).map(f => (
              <div
                key={f}
                className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 py-4 first:pt-0 last:pb-0"
              >
                <div className="flex items-start gap-4 flex-1 min-w-0">
                  <Bloque className="w-6 h-8 flex-shrink-0" radio="4px" />
                  <div className="flex-1 min-w-0">
                    <Linea className="text-sm" ancho="16rem" />
                    <Linea className="text-xs mt-1" ancho="20rem" />
                  </div>
                </div>
                {s === 0 && <Boton className="w-full sm:w-[160px]" />}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function CoevaluarFormSkeleton({
  roles = ['expositor', 'expositor', 'evaluador']
}) {
  return (
    <div role="status" aria-label="Cargando formulario de coevaluación">
      <VolverSkeleton />
      <div className="mb-7">
        <Linea className="text-[1.75rem] leading-tight" ancho="16rem" />
        <Linea className="text-sm mt-1" ancho="20rem" />
        <Parrafo
          className="text-sm leading-relaxed mt-3 max-w-[64ch]"
          lineas={[3, 2, 2]}
        />
      </div>
      {roles.map((rol, i) => (
        <div key={i} className={`${TARJETA} px-5 py-6 md:px-7 mb-5`}>
          <div className="flex justify-between items-start gap-4 mb-6">
            <div>
              <Linea className="text-lg" ancho="12rem" />
              <Linea className="text-xs mt-0.5" ancho="5rem" />
            </div>
            <Linea className="text-sm" ancho="6rem" />
          </div>
          <RubricaSkeleton tipo={tipoRubrica('COEVAL', rol)} />
        </div>
      ))}
      <BarraAccionSkeleton anchoBoton="w-[194px]">
        <Bloque className="w-[170px] h-3" radio="4px" {...SOBRE_OSCURO} />
      </BarraAccionSkeleton>
    </div>
  )
}

export function AutoevaluarSkeleton({ rol }) {
  return (
    <div role="status" aria-label="Cargando autoevaluación">
      <div className="mb-7">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="16rem" />
        <Linea className="text-sm mt-1" ancho="9rem" />
        <Parrafo
          className="text-sm leading-relaxed mt-3 max-w-[64ch]"
          lineas={[3, 2, 2]}
        />
      </div>
      {['CALIF', 'COEVAL'].map(prefijo => (
        <div key={prefijo} className={`${TARJETA} px-5 py-6 md:px-7 mb-5`}>
          <div className="mb-6">
            <Linea className="text-lg" ancho="15rem" />
            <Linea className="text-xs mt-0.5" ancho="12rem" />
          </div>
          <RubricaSkeleton tipo={tipoRubrica(prefijo, rol)} />
        </div>
      ))}
      <BarraAccionSkeleton anchoBoton="w-[216px]">
        <Bloque className="w-[170px] h-3" radio="4px" {...SOBRE_OSCURO} />
      </BarraAccionSkeleton>
    </div>
  )
}

export function NotasSkeleton({ cantidad = 2 }) {
  return (
    <div role="status" aria-label="Cargando notas">
      <div className="mb-7">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="9rem" />
        <Linea className="text-sm mt-1" ancho="12rem" />
        <Parrafo
          className="text-sm leading-relaxed mt-3 max-w-[64ch]"
          lineas={[3, 2, 2]}
        />
      </div>
      {rango(cantidad).map(i => (
        <div key={i} className={`${TARJETA} px-5 py-5 md:px-7 md:py-6 mb-5`}>
          <div className="flex items-center justify-between gap-3 mb-5">
            <Linea className="text-lg leading-[1.2]" ancho="11rem" />
            <Bloque className="w-[78px] h-6" radio="999px" />
          </div>
          <div className="grid gap-5 md:grid-cols-[minmax(7.5rem,auto)_1fr] md:gap-10">
            <div className="flex items-end gap-1.5 md:pt-1">
              <Bloque className="w-[78px] h-[3.4rem]" radio="6px" />
              <Linea className="text-base" ancho="2.5rem" />
            </div>
            <div className="min-w-0 md:pt-3">
              <Bloque className="w-full h-3 mb-2.5" radio="3px" />
              <Bloque className="w-full h-4" radio="3px" />
              <div className="mt-3 grid gap-y-2 md:flex md:gap-0">
                <div className="md:basis-[70%] flex md:block justify-between">
                  <Linea ancho="9.5rem" />
                  <Linea className="text-lg md:mt-0.5" ancho="3.5rem" />
                </div>
                <div className="md:basis-[30%] flex md:block justify-between">
                  <Linea ancho="7rem" />
                  <Linea className="text-lg md:mt-0.5" ancho="3.5rem" />
                </div>
              </div>
            </div>
          </div>
          <div className="mt-6 pl-4 border-l-[3px] border-black/10 dark:border-white/15">
            <Linea className="text-xs mb-1" ancho="11rem" />
            <Parrafo
              className="text-sm leading-relaxed max-w-[68ch]"
              lineas={[3, 2, 2]}
            />
          </div>
          <div className="mt-5 pt-4 border-t border-black/[0.07] dark:border-white/10">
            <Linea className="text-sm py-1.5" ancho="15rem" />
          </div>
        </div>
      ))}
    </div>
  )
}

// ============================================================
// Páginas comunes
// ============================================================

export function CuentaSkeleton() {
  return (
    <div className="max-w-xl" role="status" aria-label="Cargando cuenta">
      <div className="mb-7">
        <Linea className="text-[1.75rem] leading-[1.2]" ancho="10rem" />
      </div>
      <div className="mb-8 border-l-[3px] border-black/10 dark:border-white/15 pl-5 py-1 flex flex-col gap-2">
        {rango(3).map(i => (
          <Linea key={i} className="text-sm" ancho={i === 1 ? '17rem' : '13rem'} />
        ))}
      </div>
      <div className={`${TARJETA} px-5 py-6 md:px-7`}>
        <Linea className="text-lg" ancho="11rem" />
        <Linea className="text-sm mt-1 mb-5" ancho="18rem" />
        <div className="flex flex-col gap-4">
          <CampoSkeleton ancho="7rem" />
          <CampoSkeleton ancho="7rem" pista />
          <CampoSkeleton ancho="10rem" />
          <div className="flex justify-end pt-2">
            <Boton className="w-[160px]" />
          </div>
        </div>
      </div>
    </div>
  )
}

export function AcercaDeSkeleton() {
  const seccion = (titulo, contenido) => (
    <div className="grid gap-3 md:grid-cols-[11rem_1fr] md:gap-10 py-7 border-t border-black/10 dark:border-white/10">
      <Linea className="text-base" ancho={titulo} />
      <div>{contenido}</div>
    </div>
  )
  return (
    <div
      className="max-w-4xl"
      role="status"
      aria-label="Cargando información del sistema"
    >
      <div className="mb-10">
        <Bloque className="w-[11.5rem] h-[4.6rem]" radio="6px" />
        <Linea className="text-base mt-5" ancho="17rem" />
        <Linea className="text-sm mt-0.5" ancho="9rem" />
      </div>
      {seccion(
        '6rem',
        <Parrafo className="text-sm leading-relaxed" lineas={[5, 3, 3]} />
      )}
      {seccion(
        '5rem',
        <div className="flex flex-col gap-3">
          {rango(3).map(i => (
            <Linea key={i} className="text-sm" ancho="16rem" />
          ))}
        </div>
      )}
      {seccion('6rem', <Linea className="text-sm" ancho="22rem" />)}
    </div>
  )
}

/**
 * Verificación de sesión (antes de saber si va al login o al panel)
 */
export function AuthSkeleton() {
  return (
    <div
      className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card p-6 md:p-8 space-y-4 text-center max-w-md mx-auto"
      role="status"
      aria-label="Verificando sesión"
    >
      <div className="flex justify-center mb-1">
        <Skeleton circle width="3.25rem" height="3.25rem" />
      </div>
      <Skeleton width="12rem" height="1.5rem" className="mx-auto" />
      <Skeleton
        width="16rem"
        height="0.875rem"
        borderRadius="4px"
        className="mx-auto"
      />
      <div className="pt-3 flex justify-center">
        <Skeleton width="7rem" height="1.75rem" borderRadius="9999px" />
      </div>
    </div>
  )
}

/**
 * Skeleton genérico, para rutas sin uno propio
 */
export function GeneralPageSkeleton() {
  return (
    <div role="status" aria-label="Cargando contenido">
      <CabeceraSkeleton />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rango(2).map(i => (
          <Panel key={i}>
            <Linea className="text-lg mb-3" ancho="40%" />
            <Parrafo className="text-sm" lineas={[3, 3, 3]} />
          </Panel>
        ))}
      </div>
    </div>
  )
}

// ============================================================
// Selección de variante
// ============================================================

const VARIANTES = {
  grupos: GruposSkeleton,
  pendientes: PendientesSkeleton,
  calificar: CalificarSkeleton,
  autoevaluacion: AutoevaluacionSkeleton,
  coevaluaciones: CoevaluacionesSkeleton,
  estudiantes: EstudiantesSkeleton,
  reportes: ReportesSkeleton,
  admin: AdminInicioSkeleton,
  'admin-crear': AdminCrearSkeleton,
  'admin-paralelo': AdminParaleloSkeleton,
  'admin-grupos': AdminGruposSkeleton,
  'admin-finalizar': AdminFinalizarSkeleton,
  'mi-grupo': MiGrupoSkeleton,
  coevaluar: CoevaluarSkeleton,
  'coevaluar-form': CoevaluarFormSkeleton,
  autoevaluar: AutoevaluarSkeleton,
  notas: NotasSkeleton,
  cuenta: CuentaSkeleton,
  'acerca-de': AcercaDeSkeleton,
  auth: AuthSkeleton,
  page: GeneralPageSkeleton
}

export function LoadingSkeleton({ variant = 'page', ...props }) {
  const Variante = VARIANTES[variant] ?? GeneralPageSkeleton
  return <Variante {...props} />
}

// Rutas del Shell → variante. Las más específicas van primero.
const RUTAS = [
  ['/profesor/calificar/', 'calificar'],
  ['/profesor/autoevaluacion/', 'autoevaluacion'],
  ['/profesor/pendientes', 'pendientes'],
  ['/profesor/estudiantes', 'estudiantes'],
  ['/profesor/reportes', 'reportes'],
  ['/profesor/coevaluaciones', 'coevaluaciones'],
  ['/profesor/admin/crear-materia-paralelo', 'admin-crear'],
  ['/profesor/admin/finalizar-hemisemestre', 'admin-finalizar'],
  ['/profesor/admin', 'admin'],
  ['/profesor', 'grupos'],
  ['/estudiante/coevaluar/', 'coevaluar-form'],
  ['/estudiante/coevaluar', 'coevaluar'],
  ['/estudiante/autoevaluar', 'autoevaluar'],
  ['/estudiante/notas', 'notas'],
  ['/estudiante', 'mi-grupo'],
  ['/cuenta', 'cuenta'],
  ['/acerca-de', 'acerca-de']
]

/**
 * Skeleton de la página a la que corresponde `location`. Lo usa el Shell
 * mientras carga el contexto, para no mostrar uno distinto al de la página.
 */
export function RutaSkeleton({ location, esStaff }) {
  const { pathname, state } = location
  // "/" y las rutas del otro rol terminan redirigiendo al inicio del rol.
  const esDeOtroRol = esStaff
    ? pathname.startsWith('/estudiante')
    : pathname.startsWith('/profesor')
  if (pathname === '/' || esDeOtroRol)
    return <LoadingSkeleton variant={esStaff ? 'grupos' : 'mi-grupo'} />

  const variante = RUTAS.find(([ruta]) => pathname.startsWith(ruta))?.[1]
  const props = {}
  if (state?.rolGrupo) props.rol = state.rolGrupo
  if (state?.miembros) props.roles = state.miembros.map(m => m.rolGrupo)
  return <LoadingSkeleton variant={variante} {...props} />
}
