import { NextResponse } from "next/server";
import { getConfig, updateConfig } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  const config = await getConfig();
  // notifyEmail es donde llegan los avisos de leads: es interno. Si algún día
  // Michael lo cambia a un correo privado, este endpoint público no debe
  // revelarlo (el correo de contacto público sigue en "email").
  // eslint-disable-next-line no-unused-vars
  const { notifyEmail, ...publicConfig } = config;
  return NextResponse.json({ config: publicConfig });
}

export async function PATCH(request) {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await request.json();
  const config = await updateConfig(body);
  return NextResponse.json({ config });
}
