"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext/useAuth";
import { Button } from "@/components/ui/button";
import { Sidebar } from "@/components/Sidebar";
import { MessageList } from "@/components/MessageList";
import { Loader2, SendHorizonal } from "lucide-react";
import {
  sendMessage,
  subscribeToMessages,
  subscribeToTyping,
  setTyping,
  getGameCharacters,
  subscribeToGame,
  type ChatMessage,
} from "@/lib/services/gameService";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";

export default function GamePage() {
  const params = useParams<{ gameId: string }>();
  const gameId = params.gameId;
  const router = useRouter();
  const { user } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [characters, setCharacters] = useState<Record<string, CharacterSheet>>({});
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [dmThinking, setDmThinking] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsubMessagesRef = useRef<(() => void) | null>(null);
  const unsubTypingRef = useRef<(() => void) | null>(null);

  const cleanupSubscriptions = useCallback(() => {
    unsubMessagesRef.current?.();
    unsubMessagesRef.current = null;
    unsubTypingRef.current?.();
    unsubTypingRef.current = null;
  }, []);

  useEffect(() => {
    if (!gameId) return;
    return subscribeToGame(gameId, (game) => {
      if (game.activeCombatId) {
        router.push(`/game/${gameId}/combat?combatId=${game.activeCombatId}`);
      }
    });
  }, [gameId, router]);

  useEffect(() => {
    if (!gameId) return;
    const unsub = subscribeToMessages(gameId, setMessages);
    unsubMessagesRef.current = unsub;
    return unsub;
  }, [gameId]);

  useEffect(() => {
    if (!gameId) return;
    const unsub = subscribeToTyping(gameId, setTypingUserIds);
    unsubTypingRef.current = unsub;
    return unsub;
  }, [gameId]);

  useEffect(() => {
    if (!gameId) return;
    getGameCharacters(gameId).then(async (chars) => {
      await Promise.all(
        Object.entries(chars)
          .filter(([, char]) => char.avatarKey)
          .map(async ([uid]) => {
            const res = await fetch(
              `/api/avatar/download-url?gameId=${gameId}&userId=${uid}`,
            );
            const { url } = await res.json();
            chars[uid] = { ...chars[uid], photoUrl: url };
          }),
      );
      setCharacters(chars);
    });
  }, [gameId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUserIds]);

  useEffect(() => {
    return () => {
      if (user && gameId) setTyping(gameId, user.uid, false);
    };
  }, [gameId, user]);

  const stopTyping = useCallback(() => {
    if (user) setTyping(gameId, user.uid, false);
  }, [gameId, user]);

  function handleInput(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;

    if (user) {
      setTyping(gameId, user.uid, true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(stopTyping, 3000);
    }
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || !user) return;
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    await setTyping(gameId, user.uid, false);
    await sendMessage(gameId, user.uid, text);
    setDmThinking(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId, userId: user.uid, message: text }),
      });

      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        const data = await res.json();
        if (data.type === "combat_initiated") {
          router.push(`/game/${gameId}/combat?combatId=${data.combatId}`);
          return;
        }
      }

      if (res.body) {
        const reader = res.body.getReader();
        while (true) {
          const { done } = await reader.read();
          if (done) break;
        }
      }
    } finally {
      setDmThinking(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  const othersTyping = typingUserIds.filter((uid) => uid !== user?.uid);
  const typingText =
    othersTyping.length === 1
      ? `${characters[othersTyping[0]]?.name ?? "Someone"} is typing...`
      : othersTyping.length === 2
        ? `${characters[othersTyping[0]]?.name ?? "Someone"} and ${characters[othersTyping[1]]?.name ?? "someone"} are typing...`
        : othersTyping.length > 2
          ? "Several people are typing..."
          : null;

  return (
    <div className="flex h-svh">
      <Sidebar onBeforeLogout={cleanupSubscriptions} />
      <div className="flex flex-1 flex-col">
        <div className="flex-1 overflow-y-auto px-4 py-4">
          <div className="mx-auto flex max-w-6xl flex-col gap-4">
            {messages.length === 0 && (
              <div className="flex flex-col items-center gap-3 py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">
                  The DM is preparing the adventure...
                </p>
              </div>
            )}
            <MessageList
              messages={messages}
              characters={characters}
              currentUserId={user?.uid ?? ""}
              gameId={gameId}
            />
            <div ref={bottomRef} />
          </div>
        </div>

        <div className="border-t border-border px-4 py-3">
          <div className="mx-auto max-w-2xl">
            {(typingText || dmThinking) && (
              <p className="mb-1 text-xs text-muted-foreground">
                {dmThinking ? "DM is thinking..." : typingText}
              </p>
            )}
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={handleInput}
                onKeyDown={handleKeyDown}
                placeholder={
                  messages.length === 0
                    ? "Waiting for adventure to begin..."
                    : dmThinking
                      ? "DM is thinking..."
                      : "Type a message..."
                }
                disabled={messages.length === 0 || dmThinking}
                rows={1}
                className="flex-1 resize-none overflow-hidden rounded-md border border-input bg-background px-3 py-3 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              />
              <Button
                onClick={handleSend}
                disabled={!input.trim() || messages.length === 0 || dmThinking}
                size="lg"
                className="h-12 w-12 shrink-0 p-0"
              >
                <SendHorizonal className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
