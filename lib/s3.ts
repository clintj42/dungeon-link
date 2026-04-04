import { S3Client } from "@aws-sdk/client-s3";

export const s3 = new S3Client({
  region: process.env.AWS_REGION ?? "us-west-2",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

export const AVATAR_BUCKET = process.env.AWS_S3_BUCKET ?? "dungeon-link";

/** Canonical S3 key for a player's avatar in a given game. */
export function avatarKey(gameId: string, userId: string) {
  return `avatars/${gameId}/${userId}.jpg`;
}

/** Canonical S3 key for a game's manual PDF. */
export function manualKey(gameId: string) {
  return `manuals/${gameId}/manual.pdf`;
}
