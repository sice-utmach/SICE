import Marca from '../components/layout/Marca.jsx'
import packageJson from '../../package.json'

const equipo = [
  {
    nombre: 'Juan Fernando Sánchez Jumbo',
    rol: 'Desarrollo y diseño',
    descripcion: 'Responsable principal del desarrollo y el diseño.'
  },
  {
    nombre: 'Jaime Alberto García Troya',
    rol: 'Pruebas y análisis',
    descripcion: 'Pruebas y análisis de requerimientos.'
  },
  {
    nombre: 'Ing. Eléc. Johnny Novillo Vicuña',
    rol: 'Docente',
    descripcion: 'Solicitó el programa.'
  }
]

const funciones = [
  {
    quien: 'Docentes',
    que: 'Crean los grupos y temas de cada paralelo, califican cada exposición con una rúbrica, habilitan la coevaluación de los grupos que ya expusieron y generan los reportes de notas.'
  },
  {
    quien: 'Estudiantes',
    que: 'Eligen su grupo y su rol, coevalúan a los demás grupos, se autoevalúan y consultan cómo se compone su nota.'
  }
]

const tecnologias = [
  'React',
  'Vite',
  'Tailwind CSS',
  'Supabase',
  'React Router',
  'Material UI Icons'
]

function Seccion({ titulo, children }) {
  return (
    <section className="grid gap-3 md:grid-cols-[11rem_1fr] md:gap-10 py-7 border-t border-ink/10 dark:border-white/10">
      <h2 className="text-base">{titulo}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

export default function AcercaDe() {
  return (
    <div className="max-w-4xl">
      <header className="mb-10">
        <h1 className="sr-only">Acerca de SICE</h1>
        <Marca
          tamano="lg"
          className="text-ink"
          claseAcento="text-gold dark:text-gold-dim"
        />
        <p className="text-base text-ink mt-5">
          Sistema de Calificación de Exposiciones
        </p>
        <p className="text-sm text-ink-soft mt-0.5">
          Versión {packageJson.version}, UTMACH
        </p>
      </header>

      <Seccion titulo="Qué hace">
        <p className="text-sm text-ink-mid leading-relaxed max-w-[65ch]">
          SICE organiza las exposiciones de un paralelo: los estudiantes se
          reparten en grupos, el docente califica cada exposición con una
          rúbrica y los compañeros se coevalúan. La nota de cada hemisemestre
          combina ambas calificaciones con el peso que fija el docente.
        </p>
        <dl className="mt-5 space-y-4 max-w-[65ch]">
          {funciones.map(({ quien, que }) => (
            <div key={quien}>
              <dt className="text-sm font-semibold text-ink">{quien}</dt>
              <dd className="text-sm text-ink-mid leading-relaxed mt-0.5">
                {que}
              </dd>
            </div>
          ))}
        </dl>
      </Seccion>

      <Seccion titulo="Equipo">
        <ul className="divide-y divide-ink/10 dark:divide-white/10">
          {equipo.map(({ nombre, rol, descripcion }) => (
            <li
              key={nombre}
              className="grid gap-0.5 sm:grid-cols-[1fr_auto] sm:gap-6 py-3 first:pt-0 last:pb-0"
            >
              <div>
                <p className="text-sm font-semibold text-ink">{nombre}</p>
                <p className="text-xs text-ink-soft mt-0.5">{descripcion}</p>
              </div>
              <p className="text-sm text-ink-mid sm:text-right">{rol}</p>
            </li>
          ))}
        </ul>
      </Seccion>

      <Seccion titulo="Hecho con">
        <p className="text-sm text-ink-mid leading-relaxed">
          {tecnologias.join(', ')}.
        </p>
      </Seccion>

      <Seccion titulo="Licencia">
        <p className="text-sm text-ink-mid leading-relaxed max-w-[65ch]">
          SICE se distribuye bajo la licencia MIT: puedes usar, copiar,
          modificar y distribuir el software siempre que conserves el aviso de
          copyright y la licencia.
        </p>
      </Seccion>

      <p className="text-xs text-ink-soft pt-7 border-t border-ink/10 dark:border-white/10">
        © 2026 SICE
      </p>
    </div>
  )
}
