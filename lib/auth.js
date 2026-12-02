// ---------------------------------------------------------------------------
// Admin panel authentication — single user (Michael), reinforced for
// production. In development, missing env vars fall back to safe demo
// values so `npm run dev` keeps working out of the box. In production
// (NODE_ENV=production) missing ADMIN_PASSWORD / SESSION_SECRET now throw
// at request time instead of silently running with demo credentials —
// that silent fallback was the single most dangerous gap in the v2 build.
// ---------------------------------------------------------------------------
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionEpoch } from "./db";

const IS_PROD = process.env.NODE_ENV === "production";
// En producción la cookie lleva el prefijo "__Host-": el navegador solo la
// acepta si es Secure, de path "/" y SIN atributo Domain, así ningún
// subdominio (p. ej. uno que se agregue después al dominio propio) puede
// sobrescribirla ni plantar una sesión. En desarrollo (http) no se puede usar.
const COOKIE_NAME = IS_PROD ? "__Host-mc_admin" : "mc_admin_session";

// Secreto de desarrollo, único por checkout del proyecto, guardado en un
// archivo local (.dev-secret, en .gitignore — nunca se sube al repo; solo
// se usa en desarrollo, en producción manda SESSION_SECRET).
//
// Antes esto era un string fijo ("demo-secret-change-me") igual en TODAS
// las versiones del proyecto — una cookie de sesión de una versión anterior
// probada en el mismo navegador seguía siendo válida sin pedir contraseña.
// Y una variable en memoria por proceso tampoco alcanza: en `next dev`,
// cada ruta se compila por separado la primera vez que se visita, y eso
// puede darle a lib/auth.js una instancia de módulo distinta por ruta — el
// login generaba un secreto y la página /admin generaba otro, así que la
// cookie nunca coincidía. Un archivo en disco es estable entre rutas y
// entre reinicios del servidor, pero sigue siendo único por proyecto (no
// hay riesgo de que una cookie de otra versión del código sea válida aquí).
let cachedDevSecret = null;
function getDevSecret() {
  if (cachedDevSecret) return cachedDevSecret;
  const filePath = path.join(process.cwd(), ".dev-secret");
  try {
    const existing = fs.readFileSync(filePath, "utf-8").trim();
    if (existing) {
      cachedDevSecret = existing;
      return cachedDevSecret;
    }
  } catch {
    // el archivo no existe todavía — se crea abajo.
  }
  const fresh = crypto.randomBytes(32).toString("hex");
  try {
    fs.writeFileSync(filePath, fresh);
  } catch {
    // filesystem de solo lectura u otro problema — seguimos con el valor
    // en memoria; sigue siendo mejor que un string fijo compartido.
  }
  cachedDevSecret = fresh;
  return cachedDevSecret;
}

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (secret) return secret;
  if (IS_PROD) {
    throw new Error(
      "SESSION_SECRET no está configurado. No se puede iniciar el panel admin en producción sin él."
    );
  }
  return getDevSecret();
}

function getAdminPassword() {
  const pw = process.env.ADMIN_PASSWORD;
  if (pw) return pw;
  if (IS_PROD) {
    throw new Error(
      "ADMIN_PASSWORD no está configurado. No se puede iniciar el panel admin en producción sin él."
    );
  }
  return "demo1234";
}

// La contraseña forma parte de la clave de firma: cambiar ADMIN_PASSWORD en
// Vercel invalida de inmediato todas las sesiones abiertas.
function sign(value) {
  return crypto.createHmac("sha256", `${getSecret()}::${getAdminPassword()}`).update(value).digest("hex");
}

// Comparación a tiempo constante — evita timing attacks sobre la contraseña.
function timingSafeStringEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) {
    // Igual comparamos contra sí mismo para no filtrar la longitud por timing.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function checkPassword(password) {
  if (!password) return false;
  return timingSafeStringEqual(password, getAdminPassword());
}

// Cada token lleva la "época" de sesiones vigente al emitirse. Al cerrar sesión
// (bumpSessionEpoch en lib/db.js) la época sube y todos los tokens anteriores
// dejan de valer, aunque alguien tenga una copia de la cookie.
export async function createSessionToken() {
  const epoch = await getSessionEpoch();
  const payload = `admin:${Date.now()}:${epoch}`;
  return `${payload}.${sign(payload)}`;
}

// Misma duración que el maxAge de la cookie (ver /api/admin/login). Se
// verifica también aquí porque el maxAge solo lo respeta el navegador — un
// token copiado seguiría siendo válido para siempre sin este chequeo.
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

// Firma y antigüedad. Devuelve la época del token, o null si no es válido.
function readValidToken(token) {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  if (!timingSafeStringEqual(sign(payload), signature)) return null;
  const [, issuedAtRaw, epochRaw] = payload.split(":");
  const issuedAt = Number(issuedAtRaw);
  const epoch = Number(epochRaw);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(epoch)) return null;
  if (Date.now() - issuedAt >= SESSION_MAX_AGE_SECONDS * 1000) return null;
  return epoch;
}

export async function getSession() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  const epoch = readValidToken(token);
  if (epoch === null) return false;
  return epoch === (await getSessionEpoch());
}

// Usar en el TOPE de cualquier página de /admin/* (menos /admin/login) para
// redirigir automáticamente si no hay sesión válida.
export async function requireSession() {
  if (!(await getSession())) {
    redirect("/admin/login");
  }
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;
