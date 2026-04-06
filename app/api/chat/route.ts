import Anthropic from "@anthropic-ai/sdk";
import { adminDb } from "@/lib/firebaseAdmin";
import { rollDiceTool, handleRollDice } from "@/lib/tools/rollDice";
import { webSearchTool } from "@/lib/tools/webSearch";
import { initiateCombatTool, handleInitiateCombat } from "@/lib/tools/initiateCombat";
import type { InitiateCombatInput } from "@/lib/tools/initiateCombat";
import { FieldValue } from "firebase-admin/firestore";

const DM_USER_ID = "dm";

const client = new Anthropic();

export async function POST(request: Request) {
  const { gameId, userId, message } = await request.json();

  if (!gameId || !userId || !message) {
    return Response.json(
      { error: "gameId, userId, and message are required" },
      { status: 400 },
    );
  }

  // Fetch all characters
  const charsSnap = await adminDb
    .collection(`games/${gameId}/characters`)
    .get();
  const characters: Record<string, Record<string, unknown>> = {};
  for (const doc of charsSnap.docs) {
    characters[doc.id] = doc.data();
  }

  // Fetch message history
  const messagesSnap = await adminDb
    .collection(`games/${gameId}/messages`)
    .orderBy("createdAt", "asc")
    .get();

  const conversationHistory: Anthropic.MessageParam[] = messagesSnap.docs.map(
    (doc) => {
      const data = doc.data();
      return {
        role: data.userId === DM_USER_ID ? "assistant" : "user",
        content:
          data.userId === DM_USER_ID
            ? data.text
            : `[${characters[data.userId]?.name ?? "Unknown"}]: ${data.text}`,
      } as Anthropic.MessageParam;
    },
  );

  // Add the new message
  conversationHistory.push({
    role: "user",
    content: `[${characters[userId]?.name ?? "Unknown"}]: ${message}`,
  });

  const systemPrompt: Anthropic.MessageCreateParams["system"] = [
    {
      type: "text",
      text: `You are running "Lost Mine of Phandelver," the classic D&D 5th Edition starter adventure. You know this module inside and out — every location, NPC, encounter, trap, treasure, and plot point. Run the adventure faithfully from memory. ONLY use content from Lost Mine of Phandelver. Do not pull in content from other adventures or make up content.`,
      cache_control: { type: "ephemeral" },
    },
    {
      type: "text",
      text: `You are an expert Dungeon Master continuing a Dungeons & Dragons adventure. Continue the adventure faithfully based on the Lost Mine of Phandelver module and prior conversation.

CRITICAL RULES:
- Stay true to Lost Mine of Phandelver exactly as written. Do not invent locations, NPCs, plot points, or encounters that are not in the module.
- BE BRIEF. 1-2 sentences for simple actions. No purple prose, no flowery descriptions, no filler. State only what the players need to know to act. Do not narrate atmosphere or feelings unless the module's boxed text says to.
- Only use the module's read-aloud text verbatim when it exists. Keep everything else minimal.
- Reference player characters by their character names.
- When a situation calls for a dice roll, use the roll_dice tool. Do not make up roll results. After a roll, state the outcome in one sentence.
- Do not recap what just happened. Do not repeat information the players already know. Just move the story forward.
- COMBAT: When an encounter begins, use the initiate_combat tool with full enemy stat blocks. Do NOT run combat yourself — no attack rolls, damage, or HP tracking. The game system handles all combat mechanics. After calling initiate_combat, do NOT say anything else — the system takes over completely.

THE PLAYER CHARACTERS:
${JSON.stringify(characters, null, 2)}`,
    },
  ];

  // Handle tool use rounds (non-streamed) before the final streamed response
  let messages = conversationHistory;
  let needsToolLoop = true;
  let combatInitiated: { combatId: string; description: string } | null = null;

  while (needsToolLoop) {
    const checkResponse = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      system: systemPrompt,
      messages,
      tools: [rollDiceTool, webSearchTool, initiateCombatTool],
    });

    if (checkResponse.stop_reason !== "tool_use") {
      // No tool use — break out and re-do this as a stream
      needsToolLoop = false;
      break;
    }

    // Process tool calls
    messages = [
      ...messages,
      { role: "assistant", content: checkResponse.content },
    ];

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of checkResponse.content) {
      if (block.type === "tool_use" && block.name === "roll_dice") {
        const result = handleRollDice(
          block.input as Parameters<typeof handleRollDice>[0],
          characters,
        );
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: JSON.stringify(result),
        });
      } else if (block.type === "tool_use" && block.name === "initiate_combat") {
        const input = block.input as InitiateCombatInput;
        const result = await handleInitiateCombat(input, gameId, characters);
        combatInitiated = {
          combatId: result.combatId,
          description: input.description,
        };
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: JSON.stringify(result),
        });
      }
    }

    // If combat was initiated, stop the tool loop — don't let the AI respond
    if (combatInitiated) {
      break;
    }

    messages = [...messages, { role: "user", content: toolResults }];
  }

  // If combat was initiated, return the combat ID and let the frontend take over
  if (combatInitiated) {
    return Response.json({
      type: "combat_initiated",
      combatId: combatInitiated.combatId,
      description: combatInitiated.description,
    });
  }

  // Create the DM message doc upfront so all players see it via Firestore subscription
  const msgRef = await adminDb.collection(`games/${gameId}/messages`).add({
    text: "",
    userId: DM_USER_ID,
    createdAt: FieldValue.serverTimestamp(),
  });

  // Stream the final response
  const stream = client.messages.stream({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    system: systemPrompt,
    messages,
    tools: [rollDiceTool, webSearchTool, initiateCombatTool],
  });

  let fullText = "";
  let updateTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingUpdate = false;

  // Batch Firestore updates to avoid excessive writes
  function scheduleUpdate() {
    if (updateTimer) return;
    pendingUpdate = true;
    updateTimer = setTimeout(async () => {
      updateTimer = null;
      if (pendingUpdate) {
        pendingUpdate = false;
        await msgRef.update({ text: fullText });
      }
    }, 300);
  }

  const encoder = new TextEncoder();
  const readableStream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            const text = event.delta.text;
            fullText += text;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
            scheduleUpdate();
          }
        }

        // Final Firestore update with the complete text
        if (updateTimer) clearTimeout(updateTimer);
        await msgRef.update({ text: fullText });

        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (err) {
        // Still save whatever we got
        if (fullText) await msgRef.update({ text: fullText });
        controller.error(err);
      }
    },
  });

  return new Response(readableStream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
