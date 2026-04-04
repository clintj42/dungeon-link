import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { NextRequest } from "next/server";
import { s3, AVATAR_BUCKET, manualKey } from "@/lib/s3";

const EXPIRES_IN = 3600;

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const gameId = searchParams.get("gameId");

  if (!gameId) {
    return Response.json({ error: "gameId is required" }, { status: 400 });
  }

  const command = new GetObjectCommand({
    Bucket: AVATAR_BUCKET,
    Key: manualKey(gameId),
  });

  const url = await getSignedUrl(s3, command, { expiresIn: EXPIRES_IN });

  return Response.json({ url });
}
