import { useState, useEffect, useMemo, useRef } from 'react'
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  cerrarSesion,
  obtenerContextosProfesor,
  obtenerContextoEstudiante
} from '../../lib/auth.js'
import { obtenerHemisemestres } from '../../lib/data.js'
import MenuIcon from '@mui/icons-material/Menu'
import CloseIcon from '@mui/icons-material/Close'
import GroupIcon from '@mui/icons-material/Group'
import PendingActionsIcon from '@mui/icons-material/PendingActions'
import PersonIcon from '@mui/icons-material/Person'
import FactCheckIcon from '@mui/icons-material/FactCheck'
import GradeIcon from '@mui/icons-material/Grade'
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn'
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings'
import ManageAccountsIcon from '@mui/icons-material/ManageAccounts'
import AssessmentIcon from '@mui/icons-material/Assessment'
import AccountCircleIcon from '@mui/icons-material/AccountCircle'
import LogoutIcon from '@mui/icons-material/Logout'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import { RutaSkeleton, ThemeToggle } from '../ui/index.jsx'
import Marca from './Marca.jsx'

// El Shell expone el contexto activo y el hemisemestre activo
// a las páginas hijas a través de props pasadas por Outlet context.
// Las páginas los consumen con useOutletContext().
const CLAVE_PARALELO_ACTIVO = 'sice-paralelo-activo'
const CLAVE_HEMI_ACTIVO = 'sice-hemi-activo'

