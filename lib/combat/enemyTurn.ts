import type { CombatState, CombatantEntry } from "@/lib/services/combatService";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";
import {
  moveCreature,
  damageCharacter,
  endCombatDefeated,
  advanceTurn,
  areAllPlayersDown,
} from "@/lib/services/combatService";
import { resolveEnemyAttack, getEnemyAttackRange, type AttackResult } from "@/lib/combat/resolveAttack";

export interface EnemyTurnStep {
  type: "narrate" | "move" | "attack_result";
  text: string;
  attackResult?: AttackResult;
}

type StepCallback = (step: EnemyTurnStep) => void;

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Execute an enemy's turn. Calls onStep with narration at each stage.
 * Returns when the turn is complete and has been advanced.
 */
export async function executeEnemyTurn(
  combat: CombatState,
  characters: Record<string, CharacterSheet>,
  gameId: string,
  combatId: string,
  onStep: StepCallback,
  cancelToken?: { cancelled: boolean },
) {
  const current = combat.initiative[combat.currentTurnIndex];
  if (!current || current.type !== "enemy") return;

  // Capture the round/index at the start so every advanceTurn call can verify we're still on this turn
  const myRound = combat.round;
  const myIndex = combat.currentTurnIndex;

  const enemy = combat.enemies.find((e) => e.name === current.name)
    // Also try matching by stripping trailing number from combatant name
    ?? combat.enemies.find((e) => current.name.replace(/\s+\d+$/, "") === e.name);

  if (!enemy || enemy.currentHp <= 0) {
    onStep({ type: "narrate", text: `${current.name} is down and can't act.` });
    await delay(1500);
    if (cancelToken?.cancelled) return;
    await advanceTurn(gameId, combatId, myRound, myIndex);
    return;
  }

  // If surprised on round 1, skip
  if (current.surprised && combat.round === 1) {
    onStep({ type: "narrate", text: `${current.name} is surprised and can't act!` });
    await delay(1500);
    if (cancelToken?.cancelled) return;
    await advanceTurn(gameId, combatId, myRound, myIndex);
    return;
  }

  // Pick a random living player as target
  const playerCombatants = combat.initiative.filter(
    (c) => c.type === "player",
  );
  const livingPlayers = playerCombatants.filter((c) => {
    const sheet = Object.values(characters).find((ch) => ch.name === c.name);
    return sheet && sheet.currentHp > 0;
  });

  if (livingPlayers.length === 0) {
    onStep({ type: "narrate", text: `${current.name} looks around but all foes are down.` });
    await delay(1500);
    if (cancelToken?.cancelled) return;
    await advanceTurn(gameId, combatId, myRound, myIndex);
    return;
  }

  const target = livingPlayers[Math.floor(Math.random() * livingPlayers.length)];
  const targetSheet = Object.values(characters).find((ch) => ch.name === target.name);
  if (!targetSheet) {
    if (cancelToken?.cancelled) return;
    await advanceTurn(gameId, combatId, myRound, myIndex);
    return;
  }

  // Find the userId for the target (needed for damageCharacter)
  const targetUserId = Object.entries(characters).find(
    ([, ch]) => ch.name === target.name,
  )?.[0];
  if (!targetUserId) {
    if (cancelToken?.cancelled) return;
    await advanceTurn(gameId, combatId, myRound, myIndex);
    return;
  }

  // Pick a random attack
  const attacks = enemy.attacks;
  if (attacks.length === 0) {
    onStep({ type: "narrate", text: `${current.name} has no attacks available.` });
    await delay(1500);
    if (cancelToken?.cancelled) return;
    await advanceTurn(gameId, combatId, myRound, myIndex);
    return;
  }

  const attack = attacks[Math.floor(Math.random() * attacks.length)];
  const attackRange = getEnemyAttackRange(attack);

  onStep({
    type: "narrate",
    text: `${current.name} targets ${target.name} with ${attack.name}...`,
  });
  await delay(2000);

  // Find grid positions
  const enemyGridName = findGridName(combat, current);
  const targetGridName = findGridName(combat, target);

  if (!enemyGridName || !targetGridName) {
    if (cancelToken?.cancelled) return;
    await advanceTurn(gameId, combatId, myRound, myIndex);
    return;
  }

  const enemyPos = combat.grid.positions.find((p) => p.name === enemyGridName);
  const targetPos = combat.grid.positions.find((p) => p.name === targetGridName);

  if (!enemyPos || !targetPos) {
    if (cancelToken?.cancelled) return;
    await advanceTurn(gameId, combatId, myRound, myIndex);
    return;
  }

  // Check range and move closer if needed
  const dist = Math.max(
    Math.abs(targetPos.x - enemyPos.x),
    Math.abs(targetPos.y - enemyPos.y),
  );

  if (dist > attackRange) {
    // Parse enemy speed (stored as string like "30 ft.")
    const speedFt = parseInt(enemy.speed) || 30;
    const maxMoveCells = Math.floor(speedFt / 5);

    // Move towards the target
    const dx = targetPos.x - enemyPos.x;
    const dy = targetPos.y - enemyPos.y;

    // Normalize direction and move up to maxMoveCells
    let moveX = 0;
    let moveY = 0;
    let cellsMoved = 0;

    // Step one cell at a time towards the target
    let curX = enemyPos.x;
    let curY = enemyPos.y;

    while (cellsMoved < maxMoveCells) {
      const remainDx = targetPos.x - curX;
      const remainDy = targetPos.y - curY;
      const remainDist = Math.max(Math.abs(remainDx), Math.abs(remainDy));

      // Stop if adjacent (within attack range)
      if (remainDist <= attackRange) break;

      const stepX = remainDx === 0 ? 0 : remainDx > 0 ? 1 : -1;
      const stepY = remainDy === 0 ? 0 : remainDy > 0 ? 1 : -1;

      // Check if the cell is occupied
      const nextX = curX + stepX;
      const nextY = curY + stepY;
      const occupied = combat.grid.positions.some(
        (p) => p.x === nextX && p.y === nextY && p.name !== enemyGridName,
      );

      if (occupied) break; // Can't move through others

      curX = nextX;
      curY = nextY;
      cellsMoved++;
    }

    if (cellsMoved > 0) {
      onStep({
        type: "move",
        text: `${current.name} moves ${cellsMoved * 5}ft closer to ${target.name}.`,
      });
      await moveCreature(gameId, combatId, enemyGridName, curX, curY);
      await delay(2000);
    }

    // Re-check range after moving
    const newDist = Math.max(
      Math.abs(targetPos.x - curX),
      Math.abs(targetPos.y - curY),
    );

    if (newDist > attackRange) {
      onStep({
        type: "narrate",
        text: `${current.name} can't reach ${target.name} this turn.`,
      });
      await delay(1500);
      if (cancelToken?.cancelled) return;
      await advanceTurn(gameId, combatId, myRound, myIndex);
      return;
    }
  }

  // Attack!
  const result = resolveEnemyAttack(
    enemy,
    attack,
    targetSheet.armorClass,
    target.name,
  );

  if (result.critical) {
    onStep({
      type: "attack_result",
      text: `CRITICAL HIT! ${current.name} rolls ${result.attackRoll} + ${result.hitBonus} = ${result.totalAttack} vs AC ${result.targetAC} — ${result.totalDamage} damage to ${target.name}!`,
      attackResult: result,
    });
  } else if (result.hit) {
    onStep({
      type: "attack_result",
      text: `Hit! ${current.name} rolls ${result.attackRoll} + ${result.hitBonus} = ${result.totalAttack} vs AC ${result.targetAC} — ${result.totalDamage} damage to ${target.name}.`,
      attackResult: result,
    });
  } else {
    onStep({
      type: "attack_result",
      text: `Miss! ${current.name} rolls ${result.attackRoll} + ${result.hitBonus} = ${result.totalAttack} vs AC ${result.targetAC}.`,
      attackResult: result,
    });
  }

  // Persist damage and check for total party kill
  if (result.hit && result.totalDamage > 0) {
    await damageCharacter(gameId, targetUserId, result.totalDamage);

    const allPlayerIds = playerCombatants.map((p) => p.id);
    const allDown = await areAllPlayersDown(gameId, allPlayerIds);
    if (allDown) {
      onStep({
        type: "narrate",
        text: "The party has been defeated!",
      });
      await delay(1500);
      if (cancelToken?.cancelled) return;
      await endCombatDefeated(gameId, combatId);
      return;
    }
  }

  await delay(2000);
  if (cancelToken?.cancelled) return;
  await advanceTurn(gameId, combatId, myRound, myIndex);
}

/** Find the grid position name for a combatant (handles name mismatches) */
function findGridName(combat: CombatState, combatant: CombatantEntry): string | null {
  // Direct match
  const direct = combat.grid.positions.find((p) => p.name === combatant.name);
  if (direct) return direct.name;

  // Try base name match (e.g. "Goblin" matching "Goblin 1")
  const baseName = combatant.name.replace(/\s+\d+$/, "");
  const base = combat.grid.positions.find(
    (p) => p.name === baseName || p.name.replace(/\s+\d+$/, "") === baseName,
  );
  if (base) return base.name;

  return null;
}
