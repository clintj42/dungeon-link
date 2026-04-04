import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { NextRequest } from "next/server";
import { s3, AVATAR_BUCKET, avatarKey } from "@/lib/s3";

// Signed URL expires in 5 minutes — enough time to complete the upload.
const EXPIRES_IN = 300;

export async function POST(request: NextRequest) {
  const { gameId, userId } = await request.json();

  if (!gameId || !userId) {
    return Response.json(
      { error: "gameId and userId are required" },
      { status: 400 },
    );
  }

  const key = avatarKey(gameId, userId);

  const command = new PutObjectCommand({
    Bucket: AVATAR_BUCKET,
    Key: key,
    ContentType: "image/jpeg",
  });

  const url = await getSignedUrl(s3, command, { expiresIn: EXPIRES_IN });

  return Response.json({ url, key });
}
