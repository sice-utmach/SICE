# SICE

SICE es una aplicación web para apoyar la organización y evaluación de exposiciones académicas. Reúne en un solo espacio herramientas para la gestión de cursos, estudiantes, grupos, calificaciones y coevaluaciones.

## Tecnologías

- React y Vite
- React Router
- Tailwind CSS y Material UI Icons
- Supabase Auth, Database y Edge Functions
- pnpm

## Requisitos

- Node.js 20 o superior
- pnpm
- Un proyecto de Supabase

## Inicio local

Instala las dependencias:

```bash
pnpm install
```

Configura las variables de entorno en `.env.local`:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-anon-publica
```

La clave pública `anon` se utiliza en el cliente. No agregues claves administrativas o secretos al frontend ni al repositorio.

Inicia el servidor de desarrollo:

```bash
pnpm dev
```

Para generar y revisar una compilación de producción:

```bash
pnpm build
pnpm preview
```

## Supabase

Configura la base de datos ejecutando, en este orden, los scripts del directorio `schemas/`:

1. `schema.sql`
2. `seed_materias.sql`
3. `seed_rubricas.sql`

### Rúbricas, ponderaciones y coevaluación

Cada profesor gestiona desde **Administración → Gestionar rúbricas**:

- **Sus rúbricas.** Puede personalizar las plantillas compartidas. Cambiar puntos, criterios u opciones crea una versión nueva; corregir solo textos (nombres, etiquetas, observaciones) actualiza la misma versión. Las versiones anteriores se conservan y pueden reactivarse.
- **Si usa coevaluación.** Sin coevaluación, la nota depende solo de la calificación docente (100%).
- **Si usa el rol evaluador.** Sin evaluador, todos los integrantes son expositores y no se usan las rúbricas de evaluador. Al desactivarlo, los evaluadores de los hemisemestres que aún no tienen la configuración aplicada pasan a ser expositores.
- **Las ponderaciones** docente/coevaluación de cada rol (expositor y evaluador). Cada par suma 100%. La nota se calcula como porcentaje del puntaje máximo de cada rúbrica.

Esa configuración es una plantilla. Cada hemisemestre guarda su propia copia (rúbricas, ponderaciones, coevaluación y rol evaluador), que sigue a la plantilla mientras no esté aplicada. Queda **fija** cuando el profesor la aplica o, automáticamente, con la primera calificación, coevaluación o autoevaluación. Así todos los estudiantes de un hemisemestre se evalúan con las mismas rúbricas, y los cambios posteriores solo afectan a los hemisemestres siguientes.

La base de datos valida que cada evaluación use la rúbrica del hemisemestre para el rol del estudiante y calcula el puntaje a partir de las respuestas. Las rúbricas solo se modifican mediante funciones RPC.

```bash
supabase functions deploy crear-cuentas-estudiantes
supabase functions deploy listar-estudiantes
supabase functions deploy restablecer-password-estudiante
```

Las funciones que requieren acceso administrativo deben mantener sus secretos configurados únicamente en el entorno de Supabase.

## Publicación

La aplicación usa `HashRouter` y está configurada para publicarse en GitHub Pages en un repositorio llamado `SICE`. El build se genera en `dist/`; puedes publicarlo con:

```bash
pnpm deploy
```

Configura `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en el entorno de compilación de producción. Revisa las políticas de acceso de Supabase antes de utilizar datos reales.
