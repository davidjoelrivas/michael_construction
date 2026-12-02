import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSession } from "@/lib/auth";
import { bumpSessionEpoch } from "@/lib/db";

// Cerrar sesión REVOCA de verdad: además de borrar la cookie de este
// navegador, sube la "época" de sesiones, con lo que cualquier otra copia de la
// cookie (robada, o de otro dispositivo) deja de funcionar. Como el panel tiene
// un solo usuario, cerrar sesión aquí cierra también las sesiones abiertas en
// otros dispositivos — es lo más seguro y es lo esperado al pulsar "Salir".
//
// Solo se revoca si quien llama tiene una sesión válida; si no, cualquiera
// podría desconectar a Michael con una petición desde otra página.
export async function POST() {
  if (await getSession()) {
    try {
      await bumpSessionEpoch();
    } catch (err) {
      // Si la base de datos falla igual se borra la cookie local.
      console.error("[logout] no se pudo revocar las sesiones:", err.message);
    }
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    path: "/",
  });
  return res;
}
