-- ============================================================
-- ESQUEMA SUPABASE — SICE v3
-- Cambios respecto a v2:
--   • grupo_miembros.coordinador → lider
--   • Trigger: al crear un paralelo se crean automáticamente sus
--     2 hemisemestres y su fila heredada en configuracion_notas
--   • La ponderacion activa se guarda por profesor; cada hemisemestre conserva
--     una copia para que las notas historicas no cambien.
-- ============================================================

-- ------------------------------------------------------------
-- 1. ESTRUCTURA ACADÉMICA
-- ------------------------------------------------------------

create table public.usuarios (
  id              uuid primary key references auth.users(id) on delete cascade,
  nombre_completo text not null,
  email           text unique,
  rol_sistema     text not null check (rol_sistema in ('admin', 'profesor', 'estudiante')),
  creado_en       timestamptz not null default now()
);

create table public.materias (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null unique,
  semestre  text not null,
  creado_en timestamptz not null default now()
);

create table public.periodos (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null unique,
  creado_en timestamptz not null default now()
);

create table public.paralelos (
  id          uuid primary key default gen_random_uuid(),
  materia_id  uuid not null references public.materias(id)  on delete restrict,
  periodo_id  uuid not null references public.periodos(id)  on delete cascade,
  codigo      text not null check (codigo in ('A', 'B', 'C')),
  profesor_id uuid references public.usuarios(id),
  estado_asignacion text not null default 'abierta'
    check (estado_asignacion in ('abierta', 'finalizada')),
  creado_en   timestamptz not null default now(),
  unique (materia_id, periodo_id, codigo)
);

create table public.matriculas (
  id          uuid primary key default gen_random_uuid(),
  paralelo_id uuid not null references public.paralelos(id) on delete cascade,
  usuario_id  uuid not null references public.usuarios(id)  on delete cascade,
  unique (paralelo_id, usuario_id)
);

-- Un estudiante solo puede tener una materia-paralelo por periodo académico.
create or replace function public.validar_matricula_un_periodo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  nuevo_periodo_id uuid;
begin
  select p.periodo_id
    into nuevo_periodo_id
    from public.paralelos p
   where p.id = new.paralelo_id;

  if nuevo_periodo_id is null then
    raise exception 'El paralelo no tiene un periodo académico válido';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(new.usuario_id::text || ':' || nuevo_periodo_id::text, 0)
  );

  if exists (
    select 1
      from public.matriculas m
      join public.paralelos p on p.id = m.paralelo_id
     where m.usuario_id = new.usuario_id
       and p.periodo_id = nuevo_periodo_id
       and m.id is distinct from new.id
  ) then
    raise exception using
      errcode = '23505',
      message = 'El estudiante ya está matriculado en otra materia-paralelo de este periodo académico';
  end if;

  return new;
end;
$$;

create trigger trg_matricula_un_periodo
before insert or update of paralelo_id, usuario_id on public.matriculas
for each row execute function public.validar_matricula_un_periodo();

-- Siempre exactamente 2 por paralelo; se crean automáticamente via trigger.
-- El profesor nunca los crea ni edita manualmente.
create table public.hemisemestres (
  id                 uuid primary key default gen_random_uuid(),
  paralelo_id        uuid not null references public.paralelos(id) on delete cascade,
  nombre             text not null,
  orden              int  not null check (orden in (1, 2)),
  estado_asignacion  text not null default 'abierta'
    check (estado_asignacion in ('abierta', 'finalizada')),
  unique (paralelo_id, orden)
);

-- ------------------------------------------------------------
-- 2. GRUPOS
-- ------------------------------------------------------------

create table public.grupos (
  id              uuid primary key default gen_random_uuid(),
  paralelo_id     uuid not null references public.paralelos(id) on delete cascade,
  numero          int  not null,
  max_integrantes int  not null default 5,
  unique (paralelo_id, numero)
);

-- Tema del grupo. Un tema por hemisemestre (pueden ser distintos).
-- Si el profesor no cambia el tema en el 2do hemisemestre, la UI
-- propone copiar el del 1ro automáticamente.
create table public.grupo_temas (
  id                      uuid primary key default gen_random_uuid(),
  grupo_id                uuid not null references public.grupos(id)        on delete cascade,
  hemisemestre_id         uuid not null references public.hemisemestres(id) on delete cascade,
  tema                    text not null,
  coevaluacion_habilitada boolean not null default false,
  unique (grupo_id, hemisemestre_id)
);

-- Membresía por hemisemestre: una fila por estudiante y hemisemestre.
-- Por defecto se crea igual en ambos hemisemestres, pero grupo, rol y
-- líder pueden modificarse en uno sin afectar al otro.
create table public.grupo_miembros (
  id              uuid primary key default gen_random_uuid(),
  grupo_id        uuid not null references public.grupos(id)        on delete cascade,
  usuario_id      uuid not null references public.usuarios(id)      on delete cascade,
  hemisemestre_id uuid not null references public.hemisemestres(id) on delete cascade,
  rol_grupo       text not null check (rol_grupo in ('expositor', 'evaluador')),
  -- "lider" reemplaza a "coordinador"; hay uno por grupo y hemisemestre
  lider           boolean not null default false,
  -- El docente puede bloquear la coevaluación de un estudiante concreto
  -- (p. ej. no presentó el trabajo con su grupo). Sus compañeros de otros
  -- grupos no lo coevalúan y su componente de coevaluación cuenta como 0.
  coevaluacion_bloqueada boolean not null default false,
  constraint grupo_miembros_usuario_hemisemestre_key
    unique (usuario_id, hemisemestre_id)
);

create index grupo_miembros_grupo_hemisemestre_idx
  on public.grupo_miembros (grupo_id, hemisemestre_id);

create or replace function public.validar_un_grupo_por_paralelo()
returns trigger
language plpgsql
as $$
begin
  if new.hemisemestre_id is null then
    raise exception 'La membresía del grupo debe indicar el hemisemestre';
  end if;

  if not exists (
    select 1
      from public.grupos g
      join public.hemisemestres h on h.paralelo_id = g.paralelo_id
     where g.id = new.grupo_id
       and h.id = new.hemisemestre_id
  ) then
    raise exception 'El hemisemestre no pertenece al paralelo del grupo';
  end if;

  if exists (
    select 1
      from public.grupo_miembros gm
     where gm.usuario_id = new.usuario_id
       and gm.hemisemestre_id = new.hemisemestre_id
       and gm.id is distinct from new.id
  ) then
    raise exception 'Un estudiante solo puede pertenecer a un grupo por hemisemestre';
  end if;
  return new;
end;
$$;

create trigger trg_un_grupo_por_paralelo
before insert or update of grupo_id, usuario_id, hemisemestre_id
on public.grupo_miembros
for each row execute function public.validar_un_grupo_por_paralelo();

-- Cada grupo puede tener como máximo un líder por hemisemestre.
create unique index grupo_miembros_un_lider_por_grupo
  on public.grupo_miembros (grupo_id, hemisemestre_id)
  where lider = true;

-- ------------------------------------------------------------
-- 3. RÚBRICAS
-- ------------------------------------------------------------

create table public.rubricas (
  id            uuid primary key default gen_random_uuid(),
  profesor_id   uuid references public.usuarios(id),
  tipo          text not null check (tipo in (
                  'CALIF_EXPOSITOR', 'CALIF_EVALUADOR',
                  'COEVAL_EXPOSITOR', 'COEVAL_EVALUADOR'
                )),
  nombre        text not null,
  nota_especial text,
  version       int  not null default 1,
  activa        boolean not null default true,
  creado_en     timestamptz not null default now()
);

create unique index rubricas_global_tipo_version_unique
  on public.rubricas (tipo, version)
  where profesor_id is null;

create unique index rubricas_profesor_tipo_version_unique
  on public.rubricas (tipo, profesor_id, version)
  where profesor_id is not null;

create unique index rubricas_global_activa_unique
  on public.rubricas (tipo)
  where profesor_id is null and activa;

create unique index rubricas_profesor_activa_unique
  on public.rubricas (tipo, profesor_id)
  where profesor_id is not null and activa;

create table public.rubrica_categorias (
  id         uuid primary key default gen_random_uuid(),
  rubrica_id uuid not null references public.rubricas(id) on delete cascade,
  nombre     text not null,
  orden      int  not null
);

create table public.rubrica_criterios (
  id           uuid primary key default gen_random_uuid(),
  categoria_id uuid not null references public.rubrica_categorias(id) on delete cascade,
  nombre       text not null,
  observacion  text,
  orden        int  not null
);

create table public.rubrica_opciones (
  id          uuid primary key default gen_random_uuid(),
  criterio_id uuid    not null references public.rubrica_criterios(id) on delete cascade,
  etiqueta    text    not null,
  puntos      numeric not null,
  orden       int     not null
);

-- ------------------------------------------------------------
-- 4. CALIFICACIONES
-- ------------------------------------------------------------

create table public.calificaciones_docente (
  id              uuid primary key default gen_random_uuid(),
  profesor_id     uuid    not null references public.usuarios(id),
  estudiante_id   uuid    not null references public.usuarios(id),
  grupo_id        uuid    not null references public.grupos(id),
  hemisemestre_id uuid    not null references public.hemisemestres(id),
  rubrica_id      uuid    not null references public.rubricas(id),
  respuestas      jsonb   not null,
  puntaje         numeric not null,
  comentario      text,
  actualizado_en  timestamptz not null default now(),
  unique (estudiante_id, hemisemestre_id, rubrica_id)
);

