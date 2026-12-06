-- Migracion consolidada para actualizar la base desde el schema original sin cambios.
-- Incluye rubricas por profesor, historial, ponderaciones y configuracion por hemisemestre,
-- validacion de evaluaciones y rol evaluador opcional. Ejecutar como un unico script.
-- No ejecutar junto con las migraciones individuales que consolida.
begin;

-- ============================================================
-- Fuente consolidada: schemas\migracion_rubricas_por_profesor.sql
-- ============================================================

alter table public.rubricas
  add column if not exists profesor_id uuid references public.usuarios(id);

drop index if exists public.rubricas_tipo_version_unique;
with rubricas_ordenadas as (
  select id,
         row_number() over (
           partition by tipo, profesor_id
           order by version desc, creado_en desc, id desc
         ) as posicion
    from public.rubricas
   where activa
)
update public.rubricas r
   set activa = false
  from rubricas_ordenadas ordenadas
 where r.id = ordenadas.id
   and ordenadas.posicion > 1;

create unique index if not exists rubricas_global_tipo_version_unique
  on public.rubricas (tipo, version)
  where profesor_id is null;
create unique index if not exists rubricas_profesor_tipo_version_unique
  on public.rubricas (tipo, profesor_id, version)
  where profesor_id is not null;
create unique index if not exists rubricas_global_activa_unique
  on public.rubricas (tipo)
  where profesor_id is null and activa;
create unique index if not exists rubricas_profesor_activa_unique
  on public.rubricas (tipo, profesor_id)
  where profesor_id is not null and activa;

drop policy if exists "rubricas_select" on public.rubricas;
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

drop policy if exists "rubricas_write" on public.rubricas;
create policy "rubricas_write" on public.rubricas
  for all using (profesor_id = auth.uid() or public.es_admin())
  with check (profesor_id = auth.uid() or public.es_admin());

drop policy if exists "rubrica_categorias_select" on public.rubrica_categorias;
create policy "rubrica_categorias_select" on public.rubrica_categorias
  for select using (
    exists (
      select 1 from public.rubricas r where r.id = rubrica_id
    )
  );

drop policy if exists "rubrica_categorias_write" on public.rubrica_categorias;
create policy "rubrica_categorias_write" on public.rubrica_categorias
  for all using (
    public.es_admin() or exists (
      select 1 from public.rubricas r
      where r.id = rubrica_id and r.profesor_id = auth.uid()
    )
  ) with check (
    public.es_admin() or exists (
      select 1 from public.rubricas r
      where r.id = rubrica_id and r.profesor_id = auth.uid()
    )
  );

drop policy if exists "rubrica_criterios_select" on public.rubrica_criterios;
create policy "rubrica_criterios_select" on public.rubrica_criterios
  for select using (
    exists (
      select 1 from public.rubrica_categorias c where c.id = categoria_id
    )
  );

drop policy if exists "rubrica_criterios_write" on public.rubrica_criterios;
create policy "rubrica_criterios_write" on public.rubrica_criterios
  for all using (
    public.es_admin() or exists (
      select 1
        from public.rubrica_categorias c
        join public.rubricas r on r.id = c.rubrica_id
       where c.id = categoria_id and r.profesor_id = auth.uid()
    )
  ) with check (
    public.es_admin() or exists (
      select 1
        from public.rubrica_categorias c
        join public.rubricas r on r.id = c.rubrica_id
       where c.id = categoria_id and r.profesor_id = auth.uid()
    )
  );

drop policy if exists "rubrica_opciones_select" on public.rubrica_opciones;
create policy "rubrica_opciones_select" on public.rubrica_opciones
  for select using (
    exists (
      select 1 from public.rubrica_criterios k where k.id = criterio_id
    )
  );

drop policy if exists "rubrica_opciones_write" on public.rubrica_opciones;
create policy "rubrica_opciones_write" on public.rubrica_opciones
  for all using (
    public.es_admin() or exists (
      select 1
        from public.rubrica_criterios k
        join public.rubrica_categorias c on c.id = k.categoria_id
        join public.rubricas r on r.id = c.rubrica_id
       where k.id = criterio_id and r.profesor_id = auth.uid()
    )
  ) with check (
    public.es_admin() or exists (
      select 1
        from public.rubrica_criterios k
        join public.rubrica_categorias c on c.id = k.categoria_id
        join public.rubricas r on r.id = c.rubrica_id
       where k.id = criterio_id and r.profesor_id = auth.uid()
    )
  );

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
  if jsonb_typeof(p_categorias) is distinct from 'array' then
    raise exception 'La rúbrica debe contener al menos una categoría';
  end if;
  if jsonb_array_length(p_categorias) = 0 then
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
       or jsonb_typeof(v_categoria->'criterios') is distinct from 'array' then
      raise exception 'Cada categoría debe tener nombre y al menos un criterio';
    end if;
    if jsonb_array_length(v_categoria->'criterios') = 0 then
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
         or jsonb_typeof(v_criterio->'opciones') is distinct from 'array' then
        raise exception 'Cada criterio debe tener nombre y al menos dos opciones';
      end if;
      if jsonb_array_length(v_criterio->'opciones') < 2 then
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

  return v_rubrica_id;
