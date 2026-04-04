"use client";

import { AuthProvider } from "@/lib/AuthContext/AuthProvider";

export function Providers({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
