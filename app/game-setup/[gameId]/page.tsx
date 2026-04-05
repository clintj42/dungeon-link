"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext/useAuth";
import { Button } from "@/components/ui/button";
import {
  getGame,
  getGamePlayers,
  getCharacter,
  getGameCharacters,
} from "@/lib/services/gameService";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";
import ImportCharacterStep from "./ImportCharacterStep";
import PhotoUploadStep from "./PhotoUploadStep";
import LobbyStep from "./LobbyStep";

type Step = "import-character" | "photo-upload" | "lobby";

export default function GameSetupPage() {
  const params = useParams<{ gameId: string }>();
  const gameId = params.gameId;
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<Step>("import-character");
  const [game, setGame] = useState<Record<string, unknown> | null>(null);
  const [players, setPlayers] = useState<Array<{ id: string; userId: string }>>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [character, setCharacter] = useState<CharacterSheet | null>(null);
  const [characterNames, setCharacterNames] = useState<Record<string, string>>(
    {},
  );

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (gameId && user) {
      loadGame();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, user]);

  async function loadGame() {
    try {
      setLoading(true);
      const [gameData, playerData, charData, allChars] = await Promise.all([
        getGame(gameId!),
        getGamePlayers(gameId!),
        getCharacter(gameId!, user!.uid),
        getGameCharacters(gameId!),
      ]);
      setGame(gameData);
      setPlayers(playerData as Array<{ id: string; userId: string }>);
      if (charData) {
        setCharacter(charData);
        setStep(charData.avatarKey ? "lobby" : "photo-upload");
      }
      const names: Record<string, string> = {};
      for (const [uid, char] of Object.entries(allChars)) {
        names[uid] = char.name;
      }
      setCharacterNames(names);
    } catch {
      setError("Failed to load game.");
    } finally {
      setLoading(false);
    }
  }

  if (authLoading || (!user && !authLoading)) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4">
        <p className="text-destructive">{error || "Game not found."}</p>
        <Button variant="ghost" onClick={() => router.push("/")}>
          Back to Games
        </Button>
      </div>
    );
  }

  function handleCharacterImported(sheet: CharacterSheet) {
    setCharacter(sheet);
    setCharacterNames((prev) => ({ ...prev, [user!.uid]: sheet.name }));
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex items-center justify-between border-b border-border px-5 py-3">
        <Button variant="ghost" size="sm" onClick={() => router.push("/")}>
          Back
        </Button>
        <span className="text-sm text-muted-foreground">
          Code: {game.gameCode as string}
        </span>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6">
        <div>
          <h1 className="font-heading text-4xl text-primary">
            {game.name as string}
          </h1>
          <p className="text-sm text-muted-foreground">
            {game.createdBy === user?.uid
              ? "You are the host"
              : "You are a player"}
          </p>
        </div>

        {step === "import-character" && (
          <ImportCharacterStep
            gameId={gameId!}
            userId={user!.uid}
            character={character}
            onCharacterImported={handleCharacterImported}
            onNext={() => setStep("photo-upload")}
          />
        )}

        {step === "photo-upload" && (
          <PhotoUploadStep
            gameId={gameId!}
            userId={user!.uid}
            onNext={() => setStep("lobby")}
            onBack={() => setStep("import-character")}
          />
        )}

        {step === "lobby" && (
          <LobbyStep
            gameId={gameId!}
            gameCode={game.gameCode as string}
            initialPlayers={players}
            initialCharacterNames={characterNames}
            currentUserId={user!.uid}
            hostUserId={game.createdBy as string}
            initialManualKey={(game.manualKey as string) ?? ""}
            initialManualJsonKey={(game.manualJsonKey as string) ?? ""}
          />
        )}
      </main>
    </div>
  );
}
