import { adminDb } from "@/lib/firebaseAdmin";
import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  const { gameId } = await request.json();

  if (!gameId) {
    return Response.json({ error: "gameId is required" }, { status: 400 });
  }

  await adminDb.doc(`games/${gameId}`).update({ isStarted: true });

  return Response.json({ ok: true });
}