end;
$$;

revoke all on function public.guardar_rubrica(text, text, text, jsonb) from public;
grant execute on function public.guardar_rubrica(text, text, text, jsonb) to authenticated;

create or replace function public.obtener_coeval_promedio(
  p_grupo_id uuid,
  p_hemisemestre_id uuid,
  p_rubrica_id uuid,
  p_estudiante_id uuid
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
      where g.id = p_grupo_id and m.usuario_id = auth.uid()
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
      select k.id, max(o.puntos) as maximo
        from public.rubrica_categorias c
        join public.rubrica_criterios k on k.categoria_id = c.id
        join public.rubrica_opciones o on o.criterio_id = k.id
       where c.rubrica_id = p_rubrica_id
       group by k.id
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
        select r.id, coalesce(sum(op.maximo), 0) as maximo
          from public.rubricas r
          left join (
            select cat.rubrica_id, k.id as criterio_id, max(o.puntos) as maximo
              from public.rubrica_categorias cat
              join public.rubrica_criterios k on k.categoria_id = cat.id
              join public.rubrica_opciones o on o.criterio_id = k.id
             group by cat.rubrica_id, k.id
          ) op on op.rubrica_id = r.id
         where r.tipo = v_tipo
           and (r.profesor_id = v_profesor_id or r.profesor_id is null)
         group by r.id
      ) rubricas on rubricas.id = c.rubrica_id;
end;
$$;

revoke all on function public.obtener_coeval_promedio(uuid, uuid, uuid, uuid) from public;
grant execute on function public.obtener_coeval_promedio(uuid, uuid, uuid, uuid) to authenticated;

create or replace function public.validar_autoevaluacion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_paralelo_id uuid;
  v_profesor_id uuid;
  v_rol text;
  v_tipo text;
  v_propietario_id uuid;
begin
  select h.paralelo_id, p.profesor_id
    into v_paralelo_id, v_profesor_id
    from public.hemisemestres h
    join public.paralelos p on p.id = h.paralelo_id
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

  select rol_grupo into v_rol
    from public.grupo_miembros gm
   where gm.usuario_id = new.estudiante_id
     and gm.hemisemestre_id = new.hemisemestre_id
   limit 1;

  select tipo, profesor_id into v_tipo, v_propietario_id
    from public.rubricas
   where id = new.rubrica_id and activa;

  if v_rol is null or v_tipo is null or (
    v_rol = 'expositor'
    and v_tipo not in ('CALIF_EXPOSITOR', 'COEVAL_EXPOSITOR')
  ) or (
    v_rol = 'evaluador'
    and v_tipo not in ('CALIF_EVALUADOR', 'COEVAL_EVALUADOR')
  ) then
    raise exception 'La rúbrica no corresponde al rol del estudiante';
  end if;

  if exists (
    select 1 from public.rubricas
     where tipo = v_tipo and profesor_id = v_profesor_id and activa
  ) then
    if v_propietario_id is distinct from v_profesor_id then
      raise exception 'La rúbrica no corresponde al profesor del paralelo';
    end if;
  elsif v_propietario_id is not null then
    raise exception 'La rúbrica no corresponde al profesor del paralelo';
  end if;

  return new;
end;
$$;


-- ============================================================
-- Fuente consolidada: schemas\migracion_historial_rubricas.sql
-- ============================================================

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

  if not exists (
    select 1 from public.rubricas
     where id = p_rubrica_id
       and profesor_id = auth.uid()
       and activa
  ) then
    raise exception 'La rúbrica ya no está activa';
  end if;

  update public.rubricas
     set activa = false
   where id = p_rubrica_id and profesor_id = auth.uid() and activa;
end;
$$;

revoke all on function public.activar_rubrica(uuid) from public;
grant execute on function public.activar_rubrica(uuid) to authenticated;
revoke all on function public.deshabilitar_rubrica(uuid) from public;
grant execute on function public.deshabilitar_rubrica(uuid) to authenticated;


-- ============================================================
-- Fuente consolidada: schemas\migracion_ponderaciones_notas_profesor.sql
-- ============================================================
-- Ponderaciones configurables por profesor y validacion del puntaje maximo
-- de cada rubrica segun su porcentaje.