create table public.coevaluaciones (
  id                uuid primary key default gen_random_uuid(),
  evaluador_id      uuid    not null references public.usuarios(id),
  grupo_evaluado_id uuid    not null references public.grupos(id),
  estudiante_evaluado_id uuid not null references public.usuarios(id),
  hemisemestre_id   uuid    not null references public.hemisemestres(id),
  rubrica_id        uuid    not null references public.rubricas(id),
  respuestas        jsonb   not null,
  puntaje           numeric not null,
  actualizado_en    timestamptz not null default now(),
  unique (
    evaluador_id,
    grupo_evaluado_id,
    hemisemestre_id,
    estudiante_evaluado_id,
    rubrica_id
  )
);

-- Trigger: impide auto-coevaluación (segunda línea de defensa tras la UI)
create or replace function public.chk_no_autocoevaluacion()
returns trigger as $$
begin
  if exists (
    select 1 from public.grupo_miembros gm
    where gm.usuario_id = new.evaluador_id
      and gm.grupo_id   = new.grupo_evaluado_id
      and gm.hemisemestre_id = new.hemisemestre_id
  ) then
    raise exception 'Un estudiante no puede coevaluar a su propio grupo';
  end if;
  if not exists (
    select 1 from public.grupo_miembros gm
    where gm.usuario_id = new.estudiante_evaluado_id
      and gm.grupo_id = new.grupo_evaluado_id
      and gm.hemisemestre_id = new.hemisemestre_id
  ) then
    raise exception 'El estudiante evaluado no pertenece al grupo';
  end if;
  if not public.es_admin() and not exists (
    select 1 from public.grupo_temas gt
    where gt.grupo_id = new.grupo_evaluado_id
      and gt.hemisemestre_id = new.hemisemestre_id
      and gt.coevaluacion_habilitada = true
  ) then
    raise exception 'La coevaluación para este grupo aún no está habilitada';
  end if;
  if not public.es_admin() and exists (
    select 1 from public.grupo_miembros gm
    where gm.usuario_id = new.estudiante_evaluado_id
      and gm.grupo_id = new.grupo_evaluado_id
      and gm.hemisemestre_id = new.hemisemestre_id
      and gm.coevaluacion_bloqueada
  ) then
    raise exception 'La coevaluación de este estudiante fue bloqueada por el docente';
  end if;
  return new;
end;
$$ language plpgsql;

create trigger trg_no_autocoevaluacion
before insert or update on public.coevaluaciones
for each row execute function public.chk_no_autocoevaluacion();

-- Configuracion heredada por paralelo; se conserva por compatibilidad.
-- Las ponderaciones activas se guardan en configuracion_notas_profesor.
create table public.configuracion_notas (
  paralelo_id       uuid    primary key references public.paralelos(id) on delete cascade,
  peso_profesor     numeric not null default 0.7,
  peso_coevaluacion numeric not null default 0.3
);

create table public.configuracion_notas_profesor (
  profesor_id                  uuid primary key references public.usuarios(id) on delete cascade,
  usa_coevaluacion             boolean  not null default true,
  usa_evaluador                boolean  not null default true,
  peso_docente_expositor       smallint not null default 70,
  peso_coevaluacion_expositor  smallint not null default 30,
  peso_docente_evaluador       smallint not null default 70,
  peso_coevaluacion_evaluador  smallint not null default 30,
  constraint configuracion_notas_profesor_porcentajes_validos check (
    peso_docente_expositor between 0 and 100
    and peso_coevaluacion_expositor between 0 and 100
    and peso_docente_expositor + peso_coevaluacion_expositor = 100
    and peso_docente_evaluador between 0 and 100
    and peso_coevaluacion_evaluador between 0 and 100
    and peso_docente_evaluador + peso_coevaluacion_evaluador = 100
    and (
      (usa_coevaluacion
        and (peso_coevaluacion_expositor > 0 or peso_coevaluacion_evaluador > 0))
      or (not usa_coevaluacion
        and peso_coevaluacion_expositor = 0
        and peso_coevaluacion_evaluador = 0)
    )
  )
);

-- Configuración efectiva de cada hemisemestre: rúbricas, ponderaciones y
-- coevaluación. Copia la plantilla del profesor mientras aplicada_en es null;
-- desde que se aplica (manualmente o con la primera evaluación) queda fija.
create table public.configuracion_notas_hemisemestre (
  hemisemestre_id              uuid primary key references public.hemisemestres(id) on delete cascade,
  usa_coevaluacion             boolean  not null default true,
  usa_evaluador                boolean  not null default true,
  peso_docente_expositor       smallint not null default 70,
  peso_coevaluacion_expositor  smallint not null default 30,
  peso_docente_evaluador       smallint not null default 70,
  peso_coevaluacion_evaluador  smallint not null default 30,
  rubrica_calif_expositor_id   uuid references public.rubricas(id),
  rubrica_calif_evaluador_id   uuid references public.rubricas(id),
  rubrica_coeval_expositor_id  uuid references public.rubricas(id),
  rubrica_coeval_evaluador_id  uuid references public.rubricas(id),
  aplicada_en                  timestamptz,
  constraint configuracion_notas_hemisemestre_porcentajes_validos check (
    peso_docente_expositor between 0 and 100
    and peso_coevaluacion_expositor between 0 and 100
    and peso_docente_expositor + peso_coevaluacion_expositor = 100
    and peso_docente_evaluador between 0 and 100
    and peso_coevaluacion_evaluador between 0 and 100
    and peso_docente_evaluador + peso_coevaluacion_evaluador = 100
    and (
      (usa_coevaluacion
        and (peso_coevaluacion_expositor > 0 or peso_coevaluacion_evaluador > 0))
      or (not usa_coevaluacion
        and peso_coevaluacion_expositor = 0
        and peso_coevaluacion_evaluador = 0)
    )
  ),
  constraint configuracion_notas_hemisemestre_coevaluacion_valida check (
    usa_coevaluacion
    or (rubrica_coeval_expositor_id is null and rubrica_coeval_evaluador_id is null)
  ),
  constraint configuracion_notas_hemisemestre_evaluador_valido check (
    usa_evaluador
    or (rubrica_calif_evaluador_id is null and rubrica_coeval_evaluador_id is null)
  )
);

-- ============================================================
-- 5. TRIGGERS DE INICIALIZACIÓN
-- ============================================================

-- Al insertar un paralelo:
--   a) Crea los 2 hemisemestres con nombres fijos.
--   b) Registra los valores heredados en configuracion_notas.
-- El profesor nunca tiene que hacer esto manualmente.
create or replace function public.inicializar_paralelo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  materia_nombre text;
  v_grupo_id uuid;
  temas_primeros text[];
  temas_segundos text[];
begin
  -- Hemisemestres
  insert into public.hemisemestres (paralelo_id, nombre, orden) values
    (new.id, 'Primer hemisemestre',  1),
    (new.id, 'Segundo hemisemestre', 2);

  -- Ponderación de notas
  insert into public.configuracion_notas (paralelo_id, peso_profesor, peso_coevaluacion)
  values (new.id, 0.7, 0.3);

  select nombre into materia_nombre
    from public.materias
   where id = new.materia_id;

  if materia_nombre in ('Sistemas Digitales', 'Plataformas de Hardware') then
    if materia_nombre = 'Sistemas Digitales' then
      temas_primeros := array[
        'Códigos binarios',
        'Simplificación de funciones booleanas',
        'Compuertas lógicas',
        'Diseño de circuitos lógicos combinatorios',
        'Multiplexores y demultiplexores',
        'Decodificadores utilizados para el manejo de displays de 7 segmentos',
        'Dispositivos lógicos programables'
      ];
      temas_segundos := array[
        'Biestables sin cronómetro',
        'Biestables con cronómetro',
        'Contadores binarios',
        'Registros de memoria',
        'Fundamentos de la aritmética digital',
        'Circuito sumador',
        'Circuito restador'
      ];
    else
      temas_primeros := array[
        'Caracterización de los microprocesadores',
        'Mapas de memoria de los sistemas microprocesados',
        'Dispositivos para decodificación en los sistemas microprocesados',
        'Dispositivos para memoria en los sistemas microprocesados',
        'Arquitectura del microprocesador 8080/8085',
        'Repertorio de instrucciones del microprocesador 8080/8085',
        'Programación del microprocesador 8080/8085'
      ];
      temas_segundos := array[
        'Introducción a los microcontroladores',
        'Programación de los microcontroladores',
        'Aplicaciones con los microcontroladores',
        'Introducción a las plataformas de hardware',
        'Programación de las plataformas de hardware',
        'Aplicaciones con Arduino',
        'Aplicaciones con Raspberry'
      ];
    end if;

    for i in 1..7 loop
      insert into public.grupos (paralelo_id, numero)
      values (new.id, i)
      returning id into v_grupo_id;

      insert into public.grupo_temas (grupo_id, hemisemestre_id, tema)
      select v_grupo_id, h.id,
             case when h.orden = 1 then temas_primeros[i] else temas_segundos[i] end
        from public.hemisemestres h
       where h.paralelo_id = new.id;
    end loop;
  end if;

  return new;
end;
$$;

create trigger trg_inicializar_paralelo
after insert on public.paralelos
for each row execute function public.inicializar_paralelo();

