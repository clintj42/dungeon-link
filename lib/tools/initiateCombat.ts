import type Anthropic from "@anthropic-ai/sdk";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

export const initiateCombatTool: Anthropic.Tool = {
  name: "initiate_combat",
  description:
    "Start a combat encounter. Provide all enemies with their full stat blocks. " +
    "The game system will handle initiative rolls, turn order, and combat resolution. " +
    "Call this when combat begins — do NOT narrate attack rolls, damage, or HP changes yourself.",
  input_schema: {
    type: "object" as const,
    properties: {
      description: {
        type: "string",
        description:
          "Brief narrative description of how combat begins (e.g. 'Four goblins leap from behind the rocks!')",
      },
      enemies: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: {
              type: "string",
              description: "Enemy name (e.g. 'Goblin')",
            },
            count: {
              type: "number",
              description: "How many of this enemy type",
            },
            armor_class: { type: "number" },
            hit_points: {
              type: "number",
              description: "HP per individual creature",
            },
            speed: {
              type: "string",
              description: "e.g. '30 ft.'",
            },
            ability_scores: {
              type: "object",
              properties: {
                strength: { type: "number" },
                dexterity: { type: "number" },
                constitution: { type: "number" },
                intelligence: { type: "number" },
                wisdom: { type: "number" },
                charisma: { type: "number" },
              },
              required: [
                "strength",
                "dexterity",
                "constitution",
                "intelligence",
                "wisdom",
                "charisma",
              ],
            },
            attacks: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: {
                    type: "string",
                    description: "Attack name (e.g. 'Scimitar')",
                  },
                  hit_bonus: {
                    type: "number",
                    description: "Modifier to the attack roll",
                  },
                  damage: {
                    type: "string",
                    description: "Damage expression (e.g. '1d6+2')",
                  },
                  damage_type: {
                    type: "string",
                    description: "e.g. 'slashing', 'piercing', 'fire'",
                  },
                },
                required: ["name", "hit_bonus", "damage", "damage_type"],
              },
            },
            special_abilities: {
              type: "array",
              items: { type: "string" },
              description:
                "Notable abilities (e.g. 'Nimble Escape: disengage or hide as a bonus action')",
            },
          },
          required: [
            "name",
            "count",
            "armor_class",
            "hit_points",
            "speed",
            "ability_scores",
            "attacks",
          ],
        },
      },
      surprised: {
        type: "array",
        items: { type: "string" },
        description:
          "Names of creatures that are surprised. They cannot move or take actions " +
          "on their first turn and cannot take reactions until that turn ends. " +
          "Use character names for players and enemy names for monsters.",
      },
      grid: {
        type: "object",
        description:
          "The battle grid. Each cell is a 5ft square. Place creatures logically " +
          "based on the narrative (e.g. ambushers behind cover, players on a road). " +
          "Use positions that make tactical sense for the encounter.",
        properties: {
          width: {
            type: "number",
            description: "Grid width in cells (typically 10-20)",
          },
          height: {
            type: "number",
            description: "Grid height in cells (typically 10-20)",
          },
          positions: {
            type: "array",
            description:
              "Starting positions for all creatures. Use character names for players " +
              "and enemy names for monsters (e.g. 'Goblin 1', 'Goblin 2' when count > 1).",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "Creature name" },
                x: { type: "number", description: "Column (0-indexed)" },
                y: { type: "number", description: "Row (0-indexed)" },
              },
              required: ["name", "x", "y"],
            },
          },
        },
        required: ["width", "height", "positions"],
      },
    },
    required: ["description", "enemies", "grid"],
  },
};

export interface CombatEnemy {
  name: string;
  count: number;
  armor_class: number;
  hit_points: number;
  speed: string;
  ability_scores: {
    strength: number;
    dexterity: number;
    constitution: number;
    intelligence: number;
    wisdom: number;
    charisma: number;
  };
  attacks: Array<{
    name: string;
    hit_bonus: number;
    damage: string;
    damage_type: string;
  }>;
  special_abilities?: string[];
}

