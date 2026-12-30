import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getServerUser } from "@/lib/amplify/server";
import { normalizeDomain } from "@/lib/widget-access";

async function handle(request) {
  try {
    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = ["POST","PATCH"].includes(request.method) ? await request.json() : {};
    const params = new URL(request.url).searchParams;
    const domain = normalizeDomain(body.domain || params.get("domain"));
    if (!domain) return NextResponse.json({ error: "Invalid domain" }, { status: 400 });
    const { rows } = await query("SELECT id FROM domains WHERE lower(domain_name) = $1 AND user_id = $2", [domain,user.id]);
    if (rows.length !== 1) return NextResponse.json({ error: "Domain not found" }, { status: 404 });
    const id = rows[0].id;
    let result;
    if (request.method === "GET") {
      result = await query("SELECT * FROM leads WHERE domain_id = $1 ORDER BY captured_at DESC", [id]);
      return NextResponse.json({ leads: result.rows });
    }
    if (request.method === "POST") {
      const { name, phone, email, company, estimatedValue, notes } = body;
      if (typeof name !== "string" || !name.trim() || !phone && !email || [name,phone,email,company,estimatedValue,notes].some(v => v != null && (typeof v !== "string" || v.length > 2000))) return NextResponse.json({ error: "Invalid lead" }, { status: 400 });
      result = await query("INSERT INTO leads (domain_id,domain_name,name,phone,email,company,estimated_value,notes,source_page) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *", [id,domain,name.trim(),phone||null,email||null,company||"Direct Customer",estimatedValue||"0",notes||null,"https://"+domain]);
    } else {
      const leadId = body.id || params.get("id");
      if (!leadId) return NextResponse.json({ error: "Lead required" }, { status: 400 });
      if (request.method === "PATCH") {
        if (!["new","contacted","qualified","closed"].includes(body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
        result = await query("UPDATE leads SET status = $1 WHERE id = $2 AND domain_id = $3 RETURNING *",[body.status,leadId,id]);
      } else result = await query("DELETE FROM leads WHERE id = $1 AND domain_id = $2 RETURNING id",[leadId,id]);
    }
    if (!result.rowCount) return NextResponse.json({ error: "Lead not found" },{ status: 404 });
    return NextResponse.json({ lead: result.rows[0] });
  } catch (error) {
    console.error("Lead operation failed",error);
    return NextResponse.json({ error: "Lead operation failed" }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