export default function Shell() {
  const { perfil } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const esStaff = perfil && ['profesor', 'admin'].includes(perfil.rol_sistema)

  const [navAbierta, setNavAbierta] = useState(false)
  const [paralelos, setParalelos] = useState([])
  const [contexto, setContexto] = useState(null)
  const [hemisemestres, setHemisemestres] = useState([])
  const [hemisemestreActivo, setHemisemestreActivo] = useState(null)
  const [cargando, setCargando] = useState(true)
  const solicitudCambioParalelo = useRef(0)

  // Escape cierra el menú móvil
  useEffect(() => {
    if (!navAbierta) return
    const alPulsar = e => e.key === 'Escape' && setNavAbierta(false)
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [navAbierta])

  // Carga inicial
  useEffect(() => {
    if (!perfil) return
    cargarContexto()
  }, [perfil?.id])

  async function cargarContexto(mostrarCarga = true) {
    if (mostrarCarga) setCargando(true)
    try {
      if (esStaff) {
        const { paralelos: ps, contextoActivo } =
          await obtenerContextosProfesor(perfil.id)
        setParalelos(ps)
        const paraleloGuardado = localStorage.getItem(
          `${CLAVE_PARALELO_ACTIVO}-${perfil.id}`
        )
        const contextoActivoPersistido =
          ps.find(p => p.paraleloId === paraleloGuardado) ?? contextoActivo
        if (contextoActivoPersistido) {
          setContexto(contextoActivoPersistido)
          await cargarHemisemestres(contextoActivoPersistido.paraleloId)
        } else {
          // Sin paralelos → ir a Admin
          navigate('/profesor/admin', { replace: true })
        }
      } else {
        const ctx = await obtenerContextoEstudiante(perfil.id)
        if (!ctx) {
          // Sin matrícula — se muestra mensaje en la página
          setContexto(null)
        } else {
          setContexto(ctx)
          await cargarHemisemestres(ctx.paraleloId)
        }
      }
    } finally {
      setCargando(false)
    }
  }

  async function cargarHemisemestres(paraleloId, solicitud = null) {
    const hs = await obtenerHemisemestres(paraleloId)
    if (solicitud !== null && solicitud !== solicitudCambioParalelo.current) {
      return
    }
    setHemisemestres(hs)

    const idGuardado = localStorage.getItem(
      `${CLAVE_HEMI_ACTIVO}-${perfil.id}-${paraleloId}`
    )

    setHemisemestreActivo(prev => {
      const sigue = hs.find(h => h.id === prev?.id)
      const guardado = hs.find(h => h.id === idGuardado)
      return sigue ?? guardado ?? hs[0] ?? null
    })
  }

  async function cambiarParalelo(paraleloId) {
    const ctx = paralelos.find(p => p.paraleloId === paraleloId)
    if (!ctx) return
    const solicitud = ++solicitudCambioParalelo.current
    localStorage.setItem(
      `${CLAVE_PARALELO_ACTIVO}-${perfil.id}`,
      ctx.paraleloId
    )
    setHemisemestreActivo(null)
    setHemisemestres([])
    setContexto(ctx)
    await cargarHemisemestres(paraleloId, solicitud)
    // navigate('/profesor/grupos')
  }

  function seleccionarHemisemestre(hemi) {
    setHemisemestreActivo(hemi)
    if (contexto?.paraleloId) {
      localStorage.setItem(
        `${CLAVE_HEMI_ACTIVO}-${perfil.id}-${contexto.paraleloId}`,
        hemi.id
      )
    }
  }

  async function handleLogout() {
    await cerrarSesion()
    navigate('/login', { replace: true })
  }

  // Etiqueta abreviada del hemisemestre para las tabs
  const hsLabel = h => (h.orden === 1 ? 'Hemi 1' : 'Hemi 2')

  const navProfesor = [
    { to: '/profesor/grupos', label: 'Grupos y temas', Icon: GroupIcon },
    {
      to: '/profesor/pendientes',
      label: 'Pendientes',
      Icon: PendingActionsIcon
    },
    {
      to: '/profesor/estudiantes',
      label: 'Contraseñas',
      Icon: ManageAccountsIcon
    },
    {
      to: '/profesor/reportes',
      label: 'Reportes de notas',
      Icon: AssessmentIcon
    },
    {
      to: '/profesor/coevaluaciones',
      label: 'Seguimiento coevaluaciones',
      Icon: FactCheckIcon
    }
  ]
  const navEstudiante = [
    { to: '/estudiante/mi-grupo', label: 'Mi grupo', Icon: PersonIcon },
    {
      to: '/estudiante/autoevaluar',
      label: 'Autoevaluación',
      Icon: AssignmentTurnedInIcon
    },
    { to: '/estudiante/coevaluar', label: 'Coevaluar', Icon: FactCheckIcon },
    { to: '/estudiante/notas', label: 'Mis notas', Icon: GradeIcon }
  ]

  // Estudiante: grupo, rol y líder dependen del hemisemestre activo.
  const contextoActivo = useMemo(() => {
    if (esStaff || !contexto?.membresias) return contexto
    const membresia = contexto.membresias[hemisemestreActivo?.id]
    return {
      ...contexto,
      grupoId: membresia?.grupoId ?? null,
      rolGrupo: membresia?.rolGrupo ?? null,
      lider: membresia?.lider ?? false,
      estadoAsignacion: hemisemestreActivo?.estado_asignacion ?? 'abierta'
    }
  }, [esStaff, contexto, hemisemestreActivo])

  const rolTexto = esStaff
    ? 'Profesor'
    : contextoActivo?.rolGrupo === 'evaluador'
      ? 'Evaluador'
      : 'Expositor'

  const claseEnlace = ({ isActive }) =>
    `relative flex items-center gap-2.5 text-sm px-3 py-2 rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-dim/70 ${
      isActive
        ? 'bg-white/[0.09] text-white font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-full before:bg-gold-dim'
        : 'text-white/65 font-medium hover:text-white hover:bg-white/[0.05]'
    }`

  const navPrincipal = [
    ...(esStaff ? navProfesor : navEstudiante),
    ...(esStaff
      ? [
          {
            to: '/profesor/admin',
            label: 'Administración',
            Icon: AdminPanelSettingsIcon
          }
        ]
      : [])
  ]
  const navCuenta = [
    { to: '/cuenta', label: 'Mi cuenta', Icon: AccountCircleIcon },
    { to: '/acerca-de', label: 'Acerca de', Icon: InfoOutlinedIcon }
  ]

  const enlaces = items =>
    items.map(({ to, label, Icon }) => (
      <NavLink
        key={to}
        to={to}
        onClick={() => setNavAbierta(false)}
        className={claseEnlace}
      >
        <Icon className="w-[18px] h-[18px] flex-shrink-0" />
        <span className="leading-snug">{label}</span>
      </NavLink>
    ))

  return (
    <div className="min-h-screen bg-surface">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-sm focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-md"
      >
        Saltar al contenido
      </a>

      {/* ---- Barra superior móvil ---- */}
      <div className="md:hidden sticky top-0 z-[80] bg-sidebar border-b border-white/10 flex items-center gap-3 px-4 h-12 text-white">
        <button
          type="button"
          onClick={() => setNavAbierta(v => !v)}
          className="p-2 -ml-2 rounded-sm text-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-dim/70"
          aria-label={navAbierta ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={navAbierta}
          aria-controls="menu-principal"
        >
          {navAbierta ? <CloseIcon /> : <MenuIcon />}
        </button>
        <Marca className="[&>span:first-child]:text-[1.35rem]" />
        {(contexto || hemisemestreActivo) && (
          <span className="ml-auto text-xs text-white/65 truncate max-w-[55%] text-right">
            {[
              contexto?.etiqueta,
              hemisemestreActivo && hsLabel(hemisemestreActivo)
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        )}
      </div>

      {/* ---- Fondo del menú móvil ---- */}
      {navAbierta && (
        <div
          className="fixed inset-0 bg-black/55 z-[60] md:hidden"
          onClick={() => setNavAbierta(false)}
        />
      )}

      <div className="flex">
        {/* ---- Menú lateral ---- */}
        <aside
          id="menu-principal"
          aria-label="Menú principal"
          className={`
            fixed top-12 bottom-0 left-0 z-[70] w-64 bg-sidebar text-white
            flex flex-col pt-6 pb-4 px-3.5 overflow-hidden
            transition-transform duration-300 ease-out motion-reduce:transition-none
            ${navAbierta ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}
            md:top-0 md:translate-x-0 md:shadow-none
            dark:md:border-r dark:md:border-white/[0.14]
          `}
        >
          {/* Marca */}
          <div className="hidden md:flex flex-shrink-0 items-end gap-3 px-3 mb-7">
            <Marca />
            <span className="text-[11px] leading-tight text-white/55 pb-[3px]">
              UTMACH
            </span>
          </div>

          {/* Contexto: materia y hemisemestre */}
          <div className="flex-shrink-0 px-3 mb-5">
            {esStaff && paralelos.length > 0 ? (
              <>
                <label
                  htmlFor="select-paralelo"
                  className="block text-xs text-white/55 mb-1.5"
                >
                  Materia y paralelo
                </label>
                <select
                  id="select-paralelo"
                  value={contexto?.paraleloId ?? ''}
                  onChange={e => cambiarParalelo(e.target.value)}
                  className="w-full bg-white/[0.07] border border-white/20 rounded-sm text-white text-xs px-2.5 py-1.5 focus:outline-none focus:border-gold-dim focus:ring-1 focus:ring-gold-dim"
                >
                  {paralelos.map(p => (
                    <option
                      key={p.paraleloId}
                      value={p.paraleloId}
                      className="bg-sidebar text-white"
                    >
                      {p.etiqueta}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              contexto?.etiqueta && (
                <p className="text-sm text-white/80 leading-snug">
                  {contexto.etiqueta}
                </p>
              )
            )}

            {hemisemestres.length > 0 && (
              <div
                role="group"
                aria-label="Hemisemestre"
                className="mt-3 flex gap-0.5 rounded-sm bg-white/[0.06] p-0.5"
              >
                {hemisemestres.map(h => {
                  const activo = hemisemestreActivo?.id === h.id
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => seleccionarHemisemestre(h)}
                      aria-pressed={activo}
                      title={h.nombre}
                      className={`flex-1 text-xs font-semibold py-1.5 rounded-[4px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-dim/70 ${
                        activo
                          ? 'bg-white text-sidebar'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {hsLabel(h)}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Navegación */}
          <nav
            aria-label="Secciones"
            className="flex flex-col flex-1 min-h-0 overflow-y-auto overscroll-contain"
          >
            <div className="flex flex-col gap-0.5">{enlaces(navPrincipal)}</div>
            <div className="mt-auto pt-4 flex flex-col gap-0.5">
              {enlaces(navCuenta)}
            </div>
          </nav>

          {/* Usuario */}
          <div className="flex-shrink-0 border-t border-white/10 mt-3 pt-4 px-3">
            <p className="text-sm font-semibold text-white truncate">
              {perfil?.nombre_completo}
            </p>
            <p className="text-xs text-white/55 mb-3">{rolTexto}</p>
            <div className="flex gap-1.5">
              <ThemeToggle darkModeOnly compact />
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3 rounded-sm border border-white/15 text-white/70 hover:bg-white/10 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-dim/70"
              >
                <LogoutIcon className="w-4 h-4" /> Cerrar sesión
              </button>
            </div>
          </div>
        </aside>

        {/* ---- Contenido ---- */}
        <main
          id="contenido"
          tabIndex={-1}
          className="flex-1 min-w-0 md:ml-64 px-5 py-8 md:px-10 md:py-10 max-w-6xl page-enter focus:outline-none"
        >
          {cargando ? (
            <RutaSkeleton location={location} esStaff={esStaff} />
          ) : (
            <Outlet
              context={{
                contexto: contextoActivo,
                paralelos,
                hemisemestreActivo,
                hemisemestres,
                recargarContexto: cargarContexto
              }}
            />
          )}
        </main>
      </div>
    </div>
  )
}
