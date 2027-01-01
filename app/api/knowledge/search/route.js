import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/amplify/server";
import { query } from "@/lib/db";
import { retrieveKnowledge } from "@/lib/knowledge-search";
import { normalizeDomain } from "@/lib/widget-access";

export async function POST(request) {
  try {
    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await request.json().catch(() => null);
    const domain = normalizeDomain(body?.domain);
    const text = body?.text;
    if (!domain || typeof text !== "string" || !text.trim() || text.length > 4000) {
      return NextResponse.json({ error: "Valid domain and question are required" }, { status: 400 });
    }
    const { rows } = await query("SELECT id FROM domains WHERE user_id = $1 AND lower(domain_name) = $2", [user.id, domain]);
    if (rows.length !== 1) return NextResponse.json({ error: "Website not found" }, { status: 404 });
    return NextResponse.json(await retrieveKnowledge(rows[0].id, text.trim()));
  } catch (error) {
    console.error("Knowledge retrieval test failed", error.code || error.name);
    return NextResponse.json({ error: "Could not search knowledge" }, { status: 500 });
  }
}
