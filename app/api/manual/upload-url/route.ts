import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { NextRequest } from "next/server";
import { s3, AVATAR_BUCKET, manualKey } from "@/lib/s3";

const EXPIRES_IN = 300;

export async function POST(request: NextRequest) {
  const { gameId } = await request.json();

  if (!gameId) {
    return Response.json({ error: "gameId is required" }, { status: 400 });
  }

  const key = manualKey(gameId);

  const command = new PutObjectCommand({
    Bucket: AVATAR_BUCKET,
    Key: key,
    ContentType: "application/pdf",
  });

  const url = await getSignedUrl(s3, command, {
    expiresIn: EXPIRES_IN,
    unhoistableHeaders: new Set(["x-amz-checksum-crc32", "x-amz-sdk-checksum-algorithm"]),
  });

  return Response.json({ url, key });
}
