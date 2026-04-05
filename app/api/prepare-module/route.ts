import { adminDb } from "@/lib/firebaseAdmin";
import { s3, AVATAR_BUCKET } from "@/lib/s3";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import Anthropic from "@anthropic-ai/sdk";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import type { NextRequest } from "next/server";
import { join } from "path";

pdfjsLib.GlobalWorkerOptions.workerSrc = join(
  process.cwd(),
  "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
);

const client = new Anthropic();

const PAGES_PER_CHUNK = 4;
const PARALLEL_REQUESTS = 4;

const summaryTool: Anthropic.Tool = {
  name: "save_chunk_summary",
  description: "Save a combined summary for a chunk of pages.",
  input_schema: {
    type: "object" as const,
    properties: {
      summary: {
        type: "string",
        description:
          "2-3 sentences, max 60 words total. Summarize the key content across these pages — name locations, NPCs, encounters, and items.",
      },
    },
    required: ["summary"],
  },
};

async function createWithRetry(
  params: Parameters<typeof client.messages.create>[0],
) {
  const MAX_RETRIES = 5;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      return (await client.messages.create(params)) as Anthropic.Message;
    } catch (err: unknown) {
      const apiErr = err as { status?: number; headers?: Headers };
      if (apiErr.status === 429 && attempt < MAX_RETRIES - 1) {
        const retryAfter =
          Number(apiErr.headers?.get?.("retry-after")) || 60;
        console.log(
          `Rate limited. Waiting ${retryAfter}s before retry ${attempt + 1}/${MAX_RETRIES}...`,
        );
        await new Promise((r) => setTimeout(r, retryAfter * 1000));
        continue;
      }
      throw err;
    }
  }
  throw new Error("Max retries exceeded");
}

export async function POST(request: NextRequest) {
  const { gameId } = await request.json();

  if (!gameId) {
    return Response.json({ error: "gameId is required" }, { status: 400 });
  }

  const gameRef = adminDb.doc(`games/${gameId}`);
  const gameSnap = await gameRef.get();
  const gameData = gameSnap.data();

  if (!gameData?.manualKey) {
    return Response.json(
      { error: "No manual uploaded for this game" },
      { status: 400 },
    );
  }

  // Download the PDF from S3
  const getCommand = new GetObjectCommand({
    Bucket: AVATAR_BUCKET,
    Key: gameData.manualKey,
  });
  const s3Response = await s3.send(getCommand);
  const pdfBytes = await s3Response.Body!.transformToByteArray();

  // Parse PDF into structured JSON
  const pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes }).promise;
  const totalPages = pdfDoc.numPages;

  const pages: Array<{
    pageNumber: number;
    text: string;
  }> = [];

  for (let i = 1; i <= totalPages; i++) {
    const page = await pdfDoc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? (item as { str: string }).str : ""))
      .join(" ");
    pages.push({ pageNumber: i, text });
  }

  // Build chunks from parsed pages and summarize
  const chunks: Array<{ startPage: number; endPage: number; text: string }> =
    [];
  for (let i = 0; i < pages.length; i += PAGES_PER_CHUNK) {
    const slice = pages.slice(i, i + PAGES_PER_CHUNK);
    chunks.push({
      startPage: slice[0].pageNumber,
      endPage: slice[slice.length - 1].pageNumber,
      text: slice.map((p) => p.text).join("\n\n"),
    });
  }

  const chunkSummaries: Array<{
    startPage: number;
    endPage: number;
    summary: string;
  }> = [];

  for (let b = 0; b < chunks.length; b += PARALLEL_REQUESTS) {
    const batch = chunks.slice(b, b + PARALLEL_REQUESTS);
    const results = await Promise.all(
      batch.map(async (chunk) => {
        const res = await createWithRetry({
          model: "claude-haiku-4-5-20251001",
          max_tokens: 256,
          tool_choice: { type: "tool", name: "save_chunk_summary" },
          tools: [summaryTool],
          messages: [
            {
              role: "user",
              content: `Summarize pages ${chunk.startPage}-${chunk.endPage} of a D&D adventure module in 2-3 sentences (max 60 words). Name key locations, NPCs, encounters, and items. If nothing relevant, say "N/A".\n\n${chunk.text}`,
            },
          ],
        });

        const toolBlock = res.content.find(
          (block) =>
            block.type === "tool_use" && block.name === "save_chunk_summary",
        );
        const summary =
          toolBlock && toolBlock.type === "tool_use"
            ? (toolBlock.input as { summary: string }).summary
            : "";

        console.log(
          `Pages ${chunk.startPage}-${chunk.endPage}/${totalPages}: ${summary}`,
        );
        return {
          startPage: chunk.startPage,
          endPage: chunk.endPage,
          summary,
        };
      }),
    );
    chunkSummaries.push(...results);
  }

  const moduleJson = {
    gameId,
    totalPages,
    pages,
    pageSummaries: chunkSummaries,
  };

  // Save parsed JSON to S3 alongside the original PDF
  const jsonKey = `manuals/${gameId}/module.json`;
  await s3.send(
    new PutObjectCommand({
      Bucket: AVATAR_BUCKET,
      Key: jsonKey,
      Body: JSON.stringify(moduleJson, null, 2),
      ContentType: "application/json",
    }),
  );

  // Store the JSON key and summaries in Firestore
  await gameRef.update({
    manualJsonKey: jsonKey,
    pageSummaries: chunkSummaries,
    totalPages,
  });

  return Response.json(moduleJson);
}