export interface GridPosition {
  name: string;
  x: number;
  y: number;
}

export interface CombatGrid {
  width: number;
  height: number;
  positions: GridPosition[];
}

export interface InitiateCombatInput {
  description: string;
  enemies: CombatEnemy[];
  surprised?: string[];
  grid: CombatGrid;
}

interface CharacterData {
  name?: string;
  initiative?: number;
  abilityModifiers?: Record<string, number>;
}

interface CombatantEntry {
  id: string;
  name: string;
  type: "player" | "enemy";
  initiative: number;
  dexMod: number;
  surprised: boolean;
}

interface EnemyInstance {
  id: string;
  name: string;
  maxHp: number;
  currentHp: number;
  armorClass: number;
  speed: string;
  abilityScores: CombatEnemy["ability_scores"];
  attacks: CombatEnemy["attacks"];
  specialAbilities: string[];
  conditions: string[];
}

function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

export async function handleInitiateCombat(
  input: InitiateCombatInput,
  gameId: string,
  characters: Record<string, CharacterData>,
) {
  const surprised = new Set(
    (input.surprised ?? []).map((n) => n.toLowerCase()),
  );

  const combatants: CombatantEntry[] = [];
  const enemyInstances: EnemyInstance[] = [];

  // Roll initiative for each player
  for (const [userId, char] of Object.entries(characters)) {
    const dexMod = char.abilityModifiers?.dexterity ?? 0;
    const roll = rollD20();
    combatants.push({
      id: userId,
      name: char.name ?? "Unknown",
      type: "player",
      initiative: roll + dexMod,
      dexMod,
      surprised: surprised.has((char.name ?? "").toLowerCase()),
    });
  }

  // Roll initiative for each enemy instance
  for (const enemy of input.enemies) {
    const dexMod = abilityMod(enemy.ability_scores.dexterity);
    for (let i = 0; i < enemy.count; i++) {
      const instanceName =
        enemy.count > 1 ? `${enemy.name} ${i + 1}` : enemy.name;
      const id = `enemy_${enemy.name.toLowerCase().replace(/\s+/g, "_")}_${i}`;
      const roll = rollD20();

      combatants.push({
        id,
        name: instanceName,
        type: "enemy",
        initiative: roll + dexMod,
        dexMod,
        surprised:
          surprised.has(enemy.name.toLowerCase()) ||
          surprised.has(instanceName.toLowerCase()),
      });

      enemyInstances.push({
        id,
        name: instanceName,
        maxHp: enemy.hit_points,
        currentHp: enemy.hit_points,
        armorClass: enemy.armor_class,
        speed: enemy.speed,
        abilityScores: enemy.ability_scores,
        attacks: enemy.attacks,
        specialAbilities: enemy.special_abilities ?? [],
        conditions: [],
      });
    }
  }

  // Sort by initiative (descending), break ties with dex mod
  combatants.sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    return b.dexMod - a.dexMod;
  });

  const combatDoc = {
    status: "active",
    round: 1,
    currentTurnIndex: 0,
    description: input.description,
    initiative: combatants,
    enemies: enemyInstances,
    grid: input.grid,
    log: [],
    createdAt: FieldValue.serverTimestamp(),
  };

  const combatRef = await adminDb
    .collection(`games/${gameId}/combat`)
    .add(combatDoc);

  // Also set a flag on the game doc so the client knows combat is active
  await adminDb.doc(`games/${gameId}`).update({
    activeCombatId: combatRef.id,
  });

  // Build a summary to return to the AI
  const initiativeOrder = combatants
    .map(
      (c) =>
        `${c.name}: ${c.initiative}${c.surprised ? " (surprised)" : ""}`,
    )
    .join(", ");

  return {
    combatId: combatRef.id,
    message:
      "Combat has been initiated. The game system is now handling turn order and resolution. " +
      "Do NOT narrate attack rolls, damage, or HP changes — the system will handle that.",
    initiative_order: initiativeOrder,
    round: 1,
    first_turn: combatants[0].name,
  };
}
