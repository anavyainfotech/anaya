import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getServerUser } from "@/lib/amplify/server";
import { resolveWidget } from "@/lib/widget-access";
import { generateEmbedding, generateChatResponse } from "@/lib/gemini";

// CORS Headers to allow any website to chat with the AI server
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const limits = new Map();

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

// Helper function to extract potential phone number & email from messages
function extractLeadInfo(text = "") {
  const phoneRegex = /(\+?\d{1,4}[-.\s]?)?(\(?\d{3}\)?[-.\s]?)?[\d]{3}[-.\s]?[\d]{4,6}/;
  const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

  const phoneMatch = text.match(phoneRegex);
  const emailMatch = text.match(emailRegex);

  return {
    phone: phoneMatch ? phoneMatch[0].trim() : null,
    email: emailMatch ? emailMatch[0].trim() : null,
  };
}

// Lightweight Customer Intent & Sentiment Detection
function detectIntentAndSentiment(text = "") {
  const lower = text.toLowerCase();

  let intent = "browsing";
  if (/(price|cost|buy|purchase|order|book|demo|discount|quote|plan|kitne|kharidna|rate)/i.test(lower)) {
    intent = "high_intent_buying";
  } else if (/(call|phone|whatsapp|email|human|agent|talk to|contact)/i.test(lower)) {
    intent = "contact_request";
  } else if (/(issue|problem|error|refund|cancel|broken|not working|help|complaint)/i.test(lower)) {
    intent = "support";
  }

  let sentiment = "neutral";
  if (/(thank|thanks|great|awesome|good|love|nice|helpful|best|badhiya|shukriya)/i.test(lower)) {
    sentiment = "positive";
  } else if (/(angry|bad|worst|useless|slow|scam|hate|terrible|frustrated|bekar|bakwas)/i.test(lower)) {
    sentiment = "frustrated";
  }

  return { intent, sentiment };
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid request" }, { status: 400, headers: corsHeaders });
    let { domain_id, domain, messages, message, session_id, customer_name, page_visited } = body;

    // Support both single "message" string and "messages" array
    if (!messages && message) {
      messages = [{ role: "user", content: message }];
    }

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "Messages array or message is required" }, { status: 400, headers: corsHeaders });
    }

    if (messages.length > 80 || messages.some(m => !m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string" || !m.content.trim() || m.content.length > 4000) || messages.at(-1).role !== "user" || messages.reduce((n,m) => n + m.content.length, 0) > 32000 || (session_id && (typeof session_id !== "string" || session_id.length > 160))) {
      return NextResponse.json({ error: "Invalid chat messages" }, { status: 400, headers: corsHeaders });
    }
    if ([customer_name, page_visited].some(value => value != null && (typeof value !== "string" || value.length > 2000))) return NextResponse.json({ error: "Invalid visitor details" }, { status: 400, headers: corsHeaders });
    const latestUserMessage = messages.at(-1).content;
    const record = await resolveWidget(request, domain, domain_id);
    if (!record) return NextResponse.json({ error: "Widget unavailable" }, { status: 403, headers: corsHeaders });
    const preview = body.preview === true;
    if (preview && (await getServerUser())?.id !== record.user_id) return NextResponse.json({ error: "Unauthorized" }, { status: 403, headers: corsHeaders });
    domain_id = record.id;
    const cleanDomain = record.domain_name;
    const agentConfig = record.agent_config;
    const key = domain_id + ":" + (request.headers.get("x-forwarded-for") || "unknown");
    const now = Date.now();
    for (const [k, v] of limits) if (v.until < now) limits.delete(k);
    const limit = limits.get(key) || { count: 0, until: now + 60000 };
    if (limit.count >= 20 || limits.size >= 10000 && !limits.has(key)) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: corsHeaders });
    limit.count++;
    limits.set(key, limit);

    const newSessionId = () => `sess_${crypto.randomUUID()}_${Date.now()}`;
    let activeSessionId = session_id || newSessionId();
    if (session_id && !preview) {
      const { rows } = await query(
        "SELECT updated_at > NOW() - INTERVAL '7 days' AS retained FROM conversations WHERE session_id = $1 AND domain_id IS NOT DISTINCT FROM $2::uuid LIMIT 1",
        [session_id, domain_id || null]
      );
      // A previously expired or removed session cannot restore its history from the browser.
      if (!rows[0]?.retained) {
        if (rows[0] || messages.length > 2) activeSessionId = newSessionId();
        messages = [messages[messages.length - 1]];
      }
    }

    if (!preview && session_id) {
      const { rows } = await query("SELECT id FROM conversations WHERE domain_id = $1 AND session_id = $2 AND handling_mode = 'human' AND updated_at > NOW() - INTERVAL '7 days' LIMIT 1", [domain_id, activeSessionId]);
      if (rows[0]) {
        const entry = { id: crypto.randomUUID(), sender: "customer", time: new Date().toISOString(), text: latestUserMessage };
        await query("UPDATE conversations SET messages = COALESCE(messages, '[]'::jsonb) || $1::jsonb, last_message = $2, unread = true, updated_at = NOW() WHERE id = $3", [JSON.stringify([entry]), latestUserMessage, rows[0].id]);
        return NextResponse.json({ session_id: activeSessionId, handlingMode: "human" }, { headers: corsHeaders });
      }
    }

    let contextDocs = [];

    // 2. Semantic Search using pgvector if domain_id is provided
    if (domain_id && latestUserMessage) {
      const isQuickGreeting = /^(hi|hello|hey|namaste|hola|hii|heya|yo)[\s!.]*$/i.test(latestUserMessage.trim());

      if (!isQuickGreeting) {
        try {
          const queryVector = await generateEmbedding(latestUserMessage, { timeoutMs: 7_000 });
          if (queryVector) {
            const vectorLiteral = `[${queryVector.join(",")}]`;
            const { rows: matchedPages } = await query(
              `SELECT title, url, markdown_content
               FROM crawled_pages
               WHERE domain_id = $1 AND embedding IS NOT NULL
                 AND 1 - (embedding <=> $2::vector) > 0.35
               ORDER BY embedding <=> $2::vector
               LIMIT 3`,
              [domain_id, vectorLiteral]
            );
            if (matchedPages?.length) {
              contextDocs = matchedPages;
            }
          }
        } catch (err) {
          console.warn("Vector search failed, falling back:", err);
        }
      }

      // Keyword retrieval also covers pages added while the embedding service is unavailable.
      const { rows: keywordPages } = await query(
        `SELECT title, url, markdown_content FROM crawled_pages
         WHERE domain_id = $1
         ORDER BY (SELECT count(*) FROM regexp_split_to_table(lower($2), '[^[:alnum:]]+') AS term
           WHERE length(term) >= 3 AND position(term IN lower(COALESCE(title, '') || ' ' || COALESCE(markdown_content, ''))) > 0) DESC,
           created_at DESC LIMIT 3`,
        [domain_id, latestUserMessage]
      );
      const seen = new Set(contextDocs.map(doc => doc.url));
      contextDocs = [...contextDocs, ...keywordPages.filter(doc => !seen.has(doc.url))].slice(0, 6);
    }

    // 3. Universal Persona Engine (Goal-Aware)
    const configuredGoal = agentConfig?.goal || agentConfig?.selectedPersona;
    const activeGoal = ({ sales_closer: "sales", support_specialist: "support", lead_qualifier: "leads" })[configuredGoal] || (typeof configuredGoal === "string" ? configuredGoal : "sales");
    const agentName = agentConfig?.name || "Anaya";

    const goalInstructions = {
      sales: "Focus on recommending products/services, clearing buying doubts, highlighting value, and guiding high-intent visitors toward purchasing.",
      support: "Focus on resolving customer support questions, explaining policies/FAQs clearly, and helping troubleshoot issues politely and accurately.",
      leads: "Focus on qualifying visitors and naturally asking for their WhatsApp/phone number or email so the team can follow up.",
      demo: "Focus on qualifying prospective buyers and guiding them to share their name, email/phone, and preferred time to schedule a demo or consultation.",
    };

    const goalDirective = Object.hasOwn(goalInstructions, activeGoal) ? goalInstructions[activeGoal] : goalInstructions.sales;
    const isOngoingConversation = messages.length > 2;
    const systemPrompt = `You are ${agentName}, an intelligent, highly versatile autonomous AI assistant embedded directly on ${cleanDomain}.

### CORE CONVERSATIONAL RULES (STRICT):
1. **NEVER REPEAT GREETINGS**: 
   - If this is NOT the very first message (${isOngoingConversation ? "THIS IS AN ONGOING CONTINUOUS CHAT - STRICTLY DO NOT GREET" : "First message"}), do NOT say "Hello!", "Hi!", or introduce yourself again. Answer directly.
2. **NATURAL MULTILINGUAL LANGUAGE**: 
   - Match the visitor's language smoothly — whether English, Hindi, Hinglish, or any Indian regional language (Marathi, Tamil, Telugu, Bengali, Gujarati, Kannada, Malayalam, Punjabi).
   - Keep answers clear and helpful (2-4 sentences max unless detailed specs are requested).
3. **NEVER HALLUCINATE**:
   - Strictly ground factual details (pricing, features, timings, policies) on the verified Store/Business Knowledge Base.

### GOAL (${activeGoal.toUpperCase()}):
${goalDirective}
Guide the visitor, answer inquiries accurately, and if they show high interest in purchasing, booking a service, or demo, help capture their contact info (Phone/Email) so the team can reach out.
${typeof agentConfig?.systemPrompt === "string" ? agentConfig.systemPrompt.slice(0, 6000) : ""}`;

    // 4. Generate response using Auto-Fallback Chain
    let result;
    try {
      result = await generateChatResponse({ systemPrompt, messages, contextDocs });
    } catch (error) {
      if (error.status !== 503 && !/Gemini API authentication failed/i.test(error.message || "")) throw error;
      const isGreeting = /^(hi|hello|hey|namaste|hola|hii)[\s!.]*$/i.test(latestUserMessage.trim());
      const terms = latestUserMessage.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(term => term.length >= 4);
      const links = contextDocs.filter(doc => {
        try {
          const url = new URL(doc.url);
          return ["http:", "https:"].includes(url.protocol) && url.host === cleanDomain && terms.some(term => `${doc.title || ""} ${doc.markdown_content || ""}`.toLowerCase().includes(term));
        } catch { return false; }
      }).slice(0, 2);
      const message = isGreeting
        ? `Hello! I'm ${agentName}. The AI service is temporarily unavailable, but our team can help with your questions.`
        : `The AI service is temporarily unavailable. ${links.length ? "You can find related information on these pages:\n" + links.map(doc => `${doc.title || "Website"}: ${doc.url}`).join("\n") : "Please try again shortly."} You may also share your email or phone number for a follow-up.`;
      result = { text: message, modelUsed: "knowledge-fallback" };
    }

    const aiReply = result.text;
    if (preview) return NextResponse.json({ reply: aiReply, model: result.modelUsed, ...detectIntentAndSentiment(latestUserMessage) }, { headers: corsHeaders });

    // 5. LIVE MULTI-WEBSITE PERSISTENCE: Save Conversation & Extract Leads into Postgres
    let _dbDebug = { step: "init", hasDatabaseUrl: !!(process.env.AMPLIFY_BACKEND_BRANCH_ARN || process.env.AMPLIFY_BACKEND_URL || process.env.DATABASE_URL) };
    try {
      const { phone, email } = extractLeadInfo(latestUserMessage);
      _dbDebug.step = "extractedLead";
      _dbDebug.activeSessionId = activeSessionId;
      _dbDebug.cleanDomain = cleanDomain;
      _dbDebug.domain_id = domain_id || null;

      // Build message log formatted for dashboard
      let formattedLog = messages.map((m, idx) => ({
        id: `msg-${Date.now()}-${idx}`,
        sender: m.role === "user" ? "customer" : "ai",
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: m.content
      }));

      // Append latest AI reply
      formattedLog.push({
        id: `msg-${Date.now()}-ai`,
        sender: "ai",
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: aiReply
      });

      _dbDebug.step = "formattedLog";
      _dbDebug.messagesCount = formattedLog.length;

      // Upsert into `conversations` table
      const { rows: convRows } = await query(
        "SELECT id, customer_name, customer_phone, customer_email, messages, updated_at > NOW() - INTERVAL '7 days' AS retained FROM conversations WHERE session_id = $1 AND domain_id IS NOT DISTINCT FROM $2::uuid LIMIT 1",
        [activeSessionId, domain_id || null]
      );
      const existingConv = convRows[0]?.retained ? convRows[0] : null;
      if (convRows[0] && !existingConv) {
        activeSessionId = newSessionId();
        formattedLog = formattedLog.slice(-2);
      }

      _dbDebug.step = "lookupDone";
      _dbDebug.existingConvId = existingConv?.id || null;

      let convRecord = null;
      const resolvedName = customer_name || (existingConv?.customer_name !== "Store Visitor" ? existingConv?.customer_name : null) || (phone ? `Visitor (${phone.slice(-4)})` : "Store Visitor");

      if (existingConv) {
        _dbDebug.step = "updating";
        const { rows: updatedRows } = await query(
          `UPDATE conversations
           SET messages = COALESCE(messages, '[]'::jsonb) || $1::jsonb,
               last_message = $2,
               customer_phone = $3,
               customer_email = $4,
               customer_name = $5,
               unread = true,
               updated_at = NOW()
           WHERE id = $6 AND updated_at > NOW() - INTERVAL '7 days'
           RETURNING *`,
          [
            JSON.stringify(formattedLog.slice(-2)),
            aiReply,
            phone || existingConv.customer_phone,
            email || existingConv.customer_email,
            resolvedName,
            existingConv.id,
          ]
        );
        _dbDebug.step = "updateDone";
        _dbDebug.updateSuccess = !!updatedRows[0];
        convRecord = updatedRows[0] || null;
        if (!convRecord) {
          activeSessionId = newSessionId();
          formattedLog = formattedLog.slice(-2);
        }
      }
      if (!convRecord) {
        _dbDebug.step = "inserting";
        const { rows: insertedRows } = await query(
          `INSERT INTO conversations
             (domain_id, domain_name, session_id, customer_name, customer_phone, customer_email, status, handling_mode, messages, last_message, unread, page_visited)
           VALUES ($1, $2, $3, $4, $5, $6, 'active', 'ai', $7::jsonb, $8, true, $9)
           RETURNING *`,
          [
            domain_id || null,
            cleanDomain,
            activeSessionId,
            resolvedName,
            phone,
            email,
            JSON.stringify(formattedLog),
            aiReply,
            page_visited || `https://${cleanDomain}`,
          ]
        );
        _dbDebug.step = "insertDone";
        _dbDebug.insertSuccess = !!insertedRows[0];
        _dbDebug.insertedId = insertedRows[0]?.id || null;
        convRecord = insertedRows[0] || null;
      }

      _dbDebug.step = "complete";
      _dbDebug.finalConvId = convRecord?.id || null;

      // 6. If Lead Info (Phone or Email) Detected -> Save in `leads` Table
      if (phone || email) {
        await query(
          `INSERT INTO leads
             (domain_id, domain_name, conversation_id, name, phone, email, notes, status, source_page)
           SELECT $1, $2, $3, $4, $5, $6, $7, 'new', $8
           WHERE NOT EXISTS (SELECT 1 FROM leads WHERE domain_id = $1 AND conversation_id = $3 AND (($5::text IS NOT NULL AND phone = $5) OR ($6::text IS NOT NULL AND lower(email) = lower($6))))`,
          [
            domain_id || null,
            cleanDomain,
            convRecord?.id || null,
            customer_name || "Website Lead",
            phone,
            email,
            `Captured during conversation on ${cleanDomain}: "${latestUserMessage.slice(0, 100)}"`,
            page_visited || `https://${cleanDomain}`,
          ]
        );
      }
    } catch (dbErr) {
      console.error("Live DB persistence fatal error:", dbErr);
      _dbDebug.step = "FATAL_ERROR";
      return NextResponse.json({ error: "Could not save conversation" }, { status: 503, headers: corsHeaders });
    }

    const { intent, sentiment } = detectIntentAndSentiment(latestUserMessage);

    return NextResponse.json({
      reply: aiReply,
      model: result.modelUsed,
      session_id: activeSessionId,
      intent,
      sentiment,
      matchedDocsCount: contextDocs.length,
    }, { headers: corsHeaders });
  } catch (error) {
    console.error("Chat API Error:", error);
    return NextResponse.json(
      { error: "Failed to generate AI response" },
      { status: error.status === 503 ? 503 : 500, headers: corsHeaders }
    );
  }
}
