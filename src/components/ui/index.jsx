// ============================================================
// Componentes UI reutilizables de SICE
// ============================================================

import { useEffect, useRef, useState } from 'react'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import LightModeIcon from '@mui/icons-material/LightMode'
import CloseIcon from '@mui/icons-material/Close'
import { useTheme } from '../../context/ThemeContext.jsx'

export * from './skeletons.jsx'

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled,
  ...props
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-semibold rounded-sm transition-all active:translate-y-px disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900'
  const variants = {
    primary:
      'bg-gold text-white border border-blue-700/20 shadow-sm hover:bg-blue-700 hover:shadow-md',
    outline:
      'bg-transparent border border-ink/20 text-ink hover:border-gold/60 hover:bg-gold-soft/40',
    ghost:
      'bg-transparent border-transparent text-ink-mid hover:bg-gold-soft/60 hover:text-ink',
    danger: 'bg-sice-red text-white border border-black/5 hover:brightness-110',
    custom: ''
  }
  const sizes = {
    sm: 'text-xs px-3 py-1.5 tracking-wide',
    md: 'text-sm px-4 py-2.5 tracking-tight',
    lg: 'text-base px-5 py-3'
  }
  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  )
}

// Interruptor de encendido/apagado. `etiqueta` describe qué controla.
export function Interruptor({
  activo,
  onChange,
  etiqueta,
  disabled = false,
  className = ''
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(activo)}
      aria-label={etiqueta}
      title={etiqueta}
      disabled={disabled}
      onClick={() => onChange(!activo)}
      className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
        activo ? 'bg-sice-green' : 'bg-slate-300 dark:bg-white/20'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none ${
          activo ? 'translate-x-[23px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  )
}

// Menú desplegable con acciones secundarias de una fila.
// items: [{ label, descripcion?, icon?, onClick, disabled?, peligro? }]
export function MenuAcciones({ etiqueta, items }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!abierto) return
    function alClicFuera(e) {
      if (!ref.current?.contains(e.target)) setAbierto(false)
    }
    function alTeclear(e) {
      if (e.key === 'Escape') {
        setAbierto(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('mousedown', alClicFuera)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('mousedown', alClicFuera)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [abierto])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-label={etiqueta}
        title={etiqueta}
        onClick={() => setAbierto(v => !v)}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-mid transition-colors hover:bg-gold-soft/60 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 dark:text-slate-300 dark:hover:bg-white/10 ${
          abierto ? 'bg-gold-soft/60 text-ink dark:bg-white/10' : ''
        }`}
      >
        <MoreHorizIcon style={{ width: '1.25rem', height: '1.25rem' }} />
      </button>
      {abierto && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-1 w-64 rounded-sm border border-black/10 bg-white py-1 shadow-md dark:border-white/10 dark:bg-[#1c2c45]"
        >
          {items.map(item => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setAbierto(false)
                item.onClick()
              }}
              className={`flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-surface disabled:opacity-45 focus-visible:bg-surface focus-visible:outline-none dark:hover:bg-white/5 dark:focus-visible:bg-white/5 ${
                item.peligro ? 'text-sice-red dark:text-red-300' : 'text-ink'
              }`}
            >
              {item.icon && (
                <span className="mt-0.5 flex-shrink-0 [&>svg]:h-4 [&>svg]:w-4">
                  {item.icon}
                </span>
              )}
              <span className="min-w-0">
                <span className="block font-semibold">{item.label}</span>
                {item.descripcion && (
                  <span className="mt-0.5 block text-xs leading-snug text-ink-soft">
                    {item.descripcion}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Badge({ children, variant = 'ok' }) {
  const variants = {
    ok: 'bg-sice-green-soft text-sice-green dark:text-emerald-200',
    pending: 'bg-sice-amber-soft text-sice-amber dark:text-amber-200',
    info: 'bg-gold-soft text-gold dark:text-gold-dim',
    blocked: 'bg-sice-red-soft text-sice-red dark:text-red-200'
  }
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${variants[variant]}`}
    >
      {children}
    </span>
  )
}

export function Panel({ children, className = '' }) {
  return (
    <div
      className={`bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card p-5 md:p-6 mb-4 interactive-lift ${className}`}
    >
      {children}
    </div>
  )
}

export function StatCard({ value, label, acento = 'gold' }) {
  const colores = {
    gold: 'text-gold dark:text-blue-400',
    green: 'text-sice-green dark:text-emerald-400',
    red: 'text-sice-red dark:text-red-400'
  }

  return (
    <div className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-4 py-3.5 interactive-lift">
      <div
        className={`font-display text-3xl font-bold leading-none mb-1.5 ${colores[acento]}`}
      >
        {value}
      </div>
      <div className="text-xs text-ink-soft">{label}</div>
    </div>
  )
}

