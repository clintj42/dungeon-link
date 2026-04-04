"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { createGame, joinGameByCode, getUserGames } from "@/lib/services/gameService";

export default function HomePage() {
  const { user, logout, loading } = useAuth();
  const router = useRouter();

  const [gameName, setGameName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [games, setGames] = useState<
    Array<{ id: string; name: string; gameCode: string; createdBy: string; isCreator: boolean; isStarted: boolean }>
  >([]);
  const [gamesLoading, setGamesLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [user, loading, router]);

  useEffect(() => {
    if (user) {
      loadGames();
    }
  }, [user]);

  async function loadGames() {
    try {
      setGamesLoading(true);
      const result = await getUserGames(user!.uid);
      setGames(result);
    } catch {
      setError("Failed to load games.");
    } finally {
      setGamesLoading(false);
    }
  }

  async function handleCreateGame(e: React.FormEvent) {
    e.preventDefault();
    if (!gameName.trim()) return;
    setError("");

    try {
      await createGame(gameName.trim(), user!.uid);
      setGameName("");
      await loadGames();
    } catch {
      setError("Failed to create game.");
    }
  }

  async function handleJoinGame(e: React.FormEvent) {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setError("");

    try {
      await joinGameByCode(joinCode.trim(), user!.uid);
      setJoinCode("");
      await loadGames();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join game.");
    }
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex items-center justify-between border-b border-border px-5 py-3">
        <span className="text-sm text-muted-foreground">
          Signed in as {user?.email ?? user?.displayName}
        </span>
        <Button variant="ghost" size="sm" onClick={logout}>
          Sign Out
        </Button>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
        <h1 className="font-heading text-4xl text-primary">Your Games</h1>

        {error && (
          <p className="text-sm text-destructive">{error}</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Create a Game</CardTitle>
              <CardDescription>Host a new dungeon for your party</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateGame} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="game-name">Game Name</Label>
                  <Input
                    id="game-name"
                    placeholder="Campaign of Doom"
                    value={gameName}
                    onChange={(e) => setGameName(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={!gameName.trim()}>
                  Create Game
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Join a Game</CardTitle>
              <CardDescription>Enter a code to join an existing game</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleJoinGame} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="join-code">Game Code</Label>
                  <Input
                    id="join-code"
                    placeholder="XKCD42"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    maxLength={6}
                  />
                </div>
                <Button type="submit" variant="secondary" disabled={!joinCode.trim()}>
                  Join Game
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <Separator />

        {gamesLoading ? (
          <p className="text-sm text-muted-foreground">Loading games...</p>
        ) : games.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No games yet. Create one or join with a code!
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {games.map((game) => (
              <Card
                key={game.id}
                className="cursor-pointer transition-colors hover:bg-muted/50"
                onClick={() => router.push(game.isStarted ? `/game/${game.id}` : `/game-setup/${game.id}`)}
              >
                <CardContent className="flex items-center justify-between">
                  <div>
                    <p className="font-heading text-base font-medium">{game.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Code: {game.gameCode}
                      {game.isCreator && " — Host"}
                    </p>
                  </div>
                  <Button variant="ghost" size="sm">
                    View
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
