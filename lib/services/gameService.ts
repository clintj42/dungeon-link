import {
  collection,
  doc,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
} from "firebase/firestore";
import type { Unsubscribe } from "firebase/firestore";
import type { CharacterSheet } from "@/lib/services/characterSheetParser";
import { db } from "@/lib/firebase";

function generateGameCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function createGame(name: string, userId: string) {
  const gameRef = doc(collection(db, "games"));
  const gameCode = generateGameCode();

  await setDoc(gameRef, {
    name,
    createdBy: userId,
    gameCode,
    createdAt: serverTimestamp(),
  });

  // Auto-add the creator as a player
  await setDoc(doc(db, "games", gameRef.id, "players", userId), {
    userId,
    joinedAt: serverTimestamp(),
  });

  return { id: gameRef.id, gameCode };
}

export async function joinGameByCode(gameCode: string, userId: string) {
  const gamesRef = collection(db, "games");
  const q = query(gamesRef, where("gameCode", "==", gameCode.toUpperCase()));
  const snapshot = await getDocs(q);

  if (snapshot.empty) {
    throw new Error("No game found with that code.");
  }

  const gameDoc = snapshot.docs[0];
  const gameId = gameDoc.id;

  // Check if already a player
  const playerRef = doc(db, "games", gameId, "players", userId);
  const playerSnap = await getDoc(playerRef);

  if (playerSnap.exists()) {
    throw new Error("You've already joined this game.");
  }

  await setDoc(playerRef, {
    userId,
    joinedAt: serverTimestamp(),
  });

  return { id: gameId, ...gameDoc.data() };
}

export async function getUserGames(userId: string) {
  const gamesRef = collection(db, "games");
  const snapshot = await getDocs(gamesRef);

  const games: Array<{ id: string; name: string; gameCode: string; createdBy: string; isCreator: boolean; isStarted: boolean }> = [];

  for (const gameDoc of snapshot.docs) {
    const playerRef = doc(db, "games", gameDoc.id, "players", userId);
    const playerSnap = await getDoc(playerRef);

    if (playerSnap.exists()) {
      const data = gameDoc.data();
      games.push({
        id: gameDoc.id,
        name: data.name,
        gameCode: data.gameCode,
        createdBy: data.createdBy,
        isCreator: data.createdBy === userId,
        isStarted: data.isStarted === true,
      });
    }
  }

  return games;
}

export async function getGame(gameId: string) {
  const gameSnap = await getDoc(doc(db, "games", gameId));
  if (!gameSnap.exists()) {
    throw new Error("Game not found.");
  }
  return { id: gameSnap.id, ...gameSnap.data() };
}

export async function getGamePlayers(gameId: string) {
  const playersSnap = await getDocs(collection(db, "games", gameId, "players"));
  return playersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getGameCharacters(
  gameId: string
): Promise<Record<string, CharacterSheet>> {
  const charsSnap = await getDocs(collection(db, "games", gameId, "characters"));
  const chars: Record<string, CharacterSheet> = {};
  for (const d of charsSnap.docs) {
    chars[d.id] = d.data() as CharacterSheet;
  }
  return chars;
}

export async function getCharacter(
  gameId: string,
  userId: string
): Promise<CharacterSheet | null> {
  const charSnap = await getDoc(doc(db, "games", gameId, "characters", userId));
  if (!charSnap.exists()) return null;
  return charSnap.data() as CharacterSheet;
}

function stripUndefined(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(stripUndefined);
  if (obj !== null && typeof obj === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== undefined) clean[k] = stripUndefined(v);
    }
    return clean;
  }
  return obj;
}

export async function saveGameManualKey(gameId: string, key: string) {
  await updateDoc(doc(db, "games", gameId), { manualKey: key });
}

export interface ChatMessage {
  id: string;
  text: string;
  userId: string;
  createdAt: number;
  reactions: Record<string, string[]>; // emoji -> userIds
}

export async function sendMessage(gameId: string, userId: string, text: string) {
  await addDoc(collection(db, "games", gameId, "messages"), {
    text,
    userId,
    createdAt: serverTimestamp(),
  });
}

export function subscribeToMessages(
  gameId: string,
  onMessages: (messages: ChatMessage[]) => void
): Unsubscribe {
  const q = query(
    collection(db, "games", gameId, "messages"),
    orderBy("createdAt", "asc")
  );
  return onSnapshot(q, (snap) => {
    onMessages(
      snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ChatMessage, "id">),
        createdAt: d.data().createdAt?.toMillis() ?? Date.now(),
        reactions: d.data().reactions ?? {},
      }))
    );
  });
}

export async function toggleReaction(
  gameId: string,
  messageId: string,
  emoji: string,
  userId: string,
  hasReacted: boolean
) {
  const ref = doc(db, "games", gameId, "messages", messageId);
  await updateDoc(ref, {
    [`reactions.${emoji}`]: hasReacted
      ? arrayRemove(userId)
      : arrayUnion(userId),
  });
}

export async function setTyping(gameId: string, userId: string, isTyping: boolean) {
  const ref = doc(db, "games", gameId, "typing", userId);
  if (isTyping) {
    await setDoc(ref, { userId, updatedAt: serverTimestamp() });
  } else {
    await deleteDoc(ref);
  }
}

export function subscribeToTyping(
  gameId: string,
  onTyping: (userIds: string[]) => void
): Unsubscribe {
  return onSnapshot(collection(db, "games", gameId, "typing"), (snap) => {
    onTyping(snap.docs.map((d) => d.id));
  });
}

export function subscribeToGame(
  gameId: string,
  onGame: (data: Record<string, unknown>) => void
): Unsubscribe {
  return onSnapshot(doc(db, "games", gameId), (snap) => {
    if (snap.exists()) {
      onGame({ id: snap.id, ...snap.data() });
    }
  });
}

export function subscribeToCharacters(
  gameId: string,
  onCharacters: (characters: Record<string, CharacterSheet>) => void
): Unsubscribe {
  return onSnapshot(collection(db, "games", gameId, "characters"), (snap) => {
    const chars: Record<string, CharacterSheet> = {};
    for (const d of snap.docs) {
      chars[d.id] = d.data() as CharacterSheet;
    }
    onCharacters(chars);
  });
}

export function subscribeToPlayers(
  gameId: string,
  onPlayers: (players: Array<{ id: string; userId: string }>) => void
): Unsubscribe {
  return onSnapshot(collection(db, "games", gameId, "players"), (snap) => {
    onPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() } as { id: string; userId: string })));
  });
}

export async function saveCharacter(
  gameId: string,
  userId: string,
  sheet: CharacterSheet
) {
  const charRef = doc(db, "games", gameId, "characters", userId);
  await setDoc(charRef, {
    ...(stripUndefined(sheet) as Record<string, unknown>),
    userId,
    updatedAt: serverTimestamp(),
  });
}

export async function saveAvatarKey(
  gameId: string,
  userId: string,
  avatarKey: string
) {
  await updateDoc(doc(db, "games", gameId, "characters", userId), { avatarKey });
}
