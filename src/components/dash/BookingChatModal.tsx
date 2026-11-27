import React, { useState, useEffect, useRef } from "react";
import { MessageSquare, Send, ShieldAlert, X, AlertCircle, Loader2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { ago } from "./parts";

export type ChatViewer = "owner" | "renter" | "admin";

export interface BookingChatModalProps {
  bookingId: string;
  listingTitle?: string;
  onClose: () => void;
  currentUserId?: string;
  /** @deprecated use viewer */
  isOwner?: boolean;
  viewer?: ChatViewer;
}

const ROLE_STYLE: Record<string, string> = {
  owner: "bg-primary/10 text-primary",
  renter: "bg-accent/15 text-accent",
  admin: "bg-muted text-muted-foreground",
};

export function BookingChatModal({
  bookingId,
  listingTitle = "Rental Handover & Logistics",
  onClose,
  currentUserId,
  isOwner,
  viewer: viewerProp,
}: BookingChatModalProps) {
  const viewer: ChatViewer = viewerProp ?? (isOwner ? "owner" : "renter");
  const [messages, setMessages] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const errorShown = useRef(false);

  useEffect(() => {
    let alive = true;
    const fetchMessages = async () => {
      try {
        const data = await api.getBookingMessages(bookingId);
        if (alive) { setMessages(Array.isArray(data) ? data : []); errorShown.current = false; }
      } catch (err: any) {
        if (alive && !errorShown.current) { toast.error(err?.message || "Couldn't load messages"); errorShown.current = true; }
      } finally {
        if (alive) setLoading(false);
      }
    };
    void fetchMessages();
    const interval = setInterval(() => void fetchMessages(), 5000);
    return () => { alive = false; clearInterval(interval); };
  }, [bookingId]);

  // Scroll only inside the thread, never the page behind.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (viewer !== "admin") inputRef.current?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, viewer]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const sent = await api.sendBookingMessage(bookingId, body);
      setMessages((prev) => [...prev, sent]);
      setText("");
      if (sent?.has_masked_pii) toast.info("Phone/email details were masked for your safety.");
    } catch (err: any) {
      toast.error(err?.message || "Couldn't send message");
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); void send(); };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); }
  };

  const isMine = (m: any) => {
    if (currentUserId && m.sender_id) return m.sender_id === currentUserId;
    if (viewer === "admin") return m.sender_role === "admin";
    return m.sender_role === viewer;
  };

  const subtitle =
    viewer === "admin" ? "Monitoring owner ↔ renter conversation" :
    viewer === "owner" ? "Chat with your renter" : "Chat with the owner";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-label={`Chat: ${listingTitle}`}
    >
      <div className="flex h-dvh w-full min-w-0 flex-col overflow-hidden bg-card shadow-2xl sm:h-[min(640px,calc(100dvh-2rem))] sm:max-w-xl sm:rounded-2xl sm:border sm:border-border">
        {/* Header */}
        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold leading-tight sm:text-base">{listingTitle}</h3>
              <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Safety notice */}
        <div className="flex shrink-0 items-start gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs leading-snug text-amber-800 dark:text-amber-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="min-w-0">Keep all discussion here. Phone numbers and emails are hidden automatically to protect both sides.</span>
        </div>

        {/* Thread */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background/40 px-3 py-4 sm:px-5">
          {loading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading conversation…
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-muted-foreground">
              <MessageSquare className="mb-3 h-10 w-10 text-muted-foreground/40" />
              <p className="text-sm font-medium text-foreground">No messages yet</p>
              <p className="mt-1 max-w-xs text-xs">
                {viewer === "admin" ? "The owner and renter haven't messaged each other yet." : "Coordinate pickup, location and key exchange here."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {messages.map((m) => {
                const mine = isMine(m);
                const role = String(m.sender_role || "user");
                return (
                  <li key={m.id} className={`flex min-w-0 flex-col ${mine ? "items-end" : "items-start"}`}>
                    <div className="mb-1 flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
                      <span className={`rounded-full px-2 py-0.5 font-semibold capitalize ${ROLE_STYLE[role] ?? ROLE_STYLE["admin"]}`}>
                        {mine ? "You" : role}
                      </span>
                      <span>{ago(m.created_at)}</span>
                    </div>
                    <div
                      className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed [overflow-wrap:anywhere] sm:max-w-[75%] ${
                        mine
                          ? "rounded-br-sm bg-accent text-accent-foreground"
                          : "rounded-bl-sm border border-border bg-card text-foreground"
                      }`}
                    >
                      {m.message}
                    </div>
                    {m.has_masked_pii && (
                      <span className="mt-1 flex items-center gap-1 px-1 text-[11px] text-amber-700 dark:text-amber-400">
                        Contact details hidden
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex shrink-0 items-end gap-2 border-t border-border bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <textarea
            ref={inputRef}
            rows={1}
            placeholder={viewer === "admin" ? "Send a message as admin…" : "Type a message…"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-base outline-hidden focus:border-accent sm:text-sm"
            maxLength={1000}
            aria-label="Message"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            aria-label="Send message"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}