export function Aviso({ children, variant = 'amber', dismissible = false }) {
  const [visible, setVisible] = useState(true)
  const variants = {
    amber:
      'bg-sice-amber-soft border-sice-amber/20 text-sice-amber dark:text-amber-200',
    green:
      'bg-sice-green-soft border-sice-green/20 text-sice-green dark:text-emerald-200',
    red: 'bg-sice-red-soft border-sice-red/20 text-sice-red dark:text-red-200'
  }

  if (!visible) return null

  return (
    <div
      className={`border flex items-center gap-3 rounded-sm px-4 py-3 text-sm leading-relaxed mb-4 ${variants[variant]}`}
    >
      <span className="flex-1 flex items-center gap-1">{children}</span>
      {dismissible && (
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="Cerrar aviso"
          title="Cerrar aviso"
          className="flex-shrink-0 rounded-sm px-1.5 text-lg font-semibold leading-none opacity-70 transition hover:bg-black/10 hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-current/40"
        >
          <CloseIcon style={{ width: '1rem', height: '1rem' }} />
        </button>
      )}
    </div>
  )
}

export function Eyebrow({ children }) {
  return (
    <p className="text-xs font-semibold text-sice-green dark:text-emerald-300 mb-1.5 tracking-wide">
      {children}
    </p>
  )
}

export function Spinner({ className = '' }) {
  return (
    <div
      className={`inline-block w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin ${className}`}
    />
  )
}

export function Tabla({ headers, children }) {
  return (
    <div className="overflow-x-auto rounded-DEFAULT shadow-card">
      <table className="w-full text-sm bg-white dark:bg-slate-800 border-collapse">
        <thead>
          <tr>
            {headers.map(h => (
              <th
                key={h}
                className="
                  bg-slate-700 text-slate-100
                  dark:bg-slate-200 dark:text-slate-800
                  font-semibold text-sm tracking-wide px-4 py-3 text-left
                "
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export function FilaTabla({
  children,
  className = '',
  hover = true,
  ...props
}) {
  return (
    <tr
      className={`border-b border-black/[0.07] last:border-0 ${hover ? 'hover:bg-surface' : ''} ${className}`}
      {...props}
    >
      {children}
    </tr>
  )
}

export function CeldaTabla({ children, className = '', ...props }) {
  return (
    <td className={`px-4 py-3 ${className}`} {...props}>
      {children}
    </td>
  )
}

// Input y Select con estilo consistente
export function Campo({ label, hint, error, children, className = '' }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label className="text-xs font-semibold text-ink-mid">{label}</label>
      )}
      {children}
      {hint && <p className="text-xs text-ink-soft">{hint}</p>}
      {error && <p className="text-xs text-sice-red">{error}</p>}
    </div>
  )
}

const inputBase =
  'w-full px-3 py-2.5 border border-ink/20 dark:border-white/20 rounded-sm text-sm bg-white dark:bg-slate-800 text-ink dark:text-slate-100 transition focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/15'

export function Input({ className = '', ...props }) {
  return <input className={`${inputBase} ${className}`} {...props} />
}

export function Select({ className = '', children, ...props }) {
  return (
    <select className={`${inputBase} ${className}`} {...props}>
      {children}
    </select>
  )
}

export function Textarea({ className = '', ...props }) {
  return (
    <textarea
      className={`${inputBase} resize-y min-h-[80px] leading-relaxed ${className}`}
      {...props}
    />
  )
}

export function ThemeToggle({ compact = false, darkModeOnly = false }) {
  const { tema, alternarTema } = useTheme()
  const esOscuro = tema === 'dark'
  const etiqueta = esOscuro ? 'Activar modo claro' : 'Activar modo oscuro'
  const ThemeIcon = esOscuro ? LightModeIcon : DarkModeIcon

  const colores = darkModeOnly
    ? 'border-white/15 bg-transparent text-white/70 hover:bg-white/10 hover:text-white'
    : 'border-slate-900/15 bg-white/60 text-slate-700 hover:bg-white/90 hover:text-slate-900 dark:border-white/15 dark:bg-transparent dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white'

  return (
    <button
      type="button"
      onClick={alternarTema}
      aria-label={etiqueta}
      title={etiqueta}
      className={`inline-flex items-center justify-center gap-2 rounded-sm border backdrop-blur-sm transition-colors ${colores} ${
        compact ? 'h-9 w-9' : 'w-full px-3 py-2 text-xs font-semibold'
      }`}
    >
      <ThemeIcon className="w-4 h-4" />
      {!compact && <span>{esOscuro ? 'Modo claro' : 'Modo oscuro'}</span>}
    </button>
  )
}
