import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { NextRequest } from "next/server";
import { s3, AVATAR_BUCKET, avatarKey } from "@/lib/s3";

// Signed URL expires in 1 hour — long enough for an in-session use.
const EXPIRES_IN = 3600;

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const gameId = searchParams.get("gameId");
  const userId = searchParams.get("userId");

  if (!gameId || !userId) {
    return Response.json(
      { error: "gameId and userId are required" },
      { status: 400 },
    );
  }

  const key = avatarKey(gameId, userId);

  const command = new GetObjectCommand({
    Bucket: AVATAR_BUCKET,
    Key: key,
  });

  const url = await getSignedUrl(s3, command, { expiresIn: EXPIRES_IN });

  return Response.json({ url });
}
