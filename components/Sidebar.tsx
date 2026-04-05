"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext/useAuth";
import { Home, LogOut } from "lucide-react";

interface SidebarProps {
  onBeforeLogout?: () => void;
}

export function Sidebar({ onBeforeLogout }: SidebarProps) {
  const router = useRouter();
  const { logout } = useAuth();

  async function handleLogout() {
    onBeforeLogout?.();
    await logout();
    router.push("/login");
  }

  return (
    <nav className="flex w-14 flex-col items-center justify-between border-r border-border bg-muted/50 py-4 sm:w-48 sm:items-stretch sm:px-3">
      <button
        onClick={() => router.push("/")}
        className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:w-auto sm:justify-start sm:gap-3 sm:px-3"
      >
        <Home className="h-5 w-5 shrink-0" />
        <span className="hidden text-sm font-medium sm:inline">Home</span>
      </button>
      <button
        onClick={handleLogout}
        className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:w-auto sm:justify-start sm:gap-3 sm:px-3"
      >
        <LogOut className="h-5 w-5 shrink-0" />
        <span className="hidden text-sm font-medium sm:inline">Logout</span>
      </button>
    </nav>
  );
}