create table if not exists public.configuracion_notas_profesor (
  profesor_id uuid primary key references public.usuarios(id) on delete cascade,
  peso_docente_expositor smallint not null default 70,
  peso_coevaluacion_expositor smallint not null default 30,
  peso_docente_evaluador smallint not null default 70,
  peso_coevaluacion_evaluador smallint not null default 30,
  constraint configuracion_notas_profesor_porcentajes_validos check (
    peso_docente_expositor between 0 and 100
    and peso_coevaluacion_expositor between 0 and 100
    and peso_docente_expositor + peso_coevaluacion_expositor = 100
    and peso_docente_evaluador between 0 and 100
    and peso_coevaluacion_evaluador between 0 and 100
    and peso_docente_evaluador + peso_coevaluacion_evaluador = 100
  )
);

alter table public.configuracion_notas_profesor enable row level security;
drop policy if exists "config_notas_profesor_select"
  on public.configuracion_notas_profesor;
create policy "config_notas_profesor_select"
  on public.configuracion_notas_profesor
  for select using (profesor_id = auth.uid() or public.es_admin());

create table if not exists public.configuracion_notas_hemisemestre (
  hemisemestre_id uuid primary key references public.hemisemestres(id) on delete cascade,
  peso_docente_expositor smallint not null,
  peso_coevaluacion_expositor smallint not null,
  peso_docente_evaluador smallint not null,
  peso_coevaluacion_evaluador smallint not null,
  constraint configuracion_notas_hemisemestre_porcentajes_validos check (
    peso_docente_expositor between 0 and 100
    and peso_coevaluacion_expositor between 0 and 100
    and peso_docente_expositor + peso_coevaluacion_expositor = 100
    and peso_docente_evaluador between 0 and 100
    and peso_coevaluacion_evaluador between 0 and 100
    and peso_docente_evaluador + peso_coevaluacion_evaluador = 100
  )
);

insert into public.configuracion_notas_hemisemestre (
  hemisemestre_id,
  peso_docente_expositor,
  peso_coevaluacion_expositor,
  peso_docente_evaluador,
  peso_coevaluacion_evaluador
)
select id, 70, 30, 70, 30
  from public.hemisemestres
on conflict (hemisemestre_id) do nothing;

create or replace function public.inicializar_ponderaciones_hemisemestre()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profesor_id uuid;
begin
  select profesor_id
    into v_profesor_id
    from public.paralelos
   where id = new.paralelo_id;

  insert into public.configuracion_notas_hemisemestre (
    hemisemestre_id,
    peso_docente_expositor,
    peso_coevaluacion_expositor,
    peso_docente_evaluador,
    peso_coevaluacion_evaluador
  )
  select
    new.id,
    coalesce(c.peso_docente_expositor, 70),
    coalesce(c.peso_coevaluacion_expositor, 30),
    coalesce(c.peso_docente_evaluador, 70),
    coalesce(c.peso_coevaluacion_evaluador, 30)
  from (select 1) base
  left join public.configuracion_notas_profesor c
    on c.profesor_id = v_profesor_id
  on conflict (hemisemestre_id) do nothing;

  return new;
end;
$$;

drop trigger if exists trg_inicializar_ponderaciones_hemisemestre
  on public.hemisemestres;
create trigger trg_inicializar_ponderaciones_hemisemestre
  after insert on public.hemisemestres
  for each row execute function public.inicializar_ponderaciones_hemisemestre();

alter table public.configuracion_notas_hemisemestre enable row level security;
drop policy if exists "config_notas_hemisemestre_select"
  on public.configuracion_notas_hemisemestre;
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
grant select on public.configuracion_notas_profesor,
  public.configuracion_notas_hemisemestre to authenticated;
revoke all on function public.inicializar_ponderaciones_hemisemestre() from public, anon, authenticated;

create or replace function public.puntaje_maximo_rubrica(p_rubrica_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(maximo_criterio), 0)
    from (
      select max(o.puntos) as maximo_criterio
        from public.rubrica_categorias c
        join public.rubrica_criterios k on k.categoria_id = c.id
        left join public.rubrica_opciones o on o.criterio_id = k.id
       where c.rubrica_id = p_rubrica_id
       group by k.id
    ) criterios
$$;

create or replace function public.limite_puntos_rubrica(
  p_profesor_id uuid,
  p_tipo text
) returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case p_tipo
    when 'CALIF_EXPOSITOR' then coalesce((
      select peso_docente_expositor
        from public.configuracion_notas_profesor
       where profesor_id = p_profesor_id
    ), 70)
    when 'COEVAL_EXPOSITOR' then coalesce((
      select peso_coevaluacion_expositor
        from public.configuracion_notas_profesor
       where profesor_id = p_profesor_id
    ), 30)
    when 'CALIF_EVALUADOR' then coalesce((
      select peso_docente_evaluador
        from public.configuracion_notas_profesor
       where profesor_id = p_profesor_id
    ), 70)
    when 'COEVAL_EVALUADOR' then coalesce((
      select peso_coevaluacion_evaluador
        from public.configuracion_notas_profesor
       where profesor_id = p_profesor_id
    ), 30)
    else null
  end
