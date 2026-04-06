"use client";

import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import type { CombatState, EnemyInstance, GridPosition } from "@/lib/services/combatService";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";

interface CombatMapProps {
  combat: CombatState;
  characters: Record<string, CharacterSheet>;
  selectedAction: string | null;
  onTargetEnemy: (enemyId: string) => void;
  /** Name of the character whose turn it is (enables movement). */
  activeCharacterName: string | null;
  /** Speed in feet (e.g. 30). Each cell = 5ft. */
  speed: number;
  onMove: (name: string, x: number, y: number) => void;
}

interface TooltipInfo {
  enemy: EnemyInstance;
  x: number;
  y: number;
}

export function CombatMap({
  combat,
  characters,
  selectedAction,
  onTargetEnemy,
  activeCharacterName,
  speed,
  onMove,
}: CombatMapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<TooltipInfo | null>(null);
  const [movementUsed, setMovementUsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { grid, initiative, enemies } = combat;

  // Reset movement when turn changes — use state to track previous turn
  const turnKey = `${combat.round}-${combat.currentTurnIndex}`;
  const [prevTurnKey, setPrevTurnKey] = useState(turnKey);
  if (prevTurnKey !== turnKey) {
    setPrevTurnKey(turnKey);
    setMovementUsed(0);
    setTooltip(null);
    setError(null);
  }

  const maxCells = Math.floor(speed / 5);
  const cellsRemaining = maxCells - movementUsed;

  const playerNames = useMemo(
    () => new Set(initiative.filter((c) => c.type === "player").map((c) => c.name)),
    [initiative],
  );

  const enemyByName = useMemo(() => {
    const map = new Map<string, EnemyInstance>();
    for (const e of enemies) {
      map.set(e.name, e);
    }
    for (const pos of grid.positions) {
      if (!map.has(pos.name) && !playerNames.has(pos.name)) {
        const baseName = pos.name.replace(/\s+\d+$/, "");
        const match = enemies.find((e) => e.name === baseName);
        if (match) {
          map.set(pos.name, match);
        }
      }
    }
    return map;
  }, [enemies, grid.positions, playerNames]);

  const deadEnemyNames = useMemo(
    () => new Set(enemies.filter((e) => e.currentHp <= 0).map((e) => e.name)),
    [enemies],
  );

  const currentName = initiative[combat.currentTurnIndex]?.name;

  const charByName = useMemo(
    () => new Map(Object.values(characters).map((c) => [c.name, c])),
    [characters],
  );

  const occupiedCells = useMemo(
    () => new Set(grid.positions.map((p) => `${p.x},${p.y}`)),
    [grid.positions],
  );

  const getLayout = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cellSize = Math.floor(
      Math.min(rect.width / grid.width, rect.height / grid.height),
    );
    const offsetX = Math.floor((rect.width - cellSize * grid.width) / 2);
    const offsetY = Math.floor((rect.height - cellSize * grid.height) / 2);
    return { rect, cellSize, offsetX, offsetY };
  }, [grid.width, grid.height]);

  // Hit-test: find creature at a client coordinate
  const hitTestCreature = useCallback(
    (clientX: number, clientY: number): GridPosition | null => {
      const layout = getLayout();
      if (!layout) return null;
      const { rect, cellSize, offsetX, offsetY } = layout;
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const radius = cellSize * 0.35;

      for (const pos of grid.positions) {
        const cx = offsetX + pos.x * cellSize + cellSize / 2;
        const cy = offsetY + pos.y * cellSize + cellSize / 2;
        const dist = Math.sqrt((mx - cx) ** 2 + (my - cy) ** 2);
        if (dist <= radius) return pos;
      }
      return null;
    },
    [getLayout, grid.positions],
  );

  // Hit-test: find which grid cell a client coordinate falls in
  const hitTestCell = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const layout = getLayout();
      if (!layout) return null;
      const { rect, cellSize, offsetX, offsetY } = layout;
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const gx = Math.floor((mx - offsetX) / cellSize);
      const gy = Math.floor((my - offsetY) / cellSize);
      if (gx < 0 || gx >= grid.width || gy < 0 || gy >= grid.height) return null;
      return { x: gx, y: gy };
    },
    [getLayout, grid.width, grid.height],
  );

  function showError(msg: string) {
    setError(msg);
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    errorTimerRef.current = setTimeout(() => setError(null), 2000);
  }

  // Draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const cellSize = Math.floor(
      Math.min(rect.width / grid.width, rect.height / grid.height),
    );
    const offsetX = Math.floor((rect.width - cellSize * grid.width) / 2);
    const offsetY = Math.floor((rect.height - cellSize * grid.height) / 2);

    ctx.clearRect(0, 0, rect.width, rect.height);

    // Highlight reachable cells if it's the active character's turn
    if (activeCharacterName && cellsRemaining > 0) {
      const myPos = grid.positions.find((p) => p.name === activeCharacterName);
      if (myPos) {
        for (let gx = 0; gx < grid.width; gx++) {
          for (let gy = 0; gy < grid.height; gy++) {
            const dist = Math.abs(gx - myPos.x) + Math.abs(gy - myPos.y);
            if (dist > 0 && dist <= cellsRemaining && !occupiedCells.has(`${gx},${gy}`)) {
              ctx.fillStyle = "rgba(59, 130, 246, 0.08)";
              ctx.fillRect(
                offsetX + gx * cellSize,
                offsetY + gy * cellSize,
                cellSize,
                cellSize,
              );
            }
          }
        }
      }
    }

    // Grid lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= grid.width; x++) {
      ctx.beginPath();
      ctx.moveTo(offsetX + x * cellSize, offsetY);
      ctx.lineTo(offsetX + x * cellSize, offsetY + grid.height * cellSize);
      ctx.stroke();
    }
    for (let y = 0; y <= grid.height; y++) {
      ctx.beginPath();
      ctx.moveTo(offsetX, offsetY + y * cellSize);
      ctx.lineTo(offsetX + grid.width * cellSize, offsetY + y * cellSize);
      ctx.stroke();
    }

    const selectedEnemyName = tooltip?.enemy.name;

    for (const pos of grid.positions) {
      const cx = offsetX + pos.x * cellSize + cellSize / 2;
      const cy = offsetY + pos.y * cellSize + cellSize / 2;
      const radius = cellSize * 0.35;

      const isPlayer = playerNames.has(pos.name);
      const isDead = !isPlayer && deadEnemyNames.has(pos.name);
      const isCurrent = pos.name === currentName;
      const isSelected = pos.name === selectedEnemyName;
      const isTargetable = !!selectedAction && !isPlayer && !isDead;

      // Current turn ring
      if (isCurrent) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Targetable glow
      if (isTargetable) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 3, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(168, 85, 247, 0.4)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Selected ring
      if (isSelected && !isTargetable) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 3, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Dot
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      if (isDead) {
        ctx.fillStyle = "rgba(127, 29, 29, 0.5)";
      } else if (isPlayer) {
        ctx.fillStyle = "#3b82f6";
      } else {
        ctx.fillStyle = "#ef4444";
      }
      ctx.fill();

      // Label
      const label = pos.name.length > 10 ? pos.name.slice(0, 9) + "…" : pos.name;
      ctx.fillStyle = "white";
      ctx.font = `bold ${Math.max(10, cellSize * 0.22)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, cx, cy);

      // Health bar above dots
      let hpRatio: number | null = null;
      let barBgColor: string;

      if (isPlayer) {
        const char = charByName.get(pos.name);
        if (char && char.maxHp > 0) {
          hpRatio = char.currentHp / char.maxHp;
        }
        barBgColor = "rgba(29, 78, 127, 0.6)";
      } else {
        const enemy = enemyByName.get(pos.name);
        if (enemy) {
          hpRatio = enemy.currentHp / enemy.maxHp;
        }
        barBgColor = "rgba(127, 29, 29, 0.6)";
      }

      if (hpRatio !== null) {
        const barWidth = radius * 2;
        const barHeight = Math.max(3, cellSize * 0.06);
        const barX = cx - barWidth / 2;
        const barY = cy - radius - barHeight - 4;

        ctx.fillStyle = barBgColor;
        ctx.beginPath();
        ctx.roundRect(barX, barY, barWidth, barHeight, barHeight / 2);
        ctx.fill();

        if (hpRatio > 0) {
          if (isPlayer) {
            ctx.fillStyle = hpRatio > 0.5 ? "#3b82f6" : hpRatio > 0.25 ? "#f97316" : "#fbbf24";
          } else {
            ctx.fillStyle = hpRatio > 0.5 ? "#ef4444" : hpRatio > 0.25 ? "#f97316" : "#fbbf24";
          }
          ctx.beginPath();
          ctx.roundRect(barX, barY, barWidth * hpRatio, barHeight, barHeight / 2);
          ctx.fill();
        }
      }
    }
  }, [combat, grid, initiative, enemies, tooltip, selectedAction, playerNames, deadEnemyNames, currentName, activeCharacterName, cellsRemaining, movementUsed, occupiedCells, charByName, enemyByName]);

  function handleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    handleTap(e.clientX, e.clientY);
  }

  function handleTouch(e: React.TouchEvent<HTMLCanvasElement>) {
    if (e.touches.length !== 1) return;
    e.preventDefault();
    handleTap(e.touches[0].clientX, e.touches[0].clientY);
  }

  function handleTap(clientX: number, clientY: number) {
    // First check if we tapped a creature
    const creaturePos = hitTestCreature(clientX, clientY);

    if (creaturePos) {
      const enemy = enemyByName.get(creaturePos.name);
      const isPlayer = playerNames.has(creaturePos.name);

      // Targeting an enemy with a selected action
      if (selectedAction && enemy && !isPlayer && enemy.currentHp > 0) {
        setTooltip(null);
        onTargetEnemy(enemy.id);
        return;
      }

      // Toggle tooltip for enemies
      if (enemy && !isPlayer) {
        const layout = getLayout();
        if (!layout) return;
        const { cellSize, offsetX, offsetY } = layout;
        const dotCenterX = offsetX + creaturePos.x * cellSize + cellSize / 2;
        const dotTopY = offsetY + creaturePos.y * cellSize;

        if (tooltip?.enemy.name === enemy.name) {
          setTooltip(null);
        } else {
          setTooltip({ enemy, x: dotCenterX, y: dotTopY });
        }
        return;
      }

      // Tapped own dot or another player — dismiss tooltip
      setTooltip(null);
      return;
    }

    // Tapped empty space — try to move if it's our turn
    setTooltip(null);

    if (!activeCharacterName) return;

    const cell = hitTestCell(clientX, clientY);
    if (!cell) return;

    // Can't move to an occupied cell
    if (occupiedCells.has(`${cell.x},${cell.y}`)) return;

    const myPos = grid.positions.find((p) => p.name === activeCharacterName);
    if (!myPos) return;

    // Manhattan distance (D&D grid movement)
    const dist = Math.abs(cell.x - myPos.x) + Math.abs(cell.y - myPos.y);

    if (dist > cellsRemaining) {
      const cellsShort = dist - cellsRemaining;
      showError(`Too far! ${cellsShort * 5}ft beyond your remaining movement (${cellsRemaining * 5}ft left)`);
      return;
    }

    setMovementUsed((prev) => prev + dist);
    onMove(activeCharacterName, cell.x, cell.y);
  }

  return (
    <div ref={containerRef} className="relative">
      <canvas
        ref={canvasRef}
        className="w-full rounded-lg border border-border bg-background"
        style={{ aspectRatio: `${grid.width} / ${grid.height}` }}
        onClick={handleClick}
        onTouchStart={handleTouch}
      />

      {/* Movement remaining indicator */}
      {activeCharacterName && (
        <div className="absolute right-2 top-2 rounded bg-background/80 px-2 py-1 text-xs text-muted-foreground backdrop-blur">
          Movement: {cellsRemaining * 5}ft / {speed}ft
        </div>
      )}

      {/* Error toast */}
      {error && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-lg border border-red-500/30 bg-red-950/90 px-4 py-2 text-sm text-red-400 shadow-lg">
          {error}
        </div>
      )}

      {/* Tooltip */}
      {tooltip && (
        <div
          className="absolute z-50 w-48 rounded-lg border border-border bg-popover px-3 py-2 shadow-lg"
          style={{
            left: tooltip.x,
            top: tooltip.y - 8,
            transform: "translate(-50%, -100%)",
          }}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">{tooltip.enemy.name}</span>
            <span className="text-xs text-muted-foreground">AC {tooltip.enemy.armorClass}</span>
          </div>
          <div className="mt-1 h-1.5 w-full rounded-full bg-red-950">
            <div
              className="h-1.5 rounded-full bg-red-500 transition-all"
              style={{
                width: `${(tooltip.enemy.currentHp / tooltip.enemy.maxHp) * 100}%`,
              }}
            />
          </div>
          <span className="text-xs text-muted-foreground">
            {tooltip.enemy.currentHp}/{tooltip.enemy.maxHp} HP
          </span>
          {tooltip.enemy.attacks.length > 0 && (
            <div className="mt-1.5 border-t border-border pt-1.5">
              {tooltip.enemy.attacks.map((atk) => (
                <p key={atk.name} className="text-xs text-muted-foreground">
                  {atk.name}: +{atk.hit_bonus} / {atk.damage} {atk.damage_type}
                </p>
              ))}
            </div>
          )}
          {tooltip.enemy.conditions.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {tooltip.enemy.conditions.map((c) => (
                <span key={c} className="rounded bg-yellow-900/50 px-1.5 py-0.5 text-xs text-yellow-400">
                  {c}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
