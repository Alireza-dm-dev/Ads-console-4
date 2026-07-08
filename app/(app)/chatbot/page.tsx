"use client";

import { useState, useRef, useEffect, useCallback, type KeyboardEvent, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { MessageSquare, Send, Sparkles, User, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ChatRange = "1" | "7" | "30" | "90";

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: Date;
}

interface DataAvailability {
  ga4: boolean;
  searchConsole: boolean;
  googleAds: boolean;
}

interface InsightPayload {
  title: string;
  platform: string;
  metric: string;
  period: string;
  periodDays: number;
  severity: string;
  explanation: string;
  recommendedAction: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SUGGESTED_QUESTIONS = [
  "What are the biggest issues in the last 30 days?",
  "Which organic keywords need attention?",
  "Which landing pages should we improve?",
  "What changed recently?",
  "What should I do next?",
  "Is Google Ads data available?",
];

const RANGE_LABELS: Record<ChatRange, string> = {
  "1": "Yesterday",
  "7": "Last 7 days",
  "30": "Last 30 days",
  "90": "Last 90 days",
};

function insightToChatRange(periodDays: number): ChatRange {
  if (periodDays === 1) return "1";
  if (periodDays <= 7) return "7";
  if (periodDays <= 30) return "30";
  return "90";
}

function parseInsightPayload(raw: string): InsightPayload | null {
  try {
    const parsed = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof parsed.title === "string" &&
      typeof parsed.platform === "string"
    ) {
      return parsed as InsightPayload;
    }
  } catch { /* malformed payload — ignore */ }
  return null;
}

function buildInvestigationPrompt(insight: InsightPayload): string {
  return `Investigate this marketing performance change using the available dashboard data.

Insight: ${insight.title}
Platform: ${insight.platform}
Metric: ${insight.metric}
Period: ${insight.period}
Severity: ${insight.severity}
Summary: ${insight.explanation}
Recommended action: ${insight.recommendedAction}

Explain the most likely reasons using GA4, Google Ads, and Search Console data. Compare relevant related metrics (traffic sources, engagement, conversions, ad spend). If the available data is not enough to explain the root cause, ask me exactly what extra data you need.`;
}

// ---------------------------------------------------------------------------
// Inner component (needs useSearchParams)
// ---------------------------------------------------------------------------

function ChatbotInner() {
  const searchParams = useSearchParams();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [range, setRange] = useState<ChatRange>("30");
  const [loading, setLoading] = useState(false);
  const [dataAvailability, setDataAvailability] = useState<DataAvailability | null>(null);
  const [dateRangeLabel, setDateRangeLabel] = useState<string | null>(null);
  const [brandName, setBrandName] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const insightSubmittedRef = useRef(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = useCallback(async (text: string, overrideRange?: ChatRange) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const effectiveRange = overrideRange ?? range;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, range: effectiveRange }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [...prev, {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: data.error ?? "Something went wrong. Please try again.",
          timestamp: new Date(),
        }]);
        return;
      }

      if (data.dataAvailability) setDataAvailability(data.dataAvailability);
      if (data.brandName) setBrandName(data.brandName);
      if (data.dateRange) setDateRangeLabel(`${data.dateRange.start} to ${data.dateRange.end}`);

      setMessages((prev) => [...prev, {
        id: `asst-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        timestamp: new Date(),
      }]);
    } catch {
      setMessages((prev) => [...prev, {
        id: `err-${Date.now()}`,
        role: "assistant",
        content: "Could not reach the chatbot. Check your connection and try again.",
        timestamp: new Date(),
      }]);
    } finally {
      setLoading(false);
      textareaRef.current?.focus();
    }
  }, [loading, range]);

  // Auto-submit insight investigation prompt once on mount
  useEffect(() => {
    if (insightSubmittedRef.current) return;
    const rawInsight = searchParams.get("insight");
    if (!rawInsight) return;

    const insight = parseInsightPayload(rawInsight);
    if (!insight) return;

    insightSubmittedRef.current = true;
    const chatRange = insightToChatRange(insight.periodDays);

    const timer = setTimeout(() => {
      setRange(chatRange);
      sendMessage(buildInvestigationPrompt(insight), chatRange);
    }, 100);
    return () => clearTimeout(timer);
  }, [searchParams, sendMessage]);

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  }

  return (
    <div className="dashboard-shell dark relative isolate min-h-full overflow-hidden bg-background text-foreground">
      {/* Atmosphere glows */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 -left-48 size-[34rem] rounded-full bg-[var(--atmosphere-glow-1)] blur-3xl" />
        <div className="absolute -top-40 -right-40 size-[30rem] rounded-full bg-[var(--atmosphere-glow-2)] blur-3xl" />
        <div className="absolute bottom-[-14rem] left-[-10rem] size-[28rem] rounded-full bg-[var(--atmosphere-glow-3)] blur-3xl" />
        <div className="absolute right-[-8rem] bottom-[-16rem] size-[32rem] rounded-full bg-[var(--atmosphere-glow-4)] blur-3xl" />
      </div>

      <div className="relative mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-10" style={{ height: "calc(100vh - 4rem)" }}>
        {/* Header */}
        <header className="relative z-10 flex flex-col gap-4 rounded-3xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_24px_60px_-24px_var(--glass-shadow)] backdrop-blur-xl sm:p-6 lg:flex-row lg:items-center lg:justify-between shrink-0">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <MessageSquare className="size-5 text-[var(--tint-ai)]" />
              <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">Brand Analytics Chatbot</h1>
            </div>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Ask questions about {brandName ? `${brandName}'s` : "this brand's"} GA4, Search Console, and Google Ads data.
            </p>
            {dateRangeLabel && (
              <p className="text-xs text-muted-foreground/80">Using data from {dateRangeLabel}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Data availability badges */}
            {dataAvailability && (
              <div className="hidden sm:flex items-center gap-1.5 mr-3">
                {([["GA4", dataAvailability.ga4], ["SC", dataAvailability.searchConsole], ["Ads", dataAvailability.googleAds]] as const).map(([label, avail]) => (
                  <span key={label} className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                    avail
                      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-400"
                      : "border-muted-foreground/20 bg-muted-foreground/5 text-muted-foreground/60",
                  )}>
                    {avail ? <CheckCircle2 className="size-2.5" /> : <XCircle className="size-2.5" />}
                    {label}
                  </span>
                ))}
              </div>
            )}

            {/* Range selector */}
            <div className="flex rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] p-0.5">
              {(["1", "7", "30", "90"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                    range === r
                      ? "bg-foreground/15 text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {RANGE_LABELS[r]}
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* Chat area */}
        <div className="flex flex-1 flex-col rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] shadow-[0_16px_40px_-20px_var(--glass-shadow)] backdrop-blur-xl overflow-hidden min-h-0">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {messages.length === 0 && !loading && (
              <div className="flex flex-col items-center justify-center gap-4 py-12 text-center">
                <div className="flex size-12 items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)]">
                  <Sparkles className="size-6 text-[var(--tint-ai)]" />
                </div>
                <div className="flex flex-col gap-1.5 max-w-md">
                  <p className="text-sm font-medium text-foreground">Ask anything about your brand&apos;s analytics</p>
                  <p className="text-xs text-muted-foreground">
                    This chatbot answers only from imported analytics data. If a platform is missing, it will say so.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 mt-2 max-w-xl">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-[var(--glass-surface-strong)] hover:border-[var(--glass-highlight)] transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className={cn("flex gap-3", msg.role === "user" ? "justify-end" : "justify-start")}>
                {msg.role === "assistant" && (
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)] mt-0.5">
                    <Sparkles className="size-3.5 text-[var(--tint-ai)]" />
                  </div>
                )}
                <div className={cn(
                  "max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                  msg.role === "user"
                    ? "bg-foreground/10 text-foreground"
                    : "bg-[var(--glass-surface)] border border-[var(--glass-border)] text-foreground/90",
                )}>
                  {msg.role === "assistant" ? (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  ) : (
                    msg.content
                  )}
                </div>
                {msg.role === "user" && (
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[var(--glass-border)] bg-foreground/10 mt-0.5">
                    <User className="size-3.5 text-foreground/70" />
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex gap-3 justify-start">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)] mt-0.5">
                  <Sparkles className="size-3.5 text-[var(--tint-ai)]" />
                </div>
                <div className="rounded-2xl bg-[var(--glass-surface)] border border-[var(--glass-border)] px-4 py-3 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="size-3.5 animate-spin" />
                    Thinking…
                  </span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Suggested chips after messages exist */}
          {messages.length > 0 && !loading && (
            <div className="flex flex-wrap gap-1.5 px-4 pb-2 sm:px-5">
              {SUGGESTED_QUESTIONS.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2.5 py-1 text-[10px] text-muted-foreground hover:text-foreground hover:border-[var(--glass-highlight)] transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input bar */}
          <div className="border-t border-[var(--glass-border)] bg-[var(--glass-surface)] p-3 sm:p-4">
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about your brand's analytics…"
                rows={1}
                className={cn(
                  "flex-1 resize-none rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-strong)]",
                  "px-4 py-2.5 text-sm text-foreground outline-none",
                  "placeholder:text-muted-foreground/50",
                  "focus:border-[var(--glass-highlight)]",
                  "max-h-32",
                )}
                style={{ minHeight: "2.5rem" }}
              />
              <Button
                type="button"
                onClick={() => sendMessage(input)}
                disabled={!input.trim() || loading}
                size="sm"
                className="h-10 w-10 shrink-0 rounded-xl p-0"
              >
                {loading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              </Button>
            </div>
            <p className="mt-1.5 text-[10px] text-muted-foreground/60">
              Press Enter to send, Shift+Enter for new line. Answers are based on imported data only.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page wrapper — Suspense boundary for useSearchParams
// ---------------------------------------------------------------------------

export default function ChatbotPage() {
  return (
    <Suspense>
      <ChatbotInner />
    </Suspense>
  );
}
