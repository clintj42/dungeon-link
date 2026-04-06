"use client";

import { useState, useRef, useEffect } from "react";
import { SmilePlus } from "lucide-react";
import Picker from "@emoji-mart/react";
import emojiData from "@emoji-mart/data";
import ReactMarkdown from "react-markdown";
import { toggleReaction, type ChatMessage } from "@/lib/services/gameService";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";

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
  character: Pick<CharacterSheet, "name" | "photoUrl"> | undefined;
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
  characters: Record<string, CharacterSheet>,
): string {
  const names = uids.map((uid) => characters[uid]?.name ?? "Someone");
  if (names.length === 1) return `${names[0]} reacted`;
  if (names.length === 2) return `${names[0]} and ${names[1]} reacted`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]} reacted`;
}

function ReactionPill({
  emoji,
  uids,
  reacted,
  characters,
  onToggle,
}: {
  emoji: string;
  uids: string[];
  reacted: boolean;
  characters: Record<string, CharacterSheet>;
  onToggle: () => void;
}) {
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

function MessageRow({
  msg,
  character,
  characters,
  currentUserId,
  gameId,
}: {
  msg: ChatMessage;
  character: CharacterSheet | undefined;
  characters: Record<string, CharacterSheet>;
  currentUserId: string;
  gameId: string;
}) {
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
  const displayCharacter: Pick<CharacterSheet, "name" | "photoUrl"> | undefined = isDm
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
              data={emojiData}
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

interface MessageListProps {
  messages: ChatMessage[];
  characters: Record<string, CharacterSheet>;
  currentUserId: string;
  gameId: string;
}

export function MessageList({ messages, characters, currentUserId, gameId }: MessageListProps) {
  return (
    <>
      {messages.map((msg) => (
        <MessageRow
          key={msg.id}
          msg={msg}
          character={characters[msg.userId]}
          characters={characters}
          currentUserId={currentUserId}
          gameId={gameId}
        />
      ))}
    </>
  );
}
