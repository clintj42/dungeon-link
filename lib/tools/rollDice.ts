import type Anthropic from "@anthropic-ai/sdk";

export const rollDiceTool: Anthropic.Tool = {
  name: "roll_dice",
  description:
    "Roll dice for a character check, saving throw, ability check, or a plain roll with no modifiers. " +
    "Rolls a die with the given number of sides, optionally applies the character's relevant modifiers, " +
    "and compares the total against the DC to determine success or failure. " +
    "Pass an empty abilities array when no modifiers should be applied (e.g. a straight d20 roll or damage dice).",
  input_schema: {
    type: "object" as const,
    properties: {
      sides: {
        type: "number",
        description: "Number of sides on the die (e.g. 20 for a d20, 6 for a d6)",
      },
      dc: {
        type: "number",
        description: "The Difficulty Class the roll must meet or exceed to succeed",
      },
      character_name: {
        type: "string",
        description: "The name of the character making the roll",
      },
      abilities: {
        type: "array",
        items: { type: "string" },
        description:
          "List of abilities or checks to apply as modifiers. " +
          "Valid values include ability modifiers (e.g. 'strength', 'dexterity', 'charisma'), " +
          "saving throws (e.g. 'strength_saving_throw', 'wisdom_saving_throw'), " +
          "and skills (e.g. 'perception', 'stealth', 'athletics', 'animal_handling', 'sleight_of_hand')",
      },
    },
    required: ["sides", "dc", "character_name", "abilities"],
  },
};

interface CharacterData {
  abilityModifiers?: Record<string, number>;
  savingThrows?: Record<string, number>;
  skills?: Record<string, number>;
  proficiencyBonus?: number;
}

interface RollInput {
  sides: number;
  dc: number;
  character_name: string;
  abilities: string[];
}

interface AppliedModifier {
  source: string;
  value: number;
}

interface RollResult {
  roll: number;
  sides: number;
  modifiers: AppliedModifier[];
  total: number;
  dc: number;
  success: boolean;
  character_name: string;
}

function resolveModifier(
  ability: string,
  character: CharacterData,
): AppliedModifier | null {
  const key = ability.toLowerCase().replace(/\s+/g, "_");

  // Check saving throws (e.g. "strength_saving_throw" or "strength saving throw")
  if (key.endsWith("_saving_throw")) {
    const base = key.replace("_saving_throw", "");
    // savingThrows keys are capitalized (e.g. "Strength")
    const stKey = base.charAt(0).toUpperCase() + base.slice(1);
    const val = character.savingThrows?.[stKey];
    if (val !== undefined) {
      return { source: `${stKey} saving throw`, value: val };
    }
    return null;
  }

  // Check skills — normalize underscores to spaces for matching
  const skillName = key.replace(/_/g, " ");
  const skillKey = Object.keys(character.skills ?? {}).find(
    (k) => k.toLowerCase() === skillName,
  );
  if (skillKey !== undefined && character.skills?.[skillKey] !== undefined) {
    return { source: skillKey, value: character.skills[skillKey] };
  }

  // Check ability modifiers
  const modVal = character.abilityModifiers?.[key];
  if (modVal !== undefined) {
    return { source: `${key} modifier`, value: modVal };
  }

  return null;
}

export function handleRollDice(
  input: RollInput,
  characters: Record<string, CharacterData>,
): RollResult {
  const character = Object.values(characters).find(
    (c) => (c as CharacterData & { name?: string }).name === input.character_name,
  ) as (CharacterData & { name?: string }) | undefined;

  const roll = Math.floor(Math.random() * input.sides) + 1;

  const modifiers: AppliedModifier[] = [];
  if (character) {
    for (const ability of input.abilities) {
      const mod = resolveModifier(ability, character);
      if (mod) {
        modifiers.push(mod);
      }
    }
  }

  const totalModifier = modifiers.reduce((sum, m) => sum + m.value, 0);
  const total = roll + totalModifier;

  return {
    roll,
    sides: input.sides,
    modifiers,
    total,
    dc: input.dc,
    success: total >= input.dc,
    character_name: input.character_name,
  };
}
