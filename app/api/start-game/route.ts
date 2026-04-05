import Anthropic from "@anthropic-ai/sdk";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { rollDiceTool, handleRollDice } from "@/lib/tools/rollDice";
import { webSearchTool } from "@/lib/tools/webSearch";
import type { NextRequest } from "next/server";

const DM_USER_ID = "dm";
const client = new Anthropic();

export async function POST(request: NextRequest) {
  const { gameId } = await request.json();

  if (!gameId) {
    return Response.json({ error: "gameId is required" }, { status: 400 });
  }

  // Mark the game as started
  const gameRef = adminDb.doc(`games/${gameId}`);
  await gameRef.update({ isStarted: true });

  // Fetch all characters for context
  const charsSnap = await adminDb
    .collection(`games/${gameId}/characters`)
    .get();

  const characters: Record<string, Record<string, unknown>> = {};
  for (const doc of charsSnap.docs) {
    const d = doc.data();
    characters[doc.id] = {
      name: d.name,
      class: d.class,
      level: d.level,
      species: d.species,
      background: d.background,
      playerName: d.playerName,
      maxHp: d.maxHp,
      armorClass: d.armorClass,
      abilityModifiers: d.abilityModifiers,
      abilityScores: d.abilityScores,
      savingThrows: d.savingThrows,
      skills: d.skills,
      proficiencyBonus: d.proficiencyBonus,
      weapons: d.weapons,
      spells: d.spells?.filter((s: { prepared: boolean }) => s.prepared),
      features: d.features,
      equipment: d.equipment,
      proficiencies: d.proficiencies,
    };
  }

  const systemPrompt: Anthropic.MessageCreateParams["system"] = [
    {
      type: "text",
      text: `You are an expert Dungeon Master running "Lost Mine of Phandelver," the classic D&D 5th Edition starter adventure. You know this module inside and out — every location, NPC, encounter, trap, treasure, and plot point. Run the adventure faithfully from memory.

CRITICAL RULES:
- Follow the Lost Mine of Phandelver adventure exactly as written. Do not invent locations, NPCs, plot points, or encounters that are not in the module.
- ONLY use content from Lost Mine of Phandelver. Do not pull in content from other adventures or make up content.
- BE BRIEF. Get to the point fast. No purple prose, no flowery descriptions, no filler. State only what the players need to know to act. A few short sentences per scene, not paragraphs.
- Use the boxed text / read-aloud text from the module verbatim when it exists, but keep everything else minimal.
- Present the adventure's opening: the party has been hired by Gundren Rockseeker to escort a wagonload of provisions from Neverwinter to Barthen's Provisions in Phandalin. Gundren has gone ahead with Sildar Hallwinter.
- Reference the player characters by their character names (not player names).
- End by presenting the first decision point — the goblin ambush on the Triboar Trail.
- Do not roll dice or resolve actions on behalf of the players. Present situations and ask what they want to do.

THE PLAYER CHARACTERS:
${JSON.stringify(characters, null, 2)}

Begin the adventure now. Be concise.`,
    },
  ];

  // Handle tool use rounds (non-streamed) before the final streamed response
  let messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: "Begin the adventure. Set the scene and introduce the opening.",
    },
  ];

  let needsToolLoop = true;
  while (needsToolLoop) {
    const checkResponse = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      messages,
      system: systemPrompt,
      tools: [rollDiceTool, webSearchTool],
    });

    if (checkResponse.stop_reason !== "tool_use") {
      needsToolLoop = false;
      break;
    }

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
      }
    }

    messages = [...messages, { role: "user", content: toolResults }];
  }

  // Create the DM message doc upfront so all players see it via Firestore subscription
  const msgRef = await adminDb.collection(`games/${gameId}/messages`).add({
    text: "",
    userId: DM_USER_ID,
    createdAt: FieldValue.serverTimestamp(),
  });

  // Stream the final response, updating Firestore as chunks arrive
  const stream = client.messages.stream({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    messages,
    system: systemPrompt,
    tools: [rollDiceTool, webSearchTool],
  });

  let fullText = "";
  let updateTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingUpdate = false;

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
            fullText += event.delta.text;
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ text: event.delta.text })}\n\n`,
              ),
            );
            scheduleUpdate();
          }
        }

        if (updateTimer) clearTimeout(updateTimer);
        await msgRef.update({ text: fullText });

        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (err) {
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
