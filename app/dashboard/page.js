"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser } from "aws-amplify/auth";
import { ensureAmplifyConfigured } from "@/lib/amplify/config";
import DashboardClient from "./DashboardClient";
import { Loader2 } from "lucide-react";

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [initialDomain, setInitialDomain] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      try {
        ensureAmplifyConfigured();
        const currentUser = await getCurrentUser();
        if (!currentUser) {
          router.push("/login");
          return;
        }
        setUser({
          id: currentUser.userId,
          email: currentUser.signInDetails?.loginId || currentUser.username,
        });
      } catch {
        router.push("/login");
      } finally {
        setLoading(false);
      }
    }
    loadUser();
  }, [router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#fafaf9] flex flex-col items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#0ca656]" />
        <span className="mt-3 text-xs font-mono text-stone-500">Loading your Anaya agent dashboard...</span>
      </div>
    );
  }

  return <DashboardClient user={user} existingDomain={initialDomain} />;
}