$$;

create or replace function public.validar_ponderacion_rubrica(
  p_rubrica_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profesor_id uuid;
  v_tipo text;
  v_maximo numeric;
  v_limite integer;
begin
  select profesor_id, tipo
    into v_profesor_id, v_tipo
    from public.rubricas
   where id = p_rubrica_id;
  if not found or v_profesor_id is null then
    return;
  end if;

  v_limite := public.limite_puntos_rubrica(v_profesor_id, v_tipo);
  v_maximo := public.puntaje_maximo_rubrica(p_rubrica_id);
  if v_maximo > v_limite then
    raise exception
      'La rubrica % permite % puntos, pero la ponderacion actual permite maximo % puntos.',
      v_tipo, v_maximo, v_limite;
  end if;
end;
$$;

create or replace function public.validar_ponderacion_opcion_rubrica()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_criterio_id uuid;
  v_rubrica_id uuid;
begin
  v_criterio_id := case when tg_op = 'DELETE' then old.criterio_id else new.criterio_id end;
  select c.rubrica_id
    into v_rubrica_id
    from public.rubrica_criterios k
    join public.rubrica_categorias c on c.id = k.categoria_id
   where k.id = v_criterio_id;
  if v_rubrica_id is not null then
    perform public.validar_ponderacion_rubrica(v_rubrica_id);
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validar_ponderacion_opcion_rubrica
  on public.rubrica_opciones;
create trigger trg_validar_ponderacion_opcion_rubrica
  after insert or update on public.rubrica_opciones
  for each row execute function public.validar_ponderacion_opcion_rubrica();

create or replace function public.guardar_configuracion_notas_profesor(
  p_peso_docente_expositor integer,
  p_peso_coevaluacion_expositor integer,
  p_peso_docente_evaluador integer,
  p_peso_coevaluacion_evaluador integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text;
  v_limite integer;
  v_rubrica_id uuid;
  v_maximo numeric;
begin
  if auth.uid() is null or not public.es_staff() then
    raise exception 'No autorizado para configurar ponderaciones';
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

  perform pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':ponderaciones_notas', 0)
  );

  for v_tipo, v_limite in
    select tipo, limite
      from (values
        ('CALIF_EXPOSITOR', p_peso_docente_expositor),
        ('COEVAL_EXPOSITOR', p_peso_coevaluacion_expositor),
        ('CALIF_EVALUADOR', p_peso_docente_evaluador),
        ('COEVAL_EVALUADOR', p_peso_coevaluacion_evaluador)
      ) as ponderaciones(tipo, limite)
  loop
    select r.id
      into v_rubrica_id
      from public.rubricas r
     where r.tipo = v_tipo
       and r.activa
       and (r.profesor_id = auth.uid() or r.profesor_id is null)
     order by case when r.profesor_id = auth.uid() then 0 else 1 end
     limit 1;
    if v_rubrica_id is not null then
      v_maximo := public.puntaje_maximo_rubrica(v_rubrica_id);
      if v_maximo > v_limite then
        raise exception
          'La rubrica activa % permite % puntos; ajustala a % puntos o menos antes de guardar esta ponderacion.',
          v_tipo, v_maximo, v_limite;
      end if;
    end if;
  end loop;

  insert into public.configuracion_notas_profesor (
    profesor_id,
    peso_docente_expositor,
    peso_coevaluacion_expositor,
    peso_docente_evaluador,
    peso_coevaluacion_evaluador
  ) values (
    auth.uid(),
    p_peso_docente_expositor,
    p_peso_coevaluacion_expositor,
    p_peso_docente_evaluador,
    p_peso_coevaluacion_evaluador
  )
  on conflict (profesor_id) do update set
    peso_docente_expositor = excluded.peso_docente_expositor,
    peso_coevaluacion_expositor = excluded.peso_coevaluacion_expositor,
    peso_docente_evaluador = excluded.peso_docente_evaluador,
    peso_coevaluacion_evaluador = excluded.peso_coevaluacion_evaluador;

  update public.configuracion_notas_hemisemestre c
     set peso_docente_expositor = p_peso_docente_expositor,
         peso_coevaluacion_expositor = p_peso_coevaluacion_expositor,
         peso_docente_evaluador = p_peso_docente_evaluador,
         peso_coevaluacion_evaluador = p_peso_coevaluacion_evaluador
    from public.hemisemestres h
    join public.paralelos p on p.id = h.paralelo_id
   where c.hemisemestre_id = h.id
     and p.profesor_id = auth.uid()
     and not exists (
       select 1
         from public.calificaciones_docente d
        where d.hemisemestre_id = h.id
     )
     and not exists (
       select 1
         from public.coevaluaciones e
        where e.hemisemestre_id = h.id
     );
