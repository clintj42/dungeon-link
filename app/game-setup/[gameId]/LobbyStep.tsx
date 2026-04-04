"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveGameManualUrl } from "@/lib/services/gameService";

interface Player {
  id: string;
  userId: string;
}

interface LobbyStepProps {
  gameId: string;
  gameCode: string;
  players: Player[];
  characterNames: Record<string, string>;
  currentUserId: string;
  hostUserId: string;
  initialManualUrl: string;
}

export default function LobbyStep({
  gameId,
  gameCode,
  players,
  characterNames,
  currentUserId,
  hostUserId,
  initialManualUrl,
}: LobbyStepProps) {
  const router = useRouter();
  const isHost = currentUserId === hostUserId;
  const [manualUrl, setManualUrl] = useState(initialManualUrl);
  const [manualUrlSaved, setManualUrlSaved] = useState(!!initialManualUrl);
  const [savingUrl, setSavingUrl] = useState(false);
  const [urlError, setUrlError] = useState("");
  const [startingGame, setStartingGame] = useState(false);
  const [startError, setStartError] = useState("");

  const allPlayersReady =
    players.length > 0 &&
    players.every((p) => characterNames[p.id] !== undefined);

  const canStartGame = allPlayersReady && manualUrlSaved;

  async function handleSaveManualUrl() {
    if (!manualUrl.trim()) {
      setUrlError("Please enter a URL.");
      return;
    }
    try {
      setSavingUrl(true);
      setUrlError("");
      await saveGameManualUrl(gameId, manualUrl.trim());
      setManualUrlSaved(true);
    } catch {
      setUrlError("Failed to save the URL.");
    } finally {
      setSavingUrl(false);
    }
  }

  async function handleStartGame() {
    try {
      setStartingGame(true);
      setStartError("");
      const res = await fetch("/api/start-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId }),
      });
      if (!res.ok) throw new Error();
      router.push(`/game/${gameId}`);
    } catch {
      setStartError("Failed to start the game.");
      setStartingGame(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {isHost && (
        <Card>
          <CardHeader>
            <CardTitle>Game Manual</CardTitle>
            <CardDescription>
              Provide a URL to the D&D game manual PDF
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex gap-2">
              <Input
                type="url"
                placeholder="https://..."
                value={manualUrl}
                onChange={(e) => {
                  setManualUrl(e.target.value);
                  setManualUrlSaved(false);
                }}
              />
              <Button
                onClick={handleSaveManualUrl}
                disabled={savingUrl || !manualUrl.trim()}
                variant={manualUrlSaved ? "outline" : "default"}
              >
                {manualUrlSaved ? "Saved" : savingUrl ? "Saving..." : "Save"}
              </Button>
            </div>
            {urlError && (
              <p className="text-sm text-destructive">{urlError}</p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Players ({players.length})</CardTitle>
          <CardDescription>
            Share the code{" "}
            <span className="font-mono font-bold text-primary">{gameCode}</span>{" "}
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
                    {player.id === currentUserId
                      ? (characterNames[player.id] ?? "You")
                      : (characterNames[player.id] ?? `Player ${index + 1}`)}
                    {!characterNames[player.id] && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        Awaiting character upload
                      </span>
                    )}
                  </span>
                  {player.id === hostUserId && (
                    <span className="text-xs text-primary">Host</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {isHost && (
        <>
          {startError && (
            <p className="text-sm text-destructive">{startError}</p>
          )}
          <Button
            size="lg"
            className="w-full"
            disabled={!canStartGame || startingGame}
            onClick={handleStartGame}
          >
            {startingGame ? "Starting..." : "Start Game"}
          </Button>
        </>
      )}
    </div>
  );
}
