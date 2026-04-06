import type { CharacterSheet } from "@/lib/services/characterSheetParser";
import type { EnemyInstance, CombatGrid } from "@/lib/services/combatService";

export interface AttackResult {
  attackRoll: number;
  hitBonus: number;
  totalAttack: number;
  targetAC: number;
  hit: boolean;
  critical: boolean;
  damageRoll: number;
  totalDamage: number;
  weaponName: string;
  targetName: string;
}

/** Parse a dice expression like "1d8+3", "2d6+2", "1d4" into rolled total */
function rollDamageExpression(expr: string): number {
  // Match patterns like "1d8+3", "2d6", "1d4+2"
  const match = expr.match(/(\d+)d(\d+)([+-]\d+)?/);
  if (!match) {
    // Fallback: try parsing as a plain number
    const n = parseInt(expr, 10);
    return isNaN(n) ? 0 : n;
  }

  const count = parseInt(match[1], 10);
  const sides = parseInt(match[2], 10);
  const modifier = match[3] ? parseInt(match[3], 10) : 0;

  let total = 0;
  for (let i = 0; i < count; i++) {
    total += Math.floor(Math.random() * sides) + 1;
  }
  return total + modifier;
}

/** Parse hit bonus from string like "+5" or "5" */
function parseHitBonus(hit: string): number {
  const n = parseInt(hit.replace(/[^0-9+-]/g, ""), 10);
  return isNaN(n) ? 0 : n;
}

/** Get range in cells for a weapon. Melee = 1 (adjacent), ranged from notes. */
function getWeaponRange(weapon: { name: string; notes?: string }): number {
  if (weapon.notes) {
    // Look for range like "Range: 150/600" or "range 80/320"
    const rangeMatch = weapon.notes.match(/range[:\s]*(\d+)/i);
    if (rangeMatch) {
      // Use the normal range (first number), convert ft to cells
      return Math.floor(parseInt(rangeMatch[1], 10) / 5);
    }
  }

  // Common ranged weapon names as fallback
  const name = weapon.name.toLowerCase();
  if (name.includes("longbow")) return 30; // 150ft
  if (name.includes("shortbow")) return 16; // 80ft
  if (name.includes("crossbow") && name.includes("hand")) return 6; // 30ft
  if (name.includes("crossbow") && name.includes("heavy")) return 20; // 100ft
  if (name.includes("crossbow")) return 16; // 80ft (light)
  if (name.includes("javelin")) return 6; // 30ft
  if (name.includes("handaxe")) return 4; // 20ft
  if (name.includes("dagger")) return 4; // 20ft
  if (name.includes("dart")) return 4; // 20ft
  if (name.includes("sling")) return 6; // 30ft

  // Default melee range: adjacent (1 cell = 5ft)
  return 1;
}

/** Check if attacker is in range of target on the grid */
export function isInRange(
  grid: CombatGrid,
  attackerName: string,
  targetName: string,
  weapon: { name: string; notes?: string },
): { inRange: boolean; distance: number; maxRange: number } {
  const attacker = grid.positions.find((p) => p.name === attackerName);
  const target = grid.positions.find((p) => p.name === targetName);
  if (!attacker || !target) return { inRange: false, distance: 0, maxRange: 0 };

  // Use Chebyshev distance (D&D allows diagonal movement)
  const distance = Math.max(
    Math.abs(target.x - attacker.x),
    Math.abs(target.y - attacker.y),
  );
  const maxRange = getWeaponRange(weapon);

  return { inRange: distance <= maxRange, distance, maxRange };
}

/** Resolve an enemy's attack against a player character */
export function resolveEnemyAttack(
  enemy: EnemyInstance,
  attack: EnemyInstance["attacks"][number],
  targetAC: number,
  targetName: string,
): AttackResult {
  const attackRoll = Math.floor(Math.random() * 20) + 1;
  const critical = attackRoll === 20;
  const totalAttack = attackRoll + attack.hit_bonus;
  const hit = critical || totalAttack >= targetAC;

  let totalDamage = 0;
  let damageRoll = 0;
  if (hit) {
    damageRoll = rollDamageExpression(attack.damage);
    if (critical) {
      damageRoll += rollDamageExpression(attack.damage);
    }
    totalDamage = Math.max(0, damageRoll);
  }

  return {
    attackRoll,
    hitBonus: attack.hit_bonus,
    totalAttack,
    targetAC,
    hit,
    critical,
    damageRoll,
    totalDamage,
    weaponName: attack.name,
    targetName,
  };
}

/** Get the weapon range in cells for an enemy attack (most are melee) */
export function getEnemyAttackRange(attack: { name: string }): number {
  const name = attack.name.toLowerCase();
  if (name.includes("longbow")) return 30;
  if (name.includes("shortbow")) return 16;
  if (name.includes("crossbow")) return 16;
  if (name.includes("javelin")) return 6;
  if (name.includes("sling")) return 6;
  if (name.includes("dart")) return 4;
  // Default melee
  return 1;
}

/** Resolve a weapon attack against an enemy */
export function resolveAttack(
  character: CharacterSheet,
  weaponName: string,
  enemy: EnemyInstance,
): AttackResult {
  const weapon = character.weapons.find((w) => w.name === weaponName);

  let hitBonus: number;
  let damageExpr: string;

  if (weapon) {
    hitBonus = parseHitBonus(weapon.hit);
    damageExpr = weapon.damage;
  } else if (weaponName === "Unarmed Strike") {
    hitBonus = character.abilityModifiers.strength;
    damageExpr = `1+${character.abilityModifiers.strength}`;
  } else {
    hitBonus = 0;
    damageExpr = "1";
  }

  const attackRoll = Math.floor(Math.random() * 20) + 1;
  const critical = attackRoll === 20;
  const totalAttack = attackRoll + hitBonus;
  const hit = critical || totalAttack >= enemy.armorClass;

  let totalDamage = 0;
  let damageRoll = 0;
  if (hit) {
    damageRoll = rollDamageExpression(damageExpr);
    if (critical) {
      // Critical hit: roll damage dice again (double the dice, not the modifier)
      const extraRoll = rollDamageExpression(damageExpr);
      // Simple approach: just add another roll
      damageRoll += extraRoll;
    }
    totalDamage = Math.max(0, damageRoll);
  }

  return {
    attackRoll,
    hitBonus,
    totalAttack,
    targetAC: enemy.armorClass,
    hit,
    critical,
    damageRoll,
    totalDamage,
    weaponName,
    targetName: enemy.name,
  };
}