end;
$$;

revoke all on function public.puntaje_maximo_rubrica(uuid) from public, anon, authenticated;
revoke all on function public.limite_puntos_rubrica(uuid, text) from public, anon, authenticated;
revoke all on function public.validar_ponderacion_rubrica(uuid) from public, anon, authenticated;
revoke all on function public.validar_ponderacion_opcion_rubrica() from public, anon, authenticated;
revoke all on function public.guardar_configuracion_notas_profesor(integer, integer, integer, integer) from public;
grant execute on function public.guardar_configuracion_notas_profesor(integer, integer, integer, integer) to authenticated;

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
  v_limite integer;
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

  perform pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':ponderaciones_notas', 0)
  );
  v_limite := public.limite_puntos_rubrica(auth.uid(), p_tipo);

  if nullif(trim(p_nombre), '') is null then
    raise exception 'El nombre de la rúbrica es obligatorio';
  end if;
  if jsonb_typeof(p_categorias) is distinct from 'array' then
    raise exception 'La rúbrica debe contener al menos una categoría';
  end if;
  if jsonb_array_length(p_categorias) = 0 then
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
       or jsonb_typeof(v_categoria->'criterios') is distinct from 'array' then
      raise exception 'Cada categoría debe tener nombre y al menos un criterio';
    end if;
    if jsonb_array_length(v_categoria->'criterios') = 0 then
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
         or jsonb_typeof(v_criterio->'opciones') is distinct from 'array' then
        raise exception 'Cada criterio debe tener nombre y al menos dos opciones';
      end if;
      if jsonb_array_length(v_criterio->'opciones') < 2 then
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

      if v_limite > 0
         and p_tipo not in ('COEVAL_EXPOSITOR', 'COEVAL_EVALUADOR')
         and not exists (
        select 1 from public.rubrica_opciones
         where criterio_id = v_criterio_id and puntos > 0
      ) then
        raise exception 'Cada criterio requiere al menos una opción con puntaje mayor que cero';
      end if;
    end loop;
  end loop;

  perform public.validar_ponderacion_rubrica(v_rubrica_id);
  return v_rubrica_id;
end;
$$;

revoke all on function public.guardar_rubrica(text, text, text, jsonb) from public;
grant execute on function public.guardar_rubrica(text, text, text, jsonb) to authenticated;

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
    hashtextextended(auth.uid()::text || ':ponderaciones_notas', 0)
  );
  perform public.validar_ponderacion_rubrica(p_rubrica_id);
  perform pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':' || v_tipo, 0)
  );

  update public.rubricas
     set activa = false
   where profesor_id = auth.uid() and tipo = v_tipo and activa;

  update public.rubricas
     set activa = true
   where id = p_rubrica_id and profesor_id = auth.uid();
end;
$$;

revoke all on function public.activar_rubrica(uuid) from public;
grant execute on function public.activar_rubrica(uuid) to authenticated;

create or replace function public.deshabilitar_rubrica(p_rubrica_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text;
  v_rubrica_global_id uuid;
  v_limite integer;
  v_maximo_global numeric;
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
    hashtextextended(auth.uid()::text || ':ponderaciones_notas', 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':' || v_tipo, 0)
  );

  if not exists (
    select 1 from public.rubricas
     where id = p_rubrica_id
       and profesor_id = auth.uid()
       and activa
  ) then
    raise exception 'La rúbrica ya no está activa';
  end if;

  select id
    into v_rubrica_global_id
    from public.rubricas
   where tipo = v_tipo
     and profesor_id is null
     and activa
   limit 1;
  if v_rubrica_global_id is not null then
    v_limite := public.limite_puntos_rubrica(auth.uid(), v_tipo);
    v_maximo_global := public.puntaje_maximo_rubrica(v_rubrica_global_id);
    if v_maximo_global > v_limite then
      raise exception
        'No se puede deshabilitar: la rúbrica compartida permite % puntos y tu ponderación permite máximo %.',
        v_maximo_global, v_limite;
    end if;
  end if;

  update public.rubricas
     set activa = false
   where id = p_rubrica_id and profesor_id = auth.uid() and activa;
end;
$$;

revoke all on function public.deshabilitar_rubrica(uuid) from public;
grant execute on function public.deshabilitar_rubrica(uuid) to authenticated;

-- ============================================================
-- Fuente consolidada: schemas\migracion_configuracion_hemisemestre.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1. Escritura de rúbricas solo mediante RPC (o administrador)
-- ------------------------------------------------------------

