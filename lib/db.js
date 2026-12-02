// ---------------------------------------------------------------------------
// Capa de datos — Supabase/Postgres real.
//
// Todas las funciones son ahora ASÍNCRONAS (devuelven una Promise) porque
// leen de una base de datos en la nube, no de un archivo local. Cualquier
// componente o ruta que las use necesita `await`. Esta es la ÚNICA
// diferencia real frente a la versión anterior basada en JSON — los NOMBRES
// de las funciones y lo que devuelven no cambiaron.
//
// Ver supabase/schema.sql para crear las tablas la primera vez, y el README
// para las variables de entorno necesarias (SUPABASE_URL, SUPABASE_SECRET_KEY).
// ---------------------------------------------------------------------------
import { cache } from "react";
import { getSupabase } from "./supabaseClient";
import configFallback from "../data/config.json";
import servicesFallback from "../data/services.json";
import faqFallback from "../data/faq.json";

// ID único: Date.now() solo puede repetirse si dos personas envían en el mismo
// milisegundo, y el segundo insert fallaba (se perdía el lead).
function newId(prefix) {
  return `${prefix}${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function must(error, context) {
  if (error) throw new Error(`[db] ${context}: ${error.message}`);
}

// Respaldo para las LECTURAS públicas: si Supabase no responde (p. ej. el
// plan gratis pausó el proyecto por inactividad), el sitio sigue mostrando
// el contenido de /data en vez de caerse entero con un error 500. Reseñas y
// portafolio caen a una lista vacía — los JSON solo tienen ejemplos
// marcados "(SAMPLE)" que no deben verse en el sitio real. Las ESCRITURAS
// (leads, panel admin) siguen fallando con error, a propósito.
async function withFallback(context, read, fallback) {
  try {
    return await read();
  } catch (err) {
    console.error(`[db] ${context} falló, usando respaldo:`, err.message);
    return fallback;
  }
}

// ---- Config / contenido del sitio ----
// cache() de React: el layout y la página piden la config en la misma
// petición; así se consulta Supabase una sola vez por visita en vez de dos.
// (Fuera de un render, p. ej. en las rutas API, no memoriza nada.)
const readConfigRaw = cache(async function readConfigRaw() {
  return withFallback("getConfig", async () => {
    const supabase = getSupabase();
    const { data, error } = await supabase.from("config").select("data").eq("id", 1).single();
    must(error, "getConfig");
    return data.data;
  }, configFallback);
});

// "sessionEpoch" es el contador que permite revocar sesiones del admin (ver
// lib/auth.js). Vive en la misma fila de config pero NUNCA sale de aquí: no
// llega a las páginas públicas, a /api/config ni al HTML.
function withoutInternal(data) {
  // eslint-disable-next-line no-unused-vars
  const { sessionEpoch, ...rest } = data;
  return rest;
}

export const getConfig = cache(async function getConfig() {
  return withoutInternal(await readConfigRaw());
});

export async function getSessionEpoch() {
  const raw = await readConfigRaw();
  return Number(raw.sessionEpoch) || 0;
}

// Invalida TODAS las sesiones del admin emitidas hasta ahora (incluida
// cualquier cookie robada o copiada): sus tokens llevan la época anterior.
export async function bumpSessionEpoch() {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("config").select("data").eq("id", 1).single();
  must(error, "bumpSessionEpoch");
  const next = { ...data.data, sessionEpoch: Date.now() };
  const { error: updateError } = await supabase.from("config").update({ data: next }).eq("id", 1);
  must(updateError, "bumpSessionEpoch");
}

// Consulta mínima usada por /api/keepalive (cron diario de Vercel) para que
// Supabase registre actividad y no pause el proyecto del plan gratis.
// Sin respaldo: si falla, el cron debe enterarse.
// Cuántas reseñas están esperando aprobación. Si se acumulan sin que nadie las
// revise, es spam: el endpoint público deja de aceptar más.
export async function countPendingReviews() {
  const supabase = getSupabase();
  const { count, error } = await supabase
    .from("reviews")
    .select("id", { count: "exact", head: true })
    .eq("is_approved", false);
  must(error, "countPendingReviews");
  return count || 0;
}

export async function pingDatabase() {
  const supabase = getSupabase();
  const { error } = await supabase.from("config").select("id").eq("id", 1).single();
  must(error, "pingDatabase");
}

export async function updateConfig(partial) {
  const supabase = getSupabase();
  // Se parte de la fila real (no del respaldo ni de la versión sin campos
  // internos) para no perder sessionEpoch al guardar, y se ignora cualquier
  // intento de modificarlo desde el formulario.
  const { data: row, error: readError } = await supabase.from("config").select("data").eq("id", 1).single();
  must(readError, "updateConfig");
  // eslint-disable-next-line no-unused-vars
  const { sessionEpoch: _ignored, ...safePartial } = partial;
  const updated = { ...row.data, ...safePartial };
  const { error } = await supabase.from("config").update({ data: updated }).eq("id", 1);
  must(error, "updateConfig");
  return withoutInternal(updated);
}

// ---- Servicios ----
export async function listServices() {
  return withFallback("listServices", async () => {
    const supabase = getSupabase();
    const { data, error } = await supabase.from("services").select("*").order("sort_order");
    must(error, "listServices");
    return data.map(rowToService);
  }, servicesFallback);
}

export async function updateService(id, partial) {
  const supabase = getSupabase();
  const patch = {};
  if (partial.title !== undefined) patch.title = partial.title;
  if (partial.shortDesc !== undefined) patch.short_desc = partial.shortDesc;
  if (partial.items !== undefined) patch.items = partial.items;
  const { data, error } = await supabase.from("services").update(patch).eq("id", id).select().single();
  if (error) return null;
  return rowToService(data);
}

function rowToService(row) {
  return { id: row.id, title: row.title, shortDesc: row.short_desc, items: row.items || [] };
}

// ---- Preguntas frecuentes ----
export async function listFaq() {
  return withFallback("listFaq", async () => {
    const supabase = getSupabase();
    const { data, error } = await supabase.from("faq").select("*").order("sort_order");
    must(error, "listFaq");
    return data;
  }, faqFallback);
}

export async function addFaqItem(item) {
  const supabase = getSupabase();
  const newItem = { id: newId("f"), question: item.question, answer: item.answer, sort_order: 999 };
  const { data, error } = await supabase.from("faq").insert(newItem).select().single();
  must(error, "addFaqItem");
  return data;
}

export async function updateFaqItem(id, partial) {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("faq").update(partial).eq("id", id).select().single();
  if (error) return null;
  return data;
}

export async function deleteFaqItem(id) {
  const supabase = getSupabase();
  await supabase.from("faq").delete().eq("id", id);
}

// ---- Portafolio ----
export async function listPortfolio() {
  return withFallback("listPortfolio", async () => {
    const supabase = getSupabase();
    const { data, error } = await supabase.from("portfolio").select("*").order("created_at", { ascending: false });
    must(error, "listPortfolio");
    return data.map(rowToPortfolio);
  }, []);
}

export async function addPortfolioItem(item) {
  const supabase = getSupabase();
  const newItem = {
    id: newId("p"),
    title: item.title,
    category: item.category,
    location: item.location,
    description: item.description || null,
    before_url: item.beforeUrl || null,
    after_url: item.afterUrl || null,
    featured: false,
    is_example: false,
  };
  const { data, error } = await supabase.from("portfolio").insert(newItem).select().single();
  must(error, "addPortfolioItem");
  return rowToPortfolio(data);
}

// Bucket público de Supabase Storage donde viven las fotos reales del
// portafolio. Debe crearse una vez desde el dashboard de Supabase
// (Storage → New bucket → nombre "portfolio-photos" → Public bucket: ON).
// La subida usa la service-role key (getSupabase()), así que no depende de
// políticas de Storage — solo el bucket necesita ser público para que
// getPublicUrl() sirva URLs que cualquier visitante pueda cargar.
const PORTFOLIO_BUCKET = "portfolio-photos";

export async function uploadPortfolioPhoto(file, prefix) {
  const supabase = getSupabase();
  const ext = (file.name?.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const arrayBuffer = await file.arrayBuffer();
  const { error } = await supabase.storage
    .from(PORTFOLIO_BUCKET)
    .upload(path, arrayBuffer, { contentType: file.type || "image/jpeg", upsert: false });
  must(error, "uploadPortfolioPhoto");
  const { data } = supabase.storage.from(PORTFOLIO_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function deletePortfolioItem(id) {
  const supabase = getSupabase();
  const { data: row } = await supabase.from("portfolio").select("before_url, after_url").eq("id", id).single();
  await supabase.from("portfolio").delete().eq("id", id);

  // Borra también las fotos del bucket — si no, quedan ocupando espacio del
  // plan gratis (1GB) para siempre. Solo toca URLs de nuestro bucket.
  const marker = `/${PORTFOLIO_BUCKET}/`;
  const paths = [row?.before_url, row?.after_url]
    .filter((url) => url && url.includes(marker))
    .map((url) => decodeURIComponent(url.split(marker)[1]));
  if (paths.length > 0) {
    const { error } = await supabase.storage.from(PORTFOLIO_BUCKET).remove(paths);
    if (error) console.error("[db] deletePortfolioItem: no se pudieron borrar las fotos:", error.message);
  }
}

function rowToPortfolio(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    location: row.location,
    description: row.description || "",
    beforeUrl: row.before_url || null,
    afterUrl: row.after_url || null,
    featured: row.featured,
    isExample: row.is_example,
    hasPhotos: Boolean(row.before_url || row.after_url),
  };
}

// ---- Reseñas ----
// Las reseñas que un admin agrega desde el panel quedan aprobadas al
// instante (isApproved: true). Las que un visitante manda desde el sitio
// público (POST /api/reviews/submit) entran como pendientes (isApproved:
// false) y solo se muestran en el sitio una vez que Michael las aprueba
// desde /admin/testimonios — así se evita spam/abuso sin perder la
// posibilidad de que clientes reales dejen su propia reseña.
export async function listReviews({ onlyApproved = true } = {}) {
  return withFallback("listReviews", async () => {
    const supabase = getSupabase();
    let query = supabase.from("reviews").select("*").order("created_at", { ascending: false });
    if (onlyApproved) query = query.eq("is_approved", true);
    const { data, error } = await query;
    must(error, "listReviews");
    return data.map(rowToReview);
  }, []);
}

export async function addReview(review, { isApproved = true } = {}) {
  const supabase = getSupabase();
  const newReview = {
    id: newId("r"),
    author: review.author,
    rating: review.rating,
    text: review.text,
    neighborhood: review.neighborhood,
    is_example: false,
    is_approved: isApproved,
  };
  const { data, error } = await supabase.from("reviews").insert(newReview).select().single();
  must(error, "addReview");
  return rowToReview(data);
}

export async function updateReview(id, partial) {
  const supabase = getSupabase();
  const patch = {};
  if (partial.isApproved !== undefined) patch.is_approved = partial.isApproved;
  const { data, error } = await supabase.from("reviews").update(patch).eq("id", id).select().single();
  if (error) return null;
  return rowToReview(data);
}

export async function deleteReview(id) {
  const supabase = getSupabase();
  await supabase.from("reviews").delete().eq("id", id);
}

function rowToReview(row) {
  return {
    id: row.id,
    author: row.author,
    rating: row.rating,
    text: row.text,
    neighborhood: row.neighborhood,
    isExample: row.is_example,
    isApproved: row.is_approved !== false,
    createdAt: row.created_at,
  };
}

// ---- Leads ----
export async function listLeads() {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("leads").select("*").order("created_at", { ascending: false });
  must(error, "listLeads");
  return data.map(rowToLead);
}

export async function getLead(id) {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("leads").select("*").eq("id", id).single();
  if (error) return null;
  return rowToLead(data);
}

// Anti-abuso. Ambas consultas fallan "hacia adelante" (devuelven false): si la
// base de datos no responde, createLead también fallará y el visitante verá el
// mensaje de error; nunca se descarta un lead legítimo por un fallo aquí.

// ¿Ya llegó EXACTAMENTE esta misma solicitud (mismo teléfono y mismo mensaje)
// en los últimos 10 minutos? Es un doble clic o un reenvío automático.
export async function isDuplicateLead({ telefono, mensaje }) {
  try {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { count, error } = await getSupabase()
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("telefono", telefono)
      .eq("mensaje", mensaje)
      .gte("created_at", since);
    return !error && (count || 0) > 0;
  } catch {
    return false;
  }
}

// ¿Ya se envió una confirmación a este correo en la última hora? Evita que
// alguien use el formulario para llenarle el buzón a un tercero con correos
// que salen de nuestro dominio.
export async function hasRecentLeadFromEmail(email) {
  try {
    const since = new Date(Date.now() - 60 * 60_000).toISOString();
    const { count, error } = await getSupabase()
      .from("leads")
      .select("id", { count: "exact", head: true })
      // ilike trata % y _ como comodines: se escapan para comparar exacto.
      .ilike("email", email.replace(/[\\%_]/g, "\\$&"))
      .gte("created_at", since);
    return !error && (count || 0) > 0;
  } catch {
    return false;
  }
}

export async function createLead(data) {
  const supabase = getSupabase();
  const lead = {
    id: newId("L-"),
    nombre: data.nombre || "",
    telefono: data.telefono || "",
    email: data.email || "",
    canal_origen: data.canalOrigen || "formulario",
    tipo_trabajo: data.tipoTrabajo || "",
    mensaje: data.mensaje || "",
    estimado_min: data.estimadoMin ?? null,
    estimado_max: data.estimadoMax ?? null,
    urgente: !!data.urgente,
    has_urgent_word: !!data.hasUrgentWord,
    estado: "nuevo",
    notas_internas: "",
    notified: null,
  };
  const { data: row, error } = await supabase.from("leads").insert(lead).select().single();
  must(error, "createLead");
  return rowToLead(row);
}

export async function updateLead(id, partial) {
  const supabase = getSupabase();
  const patch = {};
  if (partial.estado !== undefined) patch.estado = partial.estado;
  if (partial.notasInternas !== undefined) patch.notas_internas = partial.notasInternas;
  if (partial.notified !== undefined) patch.notified = partial.notified;
  const { data, error } = await supabase.from("leads").update(patch).eq("id", id).select().single();
  if (error) return null;
  return rowToLead(data);
}

function rowToLead(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    telefono: row.telefono,
    email: row.email,
    canalOrigen: row.canal_origen,
    tipoTrabajo: row.tipo_trabajo,
    mensaje: row.mensaje,
    estimadoMin: row.estimado_min,
    estimadoMax: row.estimado_max,
    urgente: row.urgente,
    hasUrgentWord: row.has_urgent_word,
    estado: row.estado,
    notasInternas: row.notas_internas || "",
    notified: row.notified,
    createdAt: row.created_at,
  };
}
