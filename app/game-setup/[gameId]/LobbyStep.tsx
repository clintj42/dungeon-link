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
import {
  saveGameManualKey,
  subscribeToCharacters,
  subscribeToGame,
  subscribeToPlayers,
} from "@/lib/services/gameService";

interface Player {
  id: string;
  userId: string;
}

interface LobbyStepProps {
  gameId: string;
  gameCode: string;
  initialPlayers: Player[];
  initialCharacterNames: Record<string, string>;
  currentUserId: string;
  hostUserId: string;
  initialManualKey: string;
  initialManualJsonKey: string;
}

export default function LobbyStep({
  gameId,
  gameCode,
  initialPlayers,
  initialCharacterNames,
  currentUserId,
  hostUserId,
  initialManualKey,
  initialManualJsonKey,
}: LobbyStepProps) {
  const router = useRouter();
  const isHost = currentUserId === hostUserId;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [players, setPlayers] = useState<Player[]>(initialPlayers);
  const [characterNames, setCharacterNames] = useState<Record<string, string>>(
    initialCharacterNames,
  );
  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({});

  // Track which avatarKeys we've already fetched URLs for
  const fetchedAvatarKeysRef = useRef<Record<string, string>>({});

  // Redirect all players when the game starts, and track module processing
  useEffect(() => {
    const unsub = subscribeToGame(gameId, (data) => {
      if (data.isStarted) {
        router.push(`/game/${gameId}`);
      }
      if (data.manualJsonKey) {
        setModuleProcessed(true);
      }
    });
    return unsub;
  }, [gameId, router]);

  // Real-time player subscription
  useEffect(() => {
    const unsub = subscribeToPlayers(gameId, (livePlayers) => {
      setPlayers(livePlayers);
    });
    return unsub;
  }, [gameId]);

  // Real-time character subscription
  useEffect(() => {
    const unsub = subscribeToCharacters(gameId, (chars) => {
      const names: Record<string, string> = {};
      for (const [uid, char] of Object.entries(chars)) {
        names[uid] = char.name;
      }
      setCharacterNames(names);

      // Fetch avatar URLs for any new/changed avatarKeys
      for (const [uid, char] of Object.entries(chars)) {
        if (
          char.avatarKey &&
          fetchedAvatarKeysRef.current[uid] !== char.avatarKey
        ) {
          fetchedAvatarKeysRef.current[uid] = char.avatarKey;
          fetch(`/api/avatar/download-url?gameId=${gameId}&userId=${uid}`)
            .then((res) => res.json())
            .then(({ url }) => {
              setAvatarUrls((prev) => ({ ...prev, [uid]: url }));
            });
        }
      }
    });
    return unsub;
  }, [gameId]);

  const [manualFileName, setManualFileName] = useState("");
  const [manualSaved, setManualSaved] = useState(!!initialManualKey);
  const [uploadingManual, setUploadingManual] = useState(false);
  const [manualError, setManualError] = useState("");
  const [processingModule, setProcessingModule] = useState(false);
  const [moduleProcessed, setModuleProcessed] = useState(!!initialManualJsonKey);
  const [processError, setProcessError] = useState("");
  const [startingGame, setStartingGame] = useState(false);
  const [startError, setStartError] = useState("");

  const allPlayersReady =
    players.length > 0 &&
    players.every((p) => characterNames[p.id] !== undefined);

  const canStartGame = allPlayersReady;

  async function handleManualFileChange(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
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

  async function handleProcessModule() {
    try {
      setProcessingModule(true);
      setProcessError("");
      const res = await fetch("/api/prepare-module", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId }),
      });
      if (!res.ok) throw new Error();
      setModuleProcessed(true);
    } catch {
      setProcessError("Failed to process module. Please try again.");
    } finally {
      setProcessingModule(false);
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
            <CardDescription>Upload the D&D game manual PDF</CardDescription>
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
            {manualSaved && (
              <Button
                disabled={processingModule}
                onClick={handleProcessModule}
              >
                {processingModule ? "Processing..." : "Process"}
              </Button>
            )}
            {manualError && (
              <p className="text-sm text-destructive">{manualError}</p>
            )}
            {processError && (
              <p className="text-sm text-destructive">{processError}</p>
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
                      // eslint-disable-next-line @next/next/no-img-element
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
