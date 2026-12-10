// Marca de SICE: el nombre en cifras condensadas sobre una escala de 0 a 10,
// el mismo instrumento con el que la app muestra las notas.
export default function Marca({
  tamano = 'sm',
  className = '',
  claseAcento = 'text-gold-dim'
}) {
  const grande = tamano === 'lg'
  return (
    <span
      className={`inline-flex flex-col ${grande ? 'gap-2' : 'gap-1'} ${className}`}
    >
      <span
        className={`font-cifra font-semibold leading-[0.85] tracking-[0.04em] ${
          grande ? 'text-[4.5rem]' : 'text-[1.75rem]'
        }`}
      >
        SICE
      </span>
      <svg
        aria-hidden="true"
        viewBox="0 0 100 6"
        preserveAspectRatio="none"
        className={`w-0 min-w-full ${grande ? 'h-3' : 'h-[6px]'}`}
      >
        <line
          x1="0"
          y1="5.5"
          x2="100"
          y2="5.5"
          stroke="currentColor"
          strokeOpacity="0.35"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        {Array.from({ length: 11 }, (_, i) => {
          const x = i === 0 ? 0.5 : i === 10 ? 99.5 : i * 10
          const mayor = i % 5 === 0
          return (
            <line
              key={i}
              x1={x}
              x2={x}
              y1={mayor ? 0 : 2.5}
              y2="6"
              className={mayor ? claseAcento : ''}
              stroke="currentColor"
              strokeOpacity={mayor ? 1 : 0.45}
              strokeWidth={mayor ? 1.5 : 1}
              vectorEffect="non-scaling-stroke"
            />
          )
        })}
      </svg>
    </span>
  )
}