drop policy if exists "rubricas_write" on public.rubricas;
create policy "rubricas_write" on public.rubricas
  for all using (public.es_admin()) with check (public.es_admin());

drop policy if exists "rubrica_categorias_write" on public.rubrica_categorias;
create policy "rubrica_categorias_write" on public.rubrica_categorias
  for all using (public.es_admin()) with check (public.es_admin());

drop policy if exists "rubrica_criterios_write" on public.rubrica_criterios;
create policy "rubrica_criterios_write" on public.rubrica_criterios
  for all using (public.es_admin()) with check (public.es_admin());

drop policy if exists "rubrica_opciones_write" on public.rubrica_opciones;
create policy "rubrica_opciones_write" on public.rubrica_opciones
  for all using (public.es_admin()) with check (public.es_admin());

-- ------------------------------------------------------------
-- 2. Se elimina la regla "puntaje máximo <= porcentaje"
-- ------------------------------------------------------------

drop trigger if exists trg_validar_ponderacion_opcion_rubrica
  on public.rubrica_opciones;
drop function if exists public.validar_ponderacion_opcion_rubrica();
drop function if exists public.validar_ponderacion_rubrica(uuid);
drop function if exists public.limite_puntos_rubrica(uuid, text);

-- ------------------------------------------------------------
-- 3. Plantilla del profesor: ¿usa coevaluación?
-- ------------------------------------------------------------

alter table public.configuracion_notas_profesor
  add column if not exists usa_coevaluacion boolean not null default true;

update public.configuracion_notas_profesor
   set usa_coevaluacion = false
 where peso_coevaluacion_expositor = 0
   and peso_coevaluacion_evaluador = 0;

alter table public.configuracion_notas_profesor
  drop constraint if exists configuracion_notas_profesor_porcentajes_validos;
alter table public.configuracion_notas_profesor
  add constraint configuracion_notas_profesor_porcentajes_validos check (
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
  );

-- ------------------------------------------------------------
-- 4. Configuración del hemisemestre: rúbricas, coevaluación y aplicación
-- ------------------------------------------------------------

alter table public.configuracion_notas_hemisemestre
  add column if not exists usa_coevaluacion boolean not null default true,
  add column if not exists rubrica_calif_expositor_id uuid references public.rubricas(id),
  add column if not exists rubrica_calif_evaluador_id uuid references public.rubricas(id),
  add column if not exists rubrica_coeval_expositor_id uuid references public.rubricas(id),
  add column if not exists rubrica_coeval_evaluador_id uuid references public.rubricas(id),
  add column if not exists aplicada_en timestamptz;

alter table public.configuracion_notas_hemisemestre
  alter column peso_docente_expositor set default 70,
  alter column peso_coevaluacion_expositor set default 30,
  alter column peso_docente_evaluador set default 70,
  alter column peso_coevaluacion_evaluador set default 30;

alter table public.configuracion_notas_hemisemestre
  drop constraint if exists configuracion_notas_hemisemestre_porcentajes_validos;
alter table public.configuracion_notas_hemisemestre
  drop constraint if exists configuracion_notas_hemisemestre_coevaluacion_valida;

-- ------------------------------------------------------------
-- 5. Funciones de resolución y sincronización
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
         peso_docente_expositor = coalesce(cfg.peso_docente_expositor, 70),
         peso_coevaluacion_expositor = coalesce(cfg.peso_coevaluacion_expositor, 30),
         peso_docente_evaluador = coalesce(cfg.peso_docente_evaluador, 70),
         peso_coevaluacion_evaluador = coalesce(cfg.peso_coevaluacion_evaluador, 30),
         rubrica_calif_expositor_id =
           public.rubrica_vigente_profesor(p.profesor_id, 'CALIF_EXPOSITOR'),
         rubrica_calif_evaluador_id =
           public.rubrica_vigente_profesor(p.profesor_id, 'CALIF_EVALUADOR'),
         rubrica_coeval_expositor_id =
           case when coalesce(cfg.usa_coevaluacion, true)
             then public.rubrica_vigente_profesor(p.profesor_id, 'COEVAL_EXPOSITOR')
           end,
         rubrica_coeval_evaluador_id =
           case when coalesce(cfg.usa_coevaluacion, true)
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
-- 6. Datos existentes
-- ------------------------------------------------------------

-- Hemisemestres sin fila de configuración (no debería haber, por seguridad).
insert into public.configuracion_notas_hemisemestre (hemisemestre_id)
select h.id
  from public.hemisemestres h
on conflict (hemisemestre_id) do nothing;

-- Sin coevaluación si ambos pesos de coevaluación son 0.
update public.configuracion_notas_hemisemestre
   set usa_coevaluacion = false
 where rubrica_calif_expositor_id is null
   and peso_coevaluacion_expositor = 0
   and peso_coevaluacion_evaluador = 0;

