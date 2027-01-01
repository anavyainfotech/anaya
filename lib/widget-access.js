import { query } from "@/lib/db";
import { getServerUser } from "@/lib/amplify/server";

export function normalizeDomain(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 253) return null;
  try {
    const url = new URL(value.includes("://") ? value : "https://" + value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.host.toLowerCase().replace(/\.$/, "");
  } catch { return null; }
}

export async function resolveWidget(request, domain, id) {
  const host = normalizeDomain(domain);
  if (!host) return null;
  if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const { rows } = await query(
    "SELECT id, domain_name, user_id, agent_config FROM domains WHERE lower(domain_name) = $1 AND ($2::uuid IS NULL OR id = $2) LIMIT 2",
    [host, id || null]
  );
  if (!rows.length) return null;
  const origin = request.headers.get("origin") || request.headers.get("referer");
  if (rows.length === 1) {
    const record = rows[0];
    const visitors = [host, ...(Array.isArray(record.agent_config?.allowedDomains) ? record.agent_config.allowedDomains.map(normalizeDomain).filter(Boolean) : [])];
    if (origin && visitors.some(value => normalizeDomain(origin) === value)) return record;
  }
  const user = await getServerUser();
  return rows.find(record => user?.id === record.user_id) || null;
}
