import { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { iniciarSesion } from '../lib/auth.js'
import { notificar } from '../lib/notifications.js'
import { Button, Input, Spinner, ThemeToggle } from '../components/ui/index.jsx'
import Marca from '../components/layout/Marca.jsx'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'

export default function Login() {
  const navigate = useNavigate()
  const id = useId()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)
  const [mostrarPassword, setMostrarPassword] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setCargando(true)
    const { error: err } = await iniciarSesion(email.trim(), password)
    setCargando(false)
    if (err) {
      setError(err)
      notificar.error(err)
      return
    }
    navigate('/', { replace: true })
  }

  const etiquetaVer = mostrarPassword
    ? 'Ocultar contraseña'
    : 'Mostrar contraseña'

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-surface">
      {/* Marca */}
      <div className="relative bg-sidebar text-white md:w-[44%] md:min-h-screen flex flex-col justify-between px-6 pt-8 pb-7 md:px-14 md:py-14 dark:md:border-r dark:md:border-white/[0.14]">
        <div className="absolute top-4 right-4 md:hidden">
          <ThemeToggle compact darkModeOnly />
        </div>
        <div>
          <Marca tamano="lg" className="[&>span:first-child]:text-[3.25rem] md:[&>span:first-child]:text-[5.5rem]" />
          <p className="mt-5 md:mt-7 text-base md:text-lg text-white/90 max-w-[26ch] leading-snug">
            Sistema de Calificación de Exposiciones
          </p>
        </div>
        <p className="hidden md:block text-sm text-white/55 leading-relaxed max-w-[38ch]">
          Universidad Técnica de Machala. Plataformas de Hardware, Redes
          Eléctricas y Sistemas Digitales.
        </p>
      </div>

      {/* Formulario */}
      <main className="relative flex-1 flex items-start md:items-center justify-center px-4 py-8 md:px-10 bg-gradient">
        <div className="absolute top-4 right-4 hidden md:block">
          <ThemeToggle compact />
        </div>

        <div className="w-full max-w-sm bg-white/95 dark:bg-slate-800 backdrop-blur rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 px-6 py-8 sm:px-8 sm:py-10 page-enter">
          <h1 className="text-[1.6rem]">Inicia sesión</h1>
          <p className="text-sm text-ink-soft mt-1 mb-7">
            Usa tu correo institucional.
          </p>

          {error && (
            <div
              role="alert"
              className="bg-sice-red-soft border border-sice-red/20 text-sice-red dark:text-red-200 rounded-sm px-3.5 py-2.5 text-sm mb-5"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={`${id}-correo`}
                className="text-xs font-semibold text-ink-mid"
              >
                Correo institucional
              </label>
              <Input
                id={`${id}-correo`}
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="nombre.apellido@utmach.edu.ec"
                autoComplete="username"
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={`${id}-password`}
                className="text-xs font-semibold text-ink-mid"
              >
                Contraseña
              </label>
              <div className="relative">
                <Input
                  id={`${id}-password`}
                  type={mostrarPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="pr-12"
                  required
                />
                <button
                  type="button"
                  onClick={() => setMostrarPassword(valor => !valor)}
                  aria-label={etiquetaVer}
                  title={etiquetaVer}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-sm text-ink-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                >
                  {mostrarPassword ? (
                    <VisibilityOffIcon className="w-5 h-5" />
                  ) : (
                    <VisibilityIcon className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" className="w-full mt-2" disabled={cargando}>
              {cargando ? (
                <>
                  <Spinner className="w-4 h-4" /> Ingresando…
                </>
              ) : (
                'Ingresar'
              )}
            </Button>
          </form>

          <p className="text-xs text-ink-soft leading-relaxed mt-6">
            Si eres estudiante y olvidaste tu contraseña, tu docente puede
            restablecerla.
          </p>
        </div>
      </main>
    </div>
  )
}