-- Creación de grupos de forma atomica: bloquea el paralelo y reserva el
-- siguiente numero antes de insertar grupo, temas y miembros.
-- Los integrantes se insertan en cada hemisemestre de p_hemisemestres_miembros
-- (por defecto, en todos los de p_hemisemestres).
create or replace function public.crear_grupo_admin(
  p_paralelo_id uuid,
  p_numero integer,
  p_max_integrantes integer,
  p_temas jsonb,
  p_hemisemestres jsonb,
  p_miembros jsonb,
  p_hemisemestres_miembros jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_grupo_id uuid;
  v_numero integer;
  v_miembro jsonb;
  v_lideres integer;
  v_hemisemestre jsonb;
  v_hemi_id uuid;
  v_hemis_miembros integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Sesión requerida';
  end if;
  if not public.puede_gestionar_paralelo(p_paralelo_id) then
    raise exception 'No autorizado';
  end if;
  if public.es_catalogo_fijo(p_paralelo_id) then
    raise exception 'Los grupos de este catálogo son fijos';
  end if;

  perform id
    from public.paralelos
   where id = p_paralelo_id
   for update;

  select coalesce(max(numero), 0) + 1
    into v_numero
    from public.grupos
   where paralelo_id = p_paralelo_id;

  select count(*)
    into v_lideres
    from jsonb_array_elements(coalesce(p_miembros, '[]'::jsonb)) m
   where coalesce((m->>'lider')::boolean, false);

  if v_lideres <> 1 then
    raise exception 'El grupo debe tener exactamente un líder';
  end if;

  insert into public.grupos (paralelo_id, numero, max_integrantes)
  values (p_paralelo_id, v_numero, p_max_integrantes)
  returning id into v_grupo_id;

  for v_hemisemestre in
    select value
      from jsonb_array_elements(coalesce(p_hemisemestres, '[]'::jsonb))
  loop
    insert into public.grupo_temas (grupo_id, hemisemestre_id, tema)
    select v_grupo_id,
           h.id,
           coalesce(p_temas->>(v_hemisemestre->>'id'), '')
      from public.hemisemestres h
     where h.id = (v_hemisemestre->>'id')::uuid
       and h.paralelo_id = p_paralelo_id;
  end loop;

  for v_hemisemestre in
    select value
      from jsonb_array_elements(
        coalesce(p_hemisemestres_miembros, p_hemisemestres, '[]'::jsonb)
      )
  loop
    v_hemi_id := (v_hemisemestre->>'id')::uuid;
    if not exists (
      select 1 from public.hemisemestres
       where id = v_hemi_id and paralelo_id = p_paralelo_id
    ) then
      raise exception 'El hemisemestre no pertenece al paralelo';
    end if;
    v_hemis_miembros := v_hemis_miembros + 1;

    for v_miembro in
      select value
        from jsonb_array_elements(coalesce(p_miembros, '[]'::jsonb))
    loop
      insert into public.grupo_miembros (
        grupo_id,
        usuario_id,
        hemisemestre_id,
        rol_grupo,
        lider
      )
      values (
        v_grupo_id,
        (v_miembro->>'usuarioId')::uuid,
        v_hemi_id,
        v_miembro->>'rolGrupo',
        coalesce((v_miembro->>'lider')::boolean, false)
      );
    end loop;
  end loop;

  if v_hemis_miembros = 0 then
    raise exception 'Indica al menos un hemisemestre para los integrantes';
  end if;

  return jsonb_build_object(
    'id', v_grupo_id,
    'numero', v_numero
  );
end;
$$;

revoke all on function public.crear_grupo_admin(
  uuid, integer, integer, jsonb, jsonb, jsonb, jsonb
) from public;
grant execute on function public.crear_grupo_admin(
  uuid, integer, integer, jsonb, jsonb, jsonb, jsonb
) to authenticated;

-- Operaciones de asignación ejecutadas de forma atómica. El estudiante solo
-- puede modificar su propia pertenencia mientras la etapa esté abierta.
create or replace function public.asignar_estudiante_grupo(
  p_paralelo_id uuid,
  p_grupo_id uuid,
  p_rol_grupo text,
  p_lider boolean default false,
  p_hemisemestre_id uuid default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  grupo_paralelo_id uuid;
  evaluadores_destino integer;
  v_hemi record;
  v_sufijo text;
begin
  if auth.uid() is null then raise exception 'Sesión requerida'; end if;
  if p_rol_grupo not in ('expositor', 'evaluador') then
    raise exception 'Rol de grupo no válido';
  end if;

  select paralelo_id into grupo_paralelo_id
    from public.grupos where id = p_grupo_id;
  if grupo_paralelo_id is distinct from p_paralelo_id then
    raise exception 'El grupo no pertenece al paralelo';
  end if;
  if not exists (
    select 1 from public.matriculas
     where paralelo_id = p_paralelo_id and usuario_id = auth.uid()
  ) then
    raise exception 'El estudiante no está matriculado en este paralelo';
  end if;
  if p_hemisemestre_id is not null and not exists (
    select 1 from public.hemisemestres
     where id = p_hemisemestre_id and paralelo_id = p_paralelo_id
  ) then
    raise exception 'El hemisemestre no pertenece al paralelo';
  end if;

  for v_hemi in
    select h.id, h.nombre, h.estado_asignacion
      from public.hemisemestres h
     where h.paralelo_id = p_paralelo_id
       and (p_hemisemestre_id is null or h.id = p_hemisemestre_id)
     order by h.orden
     for update
  loop
    v_sufijo := case
      when p_hemisemestre_id is null then ' (' || v_hemi.nombre || ')'
      else ''
    end;
    if v_hemi.estado_asignacion = 'finalizada' then
      raise exception 'La asignación del % está finalizada', v_hemi.nombre;
    end if;

    delete from public.grupo_miembros
     where usuario_id = auth.uid()
       and hemisemestre_id = v_hemi.id;

    select count(*) into evaluadores_destino
      from public.grupo_miembros
     where grupo_id = p_grupo_id
       and hemisemestre_id = v_hemi.id
       and rol_grupo = 'evaluador';
    if p_rol_grupo = 'evaluador' and evaluadores_destino > 0 then
      raise exception 'Cada grupo puede tener un solo evaluador%', v_sufijo;
    end if;

    if p_lider then
      update public.grupo_miembros set lider = false
       where grupo_id = p_grupo_id
         and hemisemestre_id = v_hemi.id;
    end if;

    insert into public.grupo_miembros (
      grupo_id, usuario_id, hemisemestre_id, rol_grupo, lider
    )
    values (p_grupo_id, auth.uid(), v_hemi.id, p_rol_grupo, p_lider);
  end loop;
end;
$$;

create or replace function public.finalizar_asignacion(
  p_paralelo_id uuid,
  p_hemisemestre_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  grupos_sin_integrantes integer;
  cantidad_grupos integer;
  matriculados integer;
  asignados integer;
  sin_grupo integer;
  estudiantes_sin_matricula integer;
  grupo record;
  estado text;
  nombre_hemi text;
  materia_nombre text;
begin
  if not public.puede_gestionar_paralelo(p_paralelo_id) then
    raise exception 'No autorizado';
  end if;

  select h.estado_asignacion, h.nombre
    into estado, nombre_hemi
    from public.hemisemestres h
   where h.id = p_hemisemestre_id
     and h.paralelo_id = p_paralelo_id
   for update;
  if not found then
    raise exception 'El hemisemestre no pertenece al paralelo';
  end if;
  if estado = 'finalizada' then
    return;
  end if;

  select m.nombre into materia_nombre
    from public.paralelos p
    join public.materias m on m.id = p.materia_id
   where p.id = p_paralelo_id;

  select count(*) into cantidad_grupos
    from public.grupos where paralelo_id = p_paralelo_id;
  if cantidad_grupos = 0 then
    raise exception 'Debe existir al menos un grupo para finalizar la asignación del %', nombre_hemi;
  end if;
  if materia_nombre in ('Sistemas Digitales', 'Plataformas de Hardware')
     and cantidad_grupos <> 7 then
    raise exception 'El paralelo debe tener exactamente siete grupos';
  end if;

  select count(*) into matriculados
    from public.matriculas where paralelo_id = p_paralelo_id;

  select count(*) into grupos_sin_integrantes
    from public.grupos g
   where g.paralelo_id = p_paralelo_id
     and not exists (
       select 1 from public.grupo_miembros gm
        where gm.grupo_id = g.id
          and gm.hemisemestre_id = p_hemisemestre_id
     );
  if grupos_sin_integrantes > 0 then
    raise exception 'Todos los grupos deben tener al menos un integrante (%)', nombre_hemi;
  end if;

  select count(distinct gm.usuario_id) into estudiantes_sin_matricula
    from public.grupo_miembros gm
    join public.grupos g on g.id = gm.grupo_id
   where g.paralelo_id = p_paralelo_id
     and gm.hemisemestre_id = p_hemisemestre_id
     and not exists (
       select 1 from public.matriculas m
        where m.paralelo_id = p_paralelo_id
          and m.usuario_id = gm.usuario_id
     );
  if estudiantes_sin_matricula > 0 then
    raise exception 'Hay % integrante(s) en grupos del % que no están matriculados en este paralelo', estudiantes_sin_matricula, nombre_hemi;
  end if;

  select count(distinct gm.usuario_id) into asignados
    from public.grupo_miembros gm
    join public.grupos g on g.id = gm.grupo_id
   where g.paralelo_id = p_paralelo_id
     and gm.hemisemestre_id = p_hemisemestre_id;
  sin_grupo := matriculados - asignados;
  if sin_grupo > 0 then
    raise exception 'Hay % estudiante(s) matriculado(s) sin grupo en el %. Revisa el paso Estudiantes y la asignación de grupos', sin_grupo, nombre_hemi;
  end if;

  for grupo in
    select id, numero from public.grupos where paralelo_id = p_paralelo_id
  loop
    if (
      select count(*) from public.grupo_miembros
       where grupo_id = grupo.id
         and hemisemestre_id = p_hemisemestre_id
         and lider
    ) <> 1 then
      raise exception 'El grupo % debe tener exactamente un líder en el %', grupo.numero, nombre_hemi;
    end if;
  end loop;

  update public.hemisemestres
     set estado_asignacion = 'finalizada'
   where id = p_hemisemestre_id
     and paralelo_id = p_paralelo_id;
end;
$$;

create or replace function public.reabrir_asignacion(
  p_paralelo_id uuid,
  p_hemisemestre_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puede_gestionar_paralelo(p_paralelo_id) then
    raise exception 'No autorizado';
  end if;
  update public.hemisemestres
     set estado_asignacion = 'abierta'
   where id = p_hemisemestre_id
     and paralelo_id = p_paralelo_id;
  if not found then
    raise exception 'El hemisemestre no pertenece al paralelo';
  end if;
end;
$$;

revoke all on function public.asignar_estudiante_grupo(uuid, uuid, text, boolean, uuid) from public;
revoke all on function public.finalizar_asignacion(uuid, uuid) from public;
revoke all on function public.reabrir_asignacion(uuid, uuid) from public;
grant execute on function public.asignar_estudiante_grupo(uuid, uuid, text, boolean, uuid) to authenticated;
grant execute on function public.finalizar_asignacion(uuid, uuid) to authenticated;
grant execute on function public.reabrir_asignacion(uuid, uuid) to authenticated;

-- ============================================================
-- 6. FUNCIÓN SECURITY DEFINER — promedios anonimizados
-- ============================================================

create or replace function public.obtener_coeval_promedio(
  p_grupo_id        uuid,
  p_hemisemestre_id uuid,
  p_rubrica_id      uuid,
  p_estudiante_id   uuid
) returns table(promedio numeric, cantidad bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profesor_id uuid;
  v_tipo text;
  v_maximo_actual numeric;
begin
  if not (
    public.es_staff() or exists (
      select 1 from public.grupos g
      join public.matriculas m on m.paralelo_id = g.paralelo_id
      where g.id = p_grupo_id
        and m.usuario_id = auth.uid()
    )
  ) then
    raise exception 'No autorizado';
  end if;

  select p.profesor_id, rub.tipo
    into v_profesor_id, v_tipo
    from public.grupos g
    join public.paralelos p on p.id = g.paralelo_id
    join public.rubricas rub on rub.id = p_rubrica_id
   where g.id = p_grupo_id;

  select coalesce(sum(op.maximo), 0)
    into v_maximo_actual
    from (
      select c.id, max(o.puntos) as maximo
        from public.rubrica_categorias c
        join public.rubrica_criterios k on k.categoria_id = c.id
        join public.rubrica_opciones o on o.criterio_id = k.id
       where c.rubrica_id = p_rubrica_id
       group by c.id, k.id
    ) op;

  return query
    select avg(c.puntaje / nullif(rubricas.maximo, 0) * v_maximo_actual), count(*)
    from (
      select distinct on (coevaluacion.evaluador_id)
             coevaluacion.evaluador_id,
             coevaluacion.puntaje,
             coevaluacion.rubrica_id
        from public.coevaluaciones coevaluacion
        join public.rubricas rubrica_version
          on rubrica_version.id = coevaluacion.rubrica_id
       where coevaluacion.grupo_evaluado_id = p_grupo_id
         and coevaluacion.hemisemestre_id = p_hemisemestre_id
         and coevaluacion.estudiante_evaluado_id = p_estudiante_id
         and rubrica_version.tipo = v_tipo
         and (
           rubrica_version.profesor_id = v_profesor_id
           or rubrica_version.profesor_id is null
         )
       order by coevaluacion.evaluador_id,
                coevaluacion.actualizado_en desc,
                rubrica_version.version desc
    ) c
    join (
      select r.id,
             coalesce(sum(op.maximo), 0) as maximo
        from public.rubricas r
        left join (
          select c.rubrica_id, k.id as criterio_id, max(o.puntos) as maximo
            from public.rubrica_categorias c
            join public.rubrica_criterios k on k.categoria_id = c.id
            join public.rubrica_opciones o on o.criterio_id = k.id
           group by c.rubrica_id, k.id
        ) op on op.rubrica_id = r.id
       where r.tipo = v_tipo
         and (r.profesor_id = v_profesor_id or r.profesor_id is null)
       group by r.id
    ) rubricas on rubricas.id = c.rubrica_id;
end;
$$;

revoke all    on function public.obtener_coeval_promedio(uuid, uuid, uuid, uuid) from public;
grant execute on function public.obtener_coeval_promedio(uuid, uuid, uuid, uuid) to authenticated;

-- ============================================================
-- 7. ROW LEVEL SECURITY
-- ============================================================

alter table public.usuarios              enable row level security;
alter table public.materias              enable row level security;
alter table public.periodos              enable row level security;
alter table public.paralelos             enable row level security;
alter table public.matriculas            enable row level security;
alter table public.hemisemestres         enable row level security;
alter table public.grupos                enable row level security;
alter table public.grupo_temas           enable row level security;
alter table public.grupo_miembros        enable row level security;
alter table public.rubricas              enable row level security;
alter table public.rubrica_categorias    enable row level security;
alter table public.rubrica_criterios     enable row level security;
alter table public.rubrica_opciones      enable row level security;
alter table public.calificaciones_docente enable row level security;
alter table public.coevaluaciones        enable row level security;
alter table public.configuracion_notas   enable row level security;
alter table public.configuracion_notas_profesor enable row level security;
alter table public.configuracion_notas_hemisemestre enable row level security;

-- Privilegios base de PostgreSQL. RLS continúa controlando qué filas puede
-- leer o modificar cada usuario autenticado.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete
on all tables in schema public
to authenticated, service_role;

-- Helper centralizado
create or replace function public.es_staff()
returns boolean as $$
  select exists (
    select 1 from public.usuarios
    where id = auth.uid()
      and rol_sistema in ('profesor', 'admin')
  );
$$ language sql stable security definer;

create or replace function public.es_admin()
returns boolean as $$
  select exists (
    select 1 from public.usuarios
    where id = auth.uid()
      and rol_sistema = 'admin'
  );
$$ language sql stable security definer set search_path = public;

create or replace function public.puede_gestionar_paralelo(p_paralelo_id uuid)
returns boolean as $$
  select exists (
    select 1
    from public.paralelos p
    join public.usuarios u on u.id = auth.uid()
    where p.id = p_paralelo_id
      and (u.rol_sistema = 'admin' or p.profesor_id = auth.uid())
  );
$$ language sql stable security definer set search_path = public;

create or replace function public.puede_ver_paralelo(p_paralelo_id uuid)
returns boolean as $$
  select exists (
    select 1
    from public.paralelos p
    where p.id = p_paralelo_id
      and (
        public.es_admin()
        or p.profesor_id = auth.uid()
        or exists (
          select 1
          from public.matriculas m
          where m.paralelo_id = p.id
            and m.usuario_id = auth.uid()
        )
      )
  );
$$ language sql stable security definer set search_path = public;

create or replace function public.es_catalogo_fijo(p_paralelo_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.paralelos p
      join public.materias m on m.id = p.materia_id
     where p.id = p_paralelo_id
       and m.nombre in ('Sistemas Digitales', 'Plataformas de Hardware')
  );
$$;

-- usuarios
create policy "usuarios_select" on public.usuarios
  for select using (
    id = auth.uid()
    or public.es_admin()
    or exists (
      select 1
      from public.matriculas m
      where m.usuario_id = public.usuarios.id
        and public.puede_ver_paralelo(m.paralelo_id)
    )
  );

-- materias, periodos, paralelos — lectura libre para autenticados
create policy "materias_select"  on public.materias  for select using (auth.role() = 'authenticated');
create policy "materias_write"   on public.materias  for all    using (public.es_staff()) with check (public.es_staff());
create policy "periodos_select"  on public.periodos  for select using (auth.role() = 'authenticated');
create policy "periodos_write"   on public.periodos  for all    using (public.es_staff()) with check (public.es_staff());
create policy "paralelos_select" on public.paralelos
  for select using (public.puede_ver_paralelo(id));
create policy "paralelos_write"  on public.paralelos
  for all using (public.es_admin() or profesor_id = auth.uid())
  with check (public.es_admin() or profesor_id = auth.uid());

-- matriculas
create policy "matriculas_select" on public.matriculas
  for select using (
    usuario_id = auth.uid()
    or public.puede_ver_paralelo(paralelo_id)
  );
create policy "matriculas_write" on public.matriculas
  for all using (public.puede_gestionar_paralelo(paralelo_id))
  with check (public.puede_gestionar_paralelo(paralelo_id));

-- hemisemestres — visibles para autenticados
create policy "hemisemestres_select" on public.hemisemestres
  for select using (public.puede_ver_paralelo(paralelo_id));
create policy "hemisemestres_write" on public.hemisemestres
  for all using (public.puede_gestionar_paralelo(paralelo_id))
  with check (public.puede_gestionar_paralelo(paralelo_id));

-- grupos — lectura para autenticados para coevaluar
create policy "grupos_select" on public.grupos
  for select using (public.puede_ver_paralelo(paralelo_id));
create policy "grupos_write" on public.grupos
  for all using (
    public.puede_gestionar_paralelo(paralelo_id)
    and not public.es_catalogo_fijo(paralelo_id)
  )
  with check (
    public.puede_gestionar_paralelo(paralelo_id)
    and not public.es_catalogo_fijo(paralelo_id)
  );

-- grupo_miembros
create policy "grupo_miembros_select" on public.grupo_miembros
  for select using (
    exists (
      select 1
      from public.grupos g
      where g.id = grupo_miembros.grupo_id
        and public.puede_ver_paralelo(g.paralelo_id)
    )
  );
create policy "grupo_miembros_write" on public.grupo_miembros
  for all using (
    exists (
      select 1
      from public.grupos g
      where g.id = grupo_miembros.grupo_id
        and public.puede_gestionar_paralelo(g.paralelo_id)
    )
  )
  with check (
    exists (
      select 1
      from public.grupos g
      where g.id = grupo_miembros.grupo_id
        and public.puede_gestionar_paralelo(g.paralelo_id)
    )
  );

-- grupo_temas
create policy "grupo_temas_select" on public.grupo_temas
  for select using (
    exists (
      select 1
      from public.grupos g
      where g.id = grupo_temas.grupo_id
        and public.puede_ver_paralelo(g.paralelo_id)
    )
  );
-- Permite actualizar grupo_temas (ej: coevaluacion_habilitada) a quien gestione el paralelo
create policy "grupo_temas_update" on public.grupo_temas
  for update using (
    exists (
      select 1
      from public.grupos g
      where g.id = grupo_temas.grupo_id
        and public.puede_gestionar_paralelo(g.paralelo_id)
    )
  )
  with check (
    exists (
      select 1
      from public.grupos g
      where g.id = grupo_temas.grupo_id
        and public.puede_gestionar_paralelo(g.paralelo_id)
    )
  );

create policy "grupo_temas_insert" on public.grupo_temas
  for insert with check (
    exists (
      select 1
      from public.grupos g
      where g.id = grupo_temas.grupo_id
        and public.puede_gestionar_paralelo(g.paralelo_id)
        and not public.es_catalogo_fijo(g.paralelo_id)
    )
  );

create policy "grupo_temas_delete" on public.grupo_temas
  for delete using (
    exists (
      select 1
      from public.grupos g
      where g.id = grupo_temas.grupo_id
        and public.puede_gestionar_paralelo(g.paralelo_id)
        and not public.es_catalogo_fijo(g.paralelo_id)
    )
  );

create or replace function public.actualizar_coevaluacion_grupos(
  p_cambios jsonb,
  p_hemisemestre_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  v_grupo_id uuid;
  v_habilitada boolean;
  v_paralelo_id uuid;
begin
  for item in select * from jsonb_array_elements(p_cambios) loop
    v_grupo_id := (item->>'grupo_id')::uuid;
    v_habilitada := coalesce((item->>'habilitada')::boolean, false);

    select paralelo_id into v_paralelo_id
      from public.grupos
     where id = v_grupo_id;

    if v_paralelo_id is null or not public.puede_gestionar_paralelo(v_paralelo_id) then
      raise exception 'No autorizado para gestionar este grupo';
    end if;

    update public.grupo_temas
       set coevaluacion_habilitada = v_habilitada
     where grupo_id = v_grupo_id
       and hemisemestre_id = p_hemisemestre_id;
  end loop;
end;
$$;

revoke all on function public.actualizar_coevaluacion_grupos(jsonb, uuid) from public;
grant execute on function public.actualizar_coevaluacion_grupos(jsonb, uuid) to authenticated;

-- configuracion_notas
-- create policy "config_notas_select" on public.configuracion_notas
--   for select using (auth.role() = 'authenticated');
-- create policy "config_notas_write" on public.configuracion_notas
--   for all using (public.puede_gestionar_paralelo(paralelo_id))
--   with check (public.puede_gestionar_paralelo(paralelo_id));

-- rubricas y estructura
create policy "rubricas_select" on public.rubricas
  for select using (
    auth.role() = 'authenticated' and (
      profesor_id is null
      or profesor_id = auth.uid()
      or public.es_admin()
      or exists (
        select 1 from public.paralelos p
        where p.profesor_id = rubricas.profesor_id
          and public.puede_ver_paralelo(p.id)
      )
    )
  );
create policy "rubrica_categorias_select" on public.rubrica_categorias
  for select using (
    exists (select 1 from public.rubricas r where r.id = rubrica_id)
  );
create policy "rubrica_criterios_select" on public.rubrica_criterios
  for select using (
    exists (select 1 from public.rubrica_categorias c where c.id = categoria_id)
  );
create policy "rubrica_opciones_select" on public.rubrica_opciones
  for select using (
    exists (select 1 from public.rubrica_criterios k where k.id = criterio_id)
  );
-- La escritura directa queda reservada al administrador. Los profesores
-- gestionan sus rúbricas con las RPC de la sección 10.
create policy "rubricas_write" on public.rubricas
  for all using (public.es_admin()) with check (public.es_admin());
create policy "rubrica_categorias_write" on public.rubrica_categorias
  for all using (public.es_admin()) with check (public.es_admin());
create policy "rubrica_criterios_write" on public.rubrica_criterios
  for all using (public.es_admin()) with check (public.es_admin());
create policy "rubrica_opciones_write" on public.rubrica_opciones
  for all using (public.es_admin()) with check (public.es_admin());

-- calificaciones_docente
create policy "calif_docente_select" on public.calificaciones_docente
  for select using (
    estudiante_id = auth.uid()
    or public.es_admin()
    or exists (
      select 1
      from public.grupos g
      join public.paralelos p on p.id = g.paralelo_id
      where g.id = calificaciones_docente.grupo_id
        and p.profesor_id = auth.uid()
    )
  );
create policy "calif_docente_write" on public.calificaciones_docente
  for all using (
    public.es_admin() or (
      profesor_id = auth.uid()
      and exists (
        select 1
        from public.grupos g
        where g.id = calificaciones_docente.grupo_id
          and public.puede_gestionar_paralelo(g.paralelo_id)
      )
    )
  )
  with check (
    public.es_admin() or (
      profesor_id = auth.uid()
      and exists (
        select 1
        from public.grupos g
        where g.id = calificaciones_docente.grupo_id
          and public.puede_gestionar_paralelo(g.paralelo_id)
      )
    )
  );

-- coevaluaciones — insert/update solo del propio evaluador; select propio o staff
create policy "coeval_insert" on public.coevaluaciones
  for insert with check (evaluador_id = auth.uid());
create policy "coeval_update" on public.coevaluaciones
  for update using (evaluador_id = auth.uid()) with check (evaluador_id = auth.uid());
create policy "coeval_select" on public.coevaluaciones
  for select using (
    evaluador_id = auth.uid()
    or public.es_admin()
    or exists (
      select 1
      from public.grupos g
      join public.paralelos p on p.id = g.paralelo_id
      where g.id = coevaluaciones.grupo_evaluado_id
        and p.profesor_id = auth.uid()
    )
  );

-- configuracion_notas
create policy "config_notas_select" on public.configuracion_notas
  for select using (public.puede_ver_paralelo(paralelo_id));
create policy "config_notas_write" on public.configuracion_notas
  for all using (public.es_staff()) with check (public.es_staff());

create policy "config_notas_profesor_select"
  on public.configuracion_notas_profesor
  for select using (profesor_id = auth.uid() or public.es_admin());

create policy "config_notas_hemisemestre_select"
  on public.configuracion_notas_hemisemestre
  for select using (
    public.es_admin()
    or exists (
      select 1
        from public.hemisemestres h
       where h.id = hemisemestre_id
         and public.puede_ver_paralelo(h.paralelo_id)
    )
  );

-- ============================================================
-- 8. REALTIME
-- ============================================================

-- Tablas cuyos cambios alimentan las vistas colaborativas de SICE.
-- Este bloque es idempotente y mantiene el esquema base alineado con
-- supabase/migrations/202610232140_habilitar_realtime_sice.sql.
do $$
declare
  tabla text;
begin
  foreach tabla in array array[
    'calificaciones_docente',
    'coevaluaciones',
    'matriculas',
    'grupo_miembros',
    'grupos',
    'grupo_temas',
    'paralelos',
    'hemisemestres'
  ] loop
    if exists (
      select 1
        from pg_publication
       where pubname = 'supabase_realtime'
    ) and not exists (
      select 1
        from pg_publication p
        join pg_publication_rel pr on pr.prpubid = p.oid
        join pg_class c on c.oid = pr.prrelid
        join pg_namespace n on n.oid = c.relnamespace
       where p.pubname = 'supabase_realtime'
         and n.nspname = 'public'
         and c.relname = tabla
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        tabla
      );
    end if;
  end loop;
end
$$;

-- ============================================================
-- 9. AUTOEVALUACIÓN DEL ESTUDIANTE
-- ============================================================

-- La autoevaluación es evidencia independiente de la nota final.
create table public.configuracion_autoevaluacion (
  paralelo_id     uuid not null references public.paralelos(id) on delete cascade,
  hemisemestre_id uuid not null references public.hemisemestres(id) on delete cascade,
  habilitada      boolean not null default false,
  actualizado_en  timestamptz not null default now(),
  primary key (paralelo_id, hemisemestre_id)
);

create table public.autoevaluaciones (
  id              uuid primary key default gen_random_uuid(),
  estudiante_id   uuid not null references public.usuarios(id) on delete cascade,
  hemisemestre_id uuid not null references public.hemisemestres(id) on delete cascade,
  rubrica_id      uuid not null references public.rubricas(id) on delete restrict,
  respuestas      jsonb not null,
  puntaje         numeric not null,
  actualizado_en  timestamptz not null default now(),
  unique (estudiante_id, hemisemestre_id, rubrica_id)
);

create or replace function public.validar_autoevaluacion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_paralelo_id uuid;
begin
  select h.paralelo_id
    into v_paralelo_id
    from public.hemisemestres h
   where h.id = new.hemisemestre_id;

  if v_paralelo_id is null or not exists (
    select 1 from public.matriculas
    where paralelo_id = v_paralelo_id and usuario_id = new.estudiante_id
  ) then
    raise exception 'El estudiante no pertenece al paralelo de la autoevaluación';
  end if;

  if not exists (
    select 1 from public.configuracion_autoevaluacion
    where paralelo_id = v_paralelo_id
      and hemisemestre_id = new.hemisemestre_id
      and habilitada
  ) then
    raise exception 'La autoevaluación aún no está habilitada por el docente';
  end if;

  return new;
end;
$$;

create trigger trg_validar_autoevaluacion
before insert or update on public.autoevaluaciones
for each row execute function public.validar_autoevaluacion();

alter table public.configuracion_autoevaluacion enable row level security;
alter table public.autoevaluaciones enable row level security;

grant select, insert, update, delete
on public.configuracion_autoevaluacion, public.autoevaluaciones
to authenticated, service_role;

create policy "config_autoevaluacion_select"
on public.configuracion_autoevaluacion
for select using (public.puede_ver_paralelo(paralelo_id));

create policy "config_autoevaluacion_write"
on public.configuracion_autoevaluacion
for all using (public.puede_gestionar_paralelo(paralelo_id))
with check (public.puede_gestionar_paralelo(paralelo_id));

create policy "autoevaluaciones_select"
on public.autoevaluaciones
for select using (estudiante_id = auth.uid() or public.es_staff());

create policy "autoevaluaciones_insert"
on public.autoevaluaciones
for insert with check (estudiante_id = auth.uid());

create policy "autoevaluaciones_update"
on public.autoevaluaciones
for update using (estudiante_id = auth.uid())
with check (estudiante_id = auth.uid());

create or replace function public.configurar_autoevaluacion(
  p_paralelo_id uuid,
  p_hemisemestre_id uuid,
  p_habilitada boolean
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puede_gestionar_paralelo(p_paralelo_id) then
    raise exception 'No autorizado';
  end if;

  insert into public.configuracion_autoevaluacion
    (paralelo_id, hemisemestre_id, habilitada, actualizado_en)
  values (p_paralelo_id, p_hemisemestre_id, p_habilitada, now())
  on conflict (paralelo_id, hemisemestre_id)
  do update set habilitada = excluded.habilitada, actualizado_en = now();
end;
$$;

revoke all on function public.configurar_autoevaluacion(uuid, uuid, boolean)
from public;
grant execute on function public.configurar_autoevaluacion(uuid, uuid, boolean)
to authenticated;

create or replace function public.finalizar_hemisemestre(
  p_paralelo_id uuid,
  p_hemisemestre_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puede_gestionar_paralelo(p_paralelo_id) then
    raise exception 'No autorizado';
  end if;

  perform public.finalizar_asignacion(p_paralelo_id, p_hemisemestre_id);

  update public.grupo_temas
     set coevaluacion_habilitada = false
   where hemisemestre_id = p_hemisemestre_id
     and grupo_id in (
       select id from public.grupos where paralelo_id = p_paralelo_id
     );

  insert into public.configuracion_autoevaluacion (
    paralelo_id, hemisemestre_id, habilitada, actualizado_en
  )
  values (p_paralelo_id, p_hemisemestre_id, false, now())
  on conflict (paralelo_id, hemisemestre_id)
  do update set habilitada = false, actualizado_en = now();
end;
$$;

revoke all on function public.finalizar_hemisemestre(uuid, uuid) from public;
grant execute on function public.finalizar_hemisemestre(uuid, uuid) to authenticated;

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
      from pg_publication p
      join pg_publication_rel pr on pr.prpubid = p.oid
      join pg_class c on c.oid = pr.prrelid
      join pg_namespace n on n.oid = c.relnamespace
     where p.pubname = 'supabase_realtime'
       and n.nspname = 'public'
       and c.relname = 'configuracion_autoevaluacion'
  ) then
    alter publication supabase_realtime
      add table public.configuracion_autoevaluacion;
  end if;
end
$$;

-- ============================================================
-- 10. CONFIGURACIÓN DE EVALUACIÓN POR HEMISEMESTRE
-- ============================================================

-- ------------------------------------------------------------
-- 10.1 Funciones de resolución y sincronización
-- ------------------------------------------------------------

-- Rúbrica que usaría hoy el profesor para un tipo: la propia activa o,
-- si no tiene, la plantilla compartida activa.
create or replace function public.rubrica_vigente_profesor(
  p_profesor_id uuid,
  p_tipo text
) returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select r.id
    from public.rubricas r
   where r.tipo = p_tipo
     and r.activa
     and (r.profesor_id = p_profesor_id or r.profesor_id is null)
   order by (r.profesor_id is null), r.version desc
   limit 1
$$;

-- Copia la plantilla del profesor a los hemisemestres NO aplicados.
-- Filtra por profesor, por paralelo o por ambos. Devuelve cuántos cambió.
create or replace function public.sincronizar_configuracion_hemisemestres(
  p_profesor_id uuid default null,
  p_paralelo_id uuid default null
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cantidad integer;
begin
  update public.configuracion_notas_hemisemestre c
     set usa_coevaluacion = coalesce(cfg.usa_coevaluacion, true),
         usa_evaluador = coalesce(cfg.usa_evaluador, true),
         peso_docente_expositor = coalesce(cfg.peso_docente_expositor, 70),
         peso_coevaluacion_expositor = coalesce(cfg.peso_coevaluacion_expositor, 30),
         peso_docente_evaluador = coalesce(cfg.peso_docente_evaluador, 70),
         peso_coevaluacion_evaluador = coalesce(cfg.peso_coevaluacion_evaluador, 30),
         rubrica_calif_expositor_id =
           public.rubrica_vigente_profesor(p.profesor_id, 'CALIF_EXPOSITOR'),
         rubrica_calif_evaluador_id =
           case when coalesce(cfg.usa_evaluador, true)
             then public.rubrica_vigente_profesor(p.profesor_id, 'CALIF_EVALUADOR')
           end,
         rubrica_coeval_expositor_id =
           case when coalesce(cfg.usa_coevaluacion, true)
             then public.rubrica_vigente_profesor(p.profesor_id, 'COEVAL_EXPOSITOR')
           end,
         rubrica_coeval_evaluador_id =
           case when coalesce(cfg.usa_coevaluacion, true)
                 and coalesce(cfg.usa_evaluador, true)
             then public.rubrica_vigente_profesor(p.profesor_id, 'COEVAL_EVALUADOR')
           end
    from public.hemisemestres h
    join public.paralelos p on p.id = h.paralelo_id
    left join public.configuracion_notas_profesor cfg
      on cfg.profesor_id = p.profesor_id
   where c.hemisemestre_id = h.id
     and c.aplicada_en is null
     and (p_profesor_id is null or p.profesor_id = p_profesor_id)
     and (p_paralelo_id is null or p.id = p_paralelo_id);

  get diagnostics v_cantidad = row_count;

  -- Sin rol evaluador: sus integrantes pasan a expositores (solo en
  -- hemisemestres no aplicados, que todavía no tienen evaluaciones).
  update public.grupo_miembros gm
     set rol_grupo = 'expositor'
    from public.configuracion_notas_hemisemestre c
    join public.hemisemestres h on h.id = c.hemisemestre_id
    join public.paralelos p on p.id = h.paralelo_id
   where gm.hemisemestre_id = c.hemisemestre_id
     and gm.rol_grupo = 'evaluador'
     and not c.usa_evaluador
     and c.aplicada_en is null
     and (p_profesor_id is null or p.profesor_id = p_profesor_id)
     and (p_paralelo_id is null or p.id = p_paralelo_id);

  return v_cantidad;
end;
$$;

-- Al crear un hemisemestre se copia la plantilla de su profesor.
create or replace function public.inicializar_ponderaciones_hemisemestre()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.configuracion_notas_hemisemestre (hemisemestre_id)
  values (new.id)
  on conflict (hemisemestre_id) do nothing;

  perform public.sincronizar_configuracion_hemisemestres(null, new.paralelo_id);
  return new;
end;
$$;

drop trigger if exists trg_inicializar_ponderaciones_hemisemestre
  on public.hemisemestres;
create trigger trg_inicializar_ponderaciones_hemisemestre
  after insert on public.hemisemestres
  for each row execute function public.inicializar_ponderaciones_hemisemestre();

-- Si cambia el profesor de un paralelo, sus hemisemestres no aplicados
-- pasan a usar la plantilla del nuevo profesor.
create or replace function public.sincronizar_configuracion_paralelo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.sincronizar_configuracion_hemisemestres(null, new.id);
  return new;
end;
$$;

drop trigger if exists trg_sincronizar_configuracion_paralelo
  on public.paralelos;
create trigger trg_sincronizar_configuracion_paralelo
  after update of profesor_id on public.paralelos
  for each row
  when (old.profesor_id is distinct from new.profesor_id)
  execute function public.sincronizar_configuracion_paralelo();

-- ------------------------------------------------------------
-- 10.2 Validación de evaluaciones y aplicación automática
-- ------------------------------------------------------------

-- Para calificaciones_docente, coevaluaciones y autoevaluaciones:
--   • la rúbrica debe ser la del hemisemestre para el rol del estudiante;
--   • las respuestas deben cubrir todos los criterios con opciones válidas;
--   • el puntaje se recalcula en el servidor;
--   • la primera evaluación deja aplicada la configuración del hemisemestre.
create or replace function public.validar_evaluacion_hemisemestre()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fila jsonb := to_jsonb(new);
  v_config public.configuracion_notas_hemisemestre%rowtype;
  v_estudiante_id uuid;
  v_rol text;
  v_grupo_id uuid;
  v_rubrica_docente uuid;
  v_rubrica_coeval uuid;
  v_permitidas uuid[];
  v_total integer;
  v_respondidos integer;
  v_validos integer;
  v_puntaje numeric;
begin
  v_estudiante_id := case
    when tg_table_name = 'coevaluaciones'
      then (v_fila->>'estudiante_evaluado_id')::uuid
    else (v_fila->>'estudiante_id')::uuid
  end;

  -- Bloquea la fila: serializa con la sincronización de la plantilla.
  select * into v_config
    from public.configuracion_notas_hemisemestre
   where hemisemestre_id = new.hemisemestre_id
   for update;
  if not found then
    raise exception 'El hemisemestre no tiene configuración de evaluación';
  end if;

  select gm.rol_grupo, gm.grupo_id
    into v_rol, v_grupo_id
    from public.grupo_miembros gm
   where gm.usuario_id = v_estudiante_id
     and gm.hemisemestre_id = new.hemisemestre_id
   limit 1;
  if v_rol is null then
    raise exception 'El estudiante no tiene grupo asignado en este hemisemestre';
  end if;

  if v_rol = 'evaluador' then
    v_rubrica_docente := v_config.rubrica_calif_evaluador_id;
    v_rubrica_coeval := v_config.rubrica_coeval_evaluador_id;
  else
    v_rubrica_docente := v_config.rubrica_calif_expositor_id;
    v_rubrica_coeval := v_config.rubrica_coeval_expositor_id;
  end if;

  if tg_table_name = 'calificaciones_docente' then
    if (v_fila->>'grupo_id')::uuid is distinct from v_grupo_id then
      raise exception 'El grupo no corresponde al estudiante en este hemisemestre';
    end if;
    v_permitidas := array[v_rubrica_docente];
  elsif tg_table_name = 'coevaluaciones' then
    if not v_config.usa_coevaluacion then
      raise exception 'Este hemisemestre no usa coevaluación';
    end if;
    v_permitidas := array[v_rubrica_coeval];
  else
    v_permitidas := array[v_rubrica_docente, v_rubrica_coeval];
  end if;
  v_permitidas := array_remove(v_permitidas, null);

  if not coalesce(new.rubrica_id = any(v_permitidas), false) then
    raise exception 'La rúbrica no corresponde a la configuración del hemisemestre para el rol del estudiante';
  end if;

  if jsonb_typeof(new.respuestas) is distinct from 'object' then
    raise exception 'Las respuestas no tienen un formato válido';
  end if;

  select count(*)
    into v_total
    from public.rubrica_criterios k
    join public.rubrica_categorias cat on cat.id = k.categoria_id
   where cat.rubrica_id = new.rubrica_id;

  select count(*), count(o.id), coalesce(sum(o.puntos), 0)
    into v_respondidos, v_validos, v_puntaje
    from jsonb_each_text(new.respuestas) r
    left join public.rubrica_criterios k on k.id::text = r.key
    left join public.rubrica_categorias cat
      on cat.id = k.categoria_id and cat.rubrica_id = new.rubrica_id
    left join public.rubrica_opciones o
      on o.id::text = r.value
     and o.criterio_id = k.id
     and cat.id is not null;

  if v_total = 0 or v_respondidos <> v_total or v_validos <> v_total then
    raise exception 'Las respuestas deben cubrir todos los criterios de la rúbrica con opciones válidas';
  end if;

  new.puntaje := v_puntaje;

  if v_config.aplicada_en is null then
    update public.configuracion_notas_hemisemestre
       set aplicada_en = now()
     where hemisemestre_id = new.hemisemestre_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validar_evaluacion_hemisemestre
  on public.calificaciones_docente;
create trigger trg_validar_evaluacion_hemisemestre
  before insert or update on public.calificaciones_docente
  for each row execute function public.validar_evaluacion_hemisemestre();

drop trigger if exists trg_validar_evaluacion_hemisemestre
  on public.coevaluaciones;
create trigger trg_validar_evaluacion_hemisemestre
  before insert or update on public.coevaluaciones
  for each row execute function public.validar_evaluacion_hemisemestre();

drop trigger if exists trg_validar_evaluacion_hemisemestre
  on public.autoevaluaciones;
create trigger trg_validar_evaluacion_hemisemestre
  before insert or update on public.autoevaluaciones
  for each row execute function public.validar_evaluacion_hemisemestre();

-- Nadie puede ser evaluador si el hemisemestre no usa ese rol.
create or replace function public.validar_rol_evaluador_hemisemestre()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.rol_grupo = 'evaluador' and exists (
    select 1
      from public.configuracion_notas_hemisemestre c
     where c.hemisemestre_id = new.hemisemestre_id
       and not c.usa_evaluador
  ) then
    raise exception 'Este hemisemestre no usa el rol de evaluador';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validar_rol_evaluador_hemisemestre
  on public.grupo_miembros;
create trigger trg_validar_rol_evaluador_hemisemestre
  before insert or update of rol_grupo, hemisemestre_id on public.grupo_miembros
  for each row execute function public.validar_rol_evaluador_hemisemestre();

-- ------------------------------------------------------------
-- 10.3 RPC: aplicar la configuración de un hemisemestre
-- ------------------------------------------------------------

create or replace function public.aplicar_configuracion_hemisemestre(
  p_hemisemestre_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_paralelo_id uuid;
  v_config public.configuracion_notas_hemisemestre%rowtype;
begin
  select paralelo_id into v_paralelo_id
    from public.hemisemestres
   where id = p_hemisemestre_id;
  if v_paralelo_id is null or not public.puede_gestionar_paralelo(v_paralelo_id) then
    raise exception 'No autorizado';
  end if;

  select * into v_config
    from public.configuracion_notas_hemisemestre
   where hemisemestre_id = p_hemisemestre_id
   for update;
  if not found then
    raise exception 'El hemisemestre no tiene configuración de evaluación';
  end if;
  if v_config.aplicada_en is not null then
    return;
  end if;
  if v_config.rubrica_calif_expositor_id is null
     or (v_config.usa_evaluador and v_config.rubrica_calif_evaluador_id is null)
     or (v_config.usa_coevaluacion and v_config.rubrica_coeval_expositor_id is null)
     or (v_config.usa_coevaluacion and v_config.usa_evaluador
         and v_config.rubrica_coeval_evaluador_id is null) then
    raise exception 'Faltan rúbricas por configurar en este hemisemestre';
  end if;

  update public.configuracion_notas_hemisemestre
     set aplicada_en = now()
   where hemisemestre_id = p_hemisemestre_id;
end;
$$;

-- ------------------------------------------------------------
-- 10.4 RPC: plantilla de ponderaciones del profesor
-- ------------------------------------------------------------

create or replace function public.guardar_configuracion_notas_profesor(
  p_usa_coevaluacion boolean,
  p_usa_evaluador boolean,
  p_peso_docente_expositor integer,
  p_peso_coevaluacion_expositor integer,
  p_peso_docente_evaluador integer,
  p_peso_coevaluacion_evaluador integer
) returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.es_staff() then
    raise exception 'No autorizado para configurar ponderaciones';
  end if;
  if p_usa_coevaluacion is null or p_usa_evaluador is null then
    raise exception 'Indica si se usan la coevaluación y el rol evaluador';
  end if;

  if not p_usa_coevaluacion then
    p_peso_docente_expositor := 100;
    p_peso_coevaluacion_expositor := 0;
    p_peso_docente_evaluador := 100;
    p_peso_coevaluacion_evaluador := 0;
  end if;
  -- Sin evaluador, sus pesos no se usan: se igualan a los del expositor.
  if not p_usa_evaluador then
    p_peso_docente_evaluador := p_peso_docente_expositor;
    p_peso_coevaluacion_evaluador := p_peso_coevaluacion_expositor;
  end if;

  if p_peso_docente_expositor is null
     or p_peso_coevaluacion_expositor is null
     or p_peso_docente_evaluador is null
     or p_peso_coevaluacion_evaluador is null
     or p_peso_docente_expositor not between 0 and 100
     or p_peso_coevaluacion_expositor not between 0 and 100
     or p_peso_docente_expositor + p_peso_coevaluacion_expositor <> 100
     or p_peso_docente_evaluador not between 0 and 100
     or p_peso_coevaluacion_evaluador not between 0 and 100
     or p_peso_docente_evaluador + p_peso_coevaluacion_evaluador <> 100 then
    raise exception 'Cada pareja de ponderaciones debe sumar exactamente 100%%.';
  end if;
  if p_usa_coevaluacion
     and p_peso_coevaluacion_expositor = 0
     and p_peso_coevaluacion_evaluador = 0 then
    raise exception 'Si usas coevaluación, al menos un rol debe tener peso de coevaluación mayor que 0%%.';
  end if;

  insert into public.configuracion_notas_profesor (
    profesor_id,
    usa_coevaluacion,
    usa_evaluador,
    peso_docente_expositor,
    peso_coevaluacion_expositor,
    peso_docente_evaluador,
    peso_coevaluacion_evaluador
  ) values (
    auth.uid(),
    p_usa_coevaluacion,
    p_usa_evaluador,
    p_peso_docente_expositor,
    p_peso_coevaluacion_expositor,
    p_peso_docente_evaluador,
    p_peso_coevaluacion_evaluador
  )
  on conflict (profesor_id) do update set
    usa_coevaluacion = excluded.usa_coevaluacion,
    usa_evaluador = excluded.usa_evaluador,
    peso_docente_expositor = excluded.peso_docente_expositor,
    peso_coevaluacion_expositor = excluded.peso_coevaluacion_expositor,
    peso_docente_evaluador = excluded.peso_docente_evaluador,
    peso_coevaluacion_evaluador = excluded.peso_coevaluacion_evaluador;

  return public.sincronizar_configuracion_hemisemestres(auth.uid(), null);
end;
$$;

-- ------------------------------------------------------------
-- 10.5 RPC: rúbricas del profesor
-- ------------------------------------------------------------

create or replace function public.guardar_rubrica(
  p_tipo text,
  p_nombre text,
  p_nota_especial text,
  p_categorias jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rubrica_id uuid;
  v_version integer;
  v_categoria jsonb;
  v_criterio jsonb;
  v_opcion jsonb;
  v_categoria_id uuid;
  v_criterio_id uuid;
  v_orden_categoria integer := 0;
  v_orden_criterio integer;
  v_orden_opcion integer;
begin
  if auth.uid() is null or not public.es_staff() then
    raise exception 'No autorizado para gestionar rúbricas';
  end if;

  if p_tipo is null or p_tipo not in (
    'CALIF_EXPOSITOR', 'CALIF_EVALUADOR',
    'COEVAL_EXPOSITOR', 'COEVAL_EVALUADOR'
  ) then
    raise exception 'Tipo de rúbrica no válido';
  end if;
  if nullif(trim(p_nombre), '') is null then
    raise exception 'El nombre de la rúbrica es obligatorio';
  end if;
  if jsonb_typeof(p_categorias) is distinct from 'array'
     or jsonb_array_length(p_categorias) = 0 then
    raise exception 'La rúbrica debe contener al menos una categoría';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':' || p_tipo, 0)
  );

  select coalesce(max(version), 0) + 1
    into v_version
    from public.rubricas
   where tipo = p_tipo and profesor_id = auth.uid();

  update public.rubricas
     set activa = false
   where tipo = p_tipo and profesor_id = auth.uid() and activa;

  insert into public.rubricas (
    profesor_id, tipo, nombre, nota_especial, version, activa
  ) values (
    auth.uid(), p_tipo, trim(p_nombre), nullif(trim(p_nota_especial), ''),
    v_version, true
  ) returning id into v_rubrica_id;

  for v_categoria in
    select value
      from jsonb_array_elements(p_categorias) with ordinality as items(value, orden)
     order by orden
  loop
    v_orden_categoria := v_orden_categoria + 1;
    if nullif(trim(v_categoria->>'nombre'), '') is null
       or jsonb_typeof(v_categoria->'criterios') is distinct from 'array'
       or jsonb_array_length(v_categoria->'criterios') = 0 then
      raise exception 'Cada categoría debe tener nombre y al menos un criterio';
    end if;

    insert into public.rubrica_categorias (rubrica_id, nombre, orden)
    values (v_rubrica_id, trim(v_categoria->>'nombre'), v_orden_categoria)
    returning id into v_categoria_id;

    v_orden_criterio := 0;
    for v_criterio in
      select value
        from jsonb_array_elements(v_categoria->'criterios') with ordinality as items(value, orden)
       order by orden
    loop
      v_orden_criterio := v_orden_criterio + 1;
      if nullif(trim(v_criterio->>'nombre'), '') is null
         or jsonb_typeof(v_criterio->'opciones') is distinct from 'array'
         or jsonb_array_length(v_criterio->'opciones') < 2 then
        raise exception 'Cada criterio debe tener nombre y al menos dos opciones';
      end if;

      insert into public.rubrica_criterios (
        categoria_id, nombre, observacion, orden
      ) values (
        v_categoria_id, trim(v_criterio->>'nombre'),
        nullif(trim(v_criterio->>'observacion'), ''), v_orden_criterio
      ) returning id into v_criterio_id;

      v_orden_opcion := 0;
      for v_opcion in
        select value
          from jsonb_array_elements(v_criterio->'opciones') with ordinality as items(value, orden)
         order by orden
      loop
        v_orden_opcion := v_orden_opcion + 1;
        if nullif(trim(v_opcion->>'etiqueta'), '') is null
           or coalesce(v_opcion->>'puntos', '') !~ '^[0-9]+([.][0-9]+)?$' then
          raise exception 'Cada opción requiere una etiqueta y puntos no negativos';
        end if;
        insert into public.rubrica_opciones (
          criterio_id, etiqueta, puntos, orden
        ) values (
          v_criterio_id, trim(v_opcion->>'etiqueta'),
          (v_opcion->>'puntos')::numeric, v_orden_opcion
        );
      end loop;

      if not exists (
        select 1 from public.rubrica_opciones
         where criterio_id = v_criterio_id and puntos > 0
      ) then
        raise exception 'Cada criterio requiere al menos una opción con puntaje mayor que cero';
      end if;
    end loop;
  end loop;

  perform public.sincronizar_configuracion_hemisemestres(auth.uid(), null);
  return v_rubrica_id;
end;
$$;

create or replace function public.activar_rubrica(p_rubrica_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text;
begin
  if auth.uid() is null or not public.es_staff() then
    raise exception 'No autorizado para gestionar rúbricas';
  end if;

  select tipo into v_tipo
    from public.rubricas
   where id = p_rubrica_id and profesor_id = auth.uid();
  if not found then
    raise exception 'No se encontró una versión propia de la rúbrica';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':' || v_tipo, 0)
  );

  update public.rubricas
     set activa = false
   where profesor_id = auth.uid() and tipo = v_tipo and activa;

  update public.rubricas
     set activa = true
   where id = p_rubrica_id and profesor_id = auth.uid();

  perform public.sincronizar_configuracion_hemisemestres(auth.uid(), null);
end;
$$;

create or replace function public.deshabilitar_rubrica(p_rubrica_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text;
begin
  if auth.uid() is null or not public.es_staff() then
    raise exception 'No autorizado para gestionar rúbricas';
  end if;

  select tipo into v_tipo
    from public.rubricas
   where id = p_rubrica_id
     and profesor_id = auth.uid()
     and activa;
  if not found then
    raise exception 'La rúbrica no está activa o no pertenece al profesor';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':' || v_tipo, 0)
  );

  update public.rubricas
     set activa = false
   where id = p_rubrica_id and profesor_id = auth.uid() and activa;

  perform public.sincronizar_configuracion_hemisemestres(auth.uid(), null);
end;
$$;

-- Corrige textos de una versión propia sin cambiar puntos ni estructura.
-- p_datos: { nombre, nota_especial, categorias: [{ id, nombre,
--   criterios: [{ id, nombre, observacion, opciones: [{ id, etiqueta }] }] }] }
create or replace function public.editar_textos_rubrica(
  p_rubrica_id uuid,
  p_datos jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_categoria jsonb;
  v_criterio jsonb;
  v_opcion jsonb;
begin
  if auth.uid() is null or not public.es_staff() then
    raise exception 'No autorizado para gestionar rúbricas';
  end if;
  if not exists (
    select 1 from public.rubricas
     where id = p_rubrica_id and profesor_id = auth.uid()
  ) then
    raise exception 'Solo puedes corregir los textos de tus propias rúbricas';
  end if;
  if nullif(trim(p_datos->>'nombre'), '') is null then
    raise exception 'El nombre de la rúbrica es obligatorio';
  end if;

  update public.rubricas
     set nombre = trim(p_datos->>'nombre'),
         nota_especial = nullif(trim(p_datos->>'nota_especial'), '')
   where id = p_rubrica_id;

  for v_categoria in
    select value from jsonb_array_elements(coalesce(p_datos->'categorias', '[]'::jsonb))
  loop
    if nullif(trim(v_categoria->>'nombre'), '') is null then
      raise exception 'Cada categoría debe tener nombre';
    end if;
    update public.rubrica_categorias
       set nombre = trim(v_categoria->>'nombre')
     where id::text = v_categoria->>'id'
       and rubrica_id = p_rubrica_id;
    if not found then
      raise exception 'La estructura de la rúbrica cambió; guarda una versión nueva';
    end if;

    for v_criterio in
      select value from jsonb_array_elements(coalesce(v_categoria->'criterios', '[]'::jsonb))
    loop
      if nullif(trim(v_criterio->>'nombre'), '') is null then
        raise exception 'Cada criterio debe tener nombre';
      end if;
      update public.rubrica_criterios k
         set nombre = trim(v_criterio->>'nombre'),
             observacion = nullif(trim(v_criterio->>'observacion'), '')
       where k.id::text = v_criterio->>'id'
         and k.categoria_id::text = v_categoria->>'id';
      if not found then
        raise exception 'La estructura de la rúbrica cambió; guarda una versión nueva';
      end if;

      for v_opcion in
        select value from jsonb_array_elements(coalesce(v_criterio->'opciones', '[]'::jsonb))
      loop
        if nullif(trim(v_opcion->>'etiqueta'), '') is null then
          raise exception 'Cada opción debe tener etiqueta';
        end if;
        update public.rubrica_opciones o
           set etiqueta = trim(v_opcion->>'etiqueta')
         where o.id::text = v_opcion->>'id'
           and o.criterio_id::text = v_criterio->>'id';
        if not found then
          raise exception 'La estructura de la rúbrica cambió; guarda una versión nueva';
        end if;
      end loop;
    end loop;
  end loop;
end;
$$;

-- ------------------------------------------------------------
-- 10.6 Permisos de funciones
-- ------------------------------------------------------------

revoke all on function public.rubrica_vigente_profesor(uuid, text) from public, anon, authenticated;
revoke all on function public.sincronizar_configuracion_hemisemestres(uuid, uuid) from public, anon, authenticated;
revoke all on function public.inicializar_ponderaciones_hemisemestre() from public, anon, authenticated;
revoke all on function public.sincronizar_configuracion_paralelo() from public, anon, authenticated;
revoke all on function public.validar_evaluacion_hemisemestre() from public, anon, authenticated;

revoke all on function public.aplicar_configuracion_hemisemestre(uuid) from public, anon;
grant execute on function public.aplicar_configuracion_hemisemestre(uuid) to authenticated;
revoke all on function public.guardar_configuracion_notas_profesor(boolean, boolean, integer, integer, integer, integer) from public, anon;
grant execute on function public.guardar_configuracion_notas_profesor(boolean, boolean, integer, integer, integer, integer) to authenticated;
revoke all on function public.validar_rol_evaluador_hemisemestre() from public, anon, authenticated;
revoke all on function public.guardar_rubrica(text, text, text, jsonb) from public, anon;
grant execute on function public.guardar_rubrica(text, text, text, jsonb) to authenticated;
revoke all on function public.activar_rubrica(uuid) from public, anon;
grant execute on function public.activar_rubrica(uuid) to authenticated;
revoke all on function public.deshabilitar_rubrica(uuid) from public, anon;
grant execute on function public.deshabilitar_rubrica(uuid) to authenticated;
revoke all on function public.editar_textos_rubrica(uuid, jsonb) from public, anon;
grant execute on function public.editar_textos_rubrica(uuid, jsonb) to authenticated;
