import { useId, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { cambiarPasswordPropia } from '../lib/auth.js'
import { notificar } from '../lib/notifications.js'
import { Aviso, Button, Input, Spinner } from '../components/ui/index.jsx'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'

const PASSWORD_MINIMA = 8

export default function Cuenta() {
  const { sesion, perfil } = useAuth()
  const [passwordActual, setPasswordActual] = useState('')
  const [passwordNueva, setPasswordNueva] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [mostrarPasswordActual, setMostrarPasswordActual] = useState(false)
  const [mostrarPasswordNueva, setMostrarPasswordNueva] = useState(false)
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState('')
  const [exito, setExito] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setExito(false)

    if (passwordNueva.length < PASSWORD_MINIMA) {
      const mensaje = `La nueva contraseña debe tener al menos ${PASSWORD_MINIMA} caracteres.`
      setError(mensaje)
      notificar.aviso(mensaje)
      return
    }
    if (passwordNueva !== confirmacion) {
      const mensaje = 'Las dos contraseñas nuevas no coinciden.'
      setError(mensaje)
      notificar.aviso(mensaje)
      return
    }
    if (passwordNueva === passwordActual) {
      const mensaje = 'La nueva contraseña debe ser diferente de la actual.'
      setError(mensaje)
      notificar.aviso(mensaje)
      return
    }

    setProcesando(true)
    try {
      await cambiarPasswordPropia({
        email: sesion.user.email,
        passwordActual,
        passwordNueva
      })
      setPasswordActual('')
      setPasswordNueva('')
      setConfirmacion('')
      setExito(true)
      notificar.exito('Tu contraseña se actualizó.')
    } catch (e) {
      const mensaje = e.message ?? 'No se pudo cambiar la contraseña.'
      setError(mensaje)
      notificar.error(mensaje)
    } finally {
      setProcesando(false)
    }
  }

  const coincide = confirmacion.length > 0 && confirmacion === passwordNueva
  const largoSuficiente = passwordNueva.length >= PASSWORD_MINIMA
  const rol =
    perfil?.rol_sistema === 'admin'
      ? 'Administrador'
      : perfil?.rol_sistema === 'profesor'
        ? 'Docente'
        : 'Estudiante'

  return (
    <div className="max-w-xl">
      <div className="mb-7">
        <h1>Mi cuenta</h1>
      </div>

      <dl className="mb-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm border-l-[3px] border-gold dark:border-blue-400 pl-5 py-1">
        <dt className="text-ink-soft">Nombre</dt>
        <dd className="text-ink font-semibold break-words">
          {perfil?.nombre_completo ?? '—'}
        </dd>
        <dt className="text-ink-soft">Correo</dt>
        <dd className="text-ink break-all">{sesion?.user?.email ?? '—'}</dd>
        <dt className="text-ink-soft">Perfil</dt>
        <dd className="text-ink">{rol}</dd>
      </dl>

      <section
        aria-labelledby="titulo-password"
        className="bg-white dark:bg-slate-800 border border-blue-900/[0.09] dark:border-white/10 rounded-DEFAULT shadow-card px-5 py-6 md:px-7"
      >
        <h2 id="titulo-password" className="text-lg">
          Cambiar contraseña
        </h2>
        <p className="text-sm text-ink-soft mt-1 mb-5">
          Necesitas tu contraseña actual para elegir una nueva.
        </p>

        {exito && <Aviso variant="green">Tu contraseña se actualizó.</Aviso>}
        {error && <Aviso variant="red">{error}</Aviso>}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <CampoPassword
            label="Contraseña actual"
            valor={passwordActual}
            onCambio={setPasswordActual}
            visible={mostrarPasswordActual}
            onAlternar={() => setMostrarPasswordActual(v => !v)}
            autoComplete="current-password"
          />
          <CampoPassword
            label="Nueva contraseña"
            valor={passwordNueva}
            onCambio={setPasswordNueva}
            visible={mostrarPasswordNueva}
            onAlternar={() => setMostrarPasswordNueva(v => !v)}
            autoComplete="new-password"
            minLength={PASSWORD_MINIMA}
            ayuda={
              <Requisito cumplido={largoSuficiente}>
                Al menos {PASSWORD_MINIMA} caracteres
              </Requisito>
            }
          />
          <CampoPassword
            label="Repite la nueva contraseña"
            valor={confirmacion}
            onCambio={setConfirmacion}
            visible={mostrarConfirmacion}
            onAlternar={() => setMostrarConfirmacion(v => !v)}
            autoComplete="new-password"
            minLength={PASSWORD_MINIMA}
            ayuda={
              confirmacion.length > 0 && (
                <Requisito cumplido={coincide}>
                  {coincide ? 'Coincide' : 'Todavía no coincide'}
                </Requisito>
              )
            }
          />
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={procesando}>
              {procesando ? (
                <>
                  <Spinner className="w-4 h-4" /> Cambiando…
                </>
              ) : (
                'Cambiar contraseña'
              )}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}

function CampoPassword({
  label,
  valor,
  onCambio,
  visible,
  onAlternar,
  ayuda,
  ...props
}) {
  const id = useId()
  const etiqueta = visible ? 'Ocultar contraseña' : 'Mostrar contraseña'
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-ink-mid">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          aria-describedby={ayuda ? `${id}-ayuda` : undefined}
          type={visible ? 'text' : 'password'}
          value={valor}
          onChange={e => onCambio(e.target.value)}
          className="pr-12"
          required
          {...props}
        />
        <button
          type="button"
          onClick={onAlternar}
          aria-label={etiqueta}
          title={etiqueta}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-sm text-ink-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          {visible ? (
            <VisibilityOffIcon className="w-5 h-5" />
          ) : (
            <VisibilityIcon className="w-5 h-5" />
          )}
        </button>
      </div>
      {ayuda && <div id={`${id}-ayuda`}>{ayuda}</div>}
    </div>
  )
}

function Requisito({ cumplido, children }) {
  return (
    <p
      className={`flex items-center gap-1 text-xs ${
        cumplido ? 'text-nota-pares dark:text-teal-300' : 'text-ink-soft'
      }`}
    >
      {children}
    </p>
  )
}
