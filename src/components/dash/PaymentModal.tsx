import React, { useState, useEffect } from "react";
import { CreditCard, ShieldCheck, X, Building, Smartphone, ExternalLink, RefreshCw } from "lucide-react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { btn, btnAccent } from "./parts";
import { formatETB } from "@/lib/listings";

export interface PaymentModalProps {
  booking: any;
  onClose: () => void;
  onSuccess: () => void;
}

export function PaymentModal({ booking, onClose, onSuccess }: PaymentModalProps) {
  const { user } = useAuth();
  const [method, setMethod] = useState<string>("chapa");
  const [reference, setReference] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [initializingChapa, setInitializingChapa] = useState(false);
  const [chapaData, setChapaData] = useState<{ checkoutUrl: string; txRef: string } | null>(null);
  const [verifyingChapa, setVerifyingChapa] = useState(false);

  const baseAmount = Number(booking.base_amount ?? booking.total ?? 0);
  const serviceFee = Number(booking.service_fee ?? 0);
  const depositAmount = Number(booking.deposit_amount ?? 0);
  const totalAmount = Number(booking.total_amount ?? booking.total ?? 0);

  const handleChapaInitialize = async () => {
    setInitializingChapa(true);
    try {
      const res = await api.initializeChapaPayment(booking.id, undefined, user?.email);
      setChapaData({
        checkoutUrl: res.checkoutUrl,
        txRef: res.txRef,
      });

      // Open Chapa checkout window
      window.open(res.checkoutUrl, "_blank", "noopener,noreferrer");
      toast.success("Chapa checkout initiated", {
        description: "Complete your payment on Chapa, then click 'Verify Payment Status' below.",
      });
    } catch (err: any) {
      toast.error(err?.message || "Failed to initialize Chapa payment gateway");
    } finally {
      setInitializingChapa(false);
    }
  };

  const handleChapaVerify = async () => {
    if (!chapaData?.txRef) return;
    setVerifyingChapa(true);
    try {
      await api.verifyChapaPayment(chapaData.txRef);
      toast.success("Payment verified with provider!", {
        description: "Your payment reference was recorded and queued for administration approval.",
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Payment verification failed. Please complete checkout on Chapa first.");
    } finally {
      setVerifyingChapa(false);
    }
  };

  useEffect(() => {
    if (!chapaData?.txRef) return;
    let active = true;

    const checkVerification = async () => {
      try {
        await api.verifyChapaPayment(chapaData.txRef);
        if (!active) return;
        toast.success("Payment verified with provider!", {
          description: "Your payment reference was recorded and queued for administration approval.",
        });
        onSuccess();
        onClose();
      } catch {
        // Still pending on Chapa, wait for user completion
      }
    };

    const interval = setInterval(() => {
      void checkVerification();
    }, 3500);

    const onFocus = () => {
      void checkVerification();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [chapaData?.txRef]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reference.trim()) {
      toast.error("Please provide the transaction reference or confirmation number.");
      return;
    }

    setSubmitting(true);
    try {
      await api.submitBookingPayment(booking.id, {
        method,
        reference: reference.trim(),
      });
      toast.success("Payment submitted for verification", {
        description: "FaydaRent administration will verify the transaction code and confirm your booking.",
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Failed to submit payment reference");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-base">Secure Rental Payment</h3>
              <p className="text-xs text-muted-foreground">FaydaRent Escrow & Admin Verification</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Pricing Breakdown Snapshot */}
        <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              Base Rental ({booking.duration_units ?? booking.units ?? 1} {booking.duration_unit ?? "days"})
            </span>
            <span className="font-medium">{formatETB(baseAmount)}</span>
          </div>
          {serviceFee > 0 && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Platform Service Fee</span>
              <span className="font-medium">{formatETB(serviceFee)}</span>
            </div>
          )}
          {depositAmount > 0 && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Security Deposit (Refundable upon return)</span>
              <span className="font-medium">{formatETB(depositAmount)}</span>
            </div>
          )}
          <div className="border-t border-border pt-2 flex justify-between font-bold text-sm text-foreground">
            <span>Total Payable</span>
            <span className="text-accent">{formatETB(totalAmount)}</span>
          </div>
        </div>

        {/* Payment Methods */}
        <div className="mt-5 space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold mb-2">Select Payment Method</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setMethod("chapa")}
                className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-xs font-medium transition ${
                  method === "chapa"
                    ? "border-accent bg-accent/10 text-accent font-semibold"
                    : "border-border hover:bg-muted"
                }`}
              >
                <CreditCard className="h-4 w-4" />
                Chapa (Telebirr/CBE)
              </button>
              <button
                type="button"
                onClick={() => setMethod("telebirr")}
                className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-xs font-medium transition ${
                  method === "telebirr"
                    ? "border-accent bg-accent/10 text-accent font-semibold"
                    : "border-border hover:bg-muted"
                }`}
              >
                <Smartphone className="h-4 w-4" />
                Telebirr Direct
              </button>
              <button
                type="button"
                onClick={() => setMethod("cbe_birr")}
                className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-xs font-medium transition ${
                  method === "cbe_birr"
                    ? "border-accent bg-accent/10 text-accent font-semibold"
                    : "border-border hover:bg-muted"
                }`}
              >
                <Building className="h-4 w-4" />
                CBE Transfer
              </button>
            </div>
          </div>

          {method === "chapa" ? (
            /* Chapa Flow */
            <div className="rounded-xl border border-accent/20 bg-accent/5 p-4 space-y-3">
              <p className="text-foreground font-semibold">Pay via Chapa Online Gateway</p>
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                Chapa securely accepts <strong>Telebirr</strong>, <strong>CBE Birr</strong>, <strong>Awash</strong>, and debit cards. Funds are placed in FaydaRent escrow custody until return.
              </p>

              {!chapaData ? (
                <button
                  type="button"
                  onClick={handleChapaInitialize}
                  disabled={initializingChapa}
                  className={btnAccent + " w-full font-bold py-2.5 flex items-center justify-center gap-2"}
                >
                  <ExternalLink className="h-4 w-4" />
                  {initializingChapa ? "Opening Gateway…" : `Pay ${formatETB(totalAmount)} with Chapa`}
                </button>
              ) : (
                <div className="space-y-3 pt-2">
                  <div className="rounded-lg border border-border bg-background p-3 text-xs space-y-1">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Transaction Ref:</span>
                      <span className="font-mono font-semibold text-foreground">{chapaData.txRef}</span>
                    </div>
                    <a
                      href={chapaData.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-accent hover:underline text-[11px] font-medium pt-1"
                    >
                      Re-open Chapa Checkout <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={handleChapaVerify}
                    disabled={verifyingChapa}
                    className={btnAccent + " w-full font-bold py-2.5 flex items-center justify-center gap-2"}
                  >
                    <RefreshCw className={`h-4 w-4 ${verifyingChapa ? "animate-spin" : ""}`} />
                    {verifyingChapa ? "Verifying with Chapa…" : "Verify Payment Status"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Manual CBE / Telebirr Direct Reference Submission */
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs space-y-1">
                <p className="font-semibold text-foreground">FaydaRent Escrow Account Details:</p>
                {method === "telebirr" && (
                  <p className="text-muted-foreground">
                    Telebirr Till Number: <strong>982341</strong> (Account: FaydaRent Operations).
                  </p>
                )}
                {method === "cbe_birr" && (
                  <p className="text-muted-foreground">
                    Commercial Bank of Ethiopia (CBE) A/C: <strong>1000459201948</strong> (FaydaRent Escrow).
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Transaction Reference Code / Receipt Number <span className="text-destructive">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g. FT2611928472 or 1000459201948"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono focus:border-accent focus:outline-hidden"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={onClose} disabled={submitting} className={btn}>
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className={btnAccent + " font-bold px-4"}>
                  {submitting ? "Submitting…" : "Submit Transaction Code"}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-border bg-muted/20 p-3 text-[11px] text-muted-foreground space-y-1">
            <span className="font-semibold text-foreground flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Platform Escrow Protection:
            </span>
            <p>
              Your payment is safeguarded in platform custody. Renters must provide their Check-in Passcode at physical asset handover, and funds are disbursed to owners only following the return inspection.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
