"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";
import type { CombatState } from "@/lib/services/combatService";
import { Swords, Sparkles, Zap, Wind, Shield, EyeOff, HandHelping, ChevronRight } from "lucide-react";

type Tab = "attacks" | "spells" | "actions";

interface CombatActionsProps {
  combat: CombatState;
  character: CharacterSheet;
  selectedAction: string | null;
  actionUsed: boolean;
  onSelectAction: (action: string | null) => void;
  onEndTurn: () => void;
}

export function CombatActions({ combat, character, selectedAction, actionUsed, onSelectAction, onEndTurn }: CombatActionsProps) {
  const [activeTab, setActiveTab] = useState<Tab>("attacks");
  const [usedBonusAction, setUsedBonusAction] = useState(false);

  const currentCombatant = combat.initiative[combat.currentTurnIndex];
  const isSurprised = currentCombatant?.surprised && combat.round === 1;

  const preparedSpells = character.spells.filter((s) => s.prepared);

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: "attacks", label: "Attacks", icon: <Swords className="h-4 w-4" />, count: character.weapons.length + 1 },
    { key: "spells", label: "Spells", icon: <Sparkles className="h-4 w-4" />, count: preparedSpells.length },
    { key: "actions", label: "Actions", icon: <Zap className="h-4 w-4" /> },
  ];

  function handleAttack(weaponName: string) {
    if (actionUsed) return;
    onSelectAction(`attack:${weaponName}`);
  }

  function handleSpell(spellName: string) {
    if (actionUsed) return;
    onSelectAction(`spell:${spellName}`);
  }

  function handleStandardAction(actionName: string) {
    if (actionUsed) return;
    onSelectAction(null);
    // TODO: call backend
  }

  function handleEndTurn() {
    setUsedBonusAction(false);
    onSelectAction(null);
    setActiveTab("attacks");
    onEndTurn();
  }

  if (isSurprised) {
    return (
      <div className="rounded-xl border border-yellow-500/30 bg-yellow-950/20 px-4 py-3">
        <p className="text-sm text-yellow-400">
          {currentCombatant.name} is surprised and cannot act this turn.
        </p>
        <Button
          onClick={handleEndTurn}
          variant="outline"
          size="sm"
          className="mt-2"
        >
          End Turn <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Prompt to select target */}
      {selectedAction && (
        <p className="text-xs text-primary">Select a target above</p>
      )}

      {/* Tab bar */}
      <div className="flex gap-1 rounded-lg bg-muted p-1">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.icon}
            {tab.label}
            {tab.count !== undefined && (
              <span className={`text-xs ${activeTab === tab.key ? "text-muted-foreground" : "text-muted-foreground/60"}`}>
                ({tab.count})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Action used indicator */}
      {actionUsed && (
        <p className="text-xs text-yellow-400">Action used this turn</p>
      )}

      {/* Tab content */}
      <div className="min-h-[80px]">
        {/* Attacks tab */}
        {activeTab === "attacks" && (
          <div className="flex flex-wrap gap-2">
            {character.weapons.map((weapon) => (
              <Button
                key={weapon.name}
                variant={selectedAction === `attack:${weapon.name}` ? "default" : "outline"}
                size="sm"
                disabled={actionUsed}
                onClick={() =>
                  selectedAction === `attack:${weapon.name}`
                    ? onSelectAction(null)
                    : handleAttack(weapon.name)
                }
                className="gap-2"
              >
                <Swords className="h-3.5 w-3.5" />
                <span>{weapon.name}</span>
                <span className="text-xs text-muted-foreground">
                  {weapon.hit} / {weapon.damage}
                </span>
              </Button>
            ))}
            <Button
              variant={selectedAction === "attack:Unarmed Strike" ? "default" : "outline"}
              size="sm"
              disabled={actionUsed}
              onClick={() =>
                selectedAction === "attack:Unarmed Strike"
                  ? onSelectAction(null)
                  : handleAttack("Unarmed Strike")
              }
              className="gap-2"
            >
              <Swords className="h-3.5 w-3.5" />
              Unarmed Strike
              <span className="text-xs text-muted-foreground">
                +{character.abilityModifiers.strength} / 1+{character.abilityModifiers.strength}
              </span>
            </Button>
          </div>
        )}

        {/* Spells tab */}
        {activeTab === "spells" && (
          <div>
            {preparedSpells.length === 0 ? (
              <p className="text-sm text-muted-foreground">No spells prepared</p>
            ) : (
              <>
                {character.spellcastingAbility && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    Spell Save DC {character.spellSaveDC} / Attack +{character.spellAttackBonus}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {preparedSpells.map((spell) => (
                    <Button
                      key={spell.name}
                      variant={selectedAction === `spell:${spell.name}` ? "default" : "outline"}
                      size="sm"
                      disabled={actionUsed}
                      onClick={() =>
                        selectedAction === `spell:${spell.name}`
                          ? onSelectAction(null)
                          : handleSpell(spell.name)
                      }
                      className="gap-2"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {spell.name}
                      {spell.level > 0 && (
                        <span className="text-xs text-muted-foreground">
                          Lvl {spell.level}
                        </span>
                      )}
                    </Button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Actions tab */}
        {activeTab === "actions" && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={actionUsed} onClick={() => handleStandardAction("dash")} className="gap-1.5">
              <Wind className="h-3.5 w-3.5" /> Dash
            </Button>
            <Button variant="outline" size="sm" disabled={actionUsed} onClick={() => handleStandardAction("dodge")} className="gap-1.5">
              <Shield className="h-3.5 w-3.5" /> Dodge
            </Button>
            <Button variant="outline" size="sm" disabled={actionUsed} onClick={() => handleStandardAction("disengage")} className="gap-1.5">
              Disengage
            </Button>
            <Button variant="outline" size="sm" disabled={actionUsed} onClick={() => handleStandardAction("hide")} className="gap-1.5">
              <EyeOff className="h-3.5 w-3.5" /> Hide
            </Button>
            <Button variant="outline" size="sm" disabled={actionUsed} onClick={() => handleStandardAction("help")} className="gap-1.5">
              <HandHelping className="h-3.5 w-3.5" /> Help
            </Button>
          </div>
        )}
      </div>

      {/* End Turn */}
      <div className="flex justify-end">
        <Button onClick={handleEndTurn} size="sm" className="gap-1.5">
          End Turn <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