-- Rúbrica más usada en las evaluaciones del hemisemestre para un tipo.
create or replace function pg_temp.rubrica_usada(
  p_hemisemestre_id uuid,
  p_tipo text
) returns uuid
language sql
stable
as $$
  select u.rubrica_id
    from (
      select rubrica_id, actualizado_en
        from public.calificaciones_docente
       where hemisemestre_id = p_hemisemestre_id
      union all
      select rubrica_id, actualizado_en
        from public.coevaluaciones
       where hemisemestre_id = p_hemisemestre_id
      union all
      select rubrica_id, actualizado_en
        from public.autoevaluaciones
       where hemisemestre_id = p_hemisemestre_id
    ) u
    join public.rubricas r on r.id = u.rubrica_id
   where r.tipo = p_tipo
   group by u.rubrica_id
   order by count(*) desc, max(u.actualizado_en) desc
   limit 1
$$;

-- Hemisemestres con evaluaciones: quedan aplicados con la rúbrica que ya
-- se usó. Los demás reciben la plantilla actual de su profesor.
update public.configuracion_notas_hemisemestre c
   set rubrica_calif_expositor_id = coalesce(
         pg_temp.rubrica_usada(c.hemisemestre_id, 'CALIF_EXPOSITOR'),
         public.rubrica_vigente_profesor(p.profesor_id, 'CALIF_EXPOSITOR')),
       rubrica_calif_evaluador_id = coalesce(
         pg_temp.rubrica_usada(c.hemisemestre_id, 'CALIF_EVALUADOR'),
         public.rubrica_vigente_profesor(p.profesor_id, 'CALIF_EVALUADOR')),
       rubrica_coeval_expositor_id = case when c.usa_coevaluacion then coalesce(
         pg_temp.rubrica_usada(c.hemisemestre_id, 'COEVAL_EXPOSITOR'),
         public.rubrica_vigente_profesor(p.profesor_id, 'COEVAL_EXPOSITOR')) end,
       rubrica_coeval_evaluador_id = case when c.usa_coevaluacion then coalesce(
         pg_temp.rubrica_usada(c.hemisemestre_id, 'COEVAL_EVALUADOR'),
         public.rubrica_vigente_profesor(p.profesor_id, 'COEVAL_EVALUADOR')) end,
       aplicada_en = case
         when exists (select 1 from public.calificaciones_docente d
                       where d.hemisemestre_id = c.hemisemestre_id)
           or exists (select 1 from public.coevaluaciones e
                       where e.hemisemestre_id = c.hemisemestre_id)
           or exists (select 1 from public.autoevaluaciones a
                       where a.hemisemestre_id = c.hemisemestre_id)
         then coalesce(c.aplicada_en, now())
       end
  from public.hemisemestres h
  join public.paralelos p on p.id = h.paralelo_id
 where h.id = c.hemisemestre_id
   and c.rubrica_calif_expositor_id is null;

alter table public.configuracion_notas_hemisemestre
  add constraint configuracion_notas_hemisemestre_porcentajes_validos check (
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
  );
alter table public.configuracion_notas_hemisemestre
  add constraint configuracion_notas_hemisemestre_coevaluacion_valida check (
    usa_coevaluacion
    or (rubrica_coeval_expositor_id is null and rubrica_coeval_evaluador_id is null)
  );

-- ------------------------------------------------------------
-- 7. Validación de evaluaciones y aplicación automática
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

-- La validación de rúbrica de la autoevaluación pasa al trigger común;
-- aquí quedan las reglas propias (matrícula y habilitación).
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

-- ------------------------------------------------------------
-- 8. RPC: aplicar la configuración de un hemisemestre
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
     or v_config.rubrica_calif_evaluador_id is null
     or (v_config.usa_coevaluacion and (
       v_config.rubrica_coeval_expositor_id is null
       or v_config.rubrica_coeval_evaluador_id is null
     )) then
    raise exception 'Faltan rúbricas por configurar en este hemisemestre';
  end if;

  update public.configuracion_notas_hemisemestre
     set aplicada_en = now()
   where hemisemestre_id = p_hemisemestre_id;
end;
$$;

-- ------------------------------------------------------------
-- 9. RPC: plantilla de ponderaciones del profesor
-- ------------------------------------------------------------

drop function if exists public.guardar_configuracion_notas_profesor(
  integer, integer, integer, integer
);

