import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { normalizeDomain, resolveWidget } from "@/lib/widget-access";
import { getServerUser } from "@/lib/amplify/server";

// CORS headers so client websites embedding widget.js can fetch their live settings
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

async function publicConfig(record) {
  const user = await getServerUser();
  if (user?.id === record.user_id) return record.agent_config;
  const { name, color, welcomeGreeting, pillButtonText, isVoiceEnabled, widgetPosition, suggestedQuestions } = record.agent_config;
  return { name, color, welcomeGreeting, pillButtonText, isVoiceEnabled, widgetPosition, suggestedQuestions };
}

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

// GET: Client widget calls this on page load to fetch the latest agent branding & persona
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const domain = searchParams.get("domain");

    if (!domain) {
      return NextResponse.json(
        { error: "Domain parameter is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const domRecord = await resolveWidget(request, domain, searchParams.get("domain_id"));
    if (!domRecord) return NextResponse.json({ error: "Widget unavailable" }, { status: 403, headers: corsHeaders });

    if (domRecord && domRecord.agent_config) {
      // Live heartbeat: mark domain as connected when widget.js loads

      return NextResponse.json(
        {
          success: true,
          config: await publicConfig(domRecord),
          domain_id: domRecord.id,
        },
        { headers: corsHeaders }
      );
    }

    // Default configuration if not yet customized
    const defaultConfig = {
      name: "Anaya",
      color: "#0ca656",
      welcomeGreeting: "Hi there! I am your AI sales assistant trained on your storefront catalog. Ask me anything about your products, pricing, or services!",
      pillButtonText: "Chat with us !",
      selectedPersona: "sales_closer",
      isVoiceEnabled: true,
      widgetPosition: "right",
    };

    return NextResponse.json(
      {
        success: true,
        config: defaultConfig,
        domain_id: domRecord?.id || null,
      },
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("Widget Config GET Error:", err);
    return NextResponse.json(
      { error: "Widget configuration unavailable" },
      { status: 500, headers: corsHeaders }
    );
  }
}

// POST: Dashboard saves new widget configuration
export async function POST(request) {
  try {
    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const { domain, config } = body;

    if (!domain || !config) {
      return NextResponse.json(
        { error: "Domain and config are required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const cleanDomain = normalizeDomain(domain);
    if (!cleanDomain || typeof config !== "object" || Array.isArray(config) || !/^#[0-9a-f]{6}$/i.test(config.color || "") || JSON.stringify(config).length > 12000) return NextResponse.json({ error: "Invalid configuration" }, { status: 400 });

    if ([config.name, config.welcomeGreeting, config.pillButtonText, config.systemPrompt].some(v => v != null && typeof v !== "string") || (config.allowedDomains != null && (!Array.isArray(config.allowedDomains) || config.allowedDomains.some(v => !normalizeDomain(v))))) return NextResponse.json({ error: "Invalid configuration" }, { status: 400 });

    // Find and update the domain record with agent_config JSON
    const { rows } = await query(
      "SELECT id FROM domains WHERE domain_name = $1 AND user_id = $2 LIMIT 1",
      [cleanDomain, user.id]
    );
    const existingDomain = rows[0] || null;

    if (!existingDomain) return NextResponse.json({ error: "Domain not found" }, { status: 404 });
    if (existingDomain) {
      await query(
        "UPDATE domains SET agent_config = COALESCE(agent_config, '{}'::jsonb) || $1::jsonb WHERE id = $2",
        [JSON.stringify(config), existingDomain.id]
      );
    }

    return NextResponse.json(
      { success: true, message: "Widget configuration saved successfully", config },
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("Widget Config POST Error:", err);
    return NextResponse.json(
      { error: "Widget configuration unavailable" },
      { status: 500, headers: corsHeaders }
    );
  }
}
