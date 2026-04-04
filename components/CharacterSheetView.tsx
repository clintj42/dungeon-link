import type { CharacterSheet } from "@/lib/services/characterSheetParser";

function AbilityScore({
  label,
  score,
  modifier,
}: {
  label: string;
  score: number;
  modifier: number;
}) {
  const modStr = modifier >= 0 ? `+${modifier}` : `${modifier}`;
  return (
    <div className="flex flex-col items-center rounded-lg border border-border bg-card px-3 py-2">
      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span className="text-2xl font-bold text-primary">{modStr}</span>
      <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium">
        {score}
      </span>
    </div>
  );
}

function StatBox({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-border bg-card px-4 py-2">
      <span className="text-lg font-bold text-primary">{value}</span>
      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="border-b border-primary pb-1 text-sm font-bold uppercase tracking-wider text-primary">
      {children}
    </h3>
  );
}

function SkillRow({
  name,
  value,
}: {
  name: string;
  value: number;
}) {
  const valStr = value >= 0 ? `+${value}` : `${value}`;
  return (
    <div className="flex items-center justify-between py-0.5 text-sm">
      <span>{name}</span>
      <span className="font-mono font-medium">{valStr}</span>
    </div>
  );
}

export default function CharacterSheetView({
  character,
}: {
  character: CharacterSheet;
}) {
  const abilities = [
    { label: "STR", score: character.abilityScores.strength, modifier: character.abilityModifiers.strength },
    { label: "DEX", score: character.abilityScores.dexterity, modifier: character.abilityModifiers.dexterity },
    { label: "CON", score: character.abilityScores.constitution, modifier: character.abilityModifiers.constitution },
    { label: "INT", score: character.abilityScores.intelligence, modifier: character.abilityModifiers.intelligence },
    { label: "WIS", score: character.abilityScores.wisdom, modifier: character.abilityModifiers.wisdom },
    { label: "CHA", score: character.abilityScores.charisma, modifier: character.abilityModifiers.charisma },
  ];

  const profBonusStr =
    character.proficiencyBonus >= 0
      ? `+${character.proficiencyBonus}`
      : `${character.proficiencyBonus}`;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-primary pb-3">
        <div>
          <h2 className="font-heading text-3xl font-bold text-primary">
            {character.name}
          </h2>
          <p className="text-sm text-muted-foreground">
            Level {character.level} {character.species} {character.class} —{" "}
            {character.background}
          </p>
          {character.playerName && (
            <p className="text-xs text-muted-foreground">
              Player: {character.playerName}
            </p>
          )}
        </div>
        <div className="rounded-lg border border-border bg-muted px-3 py-1 text-center">
          <span className="text-xs text-muted-foreground">Proficiency</span>
          <p className="text-lg font-bold text-primary">{profBonusStr}</p>
        </div>
      </div>

      {/* Top row: Ability Scores + Combat Stats */}
      <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
        {/* Ability Scores column */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-1">
          {abilities.map((a) => (
            <AbilityScore key={a.label} {...a} />
          ))}
        </div>

        {/* Right side content */}
        <div className="flex flex-col gap-6">
          {/* Combat stats row */}
          <div className="flex flex-wrap gap-3">
            <StatBox label="Armor Class" value={character.armorClass} />
            <StatBox
              label="Initiative"
              value={
                character.initiative >= 0
                  ? `+${character.initiative}`
                  : `${character.initiative}`
              }
            />
            <StatBox label="Speed" value={character.speed || "30 ft"} />
            <StatBox label="Hit Points" value={`${character.currentHp} / ${character.maxHp}`} />
            <StatBox label="Hit Dice" value={character.hitDice || "—"} />
          </div>

          {/* Saving Throws + Skills side by side */}
          <div className="grid gap-6 md:grid-cols-2">
            {/* Saving Throws */}
            <div className="flex flex-col gap-2">
              <SectionHeader>Saving Throws</SectionHeader>
              <div className="flex flex-col">
                {Object.entries(character.savingThrows).map(([name, val]) => (
                  <SkillRow key={name} name={name} value={val} />
                ))}
              </div>
            </div>

            {/* Skills */}
            <div className="flex flex-col gap-2">
              <SectionHeader>Skills</SectionHeader>
              <div className="flex flex-col">
                {Object.entries(character.skills).map(([name, val]) => (
                  <SkillRow key={name} name={name} value={val} />
                ))}
              </div>
            </div>
          </div>

          {/* Passive senses */}
          <div className="flex flex-wrap gap-3">
            <StatBox label="Passive Perception" value={character.passivePerception} />
            <StatBox label="Passive Insight" value={character.passiveInsight} />
            <StatBox label="Passive Investigation" value={character.passiveInvestigation} />
          </div>
        </div>
      </div>

      {/* Weapons */}
      {character.weapons.length > 0 && (
        <div className="flex flex-col gap-2">
          <SectionHeader>Weapons</SectionHeader>
          <div className="overflow-x-auto">
            <table className="min-w-100 w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="pb-1 pr-4">Name</th>
                  <th className="pb-1 pr-4">Hit</th>
                  <th className="pb-1 pr-4">Damage</th>
                  <th className="pb-1">Notes</th>
                </tr>
              </thead>
              <tbody>
                {character.weapons.map((w, i) => (
                  <tr key={i} className="border-b border-border/50">
                    <td className="py-1 pr-4 font-medium">{w.name}</td>
                    <td className="py-1 pr-4 font-mono">{w.hit}</td>
                    <td className="py-1 pr-4 font-mono">{w.damage}</td>
                    <td className="py-1 text-muted-foreground">{w.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Proficiencies */}
      <div className="flex flex-col gap-2">
        <SectionHeader>Proficiencies & Languages</SectionHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["Armor", character.proficiencies.armor],
              ["Weapons", character.proficiencies.weapons],
              ["Tools", character.proficiencies.tools],
              ["Languages", character.proficiencies.languages],
            ] as [string, string[]][]
          ).map(([label, items]) =>
            items.length > 0 ? (
              <div key={label}>
                <span className="text-xs font-bold uppercase text-muted-foreground">
                  {label}
                </span>
                <p className="text-sm">{items.join(", ")}</p>
              </div>
            ) : null,
          )}
        </div>
      </div>

      {/* Equipment */}
      {character.equipment.length > 0 && (
        <div className="flex flex-col gap-2">
          <SectionHeader>Equipment</SectionHeader>
          <div className="flex items-center gap-2 pb-1">
            <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
              {character.gold} GP
            </span>
          </div>
          <div className="grid gap-x-6 gap-y-0.5 text-sm sm:grid-cols-2">
            {character.equipment.map((eq, i) => (
              <div key={i} className="flex justify-between border-b border-border/30 py-0.5">
                <span>
                  {eq.qty > 1 && (
                    <span className="font-mono text-muted-foreground">
                      {eq.qty}x{" "}
                    </span>
                  )}
                  {eq.name}
                </span>
                <span className="text-xs text-muted-foreground">{eq.weight}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Features */}
      {character.features.length > 0 && (
        <div className="flex flex-col gap-2">
          <SectionHeader>Features & Traits</SectionHeader>
          <ul className="flex flex-col gap-1 text-sm">
            {character.features.map((feat, i) => (
              <li key={i} className="rounded bg-muted/50 px-3 py-1.5">
                {feat}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Spells */}
      {character.spells.length > 0 && (
        <div className="flex flex-col gap-2">
          <SectionHeader>Spellcasting</SectionHeader>
          <div className="flex flex-wrap gap-3 pb-2">
            {character.spellcastingAbility && (
              <StatBox label="Ability" value={character.spellcastingAbility} />
            )}
            {character.spellSaveDC > 0 && (
              <StatBox label="Save DC" value={character.spellSaveDC} />
            )}
            {character.spellAttackBonus !== 0 && (
              <StatBox
                label="Attack Bonus"
                value={
                  character.spellAttackBonus >= 0
                    ? `+${character.spellAttackBonus}`
                    : `${character.spellAttackBonus}`
                }
              />
            )}
            {Object.entries(character.spellSlots).map(([level, slots]) => (
              <StatBox key={level} label={`Level ${level} Slots`} value={slots} />
            ))}
          </div>
          <div className="grid gap-1 text-sm sm:grid-cols-2">
            {character.spells.map((spell, i) => (
              <div
                key={i}
                className="flex items-center gap-2 rounded border border-border/50 px-2 py-1"
              >
                {spell.prepared && (
                  <span className="h-2 w-2 rounded-full bg-primary" title="Prepared" />
                )}
                <span className={spell.prepared ? "font-medium" : "text-muted-foreground"}>
                  {spell.name}
                </span>
                {spell.source && (
                  <span className="ml-auto text-[10px] text-muted-foreground">
                    {spell.source}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      {(character.actions || character.bonusActions) && (
        <div className="flex flex-col gap-4">
          {character.actions && (
            <div className="flex flex-col gap-2">
              <SectionHeader>Actions</SectionHeader>
              <p className="whitespace-pre-wrap text-sm">{character.actions}</p>
            </div>
          )}
          {character.bonusActions && (
            <div className="flex flex-col gap-2">
              <SectionHeader>Bonus Actions</SectionHeader>
              <p className="whitespace-pre-wrap text-sm">{character.bonusActions}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
