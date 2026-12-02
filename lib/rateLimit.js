// ---------------------------------------------------------------------------
// Limitador de peticiones COMPARTIDO.
//
// En Vercel el sitio corre en varias copias ("instancias") a la vez. Un
// contador en memoria vive solo en una copia, así que un robot que reparte sus
// intentos entre copias casi nunca llega al límite. Por eso el contador vive
// en Supabase (función rate_limit_hit, ver supabase/rate-limit.sql): todas las
// copias cuentan en el mismo sitio y la operación es atómica.
//
// Si la función aún no existe en la base de datos, o Supabase no responde, se
// cae a un contador en memoria (el comportamiento anterior): nunca peor que
// antes, y nunca bloquea el sitio. Tras un fallo se reintenta el compartido a
// los 5 minutos para no sumar latencia en cada petición.
// ---------------------------------------------------------------------------
import crypto from "crypto";
import { getSupabase } from "./supabaseClient";

const buckets = new Map();
let sharedDownUntil = 0;

function memoryLimit(key, { limit, windowMs }) {
  const now = Date.now();
  const entry = buckets.get(key);

  if (!entry || now - entry.start > windowMs) {
    buckets.set(key, { start: now, count: 1 });
    return { allowed: true, remaining: limit - 1 };
  }

  entry.count += 1;
  if (entry.count > limit) {
    return { allowed: false, remaining: 0, retryAfterMs: windowMs - (now - entry.start) };
  }
  return { allowed: true, remaining: limit - entry.count };
}

export async function rateLimit(key, { limit = 5, windowMs = 60_000 } = {}) {
  if (Date.now() >= sharedDownUntil) {
    try {
      const { data, error } = await getSupabase().rpc("rate_limit_hit", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: Math.max(1, Math.ceil(windowMs / 1000)),
      });
      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (row && typeof row.allowed === "boolean") {
        return {
          allowed: row.allowed,
          remaining: row.remaining ?? 0,
          retryAfterMs: (row.retry_after_seconds || 0) * 1000,
        };
      }
      throw new Error("respuesta inesperada de rate_limit_hit");
    } catch (err) {
      sharedDownUntil = Date.now() + 5 * 60_000;
      console.error("[rateLimit] contador compartido no disponible, usando memoria:", err.message);
    }
  }
  return memoryLimit(key, { limit, windowMs });
}

// La IP es un dato personal: en la base de datos solo se guarda su huella.
export function limitKey(prefix, request) {
  const ip = getClientIp(request);
  return `${prefix}:${crypto.createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;
}

export function getClientIp(request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

// Borra contadores viejos. Lo llama el cron diario (/api/keepalive).
export async function cleanupRateLimits() {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { error } = await getSupabase().from("rate_limits").delete().lt("window_start", cutoff);
  if (error) throw new Error(error.message);
}
