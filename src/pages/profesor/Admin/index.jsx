import {
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext
} from 'react-router-dom'
import VolverLink from '../../../components/shared/VolverLink.jsx'

export default function Admin() {
  const outletContext = useOutletContext()
  const location = useLocation()
  const navigate = useNavigate()
  const esInicio = location.pathname.replace(/\/$/, '') === '/profesor/admin'

  return (
    <div>
      {esInicio && (
        <div className="mb-8">
          <h1>Administración</h1>
          <p className="text-sm text-ink-soft mt-1">
            {outletContext?.contexto && outletContext?.hemisemestreActivo
              ? `${outletContext.contexto.etiqueta}, ${outletContext.hemisemestreActivo.nombre}`
              : 'Prepara el paralelo, ajusta las rúbricas y cierra el hemisemestre.'}
          </p>
        </div>
      )}
      {!esInicio && (
        <VolverLink
          onClick={() => navigate('/profesor/admin', { replace: true })}
        />
      )}
      <Outlet context={outletContext} />
    </div>
  )
}
