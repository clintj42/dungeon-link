"use client";

import { useRef, useState } from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import CharacterSheetView from "@/components/CharacterSheetView";
import { saveCharacter } from "@/lib/services/gameService";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";

interface ImportCharacterStepProps {
  gameId: string;
  userId: string;
  character: CharacterSheet | null;
  onCharacterImported: (character: CharacterSheet) => void;
  onNext: () => void;
}

export default function ImportCharacterStep({
  gameId,
  userId,
  character,
  onCharacterImported,
  onNext,
}: ImportCharacterStepProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState("");

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      setImportError("Please select a PDF file.");
      return;
    }

    try {
      setImportLoading(true);
      setImportError("");

      const { parseCharacterSheet } =
        await import("@/lib/services/characterSheetParser");
      const sheet = await parseCharacterSheet(file);
      await saveCharacter(gameId, userId, sheet);
      onCharacterImported(sheet);
    } catch (err) {
      console.error("Failed to parse PDF:", err);
      setImportError("Failed to parse the character sheet PDF.");
    } finally {
      setImportLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {character ? (
        <Card>
          <CardContent>
            <CharacterSheetView character={character} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Import Character Sheet</CardTitle>
            <CardDescription>
              Select a D&D Beyond character sheet PDF to parse
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              onChange={handleFileChange}
              className="file:mr-4 file:rounded file:border-0 file:bg-primary file:px-4 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90"
            />
            {importLoading && (
              <p className="text-sm text-muted-foreground">
                Parsing character sheet...
              </p>
            )}
            {importError && (
              <p className="text-sm text-destructive">{importError}</p>
            )}
          </CardContent>
        </Card>
      )}

      <Button onClick={onNext} disabled={!character}>
        Next: Upload Avatar Image
      </Button>
    </div>
  );
}
