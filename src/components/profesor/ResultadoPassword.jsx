import CheckIcon from '@mui/icons-material/Check'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { Button } from '../ui/index.jsx'

// Contraseña temporal recién creada, dentro de la fila del estudiante. Se usa
// letra monoespaciada para distinguir caracteres parecidos (l, 1, O, 0).
export default function ResultadoPassword({ resultado, copiada, onCopiar }) {
  return (
    <div
      role="status"
      className="mt-3 rounded-sm border-l-[3px] border-nota-pares dark:border-teal-400 bg-sice-green-soft/60 dark:bg-teal-400/10 px-4 py-3"
    >
      <p className="text-sm text-ink">
        Contraseña temporal de{' '}
        <strong>{resultado.estudiante?.nombre_completo}</strong>
      </p>
      <div className="flex flex-wrap items-center gap-3 mt-2">
        <code className="font-mono text-lg font-semibold tracking-wider text-ink bg-white dark:bg-slate-900/60 border border-ink/10 dark:border-white/10 rounded-sm px-3 py-1.5 select-all">
          {resultado.password_temporal}
        </code>
        <Button type="button" variant="outline" size="sm" onClick={onCopiar}>
          {copiada ? (
            <>
              <CheckIcon className="w-4 h-4" /> Copiada
            </>
          ) : (
            <>
              <ContentCopyIcon className="w-4 h-4" /> Copiar
            </>
          )}
        </Button>
      </div>
      <p className="text-xs text-ink-soft mt-2 leading-relaxed">
        Entrégala al estudiante. No volverá a mostrarse cuando salgas de esta
        página.
      </p>
    </div>
  )
}
