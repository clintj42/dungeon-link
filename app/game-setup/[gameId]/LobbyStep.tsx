"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { saveGameManualKey, getGameCharacters } from "@/lib/services/gameService";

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
  initialManualKey: string;
}

export default function LobbyStep({
  gameId,
  gameCode,
  players,
  characterNames,
  currentUserId,
  hostUserId,
  initialManualKey,
}: LobbyStepProps) {
  const router = useRouter();
  const isHost = currentUserId === hostUserId;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (players.length === 0) return;
    async function fetchAvatars() {
      const chars = await getGameCharacters(gameId);
      const entries = await Promise.all(
        players
          .filter((p) => chars[p.id]?.avatarKey)
          .map(async (p) => {
            const res = await fetch(
              `/api/avatar/download-url?gameId=${gameId}&userId=${p.id}`,
            );
            const { url } = await res.json();
            return [p.id, url] as const;
          }),
      );
      setAvatarUrls(Object.fromEntries(entries));
    }
    fetchAvatars();
  }, [gameId, players]);

  const [manualFileName, setManualFileName] = useState("");
  const [manualSaved, setManualSaved] = useState(!!initialManualKey);
  const [uploadingManual, setUploadingManual] = useState(false);
  const [manualError, setManualError] = useState("");
  const [startingGame, setStartingGame] = useState(false);
  const [startError, setStartError] = useState("");

  const allPlayersReady =
    players.length > 0 &&
    players.every((p) => characterNames[p.id] !== undefined);

  const canStartGame = allPlayersReady && manualSaved;

  async function handleManualFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setManualFileName(file.name);
    setManualSaved(false);
    setManualError("");
    setUploadingManual(true);
    try {
      const res = await fetch("/api/manual/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId }),
      });
      const { url, key } = await res.json();
      await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/pdf" },
        body: file,
      });
      await saveGameManualKey(gameId, key);
      setManualSaved(true);
    } catch {
      setManualError("Upload failed. Please try again.");
    } finally {
      setUploadingManual(false);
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
              Upload the D&D game manual PDF
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                disabled={uploadingManual}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadingManual ? "Uploading..." : "Choose PDF"}
              </Button>
              <span className="text-sm text-muted-foreground">
                {uploadingManual
                  ? `Uploading ${manualFileName}…`
                  : manualSaved
                    ? manualFileName || "Manual uploaded"
                    : "No file chosen"}
              </span>
              {manualSaved && (
                <span className="text-sm text-primary">Saved</span>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={handleManualFileChange}
              />
            </div>
            {manualError && (
              <p className="text-sm text-destructive">{manualError}</p>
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
                  className="flex items-center justify-between rounded-lg border border-border px-4 py-3 text-sm"
                >
                  <span className="flex items-center gap-3">
                    {avatarUrls[player.id] ? (
                      <img
                        src={avatarUrls[player.id]}
                        alt="avatar"
                        className="h-14 w-14 rounded-full object-cover"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-full bg-muted" />
                    )}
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
