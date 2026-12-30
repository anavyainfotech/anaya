"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Search, 
  Send, 
  Mic,
  Phone, 
  Mail, 
  MapPin, 
  Globe, 
  Sparkles, 
  User, 
  Bot, 
  CheckCircle2, 
  Flame, 
  Check,
  MessageSquare,
  ChevronRight,
  ShieldCheck,
  ExternalLink,
  SlidersHorizontal,
  Clock,
  RefreshCw,
  Plus,
  Smile,
  Paperclip,
  X,
  MoreHorizontal,
  ArrowLeft
} from "lucide-react";

// Base conversations (Demo conversations for frontend preview)
const getBaseConversations = (domainName = "anavyainfotech.com", agent = "Anaya") => [
  {
    id: "demo-1",
    unread: true,
    isHumanTakeover: false,
    status: "Hot Lead",
    timestamp: "2m ago",
    customer: {
      name: "Rahul Sharma",
      email: "rahul@designco.in",
      phone: "+91 98765 43210",
      location: "Mumbai, India",
      currentPage: `https://${domainName}/pricing`,
    },
    messages: [
      {
        id: "m1",
        sender: "customer",
        text: "Hi, do you offer custom pricing for 5+ websites?",
        time: "11:14 PM",
      },
      {
        id: "m2",
        sender: "ai",
        text: `Hi Rahul! Yes, ${agent} supports multi-domain plans with volume discounts. Would you like me to share the enterprise quote or connect you with our team?`,
        time: "11:14 PM",
      },
      {
        id: "m3",
        sender: "customer",
        text: "Please share the quote on my email rahul@designco.in",
        time: "11:15 PM",
      },
    ],
  },
  {
    id: "demo-2",
    unread: false,
    isHumanTakeover: false,
    status: "Resolved",
    timestamp: "18m ago",
    customer: {
      name: "Priya Verma",
      email: "priya.v@shopkart.in",
      phone: "+91 91234 56789",
      location: "Bengaluru, India",
      currentPage: `https://${domainName}/docs`,
    },
    messages: [
      {
        id: "m4",
        sender: "customer",
        text: "How do I install the widget on Shopify?",
        time: "10:58 PM",
      },
      {
        id: "m5",
        sender: "ai",
        text: "Go to Online Store > Themes > Edit code > theme.liquid and paste your script tag right above </body>. Takes under 60 seconds!",
        time: "10:58 PM",
      },
    ],
  },
];

