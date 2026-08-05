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
      <div className="min-h-screen bg-stone-100 flex items-center justify-center">
        <div className="text-sm text-slate-400">Loading…</div>
      </div>
    );
  }

  return <BudgetManager />;
}
