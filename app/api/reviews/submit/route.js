import { NextResponse } from "next/server";
import { addReview, countPendingReviews } from "@/lib/db";
import { rateLimit, limitKey } from "@/lib/rateLimit";

// Endpoint PÚBLICO (sin sesión) para que un visitante deje su propia
// reseña desde /reviews. A propósito NO usa el mismo POST /api/reviews que
// usa el panel admin — ese requiere sesión de admin. Todo lo que entra por
// aquí queda como "pendiente" (isApproved: false) y solo aparece en el
// sitio después de que Michael lo aprueba desde /admin/testimonios.
export async function POST(request) {
  const limit = await rateLimit(limitKey("review-submit", request), { limit: 5, windowMs: 60_000 });
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests. Please try again shortly." }, { status: 429 });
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

  // Honeypot — igual que en el formulario de leads.
  if (body.website) {
    return NextResponse.json({ ok: true }); // fingimos éxito, no delatamos el honeypot
  }

  const author = String(body.author || "").trim();
  const neighborhood = String(body.neighborhood || "").trim();
  const text = String(body.text || "").trim();
  const rating = Number(body.rating);

  const errors = [];
  if (!author || author.length < 2) errors.push("Please enter your name.");
  if (author.length > 120) errors.push("Name is too long.");
  if (neighborhood.length > 120) errors.push("Neighborhood is too long.");
  if (!text || text.length < 10) errors.push("Please write a few words about your experience.");
  if (text.length > 1000) errors.push("Review is too long.");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.push("Please choose a star rating.");

  if (errors.length > 0) {
    return NextResponse.json({ error: errors.join(" ") }, { status: 400 });
  }

  // Si hay muchas reseñas sin revisar, es spam acumulándose: no se aceptan más
  // hasta que Michael apruebe o borre las pendientes.
  try {
    if ((await countPendingReviews()) >= 40) {
      return NextResponse.json({ error: "We can't take new reviews right now. Please try again later." }, { status: 429 });
    }
  } catch {
    /* si la consulta falla, addReview fallará también y se ve el error normal */
  }

  const review = await addReview({ author, neighborhood, text, rating }, { isApproved: false });
  return NextResponse.json({ review }, { status: 201 });
}
