import { createPortal } from 'react-dom'
import SaveIcon from '@mui/icons-material/Save'
import { Button, Spinner } from '../ui/index.jsx'

// Aviso de cambios de coevaluación sin guardar. Solo se muestra cuando hay
// cambios: fijo arriba en escritorio y como píldora inferior en móvil.
export default function ControlCoevaluacion({
  cantidadCambios,
  guardando,
  onDescartar,
  onGuardar
}) {
  if (cantidadCambios === 0) return null

  const texto =
    cantidadCambios === 1
      ? '1 grupo con coevaluación sin guardar'
      : `${cantidadCambios} grupos con coevaluación sin guardar`

  const etiquetaGuardar = guardando ? (
    <>
      <Spinner className="w-4 h-4" /> Guardando…
    </>
  ) : (
    <>
      <SaveIcon style={{ width: '1rem', height: '1rem' }} /> Guardar cambios
    </>
  )

  return (
    <>
      <div
        role="status"
        className="hidden md:flex md:sticky md:top-3 md:z-30 items-center justify-between gap-4 mb-4 rounded-DEFAULT bg-sidebar px-5 py-3 text-white shadow-md dark:bg-[#1e3a5f] dark:ring-1 dark:ring-amber-400/40"
      >
        <p className="flex items-center gap-2.5 text-sm font-semibold">
          <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
          {texto}
        </p>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="custom"
            className="border border-white/20 text-white/85 hover:bg-white/10 hover:text-white"
            onClick={onDescartar}
            disabled={guardando}
          >
            Descartar
          </Button>
          <Button size="sm" onClick={onGuardar} disabled={guardando}>
            {etiquetaGuardar}
          </Button>
        </div>
      </div>

      {createPortal(
        <div className="md:hidden fixed inset-x-0 bottom-3 z-50 flex justify-center px-3 pointer-events-none">
          <div
            role="status"
            className="pointer-events-auto flex items-center gap-3 rounded-full border border-white/10 bg-sidebar py-2 dark:bg-[#1e3a5f] pl-4 pr-2 text-white shadow-2xl"
          >
            <span className="text-xs font-medium text-white/90">
              {cantidadCambios === 1
                ? '1 cambio sin guardar'
                : `${cantidadCambios} cambios sin guardar`}
            </span>
            <Button
              size="sm"
              variant="custom"
              className="text-white/85 hover:bg-white/10 px-2.5"
              onClick={onDescartar}
              disabled={guardando}
            >
              Descartar
            </Button>
            <Button
              size="sm"
              className="rounded-full"
              onClick={onGuardar}
              disabled={guardando}
            >
              {guardando ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
