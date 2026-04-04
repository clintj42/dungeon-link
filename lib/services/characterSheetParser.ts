import * as pdfjsLib from "pdfjs-dist";

// Use the CDN-hosted worker matching the installed pdfjs-dist version
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/5.6.205/pdf.worker.mjs`;

export interface CharacterSheet {
  name: string;
  class: string;
  level: number;
  species: string;
  background: string;
  playerName: string;
  abilityScores: {
    strength: number;
    dexterity: number;
    constitution: number;
    intelligence: number;
    wisdom: number;
    charisma: number;
  };
  abilityModifiers: {
    strength: number;
    dexterity: number;
    constitution: number;
    intelligence: number;
    wisdom: number;
    charisma: number;
  };
  savingThrows: Record<string, number>;
  skills: Record<string, number>;
  armorClass: number;
  initiative: number;
  speed: string;
  maxHp: number;
  currentHp: number;
  hitDice: string;
  proficiencyBonus: number;
  passivePerception: number;
  passiveInsight: number;
  passiveInvestigation: number;
  weapons: Array<{ name: string; hit: string; damage: string; notes?: string }>;
  proficiencies: {
    armor: string[];
    weapons: string[];
    tools: string[];
    languages: string[];
  };
  equipment: Array<{ name: string; qty: number; weight: string }>;
  gold: number;
  features: string[];
  spells: Array<{
    name: string;
    level: number;
    source: string;
    prepared: boolean;
  }>;
  spellSlots: Record<number, number>;
  spellcastingAbility: string;
  spellSaveDC: number;
  spellAttackBonus: number;
  actions: string;
  bonusActions: string;
}

async function extractFormFields(file: File): Promise<Record<string, string>> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const fields: Record<string, string> = {};

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const annotations = await page.getAnnotations();
    for (const annot of annotations) {
      if (annot.fieldName && annot.fieldValue != null) {
        fields[annot.fieldName] = String(annot.fieldValue).trim();
      }
    }
  }

  return fields;
}

function getField(fields: Record<string, string>, ...keys: string[]): string {
  for (const key of keys) {
    if (fields[key] !== undefined && fields[key] !== "") return fields[key];
    // Some D&D Beyond field names have trailing spaces
    const trimmedMatch = Object.entries(fields).find(
      ([k, v]) => k.trim() === key && v !== ""
    );
    if (trimmedMatch) return trimmedMatch[1];
  }
  return "";
}

function parseNumber(val: string): number {
  const n = parseInt(val, 10);
  return isNaN(n) ? 0 : n;
}

function parseSignedNumber(val: string): number {
  const cleaned = val.replace(/[^0-9+-]/g, "");
  const n = parseInt(cleaned, 10);
  return isNaN(n) ? 0 : n;
}

function parseProficienciesField(raw: string): CharacterSheet["proficiencies"] {
  const proficiencies: CharacterSheet["proficiencies"] = {
    armor: [],
    weapons: [],
    tools: [],
    languages: [],
  };

  const sections = raw.split(/===\s*([A-Z]+)\s*===/);
  for (let i = 1; i < sections.length; i += 2) {
    const sectionName = sections[i].trim().toLowerCase();
    const content = sections[i + 1] || "";
    const items = content
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (sectionName === "armor") proficiencies.armor = items;
    else if (sectionName === "weapons") proficiencies.weapons = items;
    else if (sectionName === "tools") proficiencies.tools = items;
    else if (sectionName === "languages") proficiencies.languages = items;
  }

  return proficiencies;
}

function parseFeaturesField(raw: string): string[] {
  const features: string[] = [];
  const entries = raw.split(/\n\s*\*\s+/);
  for (const entry of entries) {
    const trimmed = entry.replace(/^===.*?===\s*/g, "").trim();
    if (trimmed) features.push(trimmed);
  }
  return features;
}

function parseActionsField(raw: string): { actions: string; bonusActions: string } {
  const bonusSplit = raw.split("=== BONUS ACTIONS ===");
  const actions = bonusSplit[0].replace("=== ACTIONS ===", "").trim();
  const bonusActions = bonusSplit.length > 1 ? bonusSplit[1].trim() : "";
  return { actions, bonusActions };
}

export async function parseCharacterSheet(
  file: File
): Promise<CharacterSheet> {
  const f = await extractFormFields(file);

  console.log("Parsed Character Sheet from form fields:", f);

  // Class & Level from "Ranger 1" format
  const classLevelRaw = getField(f, "CLASS  LEVEL");
  const classMatch = classLevelRaw.match(/^(.+?)\s+(\d+)$/);

  // Weapons (up to 6 slots)
  const weapons: CharacterSheet["weapons"] = [];
  for (let i = 1; i <= 6; i++) {
    const suffix = i === 1 ? "" : ` ${i}`;
    const name = getField(f, `Wpn Name${suffix}`);
    if (!name) continue;
    const hit = getField(f, `Wpn${i} AtkBonus`, `Wpn${i} AtkBonus `);
    const damage = getField(f, `Wpn${i} Damage`, `Wpn${i} Damage `);
    const notes = getField(f, `Wpn Notes ${i}`);
    weapons.push({ name, hit, damage, notes: notes || undefined });
  }

  // Equipment (up to 26 slots)
  const equipment: CharacterSheet["equipment"] = [];
  for (let i = 0; i <= 25; i++) {
    const name = getField(f, `Eq Name${i}`);
    if (!name) continue;
    const qty = parseNumber(getField(f, `Eq Qty${i}`));
    const weight = getField(f, `Eq Weight${i}`) || "--";
    equipment.push({ name, qty: qty || 1, weight });
  }

  // Features
  const features: string[] = [];
  for (let i = 1; i <= 3; i++) {
    const raw = getField(f, `FeaturesTraits${i}`);
    if (raw) features.push(...parseFeaturesField(raw));
  }

  // Actions
  const actionsRaw = getField(f, "Actions1");
  const { actions, bonusActions } = actionsRaw
    ? parseActionsField(actionsRaw)
    : { actions: "", bonusActions: "" };

  // Spells (up to 50 slots)
  const spells: CharacterSheet["spells"] = [];
  for (let i = 0; i <= 49; i++) {
    const name = getField(f, `spellName${i}`);
    if (!name) continue;
    const prepared = getField(f, `spellPrepared${i}`) === "P";
    const source = getField(f, `spellSource${i}`);
    spells.push({ name, level: 1, source, prepared });
  }

  // Spell slots from header fields like "2 Slots OO"
  const spellSlots: Record<number, number> = {};
  for (let i = 1; i <= 9; i++) {
    const header = getField(f, `spellSlotHeader${i}`);
    if (header) {
      const match = header.match(/(\d+)\s+Slots?\s+(O+)/);
      if (match) spellSlots[i] = match[2].length;
    }
  }

  return {
    name: getField(f, "CharacterName"),
    class: classMatch ? classMatch[1] : classLevelRaw,
    level: classMatch ? parseInt(classMatch[2], 10) : 1,
    species: getField(f, "RACE"),
    background: getField(f, "BACKGROUND"),
    playerName: getField(f, "PLAYER NAME"),
    abilityScores: {
      strength: parseNumber(getField(f, "STR")),
      dexterity: parseNumber(getField(f, "DEX")),
      constitution: parseNumber(getField(f, "CON")),
      intelligence: parseNumber(getField(f, "INT")),
      wisdom: parseNumber(getField(f, "WIS")),
      charisma: parseNumber(getField(f, "CHA")),
    },
    abilityModifiers: {
      strength: parseSignedNumber(getField(f, "STRmod")),
      dexterity: parseSignedNumber(getField(f, "DEXmod")),
      constitution: parseSignedNumber(getField(f, "CONmod")),
      intelligence: parseSignedNumber(getField(f, "INTmod")),
      wisdom: parseSignedNumber(getField(f, "WISmod")),
      charisma: parseSignedNumber(getField(f, "CHamod", "CHAmod")),
    },
    savingThrows: {
      Strength: parseSignedNumber(getField(f, "ST Strength")),
      Dexterity: parseSignedNumber(getField(f, "ST Dexterity")),
      Constitution: parseSignedNumber(getField(f, "ST Constitution")),
      Intelligence: parseSignedNumber(getField(f, "ST Intelligence")),
      Wisdom: parseSignedNumber(getField(f, "ST Wisdom")),
      Charisma: parseSignedNumber(getField(f, "ST Charisma")),
    },
    skills: {
      Acrobatics: parseSignedNumber(getField(f, "Acrobatics")),
      "Animal Handling": parseSignedNumber(getField(f, "Animal")),
      Arcana: parseSignedNumber(getField(f, "Arcana")),
      Athletics: parseSignedNumber(getField(f, "Athletics")),
      Deception: parseSignedNumber(getField(f, "Deception")),
      History: parseSignedNumber(getField(f, "History")),
      Insight: parseSignedNumber(getField(f, "Insight")),
      Intimidation: parseSignedNumber(getField(f, "Intimidation")),
      Investigation: parseSignedNumber(getField(f, "Investigation")),
      Medicine: parseSignedNumber(getField(f, "Medicine")),
      Nature: parseSignedNumber(getField(f, "Nature")),
      Perception: parseSignedNumber(getField(f, "Perception")),
      Performance: parseSignedNumber(getField(f, "Performance")),
      Persuasion: parseSignedNumber(getField(f, "Persuasion")),
      Religion: parseSignedNumber(getField(f, "Religion")),
      "Sleight of Hand": parseSignedNumber(getField(f, "SleightofHand")),
      Stealth: parseSignedNumber(getField(f, "Stealth")),
      Survival: parseSignedNumber(getField(f, "Survival")),
    },
    armorClass: parseNumber(getField(f, "AC")),
    initiative: parseSignedNumber(getField(f, "Init")),
    speed: getField(f, "Speed"),
    maxHp: parseNumber(getField(f, "MaxHP")),
    currentHp: parseNumber(getField(f, "CurrentHP")),
    hitDice: getField(f, "Total"),
    proficiencyBonus: parseSignedNumber(getField(f, "ProfBonus")),
    passivePerception: parseNumber(getField(f, "Passive1")),
    passiveInsight: parseNumber(getField(f, "Passive2")),
    passiveInvestigation: parseNumber(getField(f, "Passive3")),
    weapons,
    proficiencies: parseProficienciesField(getField(f, "ProficienciesLang")),
    equipment,
    gold: parseNumber(getField(f, "GP")),
    features,
    spells,
    spellSlots,
    spellcastingAbility: getField(f, "spellCastingAbility0"),
    spellSaveDC: parseNumber(getField(f, "spellSaveDC0")),
    spellAttackBonus: parseSignedNumber(getField(f, "spellAtkBonus0")),
    actions,
    bonusActions,
  };
}
