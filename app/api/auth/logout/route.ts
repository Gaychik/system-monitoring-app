import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/server/session";

export const runtime = "nodejs";

export async function POST() {
  const response = NextResponse.json({ success: true, data: { logged_out: true } });
  clearSessionCookie(response);
  return response;
}
