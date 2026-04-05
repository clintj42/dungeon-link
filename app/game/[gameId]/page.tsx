"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/AuthContext/useAuth";
import { Button } from "@/components/ui/button";
import { Sidebar } from "@/components/Sidebar";
import { Loader2, SendHorizonal, SmilePlus } from "lucide-react";
import Picker from "@emoji-mart/react";
import data from "@emoji-mart/data";
import ReactMarkdown from "react-markdown";
import {
  sendMessage,
  subscribeToMessages,
  subscribeToTyping,
  setTyping,
  toggleReaction,
  getGameCharacters,
  type ChatMessage,
} from "@/lib/services/gameService";

interface CharacterInfo {
  name: string;
  photoUrl?: string;
}

function formatTimestamp(ms: number): string {
  const date = new Date(ms);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return (
    date.toLocaleDateString([], { month: "short", day: "numeric" }) +
    " " +
    date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
  );
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function Avatar({
  character,
  isDm,
}: {
  character: CharacterInfo | undefined;
  isDm?: boolean;
}) {
  if (!character) {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground">
        ?
      </div>
    );
  }

  if (isDm) {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent/20 text-sm font-semibold text-accent">
        DM
      </div>
    );
  }

  if (character.photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={character.photoUrl}
        alt={character.name}
        className="h-12 w-12 shrink-0 rounded-full object-cover"
      />
    );
  }

  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/20 text-sm font-semibold text-primary">
      {getInitials(character.name)}
    </div>
  );
}

function formatReactorNames(
  uids: string[],
  characters: Record<string, CharacterInfo>,
): string {
  const names = uids.map((uid) => characters[uid]?.name ?? "Someone");
  if (names.length === 1) return `${names[0]} reacted`;
  if (names.length === 2) return `${names[0]} and ${names[1]} reacted`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]} reacted`;
}

interface ReactionPillProps {
  emoji: string;
  uids: string[];
  reacted: boolean;
  characters: Record<string, CharacterInfo>;
  onToggle: () => void;
}

function ReactionPill({
  emoji,
  uids,
  reacted,
  characters,
  onToggle,
}: ReactionPillProps) {
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleTouchStart() {
    longPressTimer.current = setTimeout(() => setTooltipVisible(true), 500);
  }

  function handleTouchEnd() {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
  }

  return (
    <div className="relative">
      {tooltipVisible && (
        <div
          className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-xl bg-popover px-3 py-2 shadow-lg"
          style={{ minWidth: "120px", maxWidth: "200px" }}
        >
          <div className="mb-1 text-center text-2xl">{emoji}</div>
          <p className="text-center text-xs text-foreground">
            {formatReactorNames(uids, characters)}
          </p>
        </div>
      )}
      <button
        onClick={onToggle}
        onMouseEnter={() => setTooltipVisible(true)}
        onMouseLeave={() => setTooltipVisible(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${
          reacted
            ? "border-primary bg-primary/10 text-primary"
            : "border-border bg-muted text-foreground hover:border-primary/50"
        }`}
      >
        {emoji} {uids.length}
      </button>
    </div>
  );
}

interface MessageRowProps {
  msg: ChatMessage;
  character: CharacterInfo | undefined;
  characters: Record<string, CharacterInfo>;
  currentUserId: string;
  gameId: string;
}

function MessageRow({
  msg,
  character,
  characters,
  currentUserId,
  gameId,
}: MessageRowProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    function handleClick(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [pickerOpen]);

  async function handleEmojiSelect(emoji: { native: string }) {
    setPickerOpen(false);
    const hasReacted =
      msg.reactions[emoji.native]?.includes(currentUserId) ?? false;
    await toggleReaction(
      gameId,
      msg.id,
      emoji.native,
      currentUserId,
      hasReacted,
    );
  }

  const reactionEntries = Object.entries(msg.reactions).filter(
    ([, uids]) => uids.length > 0,
  );

  const isDm = msg.userId === "dm";
  const displayCharacter: CharacterInfo | undefined = isDm
    ? { name: "Dungeon Master" }
    : character;

  return (
    <div className="group flex items-start gap-3">
      <Avatar character={displayCharacter} isDm={isDm} />
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold">
            {displayCharacter?.name ?? "Unknown"}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatTimestamp(msg.createdAt)}
          </span>
        </div>
        <div className="flex items-end gap-2">
          <div className="prose prose-invert prose-sm max-w-none rounded-2xl bg-muted px-5 py-5 text-base text-foreground">
            <ReactMarkdown>{msg.text}</ReactMarkdown>
          </div>
          <button
            onClick={() => setPickerOpen((v) => !v)}
            className="mb-1 text-muted-foreground transition-opacity hover:text-foreground opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
          >
            <SmilePlus className="h-4 w-4" />
          </button>
        </div>

        {reactionEntries.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {reactionEntries.map(([emoji, uids]) => (
              <ReactionPill
                key={emoji}
                emoji={emoji}
                uids={uids}
                reacted={uids.includes(currentUserId)}
                characters={characters}
                onToggle={() =>
                  toggleReaction(
                    gameId,
                    msg.id,
                    emoji,
                    currentUserId,
                    uids.includes(currentUserId),
                  )
                }
              />
            ))}
          </div>
        )}

        {pickerOpen && (
          <div ref={pickerRef} className="relative z-50">
            <Picker
              data={data}
              onEmojiSelect={handleEmojiSelect}
              theme="dark"
              previewPosition="none"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default function GamePage() {
  const params = useParams<{ gameId: string }>();
  const gameId = params.gameId;
  const { user } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [characters, setCharacters] = useState<Record<string, CharacterInfo>>(
    {},
  );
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
      const info: Record<string, CharacterInfo> = {};
      for (const [uid, char] of Object.entries(chars)) {
        info[uid] = { name: char.name };
      }
      // Fetch signed URLs for any characters that have an avatar
      await Promise.all(
        Object.entries(chars)
          .filter(([, char]) => char.avatarKey)
          .map(async ([uid]) => {
            const res = await fetch(
              `/api/avatar/download-url?gameId=${gameId}&userId=${uid}`,
            );
            const { url } = await res.json();
            info[uid] = { ...info[uid], photoUrl: url };
          }),
      );
      setCharacters(info);
    });
  }, [gameId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUserIds]);

  // Clear typing on unmount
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
      // Read the stream to completion so the connection stays open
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
            {messages.map((msg) => (
              <MessageRow
                key={msg.id}
                msg={msg}
                character={characters[msg.userId]}
                characters={characters}
                currentUserId={user?.uid ?? ""}
                gameId={gameId}
              />
            ))}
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
