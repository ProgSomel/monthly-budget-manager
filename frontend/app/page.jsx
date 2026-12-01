"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import BudgetManager from "@/components/BudgetManager";
import { useAuth } from "@/lib/AuthContext";

export default function Page() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 rounded-2xl animate-pulse shadow-glow"
          style={{ backgroundImage: "linear-gradient(135deg, rgb(var(--brand)), rgb(var(--brand2)))" }} />
        <div className="text-sm text-faint">Loading your budget…</div>
      </div>
    );
  }

  return <BudgetManager />;
}
