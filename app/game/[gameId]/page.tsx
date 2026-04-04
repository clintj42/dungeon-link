"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext/useAuth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  getGame,
  getGamePlayers,
  saveCharacter,
  getCharacter,
  getGameCharacters,
} from "@/lib/services/gameService";
import {
  parseCharacterSheet,
  type CharacterSheet,
} from "@/lib/services/characterSheetParser";
import CharacterSheetView from "@/components/CharacterSheetView";

export default function GamePage() {
  const params = useParams<{ gameId: string }>();
  const gameId = params.gameId;
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const fileInputRef = useRef<HTMLInputElement>(null);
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
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState("");

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (gameId && user) {
      loadGame();
    }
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
      if (charData) setCharacter(charData);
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
      setCharacter(null);

      const sheet = await parseCharacterSheet(file);
      await saveCharacter(gameId!, user!.uid, sheet);
      setCharacter(sheet);
    } catch (err) {
      console.error("Failed to parse PDF:", err);
      setImportError("Failed to parse the character sheet PDF.");
    } finally {
      setImportLoading(false);
    }
  }

  const isCreator = game.createdBy === user?.uid;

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
            {isCreator ? "You are the host" : "You are a player"}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Players ({players.length})</CardTitle>
            <CardDescription>
              Share the code{" "}
              <span className="font-mono font-bold text-primary">
                {game.gameCode as string}
              </span>{" "}
              to invite others
            </CardDescription>
          </CardHeader>
          <CardContent>
            {players.length === 0 ? (
              <p className="text-sm text-muted-foreground">No players yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {players.map((player, index) => (
                  <li
                    key={player.id}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <span className="flex items-center gap-2">
                      {player.id === user?.uid
                        ? (characterNames[player.id] ?? "You")
                        : (characterNames[player.id] ?? `Player ${index + 1}`)}
                      {!characterNames[player.id] && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          Awaiting character upload
                        </span>
                      )}
                    </span>
                    {player.id === game.createdBy && (
                      <span className="text-xs text-primary">Host</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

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
      </main>
    </div>
  );
}
