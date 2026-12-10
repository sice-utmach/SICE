import { useNavigate } from 'react-router-dom'
import { Button, ThemeToggle } from '../components/ui/index.jsx'
import Marca from '../components/layout/Marca.jsx'

// Escala de 0 a 10 con un marcador fuera del rango: la dirección no cae en
// ninguna página de SICE.
function FueraDeEscala() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 240 34"
      className="w-full max-w-[15rem] h-auto text-ink-soft"
    >
      {/* Riel 0–10 */}
      <line x1="2" y1="20" x2="190" y2="20" stroke="currentColor" strokeOpacity="0.45" />
      {Array.from({ length: 11 }, (_, i) => {
        const x = 2 + i * 18.8
        const mayor = i % 5 === 0
        return (
          <g key={i}>
            <line
              x1={x}
              x2={x}
              y1={mayor ? 12 : 15}
              y2="20"
              stroke="currentColor"
              strokeOpacity={mayor ? 0.8 : 0.45}
              strokeWidth={mayor ? 1.5 : 1}
            />
            {mayor && (
              <text
                x={x}
                y="32"
                textAnchor="middle"
                className="font-cifra"
                fontSize="9"
                fill="currentColor"
              >
                {i}
              </text>
            )}
          </g>
        )
      })}
      {/* Prolongación y marcador fuera de la escala */}
      <line
        x1="194"
        y1="20"
        x2="226"
        y2="20"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeDasharray="2 3"
      />
      <path d="M232 20 l-7 -6 v12 z" className="fill-gold dark:fill-blue-400" />
    </svg>
  )
}

export default function NotFound() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-surface">
      {/* Marca */}
      <div className="relative bg-sidebar text-white md:w-[44%] md:min-h-screen flex flex-col justify-between px-6 pt-8 pb-7 md:px-14 md:py-14 dark:md:border-r dark:md:border-white/[0.14]">
        <div className="absolute top-4 right-4 md:hidden">
          <ThemeToggle compact darkModeOnly />
        </div>
        <div>
          <Marca
            tamano="lg"
            className="[&>span:first-child]:text-[3.25rem] md:[&>span:first-child]:text-[5.5rem]"
          />
          <p className="mt-5 md:mt-7 text-base md:text-lg text-white/90 max-w-[26ch] leading-snug">
            Sistema de Calificación de Exposiciones
          </p>
        </div>
        <p className="hidden md:block text-sm text-white/55 leading-relaxed max-w-[38ch]">
          Universidad Técnica de Machala. Plataformas de Hardware, Redes
          Eléctricas y Sistemas Digitales.
        </p>
      </div>

      {/* Mensaje */}
      <main className="relative flex-1 flex items-start md:items-center justify-center px-4 py-8 md:px-10 bg-gradient">
        <div className="absolute top-4 right-4 hidden md:block">
          <ThemeToggle compact />
        </div>

        <div className="w-full max-w-sm bg-white/95 dark:bg-slate-800 backdrop-blur rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 px-6 py-8 sm:px-8 sm:py-10 page-enter">
          <p
            aria-hidden="true"
            className="font-cifra font-semibold text-[5rem] leading-[0.85] tabular-nums text-ink"
          >
            404
          </p>
          <div className="mt-3">
            <FueraDeEscala />
          </div>

          <h1 className="text-[1.6rem] mt-7">Página no encontrada</h1>
          <p className="text-sm text-ink-mid leading-relaxed mt-2">
            Esta dirección no corresponde a ninguna página de SICE. Revisa el
            enlace o vuelve al inicio.
          </p>

          <div className="flex flex-wrap gap-2 mt-7">
            <Button className="flex-1" onClick={() => navigate('/')}>
              Ir al inicio
            </Button>
            <Button variant="outline" onClick={() => navigate(-1)}>
              Volver
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
