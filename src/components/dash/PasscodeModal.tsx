import React, { useState, useEffect } from "react";
import { KeyRound, X, Copy, Check, ShieldCheck, AlertCircle } from "lucide-react";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { btn } from "./parts";

export interface PasscodeModalProps {
  bookingId: string;
  onClose: () => void;
}

export function PasscodeModal({ bookingId, onClose }: PasscodeModalProps) {
  const [passcode, setPasscode] = useState<string | null>(null);
  const [attemptsLeft, setAttemptsLeft] = useState<number>(5);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        const res = await api.getHandoverPasscode(bookingId);
        if (mounted) {
          setPasscode(res.passcode);
          setAttemptsLeft(res.attempts_left);
        }
      } catch (err: any) {
        toast.error(err?.message || "Failed to load check-in passcode");
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [bookingId]);

  const copyCode = () => {
    if (!passcode) return;
    navigator.clipboard.writeText(passcode);
    setCopied(true);
    toast.success("Passcode copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-2xl animate-in fade-in-50 zoom-in-95">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm">Physical Check-in Passcode</h3>
              <p className="text-[11px] text-muted-foreground">Rental Security Verification</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 text-center">
          {loading ? (
            <div className="py-8 text-xs text-muted-foreground">Decrypting secure passcode…</div>
          ) : passcode ? (
            <div className="space-y-4">
              <div className="rounded-2xl border-2 border-accent/30 bg-accent/5 p-5">
                <span className="block text-3xl font-mono font-extrabold tracking-widest text-accent">
                  {passcode.slice(0, 3)} {passcode.slice(3)}
                </span>
                <button
                  onClick={copyCode}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy Code"}
                </button>
              </div>

              <div className="rounded-xl border border-border bg-muted/40 p-3 text-left text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  How to use this code:
                </div>
                <p className="text-muted-foreground leading-relaxed text-[11px]">
                  Provide this 6-digit code in person to the asset owner when you meet for physical inspection.
                  The owner will enter this code to verify your identity and activate the rental.
                </p>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground pt-1 border-t border-border">
                  <AlertCircle className="h-3 w-3 text-amber-500" />
                  Remaining verification attempts: <strong>{attemptsLeft} / 5</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-6 text-xs text-destructive">Could not load passcode. Please try again.</div>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button onClick={onClose} className={btn + " w-full font-semibold"}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