export default function InboxView({ agentName = "Anaya", brandColor = "#0ca656", connectedDomain = "anavyainfotech.com", domainId = null }) {
  const [conversations, setConversations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [sortOrder, setSortOrder] = useState("new"); // "new" | "old"
  const [activeFilter, setActiveFilter] = useState("all"); // "all" | "unread" | "ai" | "human"
  const [searchQuery, setSearchQuery] = useState("");
  const [replyText, setReplyText] = useState("");
  const [isCopied, setIsCopied] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isListeningMic, setIsListeningMic] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [attachedFile, setAttachedFile] = useState(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0, active: false });
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [mobileShowDetails, setMobileShowDetails] = useState(false);

  const handleRefineMessage = () => {
    if (!replyText.trim()) return;
    const cleaned = replyText.trim();
    const polished = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    setReplyText(
      polished.endsWith(".") || polished.endsWith("?") || polished.endsWith("!")
        ? `${polished} Let me know if you need any further help!`
        : `${polished}. Let me know if you need any further help!`
    );
  };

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
        setReplyText(currentTranscript);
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

  // Conversations state (ready for Postgres API integration)
  useEffect(() => {
    try {
      // Remove legacy persistent browser copies of conversation transcripts.
      Object.keys(localStorage).filter(key => key.startsWith("anaya_inbox_")).forEach(key => localStorage.removeItem(key));
    } catch (_) {}
    handleResetData();
  }, [connectedDomain]);

  // Conversation transcripts stay in memory while the Inbox is open.
  const updateConversations = (newConvs) => setConversations(newConvs);

  // Active selected conversation
  const activeConv = conversations.find((c) => c.id === selectedId) || conversations[0];

  // Filtering & Sorting conversations (New / Old)
  const filteredConversations = conversations
    .filter((c) => {
      const matchesSearch = 
        c.customer.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.customer.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.customer.phone.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.messages.some((m) => m.text.toLowerCase().includes(searchQuery.toLowerCase()));

      if (!matchesSearch) return false;
      if (activeFilter === "unread") return Boolean(c.unread);
      if (activeFilter === "ai") return c.handlingMode !== "human";
      if (activeFilter === "human") return c.handlingMode === "human";
      return true;
    })
    .sort((a, b) => {
      if (sortOrder === "new") return 0; // Default newest on top
      return -1; // Reverse for oldest
    });

  // Toggle Human Takeover vs AI Autonomous Mode
  const toggleTakeover = (convId) => {
    const updated = conversations.map((c) => {
      if (c.id === convId) {
        const nextMode = c.handlingMode === "ai" ? "human" : "ai";
        return { ...c, handlingMode: nextMode };
      }
      return c;
    });
    updateConversations(updated);
  };

  // Toggle Resolve / Active Status
  const toggleStatus = (convId) => {
    const updated = conversations.map((c) => {
      if (c.id === convId) {
        const nextStatus = c.status === "active" ? "resolved" : "active";
        return { ...c, status: nextStatus };
      }
      return c;
    });
    updateConversations(updated);
  };

  // Real AI or Live Agent Message Handshake
  const handleSendMessage = async (e) => {
    e?.preventDefault();
    if (!replyText.trim() || !activeConv || isSendingReply) return;

    const textToSend = replyText.trim();
    setReplyText("");

    const newHumanMsg = {
      id: `m-${Date.now()}`,
      sender: "human",
      time: "Just now",
      text: textToSend
    };

    const nextMessages = [...activeConv.messages, newHumanMsg];

    // Optimistically update conversation
    const updatedConvs = conversations.map((c) => {
      if (c.id === activeConv.id) {
        return {
          ...c,
          handlingMode: "human",
          timestamp: "Just now",
          unread: false,
          messages: nextMessages
        };
      }
      return c;
    });
    updateConversations(updatedConvs);
  };

  // Select conversation & mark as read
  const handleSelectConv = (id) => {
    setSelectedId(id);
    const updated = conversations.map((c) => (c.id === id ? { ...c, unread: false } : c));
    updateConversations(updated);
  };

  const handleCopyPhone = (text) => {
    navigator.clipboard.writeText(text);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  // Reset / Refresh Data to sync latest conversations from Supabase
  const handleResetData = async () => {
    try {
      setIsLoading(true);
      const { getBackend } = await import("@/lib/amplify/config");
      const supabase = getBackend();
      
      let query = supabase
        .from("conversations")
        .select("*")
        .order("updated_at", { ascending: false });

      if (connectedDomain) {
        const clean = connectedDomain.replace(/^https?:\/\//i, "").replace(/\/$/, "");
        query = query.eq("domain_name", clean);
      }

      const { data: convs, error } = await query;
      if (!error && Array.isArray(convs)) {
        const formatted = convs.map(c => ({
          id: c.id,
          customer: {
            name: c.customer_name || "Store Visitor",
            phone: c.customer_phone || "Not provided",
            email: c.customer_email || "Not provided",
            location: c.location || "Online Visitor"
          },
          status: c.status || "active",
          handlingMode: c.handling_mode || "ai",
          channel: c.domain_name || "Website Widget",
          pageVisited: c.page_visited || `https://${connectedDomain || "store"}`,
          timestamp: new Date(c.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          unread: c.unread ?? true,
          messages: Array.isArray(c.messages) ? c.messages : []
        }));

        setConversations(formatted);
        setSelectedId(prev => formatted.some(c => c.id === prev) ? prev : formatted[0]?.id || "");
      } else {
        throw new Error("Could not load conversations");
      }
    } catch (err) {
      console.warn("Refresh error:", err);
      setConversations([]);
      setSelectedId("");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex-1 flex overflow-hidden border-t border-stone-200/80 bg-white font-poppins">
      
      {/* LEFT PANE: Conversation List (Full width on mobile, 320px on desktop) */}
      <aside className={`${mobileShowChat ? "hidden md:flex" : "flex"} w-full md:w-80 lg:w-88 border-r border-stone-200/80 bg-white flex-col shrink-0`}>
        
        {/* Filter bar & Quick Search */}
        <div className="p-3.5 border-b border-stone-100 space-y-2.5">
          {/* Search Input matching dashboard style */}
          <div className="relative h-8 flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-3 text-stone-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              className="w-full h-full pl-8 pr-3 rounded-lg bg-stone-100/70 hover:bg-stone-100 focus:bg-white border border-transparent focus:border-stone-300 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-hidden transition-all shadow-2xs"
            />
          </div>

          {/* Filter Pills & Refresh */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {[
                { id: "all", label: "All" },
                { id: "unread", label: "Unread" },
                { id: "ai", label: "AI Handled" },
                { id: "human", label: "Needs Human" },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer ${
                    activeFilter === f.id
                      ? "bg-stone-900 text-white"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200/70"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              onClick={handleResetData}
              title="Reset conversations for this domain"
              className="p-1 rounded-md text-stone-400 hover:text-[#0ca656] hover:bg-emerald-50 transition-colors shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Conversation Cards Scroll List with breathing margin */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {isLoading && conversations.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <RefreshCw className="w-5 h-5 text-stone-400 animate-spin mx-auto" />
              <p className="text-xs text-stone-500 font-medium">Loading conversations...</p>
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <MessageSquare className="w-7 h-7 text-stone-300 mx-auto" />
              <p className="text-xs text-stone-500 font-medium">No conversations found</p>
              <p className="text-[11px] text-stone-400">Try adjusting your filters or search keywords.</p>
            </div>
          ) : (
            filteredConversations.map((c) => {
              const isSelected = c.id === activeConv?.id;
              const lastMsg = c.messages[c.messages.length - 1];
              const initial = c.customer.name.charAt(0).toUpperCase();

              return (
                <button
                  key={c.id}
                  onClick={() => {
                    handleSelectConv(c.id);
                    setMobileShowChat(true);
                  }}
                  className={`w-full text-left p-3 rounded-xl transition-all flex items-start gap-3 relative cursor-pointer ${
                    isSelected
                      ? "bg-stone-100 text-stone-900"
                      : "bg-white hover:bg-stone-50 text-stone-700"
                  }`}
                >
                  {/* Customer Avatar matching dashboard circle style */}
                  <div className="relative shrink-0">
                    <div className="w-8 h-8 rounded-full bg-stone-900 text-white flex items-center justify-center text-xs font-semibold shadow-2xs">
                      {initial}
                    </div>
                    {c.handlingMode === "ai" ? (
                      <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#0ca656] text-white flex items-center justify-center text-[8px] shadow-xs" title="Autonomous AI">
                        <Bot className="w-2 h-2" />
                      </div>
                    ) : (
                      <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-stone-950 text-white flex items-center justify-center text-[8px] shadow-xs" title="Human Agent Takeover">
                        <User className="w-2 h-2" />
                      </div>
                    )}
                  </div>

                  {/* Meta & Last Message */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-xs truncate ${c.unread ? "font-bold text-stone-950" : "font-medium text-stone-800"}`}>
                        {c.customer.name}
                      </span>
                      <span className="text-[10px] text-stone-400 shrink-0 font-mono">
                        {c.timestamp}
                      </span>
                    </div>

                    <p className={`text-[11.5px] truncate ${c.unread ? "font-medium text-stone-900" : "text-stone-500"}`}>
                      {lastMsg ? lastMsg.text : "No messages yet"}
                    </p>

                    {/* Unread indicator */}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* CENTER & RIGHT: Active Chat & Dossier */}
      {activeConv ? (
        <div className={`${mobileShowChat ? "flex" : "hidden md:flex"} flex-1 overflow-hidden`}>
          
          {/* Center Chat Transcript & Reply */}
          <div className="flex-1 flex flex-col bg-[#fafaf9]/60 overflow-hidden md:border-r border-stone-200/80">
            
            {/* Chat Header: Customer details & Mode Toggles (Clean, borderless, transparent background) */}
            <div className="px-4 sm:px-5 py-3.5 bg-transparent flex items-center justify-between gap-3 sm:gap-4 shrink-0">
              
              {/* Customer info (Click on mobile/tablet to open Customer Details) */}
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowChat(false)}
                  className="md:hidden p-1.5 -ml-1 rounded-lg text-stone-600 hover:bg-stone-200/60 cursor-pointer shrink-0"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMobileShowDetails(true)}
                  className="flex items-center gap-2.5 sm:gap-3 min-w-0 text-left cursor-pointer xl:cursor-default"
                  title="View customer details"
                >
                  <div className="w-8 h-8 rounded-full bg-stone-900 text-white flex items-center justify-center text-xs font-semibold shrink-0 shadow-2xs">
                    {activeConv.customer.name.charAt(0).toUpperCase()}
                  </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs sm:text-sm font-semibold text-stone-900 truncate">
                      {activeConv.customer.name}
                    </h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 font-mono">
                      {activeConv.channel}
                    </span>
                  </div>
                </div>
                </button>
              </div>

              {/* Action buttons matching dashboard style */}
              <div className="flex items-center gap-2 shrink-0">
                {/* Three-Dot Horizontal Menu (Borderless) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsHeaderMenuOpen((prev) => !prev)}
                    title="More actions"
                    className="p-2 rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition-all cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  <AnimatePresence>
                    {isHeaderMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: -6 }}
                        transition={{ duration: 0.15, ease: "easeOut" }}
                        className="absolute right-0 mt-1.5 w-48 rounded-xl bg-white border border-stone-200 shadow-lg py-1.5 z-40 text-xs origin-top-right"
                      >
                      <button
                        type="button"
                        onClick={() => {
                          toggleStatus(activeConv.id);
                          setIsHeaderMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 transition-colors cursor-pointer"
                      >
                        {activeConv.status === "resolved" ? "Reopen Conversation" : "Mark as Resolved"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setConversations((prev) =>
                            prev.map((c) => (c.id === activeConv.id ? { ...c, unread: true } : c))
                          );
                          setIsHeaderMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 transition-colors cursor-pointer"
                      >
                        Mark as Unread
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const transcript = activeConv.messages
                            .map((m) => `[${m.sender.toUpperCase()}] ${m.text}`)
                            .join("\n");
                          navigator.clipboard?.writeText(transcript);
                          setIsHeaderMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 transition-colors cursor-pointer"
                      >
                        Copy Chat Transcript
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setConversations((prev) =>
                            prev.map((c) => (c.id === activeConv.id ? { ...c, status: "blocked" } : c))
                          );
                          setIsHeaderMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                      >
                        Block Visitor
                      </button>

                      <div className="my-1 border-t border-stone-100" />

                      <button
                        type="button"
                        onClick={() => {
                          const remaining = conversations.filter((c) => c.id !== activeConv.id);
                          setConversations(remaining);
                          setSelectedId(remaining[0]?.id || "");
                          setIsHeaderMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        Delete Conversation
                      </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

            </div>

            {/* Chat Messages Feed with Chatbot-identical Bubble & Icon Aesthetics */}
            <div className="flex-1 p-5 overflow-y-auto thin-scrollbar space-y-3.5 text-xs font-poppins">
              {activeConv.messages.map((m) => {
                const isCustomer = m.sender === "customer";
                const isAI = m.sender === "ai";
                const isHumanAgent = m.sender === "human";

                return (
                  <div
                    key={m.id}
                    className={`flex items-start gap-2 ${isCustomer ? "justify-start" : "justify-end"}`}
                  >
                    {/* Customer Icon on Left (Top-aligned) */}
                    {isCustomer && (
                      <div className="w-6 h-6 shrink-0 mt-1 rounded-full bg-stone-200 text-stone-700 flex items-center justify-center">
                        <User className="w-3.5 h-3.5" />
                      </div>
                    )}

                    {/* Chat Bubble with identical rounded-3xl aesthetics */}
                    <div
                      className={`max-w-[80%] px-4 py-3 rounded-3xl leading-relaxed text-[13px] break-words shadow-2xs ${
                        isCustomer
                          ? "bg-[#18181b] text-white"
                          : isAI
                          ? "bg-stone-100/95 text-stone-900 border border-stone-200/40"
                          : "bg-[#0ca656] text-white"
                      }`}
                    >
                      <div>{m.text}</div>
                      {m.time && (
                        <div
                          className={`mt-1 text-[10px] ${
                            isCustomer
                              ? "text-stone-400 text-left"
                              : isAI
                              ? "text-stone-400 text-right"
                              : "text-emerald-100 text-right"
                          }`}
                        >
                          {m.time}
                        </div>
                      )}
                    </div>

                    {/* Bot Icon on Right (Top-aligned) */}
                    {isAI && (
                      <div className="w-6 h-6 shrink-0 mt-1 flex items-center justify-center">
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

                    {/* Human Agent Icon on Right (Top-aligned) */}
                    {isHumanAgent && (
                      <div className="w-6 h-6 shrink-0 mt-1 rounded-full bg-[#0ca656] text-white flex items-center justify-center text-[10px]">
                        <User className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Gemini-style Tall Chat Composer with Cursor-Tracking Border Glow */}
            <form
              onSubmit={handleSendMessage}
              className="p-3 sm:p-4 bg-white border-t border-stone-100/80"
            >
              <div
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setMousePos({
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                    active: true,
                  });
                }}
                onMouseLeave={() => setMousePos((prev) => ({ ...prev, active: false }))}
                style={{
                  background: mousePos.active
                    ? `radial-gradient(160px circle at ${mousePos.x}px ${mousePos.y}px, #0ca656, rgba(12,166,86,0.22) 55%, rgba(214,211,209,0.75) 100%)`
                    : "rgba(214,211,209,0.75)",
                }}
                className="relative rounded-2xl p-[1.5px] transition-all"
              >
                <div className="rounded-[14.5px] bg-white p-2.5 space-y-1.5">
                {attachedFile && (
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-[11px] text-stone-700">
                    <Paperclip className="w-3 h-3 text-[#0ca656]" />
                    <span className="truncate max-w-[180px]">{attachedFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachedFile(null)}
                      className="text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                <textarea
                  rows={1}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                    }
                  }}
                  placeholder={
                    isListeningMic
                      ? "Listening... (boliye)"
                      : activeConv.handlingMode === "human"
                      ? `Reply as live agent to ${activeConv.customer.name}...`
                      : "Type your message, attach a file, or use mic..."
                  }
                  className="w-full min-h-[34px] max-h-28 bg-transparent text-stone-900 text-xs placeholder:text-stone-400 outline-hidden resize-none font-poppins leading-relaxed"
                />

                <div className="flex items-center justify-between pt-1">
                  {/* Left Tools: File Upload, Emoji, Refine */}
                  <div className="flex items-center gap-1 relative">
                    <label
                      title="Attach file"
                      className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 transition-colors cursor-pointer"
                    >
                      <Paperclip className="w-4 h-4" />
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) setAttachedFile(file);
                          e.target.value = "";
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker((prev) => !prev)}
                      title="Insert emoji"
                      className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 transition-colors cursor-pointer"
                    >
                      <Smile className="w-4 h-4" />
                    </button>

                    {showEmojiPicker && (
                      <div className="absolute bottom-9 left-0 z-30 p-2 rounded-xl bg-white border border-stone-200 shadow-lg flex items-center gap-1.5">
                        {["👋", "😊", "🙏", "👍", "🔥", "🎉", "✅", "💬"].map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setReplyText((prev) => `${prev}${em}`);
                              setShowEmojiPicker(false);
                            }}
                            className="w-7 h-7 rounded-lg hover:bg-stone-100 flex items-center justify-center text-sm cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleRefineMessage}
                      disabled={!replyText.trim()}
                      title="Refine message"
                      className="p-1.5 rounded-lg text-stone-500 hover:text-[#0ca656] hover:bg-emerald-50 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Right Tools: Mic & Send */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleMicInput}
                      title="Voice to text (bol kar likhein)"
                      className={`p-2 rounded-full transition-all cursor-pointer ${
                        isListeningMic
                          ? "bg-[#0ca656] text-white shadow-[0_0_10px_rgba(12,166,86,0.5)] animate-pulse"
                          : "text-stone-500 hover:text-stone-900 hover:bg-stone-200/60"
                      }`}
                    >
                      <Mic className="w-4 h-4" />
                    </button>

                    <button
                      type="submit"
                      disabled={(!replyText.trim() && !attachedFile) || isSendingReply}
                      className="w-8 h-8 rounded-full bg-[#18181b] hover:bg-stone-800 disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-transform cursor-pointer shadow-xs"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                </div>
              </div>
            </form>

          </div>

          {/* Right Lead & Context Dossier (Desktop static + Mobile slide-over) */}
          {mobileShowDetails && (
            <div
              className="fixed inset-0 z-40 bg-stone-950/40 backdrop-blur-xs xl:hidden"
              onClick={() => setMobileShowDetails(false)}
            />
          )}
          <aside
            className={`${
              mobileShowDetails
                ? "fixed inset-y-0 right-0 z-50 w-80 max-w-[85vw] block shadow-2xl"
                : "hidden xl:block w-72 lg:w-80"
            } bg-white p-5 overflow-y-auto thin-scrollbar space-y-5 shrink-0`}
          >
            {mobileShowDetails && (
              <div className="flex items-center justify-between pb-2 border-b border-stone-100 xl:hidden">
                <span className="text-xs font-semibold text-stone-900">Customer Details</span>
                <button
                  type="button"
                  onClick={() => setMobileShowDetails(false)}
                  className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            
            {/* Customer identity card */}
            <div className="text-center space-y-2 pb-4 border-b border-stone-100">
              <div className="w-12 h-12 mx-auto rounded-full bg-stone-900 text-white flex items-center justify-center text-base font-bold shadow-xs">
                {activeConv.customer.name.charAt(0).toUpperCase()}
              </div>
              <h4 className="text-sm font-semibold text-stone-900">
                {activeConv.customer.name}
              </h4>
              <div className="flex items-center justify-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0ca656]"></span>
                <span className="text-[11px] text-stone-500 font-medium capitalize">
                  {activeConv.status} visitor
                </span>
              </div>
            </div>

            {/* Contact Information */}
            <div className="space-y-2.5">
              <h5 className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Contact Details
              </h5>

              <div className="space-y-2 text-xs">
                {/* Phone */}
                <div className="flex items-center justify-between p-2 rounded-lg bg-stone-50 border border-stone-100">
                  <div className="flex items-center gap-2 truncate">
                    <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    <span className="font-mono text-stone-800 text-[11px] truncate">
                      {activeConv.customer.phone}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyPhone(activeConv.customer.phone)}
                    className="text-[10px] text-stone-500 hover:text-[#0ca656] p-1 cursor-pointer"
                    title="Copy phone"
                  >
                    {isCopied ? <Check className="w-3 h-3 text-[#0ca656]" /> : "Copy"}
                  </button>
                </div>

                {/* Email */}
                <div className="flex items-center gap-2 p-2 rounded-lg bg-stone-50 border border-stone-100">
                  <Mail className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span className="font-mono text-stone-800 text-[11px] truncate">
                    {activeConv.customer.email}
                  </span>
                </div>

                {/* Location */}
                <div className="flex items-center gap-2 p-2 rounded-lg bg-stone-50 border border-stone-100">
                  <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span className="text-stone-700 text-[11.5px] truncate">
                    {activeConv.customer.location}
                  </span>
                </div>
              </div>
            </div>

            {/* Chat Info */}
            <div className="space-y-2.5 pt-1">
              <h5 className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Chat Info
              </h5>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between py-1 border-b border-stone-100 text-[11px]">
                  <span className="text-stone-400">Chat ID</span>
                  <span className="font-mono text-stone-700">#{String(activeConv.id).slice(0, 8)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-stone-100 text-[11px]">
                  <span className="text-stone-400">Status</span>
                  <span className="font-medium text-stone-700">{activeConv.status || "Active"}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-stone-100 text-[11px]">
                  <span className="text-stone-400">Messages</span>
                  <span className="font-mono text-stone-700">{activeConv.messages?.length || 0}</span>
                </div>
              </div>
            </div>

            {/* Visit Info & Visited Page */}
            <div className="space-y-2.5 pt-1">
              <h5 className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Visit Info
              </h5>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between py-1 border-b border-stone-100 text-[11px]">
                  <span className="text-stone-400">Visited Page</span>
                  <span className="font-mono text-stone-700 truncate max-w-[140px]" title={activeConv.pageVisited || activeConv.customer?.currentPage}>
                    {activeConv.pageVisited || activeConv.customer?.currentPage || "—"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-stone-100 text-[11px]">
                  <span className="text-stone-400">Device</span>
                  <span className="font-medium text-stone-700">{activeConv.device || "Desktop · Chrome"}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-stone-100 text-[11px]">
                  <span className="text-stone-400">Visits</span>
                  <span className="font-mono text-stone-700">{activeConv.visitCount || 1}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-stone-100 text-[11px]">
                  <span className="text-stone-400">Channel</span>
                  <span className="font-medium text-stone-700">{activeConv.channel || "Website Widget"}</span>
                </div>
              </div>
            </div>

            {/* Call action */}
            <div className="pt-2">
              <a
                href={`tel:${activeConv.customer.phone}`}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#0ca656] hover:bg-[#098b48] text-white text-xs font-medium transition-all shadow-xs cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5 text-white" />
                <span>Call Customer</span>
              </a>
            </div>

          </aside>

        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2.5">
          <div className="w-12 h-12 rounded-full bg-stone-100 flex items-center justify-center text-stone-400">
            <MessageSquare className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-stone-800">No active conversations</p>
          <p className="text-xs text-stone-400 max-w-sm">
            When visitors interact with your website widget, live chat transcripts and AI autonomous messages will appear here in real-time.
          </p>
        </div>
      )}

    </div>
  );
}
