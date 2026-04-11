"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/AuthContext/useAuth";
import { Sidebar } from "@/components/Sidebar";
import { CombatActions } from "@/components/CombatActions";
import { CombatMap } from "@/components/CombatMap";
import { Loader2 } from "lucide-react";
import { subscribeToCharacters } from "@/lib/services/gameService";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";
import {
  subscribeToCombat,
  moveCreature,
  damageEnemy,
  advanceTurn,
  resetCombat,
  type CombatState,
} from "@/lib/services/combatService";
import { resolveAttack, isInRange, type AttackResult } from "@/lib/combat/resolveAttack";
import { executeEnemyTurn, type EnemyTurnStep } from "@/lib/combat/enemyTurn";

export default function CombatPage() {
  const params = useParams<{ gameId: string }>();
  const searchParams = useSearchParams();
  const gameId = params.gameId;
  const combatId = searchParams.get("combatId");
  const { user } = useAuth();

  const [characters, setCharacters] = useState<Record<string, CharacterSheet>>({});
  const [combat, setCombat] = useState<CombatState | null>(null);
  const [selectedAction, setSelectedAction] = useState<string | null>(null);
  const [attackResult, setAttackResult] = useState<AttackResult | null>(null);
  const [actionUsed, setActionUsed] = useState(false);
  const [enemyNarration, setEnemyNarration] = useState<string | null>(null);
  const [enemyTurnRunning, setEnemyTurnRunning] = useState(false);
  const attackResultTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsubCombatRef = { current: null as (() => void) | null };

  const cleanupSubscriptions = useCallback(() => {
    unsubCombatRef.current?.();
    unsubCombatRef.current = null;
  }, []);

  useEffect(() => {
    if (!gameId || !combatId) return;
    const unsub = subscribeToCombat(gameId, combatId, setCombat);
    unsubCombatRef.current = unsub;
    return unsub;
  }, [gameId, combatId]);

  useEffect(() => {
    if (!gameId) return;
    return subscribeToCharacters(gameId, async (chars) => {
      await Promise.all(
        Object.entries(chars)
          .filter(([, char]) => char.avatarKey)
          .map(async ([uid]) => {
            const res = await fetch(
              `/api/avatar/download-url?gameId=${gameId}&userId=${uid}`,
            );
            const { url } = await res.json();
            chars[uid] = { ...chars[uid], photoUrl: url };
          }),
      );
      setCharacters(chars);
    });
  }, [gameId]);

  const currentCombatant = combat?.initiative[combat.currentTurnIndex] ?? null;
  const isMyTurn =
    currentCombatant?.type === "player" && currentCombatant.id === user?.uid;
  const mySheet = user?.uid ? characters[user.uid] : undefined;

  // Reset action used when turn changes
  const turnKey = combat ? `${combat.round}-${combat.currentTurnIndex}` : "";
  const [prevTurnKey, setPrevTurnKey] = useState(turnKey);
  if (prevTurnKey !== turnKey) {
    console.log(`[combat] turnKey changed: ${prevTurnKey} → ${turnKey}`, {
      round: combat?.round,
      currentTurnIndex: combat?.currentTurnIndex,
      currentCombatant: combat?.initiative[combat.currentTurnIndex],
    });
    setPrevTurnKey(turnKey);
    setActionUsed(false);
    setAttackResult(null);
    setSelectedAction(null);
  }

  // Keep refs so the enemy turn effect can read latest values without re-triggering
  const combatRef = useRef(combat);
  combatRef.current = combat;
  const charactersRef = useRef(characters);
  charactersRef.current = characters;

  const enemyTurnCancelRef = useRef<{ cancelled: boolean } | null>(null);

  // Auto-execute enemy turns — only triggers when turnKey changes
  useEffect(() => {
    if (!combatId) return;
    console.log(`[combat] enemy-turn effect fired for turnKey=${turnKey}`);

    // Cancel any in-flight enemy turn from a previous turnKey
    if (enemyTurnCancelRef.current) {
      enemyTurnCancelRef.current.cancelled = true;
    }
    const cancelToken = { cancelled: false };
    enemyTurnCancelRef.current = cancelToken;

    // Small delay to let the combat state settle after advanceTurn
    const timer = setTimeout(() => {
      if (cancelToken.cancelled) return;

      const currentCombat = combatRef.current;
      const currentChars = charactersRef.current;
      console.log(`[combat] enemy-turn timeout: round=${currentCombat?.round} idx=${currentCombat?.currentTurnIndex}`, currentCombat?.initiative[currentCombat?.currentTurnIndex ?? 0]);
      if (!currentCombat || Object.keys(currentChars).length === 0) return;

      const current = currentCombat.initiative[currentCombat.currentTurnIndex];
      if (!current || current.type !== "enemy") {
        console.log(`[combat] not an enemy turn, skipping. current=`, current);
        return;
      }

      setEnemyTurnRunning(true);
      setEnemyNarration(`${current.name} is thinking...`);

      executeEnemyTurn(
        currentCombat,
        currentChars,
        gameId,
        combatId,
        (step: EnemyTurnStep) => {
          if (cancelToken.cancelled) return;
          setEnemyNarration(step.text);
          if (step.attackResult) {
            setAttackResult(step.attackResult);
          }
        },
        cancelToken,
      ).finally(() => {
        if (!cancelToken.cancelled) {
          setEnemyTurnRunning(false);
          setTimeout(() => setEnemyNarration(null), 1500);
        }
      });
    }, 500);

    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey, combatId, gameId]);

  function handleTargetEnemy(enemyId: string) {
    if (!combat || !mySheet || !selectedAction || !combatId) return;

    // Parse the weapon name from selectedAction like "attack:Longbow"
    const weaponName = selectedAction.replace("attack:", "");

    // Find the weapon for range checking
    const weapon = weaponName === "Unarmed Strike"
      ? { name: "Unarmed Strike" }
      : mySheet.weapons.find((w) => w.name === weaponName) ?? { name: weaponName };

    // Find the enemy
    const enemy = combat.enemies.find((e) => e.id === enemyId);
    if (!enemy) return;

    // Find the enemy's grid name (may differ from instance name)
    const enemyGridName = combat.grid.positions.find((p) => {
      // Direct match or base name match
      const inst = combat.enemies.find((e) => e.id === enemyId);
      return inst && (p.name === inst.name || p.name.replace(/\s+\d+$/, "") === inst.name);
    })?.name ?? enemy.name;

    // Range check
    const range = isInRange(combat.grid, mySheet.name, enemyGridName, weapon);
    if (!range.inRange) {
      setAttackResult(null);
      // Show range error briefly
      setSelectedAction(null);
      return;
    }

    // Resolve the attack
    const result = resolveAttack(mySheet, weaponName, enemy);
    setAttackResult(result);
    setSelectedAction(null);
    setActionUsed(true);

    // Clear the result after a few seconds
    if (attackResultTimer.current) clearTimeout(attackResultTimer.current);
    attackResultTimer.current = setTimeout(() => setAttackResult(null), 5000);

    // Persist damage if hit
    if (result.hit && result.totalDamage > 0) {
      damageEnemy(gameId, combatId, enemyId, result.totalDamage);
    }
  }

  const [resetting, setResetting] = useState(false);

  async function handleRetry() {
    if (!combatId) return;
    setResetting(true);
    await resetCombat(gameId, combatId);
    setResetting(false);
  }

  return (
    <div className="flex h-svh">
      <Sidebar onBeforeLogout={cleanupSubscriptions} />

      {/* Victory modal */}
      {combat?.status === "completed" && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="w-80 rounded-xl border border-yellow-700/50 bg-background p-6 shadow-2xl text-center">
            <div className="mb-2 text-4xl">🏆</div>
            <h2 className="mb-1 text-xl font-bold text-yellow-400">Victory!</h2>
            <p className="mb-6 text-sm text-muted-foreground">
              Your party has defeated all enemies. The quest continues!
            </p>
            <a
              href={`/game/${gameId}`}
              className="block w-full rounded-lg bg-yellow-700 px-4 py-2 text-sm font-semibold text-white hover:bg-yellow-600"
            >
              Continue Quest
            </a>
          </div>
        </div>
      )}

      {/* Party defeated modal */}
      {combat?.status === "defeated" && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="w-80 rounded-xl border border-red-800/50 bg-background p-6 shadow-2xl text-center">
            <div className="mb-2 text-4xl">💀</div>
            <h2 className="mb-1 text-xl font-bold text-red-400">Party Defeated</h2>
            <p className="mb-6 text-sm text-muted-foreground">
              Your party has fallen. Do you want to retry this encounter from the beginning?
            </p>
            <button
              onClick={handleRetry}
              disabled={resetting}
              className="w-full rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-50"
            >
              {resetting ? "Resetting…" : "Retry Combat"}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-1 flex-col">
        {!combat ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {/* Combat info — scrollable */}
            <div className="flex-1 overflow-y-auto px-4 py-4">
              <div className="mx-auto max-w-2xl">
                <h2 className="mb-1 text-lg font-bold text-red-400">Combat</h2>
                <p className="mb-6 text-sm text-foreground">{combat.description}</p>

                {/* Initiative order */}
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Initiative — Round {combat.round}
                </h3>
                <ol className="mb-6 space-y-1">
                  {combat.initiative.map((c, i) => (
                    <li
                      key={c.id}
                      className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${
                        i === combat.currentTurnIndex
                          ? "bg-primary/20 font-semibold text-primary"
                          : "text-foreground"
                      }`}
                    >
                      <span className="w-6 text-right text-muted-foreground">
                        {c.initiative}
                      </span>
                      <span
                        className={`h-2 w-2 rounded-full ${
                          c.type === "player" ? "bg-blue-400" : "bg-red-400"
                        }`}
                      />
                      <span>{c.name}</span>
                      {c.surprised && (
                        <span className="text-xs text-yellow-400">(surprised)</span>
                      )}
                    </li>
                  ))}
                </ol>

                {/* Battle map */}
                <CombatMap
                  combat={combat}
                  characters={characters}
                  selectedAction={selectedAction}
                  onTargetEnemy={handleTargetEnemy}
                  activeCharacterName={isMyTurn && mySheet ? mySheet.name : null}
                  speed={mySheet ? parseInt(mySheet.speed) || 30 : 30}
                  onMove={(name, x, y) => {
                    if (combatId) {
                      moveCreature(gameId, combatId, name, x, y);
                    }
                  }}
                />
              </div>
            </div>

            {/* Attack result */}
            {attackResult && (
              <div className={`border-t px-4 py-2 ${attackResult.hit ? "border-green-500/30 bg-green-950/20" : "border-red-500/30 bg-red-950/20"}`}>
                <div className="mx-auto max-w-2xl text-sm">
                  {attackResult.critical ? (
                    <span className="font-bold text-yellow-400">CRITICAL HIT! </span>
                  ) : attackResult.hit ? (
                    <span className="font-bold text-green-400">Hit! </span>
                  ) : (
                    <span className="font-bold text-red-400">Miss! </span>
                  )}
                  <span className="text-muted-foreground">
                    {attackResult.weaponName} vs {attackResult.targetName}:
                    {" "}rolled {attackResult.attackRoll} + {attackResult.hitBonus} = {attackResult.totalAttack}
                    {" "}vs AC {attackResult.targetAC}
                  </span>
                  {attackResult.hit && (
                    <span className="text-foreground">
                      {" "}— {attackResult.totalDamage} damage
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Action bar — pinned to bottom */}
            <div className="border-t border-border px-4 py-3">
              <div className="mx-auto max-w-2xl">
                {isMyTurn && mySheet ? (
                  <CombatActions
                    combat={combat}
                    character={mySheet}
                    selectedAction={selectedAction}
                    actionUsed={actionUsed}
                    onSelectAction={setSelectedAction}
                    onEndTurn={() => {
                      setSelectedAction(null);
                      setActionUsed(false);
                      setAttackResult(null);
                      if (combatId) advanceTurn(gameId, combatId, combat.round, combat.currentTurnIndex);
                    }}
                  />
                ) : currentCombatant?.type === "player" ? (
                  <p className="py-3 text-center text-sm text-muted-foreground">
                    Waiting for {currentCombatant.name} to take their turn...
                  </p>
                ) : currentCombatant?.type === "enemy" ? (
                  <p className="py-3 text-center text-sm text-muted-foreground">
                    {enemyNarration ?? `${currentCombatant.name} is taking their turn...`}
                  </p>
                ) : null}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
