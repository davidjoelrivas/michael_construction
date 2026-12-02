import { NextResponse } from "next/server";
import { createLead, listLeads, updateLead, isDuplicateLead, hasRecentLeadFromEmail } from "@/lib/db";
import { notifyNewLead } from "@/lib/notify";
import { getSession } from "@/lib/auth";
import { validateLead } from "@/lib/validate";
import { rateLimit, limitKey } from "@/lib/rateLimit";

// Words that flag a lead as possibly urgent — combined with the explicit
// "esUrgente" checkbox from the form. A word match alone no longer triggers
// an automatic call; see lib/notify.js for the full urgency scoring.
const SERVICE_TYPES = ["interior", "exterior", "reparacion"];
const URGENT_WORDS =["today", "urgent", "emergency", "asap", "right away", "flooding", "burst pipe"];

export async function POST(request) {
  const limit = await rateLimit(limitKey("leads", request), { limit: 5, windowMs: 60_000 });
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests. Please try again in a minute." }, { status: 429 });
  }
  // Tope global: segunda barrera contra un ataque repartido entre muchas IPs
  // (no le importa de dónde vengan). 60 solicitudes en 10 minutos es mucho más
  // de lo que recibe un negocio local, pero protege el correo y los SMS.
  const globalLimit = await rateLimit("leads:all", { limit: 60, windowMs: 10 * 60_000 });
  if (!globalLimit.allowed) {
    return NextResponse.json({ error: "We're receiving a lot of requests. Please call or text us directly." }, { status: 429 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Filtro anti-bot: un envío que llega en menos de 1.5 s desde que se mostró
  // el formulario no es una persona. Se responde "ok" sin guardar ni avisar
  // (igual que el honeypot) para no darle pistas al bot. Si el campo no viene
  // (JS en caché de una versión anterior) se acepta normal.
  if (typeof body.elapsedMs === "number" && body.elapsedMs < 1500) {
    return NextResponse.json({ ok: true }, { status: 201 });
  }

  const { valid, errors, clean } = validateLead(body);
  if (!valid) {
    return NextResponse.json({ error: errors.join(" ") }, { status: 400 });
  }

  // Solo se aceptan valores conocidos del formulario. Antes se copiaba el body
  // completo, así que un visitante podía mandar su propio "estimadoMax" (que
  // dispara el SMS de lead de alto valor) o un canalOrigen/tipoTrabajo de
  // cualquier tamaño. Ya no hay estimador, así que no se guarda ningún estimado.
  const tipoTrabajo = SERVICE_TYPES.includes(body.tipoTrabajo) ? body.tipoTrabajo : "";
  const canalOrigen = String(body.canalOrigen || "formulario").replace(/[^\w-]/g, "").slice(0, 40) || "formulario";

  const texto = `${clean.mensaje} ${tipoTrabajo}`.toLowerCase();
  const hasUrgentWord = URGENT_WORDS.some((w) => texto.includes(w));
  const urgente = hasUrgentWord && body.confirmaUrgencia === true;

  // Doble clic / reenvío automático: misma solicitud exacta en 10 minutos. Se
  // responde "ok" sin guardar ni avisar otra vez.
  if (await isDuplicateLead(clean)) {
    return NextResponse.json({ ok: true }, { status: 201 });
  }
  // Si a este correo ya se le confirmó algo en la última hora, el lead se
  // guarda y se avisa al dueño, pero no se manda otra confirmación al cliente.
  const skipCustomerEmail = clean.email ? await hasRecentLeadFromEmail(clean.email) : false;

  let lead;
  try {
    lead = await createLead({ ...clean, tipoTrabajo, canalOrigen, urgente, hasUrgentWord });
  } catch (err) {
    // Sin esto el servidor respondía vacío y el formulario mostraba al
    // visitante un error técnico ("Unexpected end of JSON input").
    console.error("[leads] no se pudo guardar el lead:", err.message);
    return NextResponse.json(
      { error: "We couldn't send your request right now. Please call or text us directly." },
      { status: 500 }
    );
  }

  // Un fallo al notificar o al registrar el resultado NO debe hacer fallar la
  // solicitud: el lead ya está guardado y visible en /admin/leads.
  try {
    const notifyResult = await notifyNewLead(lead, { skipCustomerEmail });
    await updateLead(lead.id, { notified: notifyResult });
  } catch (err) {
    console.error("[leads] notificación falló:", err.message);
  }

  // Solo confirmación — el lead completo y el resultado de las
  // notificaciones son datos internos del panel admin.
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function GET() {
  if (!(await getSession())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  return NextResponse.json({ leads: await listLeads() });
}
