"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { 
  LayoutDashboard, 
  Bot, 
  MessageSquare, 
  Users, 
  BarChart3, 
  Settings, 
  LogOut,
  Code2,
  User,
  CheckCircle2,
  Globe,
  Plus,
  ArrowRight,
  X,
  Loader2,
  Sparkles,
  ExternalLink,
  ChevronDown,
  Copy,
  Check,
  Send,
  Mic,
  MicOff,
  Zap,
  TrendingUp,
  RefreshCw,
  Eye,
  SlidersHorizontal,
  BrainCircuit,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Command,
  AlignLeft,
  LayoutGrid,
  Inbox,
  UserCheck,
  BookOpen,
  Settings2
} from "lucide-react";
import AnayaLogo from "@/components/AnayaLogo";
import { getBackend } from "@/lib/amplify/config";
import ThoughtLine from "@/components/ThoughtLine";
import { motion, AnimatePresence } from "framer-motion";
import InboxView from "./InboxView";
import LeadsView from "./LeadsView";
import KnowledgeBaseView from "./KnowledgeBaseView";
import WidgetAndAgentView from "./WidgetAndAgentView";

export default function DashboardClient({ user, existingDomain }) {
  const router = useRouter();

  // If user already has a domain connected, go directly to live dashboard
  const hasExisting = Boolean(existingDomain && existingDomain.domain_name);

  // Default to "dashboard" if already connected, else null for Connect Website setup steps
  const [activeItem, setActiveItem] = useState("dashboard");
  const [setupStep, setSetupStep] = useState(1);
  const [selectedPlatform, setSelectedPlatform] = useState("custom");
  const [isPlatformOpen, setIsPlatformOpen] = useState(false);
  const [showSnippet, setShowSnippet] = useState(false);

  // Extract onboarding saved agent personality (name & brand color)
  const savedConfig = existingDomain?.agent_config || user?.user_metadata?.agent_config || {};
  const [localAgentName, setLocalAgentName] = useState(savedConfig.name || "Anaya");
  const [localAgentColor, setLocalAgentColor] = useState(savedConfig.color || "#0ca656");

  // Read from localStorage as secondary sync fallback
  useEffect(() => {
    const timer = setTimeout(() => {
    if (!existingDomain && typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("anaya_agent_config");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed.name) setLocalAgentName(parsed.name);
          if (parsed.color) setLocalAgentColor(parsed.color);
        }
      } catch (_) {}
    }
    }, 0);
    return () => clearTimeout(timer);
  }, [existingDomain]);

  // Extract user avatar from Google OAuth or fallback to dynamic initials/UI avatar
  const userAvatarUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || null;
  const userDisplayName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split("@")[0] || "User";
  const userInitial = userDisplayName.charAt(0).toUpperCase();

  // Modal State for adding domain
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [domainInput, setDomainInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [connectedDomain, setConnectedDomain] = useState(hasExisting ? existingDomain.domain_name : null);
  const [connectedDomainId, setConnectedDomainId] = useState(hasExisting ? existingDomain.id : null);
  const [copiedSnippet, setCopiedSnippet] = useState(hasExisting);

  // Widget Verification State - automatically installed if existing
  const [isVerifying, setIsVerifying] = useState(false);
  const [isWidgetInstalled, setIsWidgetInstalled] = useState(existingDomain?.status === "connected");
  const [verificationError, setVerificationError] = useState("");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setIsSidebarOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const [analyticsRange, setAnalyticsRange] = useState("7d");

  // Real-time badge counts for Inbox & Leads (0 until real messages/leads occur)
  const [unreadInboxCount, setUnreadInboxCount] = useState(0);
  const [newLeadsCount, setNewLeadsCount] = useState(0);
  const [dashboardConversations, setDashboardConversations] = useState([]);
  const [dashboardLeads, setDashboardLeads] = useState([]);
  const [statsError, setStatsError] = useState("");
  const rangeDays = analyticsRange === "7d" ? 7 : 30;
  const [statsTime, setStatsTime] = useState(() => Date.now());
  const rangeStart = statsTime - rangeDays * 86400000;
  const rangeConversations = dashboardConversations.filter(row => Date.parse(row.updated_at) >= rangeStart);
  const rangeLeads = dashboardLeads.filter(row => Date.parse(row.captured_at) >= rangeStart);
  const salesValue = rangeLeads.reduce((sum, lead) => sum + (Number(String(lead.estimated_value || "0").replace(/[^0-9.]/g, "")) || 0), 0);
  const solvedRate = rangeConversations.length ? Math.round(100 * rangeConversations.filter(row => row.status === "resolved" && row.handling_mode === "ai").length / rangeConversations.length) : 0;
  const recentChats = [...rangeConversations].sort((a,b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)).slice(0,3).map(row => ({ visitor: row.customer_name || "Visitor", msg: row.last_message || "", status: row.customer_email || row.customer_phone ? "Lead" : row.status === "resolved" ? "Resolved" : "Active" }));

  useEffect(() => {
    let cancelled = false;
    async function loadStats() {
      if (!connectedDomainId) return;
      try {
        const backend = getBackend();
        const [conversations, leads] = await Promise.all([
          backend.from("conversations").select("id,unread,updated_at,created_at,status,handling_mode,customer_name,customer_phone,customer_email,last_message,intent_label").eq("domain_id", connectedDomainId),
          backend.from("leads").select("id,status,captured_at,estimated_value").eq("domain_id", connectedDomainId),
        ]);
        if (cancelled) return;
        if (conversations.error || leads.error) throw new Error("Could not load dashboard data");
        const retained = (conversations.data || []).filter(row => Date.now() - new Date(row.updated_at).getTime() < 7 * 86400000);
        setStatsTime(Date.now());
        setDashboardConversations(retained);
        setDashboardLeads(leads.data || []);
        setStatsError("");
        setUnreadInboxCount(retained.filter(row => row.unread).length);
        setNewLeadsCount((leads.data || []).filter(row => row.status === "new").length);
      } catch (error) { if (!cancelled) setStatsError(error.message); }
    }
    loadStats();
    const timer = setInterval(loadStats, 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [connectedDomainId, activeItem]);

  // Clean up any lingering widget instances if previously loaded
  useEffect(() => {
    if (typeof window === "undefined") return;
    const oldScript = document.getElementById("anaya-widget-script");
    if (oldScript) oldScript.remove();
    const oldContainer = document.getElementById("anaya-sales-widget-root");
    if (oldContainer) oldContainer.remove();
    window.__ANAYA_WIDGET_INITIALIZED__ = false;
  }, []);

  // Crawling progress modal state
  const [isCrawlModalOpen, setIsCrawlModalOpen] = useState(false);
  const [crawlingDomain, setCrawlingDomain] = useState("");
  const [siteBrandName, setSiteBrandName] = useState("");
  const [crawlProgress, setCrawlProgress] = useState(15);
  const [visibleSteps, setVisibleSteps] = useState([]);

  // Accordion state for expandable list items (id: 1, 2, 3)
  const [expandedItem, setExpandedItem] = useState(2); // Step 2 open by default for action

  const toggleExpand = (id) => {
    setExpandedItem((prev) => (prev === id ? null : id));
  };

  const handleSignOut = async () => {
    try {

      await getBackend().auth.signOut();
    } catch {}
    router.push("/login");
    router.refresh();
  };

  const handleVerifyInstallation = async () => {
    setIsVerifying(true);
    setVerificationError("");
    try {
      const response = await fetch("/api/verify-widget", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain: connectedDomain }) });
      const result = await response.json();
      if (!response.ok || !result.connected) throw new Error(result.message || "Widget not detected");
      setIsWidgetInstalled(true);
      setActiveItem("dashboard");
    } catch (error) {
      setVerificationError(error.message);
    } finally {
      setIsVerifying(false);
    }
  };

  // Playground drawer chat state
  const [isPlaygroundOpen, setIsPlaygroundOpen] = useState(false);
  const [testMessages, setTestMessages] = useState([
    {
      role: "assistant",
      content: "Hi there! I am your AI sales assistant trained on your storefront catalog. Ask me anything about your products, pricing, or services!"
    }
  ]);
  const [testInput, setTestInput] = useState("");
  const [isTestThinking, setIsTestThinking] = useState(false);
  const [isListeningMic, setIsListeningMic] = useState(false);

  const toggleMicInput = () => {
    const SpeechRecognition = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
    if (!SpeechRecognition) {
      alert("Voice recognition is not supported in this browser.");
      return;
    }

    if (isListeningMic) {
      setIsListeningMic(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = navigator.language || "hi-IN";

      recognition.onstart = () => {
        setIsListeningMic(true);
      };

      recognition.onresult = (event) => {
        let currentTranscript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          currentTranscript += event.results[i][0].transcript;
        }
        setTestInput(currentTranscript);
      };

      recognition.onerror = () => {
        setIsListeningMic(false);
      };

      recognition.onend = () => {
        setIsListeningMic(false);
      };

      recognition.start();
    } catch (_) {
      setIsListeningMic(false);
    }
  };

  const handleSendTestMessage = async (e) => {
    e?.preventDefault();
    if (!testInput.trim() || isTestThinking) return;

    const userMsg = testInput.trim();
    setTestInput("");
    const updatedMessages = [...testMessages, { role: "user", content: userMsg }];
    setTestMessages(updatedMessages);
    setIsTestThinking(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updatedMessages,
          message: userMsg,
          domain: connectedDomain || "",
          domain_id: connectedDomainId || null,
          preview: true
        })
      });
      const data = await res.json();
      if (data.reply) {
        setTestMessages(prev => [...prev, { role: "assistant", content: data.reply }]);
      } else {
        setTestMessages(prev => [...prev, { 
          role: "assistant", 
          content: "I'm having a little trouble retrieving that right now. Please try asking again." 
        }]);
      }
    } catch (err) {
      setTestMessages(prev => [...prev, { 
        role: "assistant", 
        content: "Network error connecting to AI agent. Make sure the server is reachable." 
      }]);
    } finally {
      setIsTestThinking(false);
    }
  };

  const [crawledPagesData, setCrawledPagesData] = useState([]);
  useEffect(() => {
    if (!connectedDomain) return;
    let cancelled = false;
    fetch("/api/knowledge?domain=" + encodeURIComponent(connectedDomain))
      .then(response => { if (!response.ok) throw new Error("Failed to load knowledge"); return response.json(); })
      .then(data => { if (!cancelled) setCrawledPagesData(data.pages || []); })
      .catch(error => console.warn("Knowledge reload failed", error));
    return () => { cancelled = true; };
  }, [connectedDomain]);

  const [crawlError, setCrawlError] = useState("");

  const handleAddDomain = async (e) => {
    e.preventDefault();
    if (!domainInput.trim()) return;

    const cleanUrl = domainInput.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");

    // 1. Close the first modal immediately
    setIsModalOpen(false);
    setCrawlError("");

    // 2. Open the second crawling modal
    const defaultBrand = cleanUrl.split(".")[0];
    const formattedBrand = defaultBrand.charAt(0).toUpperCase() + defaultBrand.slice(1);
    
    setCrawlingDomain(cleanUrl);
    setSiteBrandName(formattedBrand);
    setIsCrawlModalOpen(true);
    setCrawlProgress(20);
    setVisibleSteps(["Inspecting host & verifying SSL/TLS certificate"]);

    try {
      // Claude-style progressive thought steps
      const stepTimer1 = setTimeout(() => {
        setCrawlProgress(45);
        setVisibleSteps(prev => [...prev, "Traversing sitemap.xml & internal routes"]);
      }, 1400);

      const stepTimer2 = setTimeout(() => {
        setCrawlProgress(70);
        setVisibleSteps(prev => [...prev, "Extracting page body & eliminating DOM noise"]);
      }, 3000);

      // Call Real Crawl API (Crawl4AI)
      const res = await fetch("/api/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: cleanUrl }),
      });

      const data = await res.json();
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);

      if (!res.ok || data.error) {
        throw new Error(data.error || "Failed to crawl domain");
      }

      setConnectedDomain(data.domain);
      if (data.domain_id) {
        setConnectedDomainId(data.domain_id);
      }

      if (data.pages && data.pages.length > 0) {
        setCrawledPagesData(data.pages);

        // Extract real website title or brand name
        const firstPageTitle = data.pages[0]?.title || "";
        if (firstPageTitle) {
          // If title has separator like "Anavya Infotech - Best AI...", take brand part
          const brandMatch = firstPageTitle.split(/[-|–•]/)[0].trim();
          if (brandMatch && brandMatch.length <= 40) {
            setSiteBrandName(brandMatch);
          }
        }
      }

      // Clean, concise Claude-style concise engineering milestones
      setVisibleSteps(prev => [
        ...prev,
        "Structuring markdown & key value entities",
        "Preparing searchable catalog knowledge"
      ]);

      setCrawlProgress(100);
    } catch (err) {
      console.error(err);
      setCrawlError(err.message || "Could not crawl website.");
      setVisibleSteps(prev => [...prev, "Crawling failed"]);
      setCrawlProgress(100);
    }
  };

  const menuItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
    { id: "inbox", label: "Inbox", icon: Inbox, count: unreadInboxCount },
    { id: "leads", label: "Leads & CRM", icon: UserCheck, count: newLeadsCount },
    { id: "knowledge", label: "Knowledge Base", icon: BookOpen },
    { id: "widget", label: "Widget & Agent", icon: Bot },
    { id: "settings", label: "Settings", icon: Settings2 },
  ];

  return (
    <div className="min-h-screen bg-[#fafaf9] flex font-sans text-stone-900 selection:bg-[#0ca656] selection:text-white relative overflow-hidden">
      
      {/* LEFT SIDEBAR (Hidden until website is connected / activeItem !== null) */}
      <AnimatePresence>
        {activeItem !== null && (
          <motion.aside
            animate={{ 
              width: isSidebarOpen ? 220 : 72,
              opacity: 1 
            }}
            initial={{ width: 0, opacity: 0 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
            className={`hidden md:flex flex-col justify-between px-3.5 py-3.5 shrink-0 bg-[#fafaf9] h-screen ${isSidebarOpen ? "overflow-hidden" : "overflow-visible z-30"}`}
          >
            {/* Top: Logo & Nav items */}
            <div className="space-y-4">
              
              {/* Brand Logo (Ctrl+B to toggle sidebar) */}
              <div className={`px-2 h-10 flex items-center ${isSidebarOpen ? "justify-start" : "justify-center"}`}>
                <Link href="/" className="inline-flex items-center gap-2.5 group overflow-hidden" title="Anaya (Ctrl+B to toggle sidebar)">
                  <AnayaLogo className="w-7 h-7 shrink-0 group-hover:scale-105 transition-transform" color="#0ca656" />
                  {isSidebarOpen && (
                    <span className="font-serif text-2xl font-medium tracking-tight text-[#0ca656] truncate">
                      Anaya
                    </span>
                  )}
                </Link>
              </div>

              {/* Navigation Links (Thoda aur neeche kiya gaya) */}
              <nav className="space-y-1.5 pt-4">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeItem === item.id;
                  const hasCount = typeof item.count === "number" && item.count > 0;

                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveItem(item.id);
                        // Reset count on view if desired
                        if (item.id === "inbox") setUnreadInboxCount(0);
                        if (item.id === "leads") setNewLeadsCount(0);
                      }}
                      className={`group/nav w-full flex items-center ${
                        isSidebarOpen ? "justify-between px-3" : "justify-center px-2 relative"
                      } py-2.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                        isActive
                          ? "bg-[#0ca656] text-white shadow-xs"
                          : "text-stone-600 hover:text-stone-950 hover:bg-stone-200/50"
                      }`}
                    >
                      {!isSidebarOpen && (
                        <span className="pointer-events-none absolute left-full ml-3 px-2.5 py-1 rounded-md bg-stone-900 text-white text-[11px] font-medium whitespace-nowrap opacity-0 group-hover/nav:opacity-100 transition-opacity shadow-md z-50">
                          {item.label}
                        </span>
                      )}
                      <div className="flex items-center gap-3 truncate">
                        <div className="relative">
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-white" : "text-stone-400"}`} />
                          {/* Mini badge when sidebar is collapsed */}
                          {!isSidebarOpen && hasCount && (
                            <span className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-white text-[#0ca656] text-[9px] font-mono font-bold flex items-center justify-center shadow-xs">
                              {item.count}
                            </span>
                          )}
                        </div>
                        {isSidebarOpen && <span className="truncate">{item.label}</span>}
                      </div>

                      {/* Live Counter Badge right in front of label */}
                      {isSidebarOpen && hasCount && (
                        <span 
                          className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-mono font-semibold flex items-center justify-center transition-colors shrink-0 ${
                            isActive 
                              ? "bg-white text-[#0ca656]" 
                              : "bg-[#0ca656] text-white shadow-2xs"
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Bottom: Sign Out */}
            <div className="pt-4 border-t border-stone-200/60">
              <button
                onClick={handleSignOut}
                title={!isSidebarOpen ? "Sign Out" : undefined}
                className={`w-full flex items-center ${
                  isSidebarOpen ? "gap-2.5 px-3" : "justify-center px-2"
                } py-2.5 rounded-md text-xs font-medium text-stone-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer text-left`}
              >
                <LogOut className="w-4 h-4 shrink-0" />
                {isSidebarOpen && <span>Sign Out</span>}
              </button>
            </div>

          </motion.aside>
        )}
      </AnimatePresence>

      {/* MOBILE SLIDE-OVER DRAWER */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-stone-950/40 backdrop-blur-xs"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-[#fafaf9] h-full p-4 flex flex-col justify-between shadow-2xl z-10">
            <div className="space-y-4">
              <div className="flex items-center justify-between px-2 h-10">
                <Link href="/" className="inline-flex items-center gap-2.5">
                  <AnayaLogo className="w-7 h-7" color="#0ca656" />
                  <span className="font-serif text-2xl font-medium tracking-tight text-[#0ca656]">
                    Anaya
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200/60 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <nav className="space-y-1.5 pt-2">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeItem === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveItem(item.id);
                        if (item.id === "inbox") setUnreadInboxCount(0);
                        if (item.id === "leads") setNewLeadsCount(0);
                        setIsMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                        isActive
                          ? "bg-[#0ca656] text-white shadow-xs"
                          : "text-stone-600 hover:text-stone-950 hover:bg-stone-200/50"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-stone-400"}`} />
                        <span>{item.label}</span>
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>
        </div>
      )}

      {/* RIGHT MAIN AREA (Full width when sidebar hidden, floating rounded-2xl canvas) */}
      <div className={`flex-1 min-w-0 my-1 sm:my-2 transition-all duration-300 ${isWidgetInstalled ? "mx-1 sm:mx-2 md:mr-2 md:ml-0" : "mx-1 sm:mx-2"}`}>
        <div className="h-[calc(100vh-0.5rem)] sm:h-[calc(100vh-1rem)] bg-white rounded-2xl border border-stone-200/80 shadow-[0_4px_24px_-4px_rgba(0,0,0,0.03)] flex flex-col overflow-hidden">
          
          {/* TOP NAVBAR */}
          <header className="px-4 sm:px-6 h-14 flex items-center justify-between gap-3 sm:gap-4 shrink-0">
            {/* Left: Mobile Menu + Dashboard / Live Step Title */}
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(true)}
                className="md:hidden p-1.5 rounded-lg text-stone-600 hover:bg-stone-100 cursor-pointer"
                aria-label="Open menu"
              >
                <AlignLeft className="w-5 h-5" />
              </button>
              {activeItem ? (
                <h1 className="text-xl font-poppins font-medium text-stone-950 capitalize shrink-0">
                  {activeItem}
                </h1>
              ) : (
                <div className="inline-flex items-center gap-2 shrink-0">
                  <span className="font-poppins text-xs font-semibold text-[#0ca656]">
                    {isWidgetInstalled ? "4/4" : copiedSnippet ? "3/4" : connectedDomain ? "2/4" : "1/4"}
                  </span>
                  <span className="text-sm font-poppins font-medium text-stone-900 tracking-tight">
                    {isWidgetInstalled ? "Live" : "Go live"}
                  </span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0ca656] animate-pulse" />
                </div>
              )}
            </div>

            {/* Right: Search Bar -> Profile Avatar */}
            <div className="flex items-center gap-3.5 shrink-0">
              
              {/* Mobile Search Icon Only */}
              <button
                type="button"
                aria-label="Search"
                className="sm:hidden w-9 h-9 rounded-lg bg-stone-100/70 hover:bg-stone-100 text-stone-600 flex items-center justify-center cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>

              {/* SEARCH BAR (Height matches 36px avatar, cleanly styled) */}
              <div className="relative hidden sm:flex w-60 md:w-72 h-9 items-center">
                <Search className="w-4 h-4 absolute left-3 text-stone-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search conversations, leads..."
                  className="w-full h-full pl-9 pr-12 rounded-lg bg-stone-100/70 hover:bg-stone-100 focus:bg-white border border-transparent focus:border-stone-300 text-xs font-poppins text-stone-900 placeholder:text-stone-400 focus:outline-hidden transition-all shadow-2xs"
                />
                <div className="absolute right-2.5 flex items-center gap-0.5 pointer-events-none text-[10px] text-stone-400 font-mono bg-white/80 px-1 py-0.5 rounded border border-stone-200/70">
                  <Command className="w-2.5 h-2.5" />
                  <span>K</span>
                </div>
              </div>

              {/* Profile Avatar (Extreme Right - 36px/h-9) */}
              <div
                title={`${userDisplayName} (${user?.email || "User profile"})`} 
                className="w-9 h-9 rounded-full overflow-hidden bg-stone-900 text-white flex items-center justify-center transition-transform hover:scale-105 cursor-pointer border border-stone-200/90 shadow-2xs shrink-0 select-none"
              >
                {userAvatarUrl ? (
                  <img 
                    src={userAvatarUrl} 
                    alt={userDisplayName} 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      // Fallback if Google image fails to load
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <span className="font-poppins text-xs font-semibold tracking-wider text-white">
                    {userInitial}
                  </span>
                )}
              </div>

            </div>
          </header>

          {/* MAIN DYNAMIC CONTENT AREA */}
          {activeItem === "inbox" ? (
            <InboxView key={connectedDomainId || "none"}
              agentName={localAgentName || "Anaya"} 
              brandColor={localAgentColor || "#0ca656"} 
              connectedDomain={connectedDomain}
              domainId={connectedDomainId}
            />
          ) : activeItem === "leads" ? (
            <LeadsView key={connectedDomainId || "none"}
              agentName={localAgentName || "Anaya"} 
              brandColor={localAgentColor || "#0ca656"} 
              connectedDomain={connectedDomain}
              onViewTranscript={() => setActiveItem("inbox")}
            />
          ) : activeItem === "knowledge" ? (
            <KnowledgeBaseView key={connectedDomainId || "none"}
              agentName={localAgentName || "Anaya"} 
              brandColor={localAgentColor || "#0ca656"} 
              connectedDomain={connectedDomain}
              crawledPages={crawledPagesData}
            />
          ) : activeItem === "widget" ? (
            <WidgetAndAgentView key={connectedDomainId || "none"}
              agentName={localAgentName || "Anaya"} 
              setAgentName={setLocalAgentName}
              brandColor={localAgentColor || "#0ca656"} 
              setBrandColor={setLocalAgentColor}
              domainId={connectedDomainId}
              connectedDomain={connectedDomain}
            />
          ) : activeItem === "settings" ? (
            <main className="flex-1 overflow-y-auto p-6 space-y-4">
              <section className="border border-stone-200 rounded-xl p-5 space-y-3">
                <h2 className="font-semibold">Account</h2>
                <p className="text-sm text-stone-600">{userDisplayName} ? {user?.email}</p>
                <button onClick={handleSignOut} className="text-sm text-red-600">Sign out</button>
              </section>
              <section className="border border-stone-200 rounded-xl p-5 space-y-3">
                <h2 className="font-semibold">Website</h2>
                <p className="text-sm text-stone-600">{connectedDomain || "No website connected"}</p>
                <button onClick={() => setIsModalOpen(true)} className="text-sm text-[#0ca656]">Connect website</button>
                {connectedDomain && <button onClick={() => setActiveItem("widget")} className="block text-sm text-[#0ca656]">Widget settings</button>}
              </section>
            </main>
          ) : activeItem === null ? (
            /* GO LIVE SETUP STEPS (centered 3-item list) */
            <main className="flex-1 bg-white px-6 sm:px-8 py-10 overflow-y-auto font-poppins flex flex-col items-center justify-center">
              <div className="w-full max-w-2xl mx-auto space-y-8">
                {isVerifying ? (
                  <div className="p-8 sm:p-10 rounded-2xl border border-stone-200 bg-white shadow-[0_4px_24px_-4px_rgba(0,0,0,0.04)] text-center space-y-6">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#0ca656] text-xs font-medium">
                      <span className="w-2 h-2 rounded-full bg-[#0ca656] animate-ping" />
                      <span>Crawling Website</span>
                    </div>

                    <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-stone-950 break-all">
                      {crawlingDomain || "Connecting..."}
                    </h1>

                    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-4 text-left">
                      <ThoughtLine
                        label={`Crawling ${crawlingDomain || "website"}...`}
                        doneLabel={verificationError ? `Failed to connect ${crawlingDomain}` : `Connected ${crawlingDomain || "website"}`}
                        steps={visibleSteps}
                        color="#18181b"
                        glyphColor="#18181b"
                        fontSize={15}
                        collapsible={true}
                        collapseOnSettle={false}
                      />
                      {verificationError && (
                        <div className="text-center space-y-3">
                          <p className="text-xs text-red-600">{verificationError}</p>
                          <button
                            type="button"
                            onClick={() => {
                              setIsVerifying(false);
                              setVerificationError("");
                            }}
                            className="px-4 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                          >
                            Try Again
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : setupStep === 2 ? (
                  <div className="p-6 sm:p-8 rounded-2xl border border-stone-200 bg-white shadow-[0_4px_24px_-4px_rgba(0,0,0,0.04)] space-y-5">
                    <div className="flex items-center gap-3.5">
                      <span className="w-9 h-9 rounded-full bg-emerald-50 text-[#0ca656] text-sm font-semibold flex items-center justify-center shrink-0">2</span>
                      <div>
                        <p className="text-base font-semibold text-stone-900">Select your website platform</p>
                        <p className="text-sm text-stone-500">Choose your platform to connect {localAgentName || "Anaya"} and start crawling.</p>
                      </div>
                    </div>

                    <div className="sm:pl-12 space-y-4">
                      <div className="space-y-2 relative">
                      <label className="block text-xs font-medium text-stone-600">Website Platform</label>
                      <button
                        type="button"
                        onClick={() => setIsPlatformOpen((prev) => !prev)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50/50 text-sm text-stone-900 flex items-center justify-between hover:border-stone-400 transition-all cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="w-6 h-6 rounded-md bg-stone-900 text-white text-[11px] font-bold flex items-center justify-center">
                            {selectedPlatform === "wordpress" ? "W" : selectedPlatform === "shopify" ? "S" : selectedPlatform === "webflow" ? "Wf" : selectedPlatform === "wix" ? "Wx" : "</>"}
                          </span>
                          <span>
                            {selectedPlatform === "wordpress" && "WordPress / WooCommerce"}
                            {selectedPlatform === "shopify" && "Shopify"}
                            {selectedPlatform === "webflow" && "Webflow"}
                            {selectedPlatform === "wix" && "Wix"}
                            {selectedPlatform === "custom" && "Custom Website (HTML / React / Next.js)"}
                          </span>
                        </span>
                        <span className="text-xs text-stone-400">{isPlatformOpen ? "▲" : "▼"}</span>
                      </button>

                      {isPlatformOpen && (
                        <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-stone-200 rounded-xl shadow-lg py-1.5 overflow-hidden">
                          {[
                            { id: "custom", label: "Custom Website (HTML / React / Next.js)", badge: "</>", bg: "bg-stone-900" },
                            { id: "wordpress", label: "WordPress / WooCommerce", badge: "W", bg: "bg-[#21759b]" },
                            { id: "shopify", label: "Shopify", badge: "S", bg: "bg-[#95bf47]" },
                            { id: "webflow", label: "Webflow", badge: "Wf", bg: "bg-[#146ef5]" },
                            { id: "wix", label: "Wix", badge: "Wx", bg: "bg-stone-800" },
                          ].map((plat) => (
                            <button
                              key={plat.id}
                              type="button"
                              onClick={() => {
                                setSelectedPlatform(plat.id);
                                setIsPlatformOpen(false);
                                setShowSnippet(true);
                                setCopiedSnippet(false);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-sm text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                            >
                              <span className={`w-6 h-6 rounded-md ${plat.bg} text-white text-[11px] font-bold flex items-center justify-center shrink-0`}>
                                {plat.badge}
                              </span>
                              <span className="flex-1">{plat.label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {showSnippet && (
                      <div className="space-y-2.5">
                        <p className="text-xs text-stone-500">
                          {selectedPlatform === "wordpress" && "Install via WPCode / Header & Footer plugin, or paste in theme header:"}
                          {selectedPlatform === "shopify" && "Paste in Shopify Admin → Online Store → Themes → Edit code → theme.liquid:"}
                          {selectedPlatform === "webflow" && "Paste in Webflow Project Settings → Custom Code → Head Code:"}
                          {selectedPlatform === "wix" && "Paste in Wix Dashboard → Settings → Custom Code → Head:"}
                          {selectedPlatform === "custom" && "Paste this snippet before </head> on your website:"}
                        </p>
                        <div className="p-3.5 rounded-xl bg-stone-950 text-stone-100 font-mono text-xs flex items-center justify-between gap-3 overflow-x-auto">
                          <code className="truncate">{`<script src="https://anaya.amplify.app/widget.js" data-domain="${connectedDomain || "yourwebsite.com"}" async></script>`}</code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText?.(`<script src="https://anaya.amplify.app/widget.js" data-domain="${connectedDomain || "yourwebsite.com"}" async></script>`);
                              setCopiedSnippet(true);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-sans font-medium shrink-0 cursor-pointer"
                          >
                            {copiedSnippet ? "Copied!" : "Copy"}
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        const cleanUrl = connectedDomain || "yourwebsite.com";
                        setCrawlingDomain(cleanUrl);
                        setVerificationError("");
                        setVisibleSteps([`Connecting to ${cleanUrl}...`]);
                        setIsVerifying(true);
                        const stepTimer1 = setTimeout(() => {
                          setVisibleSteps((prev) => [...prev, "Crawling pages & extracting content..."]);
                        }, 900);
                        const stepTimer2 = setTimeout(() => {
                          setVisibleSteps((prev) => [...prev, "Preparing searchable knowledge..."]);
                        }, 2200);
                        try {
                          const res = await fetch("/api/crawl", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ domain: cleanUrl }),
                          });
                          clearTimeout(stepTimer1);
                          clearTimeout(stepTimer2);
                          const data = await res.json();
                          if (!res.ok || data.error) {
                            setVerificationError(data.error || "Failed to crawl website. Please check the URL.");
                            return;
                          }
                          setVisibleSteps((prev) => [...prev, `Indexed ${data.total_crawled || 0} pages into database`]);
                          if (data.domain_id) setConnectedDomainId(data.domain_id);
                          setCrawledPagesData(data.pages || []);
                          setTimeout(() => {
                            setIsVerifying(false);
                            setActiveItem("dashboard");
                          }, 700);
                        } catch {
                          clearTimeout(stepTimer1);
                          clearTimeout(stepTimer2);
                          setVerificationError("Connection failed. Please try again.");
                        }
                      }}
                      className="w-full py-3 rounded-xl bg-stone-950 text-white hover:text-[#0ca656] text-sm font-medium hover:bg-stone-900 transition-colors cursor-pointer"
                    >
                      Start Crawling &amp; Open Dashboard →
                    </button>
                    </div>
                  </div>
                ) : (
                  <>
                <div className="space-y-3 text-center">
                  <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-stone-950">
                    Connect your website &amp; go live
                  </h2>
                  <p className="text-base text-stone-500 max-w-lg mx-auto">
                    Complete this quick step to train {localAgentName || "Anaya"} on your business and embed it on your site.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="p-6 sm:p-8 rounded-2xl border border-stone-200 bg-white shadow-[0_4px_24px_-4px_rgba(0,0,0,0.04)] space-y-5">
                    <div className="flex items-center gap-3.5">
                      <span className="w-9 h-9 rounded-full bg-emerald-50 text-[#0ca656] text-sm font-semibold flex items-center justify-center shrink-0">1</span>
                      <div>
                        <p className="text-base font-semibold text-stone-900">Connect &amp; crawl your website</p>
                        <p className="text-sm text-stone-500">Enter your website URL below to connect and train {localAgentName || "Anaya"}.</p>
                      </div>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const input = e.currentTarget.elements.namedItem("setupWebsiteUrl");
                        const rawUrl = input?.value?.trim();
                        if (!rawUrl) return;
                        const cleanUrl = rawUrl.replace(/^https?:\/\//i, "").replace(/\/$/, "");
                        setConnectedDomain(cleanUrl);
                        setSetupStep(2);
                      }}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:pl-12"
                    >
                      <div className="flex items-center flex-1 px-4 py-3 rounded-xl border border-stone-200 bg-stone-50/50 focus-within:border-stone-950 focus-within:bg-white transition-all">
                        <span className="text-sm font-mono text-stone-400 select-none mr-1.5">https://</span>
                        <input
                          name="setupWebsiteUrl"
                          type="text"
                          required
                          placeholder="yourwebsite.com"
                          className="flex-1 bg-transparent text-sm sm:text-base text-stone-900 placeholder:text-stone-400 outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isVerifying}
                        className="px-6 py-3 rounded-xl bg-stone-950 text-white hover:text-[#0ca656] text-sm font-medium hover:bg-stone-900 transition-colors shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {isVerifying ? "Connecting..." : "Connect"}
                      </button>
                    </form>
                    {verificationError && (
                      <p className="text-xs text-red-600 pl-10">{verificationError}</p>
                    )}
                  </div>

                </div>
                  </>
                )}
              </div>
            </main>
          ) : (
            /* MAIN STATS OVERVIEW CANVAS (when activeItem === "dashboard" or other) */
            <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-3 pb-7 overflow-y-auto thin-scrollbar font-poppins space-y-4">
              
              {/* Header: Agent & Store Identity */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 text-left">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-stone-950 font-poppins">
                      {localAgentName || "Anaya"} Analytics &amp; Stats
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm font-mono text-stone-500 font-normal">
                    https://{connectedDomain || "yourstore.com"}
                  </p>
                </div>

                {/* Actions: Date Range Filter + Open Playground Test */}
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <div className="inline-flex items-center rounded-lg bg-stone-100 p-1">
                    {["7d", "30d"].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setAnalyticsRange(r)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                          analyticsRange === r
                            ? "bg-white text-stone-950 shadow-2xs"
                            : "text-stone-500 hover:text-stone-800"
                        }`}
                      >
                        {r === "7d" ? "Last 7 days" : "Last 30 days"}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsPlaygroundOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-950 hover:bg-stone-900 text-white text-xs font-medium tracking-wide transition-all shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#0ca656]" />
                    <span>Test in Playground</span>
                  </button>
                </div>
              </div>

              {statsError && <p className="text-xs text-red-600">{statsError}</p>}
              {/* 6 Clean Stat Cards in a Single Row */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
                
                {/* Stat 1: Total Conversations */}
                <div className="p-4 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-2">
                  <div className="flex items-center justify-between text-stone-500">
                    <span className="text-[11.5px] font-medium font-poppins text-stone-600 truncate pr-1">Total Chats</span>
                    <div className="w-7 h-7 rounded-lg bg-stone-100 flex items-center justify-center text-stone-600 shrink-0">
                      <MessageSquare className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-2xl font-bold font-poppins text-stone-950">{rangeConversations.length}</span>
                    <span className="text-[10.5px] text-emerald-600 font-medium font-poppins">{unreadInboxCount > 0 ? `${unreadInboxCount} new` : "Live"}</span>
                  </div>
                  <p className="text-[10px] text-stone-400 font-poppins truncate">Visitors helped</p>
                </div>

                {/* Stat 2: Captured High-Intent Leads */}
                <div className="p-4 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-2">
                  <div className="flex items-center justify-between text-stone-500">
                    <span className="text-[11.5px] font-medium font-poppins text-stone-600 truncate pr-1">Leads Collected</span>
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#0ca656] flex items-center justify-center shrink-0">
                      <Users className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-2xl font-bold font-poppins text-stone-950">{rangeLeads.length}</span>
                    <span className="text-[10.5px] text-stone-400 font-medium font-poppins">{newLeadsCount > 0 ? `${newLeadsCount} new` : "0%"}</span>
                  </div>
                  <p className="text-[10px] text-stone-400 font-poppins truncate">Emails &amp; phones</p>
                </div>

                {/* Stat 3: AI Autonomous Resolution */}
                <div className="p-4 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-2">
                  <div className="flex items-center justify-between text-stone-500">
                    <span className="text-[11.5px] font-medium font-poppins text-stone-600 truncate pr-1">Solved by AI</span>
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#0ca656] flex items-center justify-center shrink-0">
                      <Zap className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-2xl font-bold font-poppins text-stone-950">{solvedRate}%</span>
                    <span className="text-[10.5px] text-[#0ca656] font-medium font-poppins">Resolved</span>
                  </div>
                  <p className="text-[10px] text-stone-400 font-poppins truncate">Without human help</p>
                </div>

                {/* Stat 4: Estimated Pipeline / Influenced Revenue */}
                <div className="p-4 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-2">
                  <div className="flex items-center justify-between text-stone-500">
                    <span className="text-[11.5px] font-medium font-poppins text-stone-600 truncate pr-1">Est. Sales Value</span>
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <BarChart3 className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-xl font-bold font-poppins text-stone-950 truncate">{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(salesValue)}</span>
                    <span className="text-[10.5px] text-stone-400 font-medium font-poppins">--</span>
                  </div>
                  <p className="text-[10px] text-stone-400 font-poppins truncate">From AI chats</p>
                </div>

                {/* Stat 5: Average AI Response Speed */}
                <div className="p-4 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-2">
                  <div className="flex items-center justify-between text-stone-500">
                    <span className="text-[11.5px] font-medium font-poppins text-stone-600 truncate pr-1">Reply Speed</span>
                    <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-2xl font-bold font-poppins text-stone-950">&mdash;</span>
                    <span className="text-[10.5px] text-[#0ca656] font-medium font-poppins">Unavailable</span>
                  </div>
                  <p className="text-[10px] text-stone-400 font-poppins truncate">Avg response time</p>
                </div>

                {/* Stat 6: Knowledge Base Index */}
                <div className="p-4 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-2">
                  <div className="flex items-center justify-between text-stone-500">
                    <span className="text-[11.5px] font-medium font-poppins text-stone-600 truncate pr-1">Pages Trained</span>
                    <div className="w-7 h-7 rounded-lg bg-stone-100 flex items-center justify-center text-stone-600 shrink-0">
                      <Globe className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-2xl font-bold font-poppins text-stone-950">
                      {crawledPagesData.length || 0}
                    </span>
                    <span className="text-[10.5px] text-stone-500 font-medium font-poppins">Pages</span>
                  </div>
                  <p className="text-[10px] text-stone-400 font-poppins truncate">Searchable knowledge</p>
                </div>

              </div>

              {/* Chats & Conversions Trend (Half-Width Line Graph) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="p-5 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-950">Chats &amp; Conversions Trend</h3>
                      <p className="text-xs text-stone-400">
                        Conversation activity ({analyticsRange === "7d" ? "Last 7 days" : "Last 30 days"})
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-stone-600">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#0ca656]" />
                        Chats
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const buckets = rangeDays === 7 ? 7 : 4;
                    const interval = rangeDays / buckets;
                    const points = Array.from({ length: buckets }, (_, index) => {
                      const from = rangeStart + index * interval * 86400000;
                      const to = from + interval * 86400000;
                      return { label: rangeDays === 7 ? new Date(to).toLocaleDateString("en-IN", { weekday: "short" }) : `W${index + 1}`, chats: rangeConversations.filter(row => Date.parse(row.updated_at) >= from && Date.parse(row.updated_at) < to).length };
                    });
                    const w = 400;
                    const h = 130;
                    const padX = 16;
                    const padY = 14;
                    const maxVal = Math.max(1, ...points.map(point => point.chats));
                    const stepX = (w - padX * 2) / Math.max(points.length - 1, 1);
                    const toY = (val) => h - padY - (val / maxVal) * (h - padY * 2);
                    const coords = points.map((p, i) => [padX + i * stepX, toY(p.chats)]);

                    // Smooth cubic bezier trend line
                    const smoothPath = coords.reduce((acc, [x, y], i, arr) => {
                      if (i === 0) return `M ${x} ${y}`;
                      const [px, py] = arr[i - 1];
                      const cx = (px + x) / 2;
                      return `${acc} C ${cx} ${py}, ${cx} ${y}, ${x} ${y}`;
                    }, "");
                    const areaPath = `${smoothPath} L ${coords[coords.length - 1][0]} ${h - padY} L ${coords[0][0]} ${h - padY} Z`;

                    return (
                      <div className="space-y-2">
                        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 overflow-visible">
                          <defs>
                            <linearGradient id="anayaChatArea" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#0ca656" stopOpacity="0.22" />
                              <stop offset="100%" stopColor="#0ca656" stopOpacity="0" />
                            </linearGradient>
                          </defs>
                          {[0.25, 0.5, 0.75].map((r) => (
                            <line
                              key={r}
                              x1={padX}
                              x2={w - padX}
                              y1={padY + r * (h - padY * 2)}
                              y2={padY + r * (h - padY * 2)}
                              stroke="#e7e5e4"
                              strokeDasharray="3 3"
                              strokeWidth="1"
                            />
                          ))}
                          <path d={areaPath} fill="url(#anayaChatArea)" />
                          <path
                            d={smoothPath}
                            fill="none"
                            stroke="#0ca656"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {coords.map(([x, y], i) => (
                            <circle key={`c-${i}`} cx={x} cy={y} r="3.5" fill="#ffffff" stroke="#0ca656" strokeWidth="2" />
                          ))}
                        </svg>
                        <div className="flex items-center justify-between px-2">
                          {points.map((p) => (
                            <span key={p.label} className="text-[11px] text-stone-400 font-medium">
                              {p.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Top Asked Topics */}
                <div className="p-5 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-950">Top Asked Topics</h3>
                      <p className="text-xs text-stone-400">
                        What visitors ask most ({analyticsRange === "7d" ? "Last 7 days" : "Last 30 days"})
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3 pt-1">
                    {Object.entries(rangeConversations.reduce((counts, row) => { const label = row.intent_label || "General inquiry"; counts[label] = (counts[label] || 0) + 1; return counts; }, {})).map(([topic, count]) => ({ topic, pct: Math.round(count * 100 / rangeConversations.length) })).map((item) => (
                      <div key={item.topic} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-stone-800">{item.topic}</span>
                          <span className="font-mono text-stone-500">{item.pct}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-stone-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#0ca656]"
                            style={{ width: `${item.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom 2-Column Grid: Knowledge Gaps & Recent Conversations */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {/* Unanswered Questions / Knowledge Gaps */}
                <div className="p-5 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-950">Unanswered Questions</h3>
                      <p className="text-xs text-stone-400">Queries where AI needs more training data</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveItem("knowledge")}
                      className="text-xs font-medium text-[#0ca656] hover:underline cursor-pointer"
                    >
                      Train Answer →
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs text-stone-500">No unanswered-question tracking data available.</p>
                  </div>
                </div>

                {/* Recent Conversations */}
                <div className="p-5 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-colors bg-white space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-950">Recent Conversations</h3>
                      <p className="text-xs text-stone-400">Latest visitor interactions on your site</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveItem("inbox")}
                      className="text-xs font-medium text-[#0ca656] hover:underline cursor-pointer"
                    >
                      Open Inbox →
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {recentChats.length === 0 && <p className="text-xs text-stone-500">No recent conversations.</p>}
                    {recentChats.map((chat, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-lg bg-stone-50 border border-stone-200/70 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-stone-900 truncate">{chat.visitor}</p>
                          <p className="text-[11px] text-stone-500 truncate">{chat.msg}</p>
                        </div>
                        <span
                          className={`text-[10.5px] font-medium px-2 py-0.5 rounded-md shrink-0 ${
                            chat.status === "Lead"
                              ? "bg-emerald-50 text-[#0ca656] border border-emerald-200"
                              : "bg-stone-200/70 text-stone-700"
                          }`}
                        >
                          {chat.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

            </main>
          )}
        </div>
      </div>

      {/* DOMAIN MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-stone-200 shadow-2xl p-6 sm:p-8 space-y-6 relative">
            
            {/* Close Button */}
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute top-5 right-5 p-1.5 rounded-md hover:bg-stone-100 text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Modal Header */}
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-full bg-[#0ca656]/10 text-[#0ca656] flex items-center justify-center">
                <Globe className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-serif font-medium text-stone-950 tracking-tight">
                Connect your website domain
              </h3>
              <p className="text-xs sm:text-sm text-stone-500 font-sans leading-relaxed">
                Provide your main website URL. Our autonomous crawler will begin extracting product pages and knowledge base immediately.
              </p>
            </div>

            {/* Domain Form */}
            <form onSubmit={handleAddDomain} className="space-y-4 font-poppins">
              <div className="space-y-1.5 font-poppins">
                <label className="block text-xs font-medium text-stone-700 font-poppins">
                  Website or Storefront URL
                </label>
                <div className="flex items-center rounded-lg border border-stone-300 focus-within:border-stone-950 shadow-2xs bg-white px-3 py-2 transition-colors">
                  <span className="text-xs font-mono text-stone-400 select-none mr-1.5">
                    https://
                  </span>
                  <input
                    type="text"
                    required
                    disabled={isSubmitting}
                    value={domainInput}
                    onChange={(e) => setDomainInput(e.target.value)}
                    placeholder="mystore.com"
                    className="flex-1 text-sm outline-hidden text-stone-900 placeholder:text-stone-400 bg-transparent font-poppins"
                    autoFocus
                  />
                </div>
                
                {/* Disclaimer Text */}
                <p className="pt-1.5 text-[11px] text-stone-500 leading-relaxed font-poppins">
                  By adding your website domain, you confirm that you have authorization to index this site and agree to Anaya’s{" "}
                  <Link href="/terms" target="_blank" className="text-stone-900 underline hover:text-[#0ca656] transition-colors font-medium">
                    Terms &amp; Conditions
                  </Link>{" "}
                  and{" "}
                  <Link href="/privacy" target="_blank" className="text-stone-900 underline hover:text-[#0ca656] transition-colors font-medium">
                    Privacy Policy
                  </Link>.
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-600 text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-lg bg-stone-950 hover:bg-stone-900 text-white text-xs font-medium tracking-wide transition-all shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0ca656]" />
                      <span>Saving Domain...</span>
                    </>
                  ) : (
                    <>
                      <span>Save & Index Domain</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#0ca656]" />
                    </>
                  )}
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* 2ND MODAL: LIVE DOMAIN CRAWLING PROGRESS */}
      {isCrawlModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-xl bg-white rounded-2xl border border-stone-200 shadow-2xl p-5 sm:p-6 space-y-4 relative font-poppins overflow-hidden">
            
            {/* Close / Dismiss */}
            <button
              onClick={() => setIsCrawlModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-md hover:bg-stone-100 text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Large Brand Name & URL Header */}
            <div className="space-y-0.5 text-left border-b border-stone-100 pb-3 pr-8">
              <h3 className="text-xl sm:text-2xl font-semibold text-stone-950 tracking-tight font-poppins break-all leading-tight">
                {siteBrandName || crawlingDomain}
              </h3>
              <p className="text-xs text-stone-400 font-poppins font-mono">
                https://{crawlingDomain}
              </p>
            </div>

            {/* Live Crawling Indicator with Dynamic Step-by-Step ThoughtLine */}
            <div className="space-y-3.5 max-w-full overflow-hidden pt-0.5">
              <div className="flex items-center justify-between pb-1">
                <div className="flex-1 min-w-0 pr-2">
                  <ThoughtLine
                    label="Crawling storefront data…"
                    doneLabel={crawlError ? "Crawling failed" : "Crawling complete"}
                    glyph="sparkle"
                    color="#18181b"
                    glyphColor="#0ca656"
                    working={crawlProgress < 100}
                    fontSize={14}
                    steps={visibleSteps}
                    collapsible={true}
                    collapseOnSettle={false}
                  />
                </div>
                <span className="text-xs font-mono font-semibold text-[#0ca656] shrink-0 self-start mt-0.5">
                  {crawlProgress}%
                </span>
              </div>

              {/* Animated Progress Bar */}
              <div className="w-full h-1.5 rounded-full bg-stone-100 overflow-hidden">
                <div
                  className="h-full bg-[#0ca656] transition-all duration-500 rounded-full"
                  style={{ width: `${crawlProgress}%` }}
                />
              </div>

              {/* Status Milestone text */}
              <div className="flex items-center text-xs text-stone-500 font-poppins pt-0.5">
                <span className="truncate">
                  {crawlProgress < 100 
                    ? (visibleSteps[visibleSteps.length - 1] || "Connecting...") 
                    : crawlError || "Store catalog successfully indexed!"}
                </span>
              </div>
            </div>

            {/* Footer buttons */}
            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-stone-400 font-poppins">
                You can close this window; crawling continues in background.
              </span>
              <button
                type="button"
                onClick={() => setIsCrawlModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-stone-950 hover:bg-stone-900 text-white text-xs font-medium transition-all cursor-pointer shrink-0"
              >
                {crawlProgress === 100 ? "Done" : "Got it"}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* LIVE AI PLAYGROUND SLIDE-OVER DRAWER (Matches exact Floating Widget UI with rounded-xl capsule) */}
      <AnimatePresence>
        {isPlaygroundOpen && (
          <div className="fixed inset-0 z-50 flex justify-end items-end sm:items-center p-0 sm:p-6 bg-stone-950/40 backdrop-blur-xs font-poppins">
            {/* Backdrop click to close */}
            <div
              className="absolute inset-0"
              onClick={() => setIsPlaygroundOpen(false)}
            />

            {/* Slide-in Drawer Container with rounded-xl capsule aesthetic */}
            <motion.div
              initial={{ x: "100%", opacity: 0.5 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: "100%", opacity: 0 }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="relative w-full max-w-[400px] h-[92vh] sm:h-[680px] max-h-[100vh] bg-white/95 backdrop-blur-2xl rounded-t-3xl sm:rounded-3xl border border-stone-200/90 shadow-2xl flex flex-col z-10 overflow-hidden"
            >
              {/* Widget-identical Header */}
              <div className="px-5 py-4 border-b border-stone-100/70 flex items-center justify-between bg-white/70 backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 flex items-center justify-center">
                    <svg width="28" height="28" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" fill="#0ca656">
                      <ellipse cx="50" cy="18" rx="6" ry="14" />
                      <ellipse cx="50" cy="82" rx="6" ry="14" />
                      <ellipse cx="18" cy="50" rx="14" ry="6" />
                      <ellipse cx="82" cy="50" rx="14" ry="6" />
                      <ellipse cx="27" cy="27" rx="6" ry="12" transform="rotate(-45 27 27)" />
                      <ellipse cx="73" cy="27" rx="6" ry="12" transform="rotate(45 73 27)" />
                      <ellipse cx="27" cy="73" rx="6" ry="12" transform="rotate(45 27 73)" />
                      <ellipse cx="73" cy="73" rx="6" ry="12" transform="rotate(-45 73 73)" />
                      <circle cx="50" cy="50" r="11" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-stone-900 tracking-tight font-poppins">
                      {localAgentName || "Anaya"}
                    </h3>
                    <div className="text-[11px] text-[#0ca656] font-medium flex items-center gap-1.5 font-poppins">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0ca656] animate-pulse inline-block" />
                      Online &bull; Instant Store Help
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsPlaygroundOpen(false)}
                  className="w-8 h-8 rounded-full bg-stone-100/80 hover:bg-stone-200/80 text-stone-500 hover:text-stone-800 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Chat Messages Feed with Widget Bubble Aesthetics */}
              <div className="flex-1 p-5 overflow-y-auto space-y-3.5 text-xs font-poppins">
                {testMessages.map((msg, idx) => {
                  const isUser = msg.role === "user";
                  return (
                    <div
                      key={idx}
                      className={`flex items-end gap-2 ${isUser ? "justify-end" : "justify-start"}`}
                    >
                      {!isUser && (
                        <div className="w-6 h-6 shrink-0 mb-1 flex items-center justify-center">
                          <svg width="22" height="22" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" fill="#0ca656">
                            <ellipse cx="50" cy="18" rx="6" ry="14" />
                            <ellipse cx="50" cy="82" rx="6" ry="14" />
                            <ellipse cx="18" cy="50" rx="14" ry="6" />
                            <ellipse cx="82" cy="50" rx="14" ry="6" />
                            <ellipse cx="27" cy="27" rx="6" ry="12" transform="rotate(-45 27 27)" />
                            <ellipse cx="73" cy="27" rx="6" ry="12" transform="rotate(45 73 27)" />
                            <ellipse cx="27" cy="73" rx="6" ry="12" transform="rotate(45 27 73)" />
                            <ellipse cx="73" cy="73" rx="6" ry="12" transform="rotate(-45 73 73)" />
                            <circle cx="50" cy="50" r="11" />
                          </svg>
                        </div>
                      )}

                      <div
                        className={`max-w-[85%] px-4 py-3 rounded-3xl leading-relaxed text-[13px] break-words ${
                          isUser
                            ? "bg-[#18181b] text-white"
                            : "bg-stone-100/90 text-stone-900 shadow-2xs"
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                })}

                {/* 3-Dot Widget-identical Typing Animation */}
                {isTestThinking && (
                  <div className="flex items-end gap-2 justify-start">
                    <div className="w-6 h-6 shrink-0 mb-1 flex items-center justify-center">
                      <svg width="22" height="22" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" fill="#0ca656">
                        <ellipse cx="50" cy="18" rx="6" ry="14" />
                        <ellipse cx="50" cy="82" rx="6" ry="14" />
                        <ellipse cx="18" cy="50" rx="14" ry="6" />
                        <ellipse cx="82" cy="50" rx="14" ry="6" />
                        <ellipse cx="27" cy="27" rx="6" ry="12" transform="rotate(-45 27 27)" />
                        <ellipse cx="73" cy="27" rx="6" ry="12" transform="rotate(45 73 27)" />
                        <ellipse cx="27" cy="73" rx="6" ry="12" transform="rotate(45 27 73)" />
                        <ellipse cx="73" cy="73" rx="6" ry="12" transform="rotate(-45 73 73)" />
                        <circle cx="50" cy="50" r="11" />
                      </svg>
                    </div>
                    <div className="bg-stone-100/90 px-4 py-3 rounded-3xl flex items-center gap-1.5 shadow-2xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0ca656] animate-bounce [animation-delay:-0.3s]"></span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0ca656] animate-bounce [animation-delay:-0.15s]"></span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0ca656] animate-bounce"></span>
                    </div>
                  </div>
                )}
              </div>

              {/* Chat Input Container identical to Widget capsule */}
              <form
                onSubmit={handleSendTestMessage}
                className="p-4 bg-transparent border-t border-stone-100/60 flex items-center gap-2"
              >
                <div className="flex-1 relative flex items-center">
                  <input
                    type="text"
                    value={testInput}
                    onChange={(e) => setTestInput(e.target.value)}
                    placeholder={isListeningMic ? "Listening..." : "Type or click mic to talk..."}
                    className="w-full pl-4 pr-11 py-3 rounded-full bg-stone-100/95 text-stone-900 text-xs placeholder:text-stone-400 outline-hidden font-poppins transition-all focus:bg-stone-100"
                  />
                  <button
                    type="button"
                    onClick={toggleMicInput}
                    title="Voice to text (bol kar likhein)"
                    className={`absolute right-2.5 p-1.5 rounded-full transition-all cursor-pointer ${
                      isListeningMic 
                        ? "bg-[#0ca656] text-white shadow-[0_0_10px_rgba(12,166,86,0.5)] animate-pulse" 
                        : "text-stone-400 hover:text-stone-700"
                    }`}
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={!testInput.trim() || isTestThinking}
                  className="w-10 h-10 rounded-full bg-[#18181b] hover:bg-stone-800 disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-transform cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}