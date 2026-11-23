import React, { useState, useEffect, useRef } from "react";
import { MessageSquare, Send, ShieldAlert, X, AlertCircle } from "lucide-react";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { ago, btn, btnAccent } from "./parts";

export interface BookingChatModalProps {
  bookingId: string;
  listingTitle?: string;
  onClose: () => void;
  currentUserId?: string;
  isOwner?: boolean;
}

export function BookingChatModal({
  bookingId,
  listingTitle = "Rental Handover & Logistics",
  onClose,
  currentUserId,
  isOwner,
}: BookingChatModalProps) {
  const [messages, setMessages] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchMessages = async () => {
    try {
      const data = await api.getBookingMessages(bookingId);
      setMessages(data);
    } catch (err: any) {
      toast.error(err?.message || "Failed to load messages");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchMessages();
    const interval = setInterval(() => {
      void fetchMessages();
    }, 5000);
    return () => clearInterval(interval);
  }, [bookingId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;

    setSending(true);
    try {
      const sent = await api.sendBookingMessage(bookingId, text.trim());
      setMessages((prev) => [...prev, sent]);
      setText("");
      if (sent.has_masked_pii) {
        toast.info("Phone/email information was masked for transaction safety.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Could not send message");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex h-[560px] w-full max-w-lg flex-col rounded-2xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-sm leading-tight">{listingTitle}</h3>
              <p className="text-[11px] text-muted-foreground">In-App Temporary Handover Chat</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Security Banner */}
        <div className="flex items-start gap-2 bg-amber-500/10 px-4 py-2.5 text-[11px] text-amber-800 dark:text-amber-300 border-b border-amber-500/20">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <span>
            <strong>Safety & Compliance Notice:</strong> Keep all discussions inside this channel. Direct contact information is protected to prevent platform circumvention and preserve warranty/insurance.
          </span>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
              Loading conversation…
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center p-6 text-muted-foreground">
              <MessageSquare className="h-8 w-8 text-muted-foreground/50 mb-2" />
              <p className="text-xs font-medium">No messages yet</p>
              <p className="text-[11px] mt-1 max-w-xs">
                Coordinate item pickup, location, and key exchange details directly here.
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const isMe = currentUserId ? m.sender_id === currentUserId : (isOwner && m.sender_role === "owner") || (!isOwner && m.sender_role === "renter");
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                >
                  <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] text-muted-foreground">
                    <span className="font-semibold capitalize text-foreground">{m.sender_role}</span>
                    <span>·</span>
                    <span>{ago(m.created_at)}</span>
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2 text-xs leading-relaxed ${
                      isMe
                        ? "bg-accent text-accent-foreground rounded-br-xs"
                        : "bg-muted text-foreground rounded-bl-xs"
                    }`}
                  >
                    {m.message}
                  </div>
                  {m.has_masked_pii && (
                    <span className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 mt-0.5 px-1">
                      <AlertCircle className="h-3 w-3" /> Contact details masked
                    </span>
                  )}
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Footer */}
        <form onSubmit={handleSend} className="border-t border-border p-3 flex gap-2">
          <input
            type="text"
            placeholder="Type a message to coordinate handover…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="flex-1 rounded-xl border border-input bg-background px-3.5 py-2 text-xs outline-hidden focus:border-accent"
            maxLength={1000}
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            className={btnAccent + " px-3 h-auto py-2 rounded-xl"}
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
