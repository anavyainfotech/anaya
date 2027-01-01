"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Globe,
  Sparkles,
  Loader2,
  CheckCircle2,
  Check,
  AlertCircle,
  ArrowRight,
  Code2,
  Copy,
  RefreshCw,
} from "lucide-react";
import AnayaLogo from "@/components/AnayaLogo";
import ThoughtLine from "@/components/ThoughtLine";
import { getBackend } from "@/lib/amplify/config";
import { readCrawlResponse } from "@/lib/crawl-response";

export default function ConnectWebsitePage() {
  const router = useRouter();
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [agentName, setAgentName] = useState("Anaya");
  const [agentColor, setAgentColor] = useState("#0ca656");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [isCrawling, setIsCrawling] = useState(false);
  const [crawlSteps, setCrawlSteps] = useState([]);
  const [crawlResult, setCrawlResult] = useState(null);
  const [crawlError, setCrawlError] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState(null); // { connected: boolean, message: string }
  const [activePlatform, setActivePlatform] = useState("html");

  useEffect(() => {
    async function checkAuth() {
      try {
        const { data } = await getBackend().auth.getSession();
        if (!data.session?.user) {
          router.push("/signup");
          return;
        }
        setLoadingAuth(false);
      } catch {
        router.push("/signup");
      }
    }
    checkAuth();
  }, [router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem("anaya_agent_config") || "{}");
        if (saved?.name && typeof saved.name === "string" && saved.name.trim()) {
          setAgentName(saved.name.trim());
        }
        if (saved?.color && typeof saved.color === "string" && saved.color.trim()) {
          setAgentColor(saved.color.trim());
        }
      } catch (_) {}
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#fafaf9] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#0ca656]" />
      </div>
    );
  }

  const handleCrawlWebsite = async (e) => {
    if (e) e.preventDefault();
    const trimmed = websiteUrl.trim();
    if (!trimmed) {
      setCrawlError("Please enter your website URL (e.g. https://yourstore.com)");
      return;
    }

    setIsCrawling(true);
    setCrawlSteps([]);
    setCrawlError("");
    setCrawlResult(null);

    try {
      const res = await fetch("/api/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: trimmed, stream: true }),
      });

      if (res.status === 401) {
        setCrawlError("Your session has expired. Sign in again to train your website.");
        router.push("/login");
        return;
      }
      const finalData = await readCrawlResponse(res, text => setCrawlSteps(prev => [...prev, text]));
      if (!finalData.domain_id || !finalData.total_crawled) throw new Error("No indexed pages returned.");
      setCrawlSteps(prev => [...prev, "Saved " + finalData.total_crawled + " searchable pages in the knowledge base."]);

      const savedAgent = JSON.parse(localStorage.getItem("anaya_agent_config") || "{}");
      const settings = await fetch("/api/widget-config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain: finalData.domain, config: { name: agentName, color: agentColor, goal: savedAgent.goal || "sales" } }) });
      if (!settings.ok) throw new Error("Website indexed, but agent settings could not be saved. Please retry.");
      setCrawlResult(finalData);

      if (typeof window !== "undefined") {
        try {
          const existing = JSON.parse(localStorage.getItem("anaya_agent_config") || "{}");
          localStorage.setItem(
            "anaya_agent_config",
            JSON.stringify({ ...existing, websiteUrl: finalData.domain })
          );
        } catch (_) {}
      }
    } catch (err) {
      setCrawlError(err.message || "Could not scan website. You can skip and add it later.");
    } finally {
      setIsCrawling(false);
    }
  };

  const handleContinue = () => {
    router.push("/dashboard");
    router.refresh();
  };

  const currentHost =
    typeof window !== "undefined" && window.location.origin
      ? window.location.origin
      : "https://anaya.amplify.app";
  const targetDomain = crawlResult?.domain || websiteUrl.trim() || "yourstore.com";
  const platformSnippets = {
    html: `<!-- Paste before </body> in your HTML -->\n<script src="${currentHost}/widget.js" data-domain="${targetDomain}" data-agent-id="${crawlResult?.domain_id || ""}" defer></script>`,
    shopify: `{% comment %} Paste above </body> in theme.liquid {% endcomment %}\n<script src="${currentHost}/widget.js" data-domain="${targetDomain}" data-agent-id="${crawlResult?.domain_id || ""}" defer></script>`,
    wordpress: `<!-- Paste in WPCode > Footer -->\n<script src="${currentHost}/widget.js" data-domain="${targetDomain}" data-agent-id="${crawlResult?.domain_id || ""}" defer></script>`,
    webflow: `<!-- Paste in Site Settings > Custom Code > Footer Code -->\n<script src="${currentHost}/widget.js" data-domain="${targetDomain}" data-agent-id="${crawlResult?.domain_id || ""}" defer></script>`,
    nextjs: `import Script from "next/script";\n\n<Script\n  src="${currentHost}/widget.js"\n  data-domain="${targetDomain}" data-agent-id="${crawlResult?.domain_id || ""}"\n  strategy="afterInteractive"\n/>`,
  };
  const embedCodeSnippet = platformSnippets[activePlatform] || platformSnippets.html;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(embedCodeSnippet);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleVerifyConnection = async () => {
    if (!crawlResult?.domain) return;
    setIsVerifying(true);
    setVerifyStatus(null);
    try {
      const res = await fetch("/api/verify-widget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: crawlResult.domain }),
      });
      const data = await res.json();
      setVerifyStatus({
        connected: Boolean(data.connected),
        message: data.message || (data.connected ? "Connected!" : "Not detected yet."),
      });
    } catch (err) {
      setVerifyStatus({
        connected: false,
        message: "Could not verify right now. You can verify later from the dashboard.",
      });
    } finally {
      setIsVerifying(false);
    }
  };

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#fafaf9] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#0ca656]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fafaf9] p-2 flex font-sans selection:bg-[#0ca656] selection:text-white">
      <div className="w-full min-h-[calc(100vh-1rem)] bg-white rounded-2xl border border-stone-200/80 shadow-[0_4px_24px_-4px_rgba(0,0,0,0.03)] flex flex-col justify-between p-4 sm:p-8 lg:p-12">
      {/* Top Brand Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <AnayaLogo className="w-7 h-7" color="#0ca656" />
          <span className="font-serif text-2xl font-medium tracking-tight text-[#0ca656]">
            Anaya
          </span>
        </div>

        <button
          type="button"
          onClick={handleContinue}
          className="text-xs font-medium text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
        >
          Skip for now
        </button>
      </div>

      {/* Centered Website URL & Auto-Crawl OR Embed & Verify Card */}
      <div className="w-full max-w-xl mx-auto my-auto py-6 sm:py-10 space-y-5 sm:space-y-6 text-center">
        {!crawlResult || isCrawling ? (
          <>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0ca656]/10 text-[#0ca656] text-xs font-mono font-medium">
              <Globe className="w-3.5 h-3.5" />
              <span>Connect Your Website</span>
            </div>

            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl font-serif font-medium text-stone-950 tracking-tight">
                Train {agentName} on your website
              </h1>
              <p className="text-sm text-stone-500 leading-relaxed max-w-md mx-auto">
                Enter your website URL below. We&apos;ll automatically crawl your pages and train your AI agent in seconds.
              </p>
            </div>

            <form onSubmit={handleCrawlWebsite} className="space-y-4 text-left pt-2">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Globe className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => {
                      setWebsiteUrl(e.target.value);
                      if (crawlError) setCrawlError("");
                    }}
                    placeholder="https://yourstore.com"
                    disabled={isCrawling}
                    autoFocus
                    className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-white border border-stone-200 text-stone-950 text-sm font-medium outline-hidden focus:border-stone-950 focus:ring-1 focus:ring-stone-950 transition-all shadow-2xs disabled:opacity-60"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isCrawling || !websiteUrl.trim()}
                  className="px-6 py-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 text-white text-sm font-medium transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isCrawling ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Scanning...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-[#0ca656]" />
                      <span>Scan &amp; Train</span>
                    </>
                  )}
                </button>
              </div>

              {isCrawling && (
                <div className="pt-2 pl-3">
                  <ThoughtLine
                    label="Scanning website & training AI…"
                    doneLabel="Website scanned"
                    working={isCrawling}
                    glyph="sparkle"
                    glyphColor="#0ca656"
                    color="#1c1917"
                    fontSize={14}
                    steps={
                      crawlSteps.length > 0
                        ? crawlSteps
                        : [
                            "Connecting to website",
                            "Extracting pages & content",
                            "Generating AI embeddings",
                          ]
                    }
                  />
                </div>
              )}

              {crawlError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{crawlError}</span>
                </div>
              )}
            </form>
          </>
        ) : (
          <>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0ca656]/10 text-[#0ca656] text-xs font-mono font-medium">
              <Code2 className="w-3.5 h-3.5" />
              <span>Embed Widget</span>
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-4xl font-serif font-medium text-stone-950 tracking-tight break-words">
                Install on {crawlResult.domain}
              </h1>
              <p className="text-sm text-stone-500 leading-relaxed max-w-md mx-auto">
                Paste this snippet right before the closing <code className="font-mono text-stone-700">&lt;/body&gt;</code> tag of your website.
              </p>
            </div>

            <div className="space-y-4 text-left pt-2">
              {/* Platform Selector Pills */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                {[
                  { id: "html", label: "HTML", logo: null },
                  { id: "shopify", label: "Shopify", logo: "/logos/shopify.svg" },
                  { id: "wordpress", label: "WordPress", logo: "/logos/wordpress.svg" },
                  { id: "webflow", label: "Webflow", logo: "/logos/webflow.svg" },
                  { id: "nextjs", label: "Next.js", logo: "/logos/nextdotjs.svg" },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePlatform(p.id)}
                    title={p.label}
                    className={`h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-lg text-[11px] sm:text-xs font-medium transition-all cursor-pointer border flex items-center gap-1.5 sm:gap-2 ${
                      activePlatform === p.id
                        ? "bg-gradient-to-b from-[#0ca656]/10 to-[#0ca656]/5 text-stone-950 border-[#0ca656] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_3px_10px_rgba(12,166,86,0.16)] ring-1 ring-[#0ca656]/30"
                        : "bg-gradient-to-b from-stone-50 to-stone-100/70 text-stone-600 border-stone-200/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.04)] hover:from-white hover:to-stone-50 hover:border-stone-300"
                    }`}
                  >
                    {p.logo ? (
                      <img src={p.logo} alt={p.label} className="w-4 h-4 object-contain" />
                    ) : (
                      <Code2 className="w-4 h-4 text-stone-700" />
                    )}
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>

              <p className="text-xs text-stone-500 text-center">
                {activePlatform === "html" && "Paste right before the closing </body> tag in your HTML."}
                {activePlatform === "shopify" && "Online Store > Themes > Edit code > theme.liquid (above </body>)."}
                {activePlatform === "wordpress" && "Install WPCode plugin > Header & Footer > paste in Footer."}
                {activePlatform === "webflow" && "Site Settings > Custom Code > Footer Code > Publish."}
                {activePlatform === "nextjs" && "Add <Script src=\"...\" data-domain=\"...\" strategy=\"afterInteractive\" /> in layout.js."}
              </p>

              <div className="relative rounded-xl bg-stone-50 border border-stone-200/90 text-stone-800 p-3.5 sm:p-4 font-mono text-[11px] sm:text-xs overflow-hidden">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 h-7 px-2.5 rounded-md bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 text-[11px] font-sans font-medium flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3 h-3 text-[#0ca656]" />
                      <span className="text-[#0ca656]">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <pre className="overflow-x-auto pr-16 sm:pr-20 text-stone-800 leading-relaxed whitespace-pre-wrap break-all">
                  {embedCodeSnippet}
                </pre>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleVerifyConnection}
                  disabled={isVerifying}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-stone-950 hover:bg-stone-800 text-white text-xs font-medium transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? "animate-spin text-[#0ca656]" : ""}`} />
                  <span>{isVerifying ? "Checking website..." : "Verify Connection"}</span>
                </button>

                {verifyStatus && (
                  <div
                    className={`text-xs font-medium flex items-center gap-1.5 ${
                      verifyStatus.connected ? "text-[#0ca656]" : "text-amber-600"
                    }`}
                  >
                    {verifyStatus.connected ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{verifyStatus.message}</span>
                  </div>
                )}
              </div>

              {verifyStatus?.connected && (
                <button
                  type="button"
                  onClick={handleContinue}
                  className="w-full py-3.5 rounded-xl bg-[#0ca656] hover:bg-[#0a8f49] text-white text-sm font-medium transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Continue to Dashboard</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="text-center text-[11px] text-stone-400">
        You can add more URLs, PDFs, or custom FAQs anytime from your dashboard.
      </div>
      </div>
    </div>
  );
}
