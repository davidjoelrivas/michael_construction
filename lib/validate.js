// ---------------------------------------------------------------------------
// Server-side validation for public form endpoints. Deliberately small and
// dependency-free (a full Zod schema is easy to swap in later without
// touching callers) — but every public POST route runs data through this
// before it's trusted, since the client-side form validation can always be
// bypassed.
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+()\-.\s]{7,20}$/;

export function validateLead(body) {
  const errors = [];
  // El nombre va al asunto del correo: se quitan saltos de línea/tabs para
  // que no se pueda inyectar nada en esa línea.
  const nombre = String(body.nombre || "").replace(/[\r\n\t]+/g, " ").trim();
  const telefono = String(body.telefono || "").trim();
  const email = String(body.email || "").trim();
  const mensaje = String(body.mensaje || "").trim();

  if (!nombre || nombre.length < 2) errors.push("Name is required.");
  if (nombre.length > 120) errors.push("Name is too long.");
  if (!telefono || !PHONE_RE.test(telefono)) errors.push("A valid phone number is required.");
  if (email && (email.length > 254 || !EMAIL_RE.test(email))) errors.push("Email address looks invalid.");
  if (mensaje.length > 2000) errors.push("Message is too long.");

  // Honeypot: campo oculto que un humano nunca llena; si viene con
  // contenido, es casi seguro un bot.
  if (body.website) errors.push("Spam detected.");

  return { valid: errors.length === 0, errors, clean: { nombre, telefono, email, mensaje } };
}