create or replace function public.guardar_configuracion_notas_profesor(
  p_usa_coevaluacion boolean,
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
  if p_usa_coevaluacion is null then
    raise exception 'Indica si se usa coevaluación';
  end if;

  if not p_usa_coevaluacion then
    p_peso_docente_expositor := 100;
    p_peso_coevaluacion_expositor := 0;
    p_peso_docente_evaluador := 100;
    p_peso_coevaluacion_evaluador := 0;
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
    peso_docente_expositor,
    peso_coevaluacion_expositor,
    peso_docente_evaluador,
    peso_coevaluacion_evaluador
  ) values (
    auth.uid(),
    p_usa_coevaluacion,
    p_peso_docente_expositor,
    p_peso_coevaluacion_expositor,
    p_peso_docente_evaluador,
    p_peso_coevaluacion_evaluador
  )
  on conflict (profesor_id) do update set
    usa_coevaluacion = excluded.usa_coevaluacion,
    peso_docente_expositor = excluded.peso_docente_expositor,
    peso_coevaluacion_expositor = excluded.peso_coevaluacion_expositor,
    peso_docente_evaluador = excluded.peso_docente_evaluador,
    peso_coevaluacion_evaluador = excluded.peso_coevaluacion_evaluador;

  return public.sincronizar_configuracion_hemisemestres(auth.uid(), null);
end;
$$;

-- ------------------------------------------------------------
-- 10. RPC: rúbricas del profesor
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
-- 11. Permisos de funciones
-- ------------------------------------------------------------

revoke all on function public.rubrica_vigente_profesor(uuid, text) from public, anon, authenticated;
revoke all on function public.sincronizar_configuracion_hemisemestres(uuid, uuid) from public, anon, authenticated;
revoke all on function public.inicializar_ponderaciones_hemisemestre() from public, anon, authenticated;
revoke all on function public.sincronizar_configuracion_paralelo() from public, anon, authenticated;
revoke all on function public.validar_evaluacion_hemisemestre() from public, anon, authenticated;

revoke all on function public.aplicar_configuracion_hemisemestre(uuid) from public, anon;
grant execute on function public.aplicar_configuracion_hemisemestre(uuid) to authenticated;
revoke all on function public.guardar_configuracion_notas_profesor(boolean, integer, integer, integer, integer) from public, anon;
grant execute on function public.guardar_configuracion_notas_profesor(boolean, integer, integer, integer, integer) to authenticated;
revoke all on function public.guardar_rubrica(text, text, text, jsonb) from public, anon;
grant execute on function public.guardar_rubrica(text, text, text, jsonb) to authenticated;
revoke all on function public.activar_rubrica(uuid) from public, anon;
grant execute on function public.activar_rubrica(uuid) to authenticated;
revoke all on function public.deshabilitar_rubrica(uuid) from public, anon;
grant execute on function public.deshabilitar_rubrica(uuid) to authenticated;
revoke all on function public.editar_textos_rubrica(uuid, jsonb) from public, anon;
grant execute on function public.editar_textos_rubrica(uuid, jsonb) to authenticated;


-- ============================================================
-- Fuente consolidada: schemas\migracion_rol_evaluador_opcional.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1. Columnas y restricciones
-- ------------------------------------------------------------

alter table public.configuracion_notas_profesor
  add column if not exists usa_evaluador boolean not null default true;

alter table public.configuracion_notas_hemisemestre
  add column if not exists usa_evaluador boolean not null default true;

alter table public.configuracion_notas_hemisemestre
  drop constraint if exists configuracion_notas_hemisemestre_evaluador_valido;
alter table public.configuracion_notas_hemisemestre
  add constraint configuracion_notas_hemisemestre_evaluador_valido check (
    usa_evaluador
    or (rubrica_calif_evaluador_id is null and rubrica_coeval_evaluador_id is null)
  );

-- ------------------------------------------------------------
-- 2. Sincronización de la plantilla
-- ------------------------------------------------------------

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

-- ------------------------------------------------------------
-- 3. Nadie puede ser evaluador si el hemisemestre no usa ese rol
-- ------------------------------------------------------------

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
-- 4. RPC: aplicar la configuración de un hemisemestre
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
-- 5. RPC: plantilla del profesor
-- ------------------------------------------------------------

drop function if exists public.guardar_configuracion_notas_profesor(
  boolean, integer, integer, integer, integer
);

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
-- 6. Permisos de funciones
-- ------------------------------------------------------------

revoke all on function public.sincronizar_configuracion_hemisemestres(uuid, uuid) from public, anon, authenticated;
revoke all on function public.validar_rol_evaluador_hemisemestre() from public, anon, authenticated;
revoke all on function public.aplicar_configuracion_hemisemestre(uuid) from public, anon;
grant execute on function public.aplicar_configuracion_hemisemestre(uuid) to authenticated;
revoke all on function public.guardar_configuracion_notas_profesor(boolean, boolean, integer, integer, integer, integer) from public, anon;
grant execute on function public.guardar_configuracion_notas_profesor(boolean, boolean, integer, integer, integer, integer) to authenticated;


commit;
