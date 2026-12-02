-- ---------------------------------------------------------------------------
-- Limitador de peticiones compartido (contador en la base de datos).
--
-- CÓMO USAR: Supabase -> "SQL Editor" -> New query -> pega TODO este archivo
-- -> "Run". Se puede ejecutar más de una vez sin problema (es idempotente).
--
-- Para qué: el sitio corre en varias copias a la vez en Vercel y un contador en
-- memoria no se comparte entre ellas. Con esto todas cuentan en el mismo lugar.
-- Mientras no se ejecute, el sitio sigue funcionando con el contador anterior
-- (en memoria): no se rompe nada.
-- ---------------------------------------------------------------------------

create table if not exists rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count int not null default 0
);

-- Sin políticas: ni la "anon key" ni nadie desde el navegador puede leerla o
-- escribirla. Solo el servidor (secret key) accede.
alter table rate_limits enable row level security;

-- Cuenta un intento y dice si se permite. Es atómica: dos peticiones
-- simultáneas nunca se pisan el contador.
create or replace function rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns table (allowed boolean, remaining int, retry_after_seconds int)
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rate_limits%rowtype;
begin
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update set
    window_start = case
      when rl.window_start < now() - make_interval(secs => p_window_seconds) then now()
      else rl.window_start end,
    count = case
      when rl.window_start < now() - make_interval(secs => p_window_seconds) then 1
      else rl.count + 1 end
  returning rl.* into r;

  allowed := r.count <= p_limit;
  remaining := greatest(p_limit - r.count, 0);
  retry_after_seconds := case
    when allowed then 0
    else greatest(
      ceil(extract(epoch from (r.window_start + make_interval(secs => p_window_seconds) - now())))::int,
      1)
    end;
  return next;
end;
$$;

-- Solo el servidor puede llamarla (nunca desde el navegador).
revoke all on function rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function rate_limit_hit(text, int, int) to service_role;
