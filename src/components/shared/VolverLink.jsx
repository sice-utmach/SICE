import ArrowBackIcon from '@mui/icons-material/ArrowBack'

export default function VolverLink({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-1 mb-4 inline-flex items-center gap-1 rounded-sm px-1 py-0.5 text-sm font-semibold text-gold dark:text-gold-dim hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      <ArrowBackIcon className="w-4 h-4" /> Volver
    </button>
  )
}
