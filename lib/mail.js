// ---------------------------------------------------------------------------
// Envío de correo por la API REST de Resend, sin su SDK.
//
// Antes se usaba el paquete "resend"; arrastraba dependencias con avisos de
// seguridad (glob/minimatch) que no tienen arreglo sin un cambio mayor de
// versión. Con una sola llamada fetch no hay paquete que vigilar ni actualizar
// y el comportamiento es idéntico: texto plano, mismo remitente.
// ---------------------------------------------------------------------------
const RESEND_ENDPOINT = "https://api.resend.com/emails";

export async function sendEmail({ from, to, subject, text, replyTo }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("Resend: falta RESEND_API_KEY");

  const res = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      // Resend rechaza peticiones sin User-Agent.
      "User-Agent": "maykar-site/1.0",
    },
    body: JSON.stringify({ from, to, subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    cache: "no-store",
    // La solicitud del cliente espera a esta llamada: nunca más de 10 s.
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      detail = body.message || body.name || "";
    } catch {
      /* respuesta sin JSON */
    }
    throw new Error(`Resend (${res.status}): ${detail}`);
  }
}
