import { doc, collection, onSnapshot, runTransaction, getDocs } from "firebase/firestore";
import type { Unsubscribe } from "firebase/firestore";
import { db } from "@/lib/firebase";

export interface CombatantEntry {
  id: string;
  name: string;
  type: "player" | "enemy";
  initiative: number;
  dexMod: number;
  surprised: boolean;
}

export interface EnemyInstance {
  id: string;
  name: string;
  maxHp: number;
  currentHp: number;
  armorClass: number;
  speed: string;
  attacks: Array<{
    name: string;
    hit_bonus: number;
    damage: string;
    damage_type: string;
  }>;
  specialAbilities: string[];
  conditions: string[];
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

export interface CombatState {
  status: "active" | "completed" | "defeated";
  round: number;
  currentTurnIndex: number;
  description: string;
  initiative: CombatantEntry[];
  enemies: EnemyInstance[];
  grid: CombatGrid;
}

export function subscribeToCombat(
  gameId: string,
  combatId: string,
  onCombat: (combat: CombatState | null) => void,
): Unsubscribe {
  return onSnapshot(doc(db, "games", gameId, "combat", combatId), (snap) => {
    if (snap.exists()) {
      onCombat(snap.data() as CombatState);
    } else {
      onCombat(null);
    }
  });
}

export async function damageEnemy(
  gameId: string,
  combatId: string,
  enemyId: string,
  damage: number,
) {
  const combatRef = doc(db, "games", gameId, "combat", combatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(combatRef);
    if (!snap.exists()) return;
    const data = snap.data() as CombatState;
    const enemies = data.enemies.map((e) =>
      e.id === enemyId
        ? { ...e, currentHp: Math.max(0, e.currentHp - damage) }
        : e,
    );
    const allEnemiesDead = enemies.every((e) => e.currentHp <= 0);
    tx.update(combatRef, { enemies, ...(allEnemiesDead ? { status: "completed" } : {}) });
  });
}

export async function damageCharacter(
  gameId: string,
  userId: string,
  damage: number,
) {
  const charRef = doc(db, "games", gameId, "characters", userId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(charRef);
    if (!snap.exists()) return;
    const data = snap.data();
    const currentHp = Math.max(0, (data.currentHp ?? 0) - damage);
    tx.update(charRef, { currentHp });
  });
}

export async function advanceTurn(
  gameId: string,
  combatId: string,
  expectedRound: number,
  expectedIndex: number,
) {
  const combatRef = doc(db, "games", gameId, "combat", combatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(combatRef);
    if (!snap.exists()) return;
    const data = snap.data() as CombatState;

    // Guard: only advance if we're still on the turn we think we are
    if (data.round !== expectedRound || data.currentTurnIndex !== expectedIndex) {
      console.log(`[advanceTurn] SKIPPED stale call — expected ${expectedRound}-${expectedIndex} but doc is ${data.round}-${data.currentTurnIndex}`);
      return;
    }

    let nextIndex = data.currentTurnIndex + 1;
    let nextRound = data.round;

    if (nextIndex >= data.initiative.length) {
      nextIndex = 0;
      nextRound += 1;
    }

    console.log(`[advanceTurn] ${data.round}-${data.currentTurnIndex} → round=${nextRound} idx=${nextIndex}`, data.initiative[nextIndex]);
    tx.update(combatRef, {
      currentTurnIndex: nextIndex,
      round: nextRound,
    });
  });
}

export async function areAllPlayersDown(
  gameId: string,
  playerIds: string[],
): Promise<boolean> {
  const snaps = await getDocs(collection(db, "games", gameId, "characters"));
  const playerDocs = snaps.docs.filter((d) => playerIds.includes(d.id));
  return playerDocs.every((d) => (d.data().currentHp ?? 0) <= 0);
}

export async function endCombatDefeated(
  gameId: string,
  combatId: string,
) {
  const combatRef = doc(db, "games", gameId, "combat", combatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(combatRef);
    if (!snap.exists()) return;
    tx.update(combatRef, { status: "defeated" });
  });
}

export async function resetCombat(
  gameId: string,
  combatId: string,
) {
  const combatRef = doc(db, "games", gameId, "combat", combatId);

  // Reset all player HP to max in Firestore
  const charsSnap = await getDocs(collection(db, "games", gameId, "characters"));
  const charResets: Promise<void>[] = charsSnap.docs.map(async (charDoc) => {
    const data = charDoc.data();
    const maxHp = data.maxHp ?? 0;
    await runTransaction(db, async (tx) => {
      tx.update(charDoc.ref, { currentHp: maxHp });
    });
  });
  await Promise.all(charResets);

  // Reset combat state
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(combatRef);
    if (!snap.exists()) return;
    const data = snap.data() as CombatState;
    const enemies = data.enemies.map((e) => ({ ...e, currentHp: e.maxHp, conditions: [] }));
    tx.update(combatRef, {
      status: "active",
      round: 1,
      currentTurnIndex: 0,
      enemies,
    });
  });
}

export async function moveCreature(
  gameId: string,
  combatId: string,
  name: string,
  x: number,
  y: number,
) {
  const combatRef = doc(db, "games", gameId, "combat", combatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(combatRef);
    if (!snap.exists()) return;
    const data = snap.data() as CombatState;
    const positions = data.grid.positions.map((p) =>
      p.name === name ? { ...p, x, y } : p,
    );
    tx.update(combatRef, { "grid.positions": positions });
  });
}
