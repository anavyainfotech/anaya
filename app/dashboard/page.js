"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getBackend } from "@/lib/amplify/config";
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

        const { data } = await getBackend().auth.getSession();
        const currentUser = data.session?.user;
        if (!currentUser) {
          router.push("/login");
          return;
        }
        const { data: domains, error } = await getBackend().from("domains").select("*").eq("user_id", currentUser.id).order("created_at", { ascending: false }).limit(1);
        if (error) throw new Error("Could not load websites");
        setInitialDomain(domains?.[0] || null);
        setUser({
          id: currentUser.id,
          email: currentUser.email,
          user_metadata: { full_name: currentUser.name },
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

  if (!user) return null;
  return <DashboardClient user={user} existingDomain={initialDomain} />;
}
