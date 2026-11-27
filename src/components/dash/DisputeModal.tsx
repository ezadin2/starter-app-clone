import React, { useState } from "react";
import { AlertTriangle, X, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { btn, btnDanger } from "./parts";

export interface DisputeModalProps {
  bookingId: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function DisputeModal({ bookingId, onClose, onSuccess }: DisputeModalProps) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim() || !details.trim()) {
      toast.error("Please fill in both the dispute reason and detailed explanation.");
      return;
    }

    setSubmitting(true);
    try {
      await api.openDispute(bookingId, {
        reason: reason.trim(),
        details: details.trim(),
      });
      toast.warning("Rental dispute filed", {
        description: "Platform administrators have been alerted. Escrow payouts are frozen pending investigation.",
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Failed to submit dispute");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-destructive/30 bg-card p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/15 text-destructive">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-destructive">Open Rental Dispute</h3>
              <p className="text-xs text-muted-foreground">Admin Escalation & Escrow Protection</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold mb-1">
              Dispute Category / Reason <span className="text-destructive">*</span>
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs"
              required
            >
              <option value="">Select a reason…</option>
              <option value="Asset Condition Discrepancy">Asset condition not as advertised</option>
              <option value="Mechanical / Operational Failure">Mechanical breakdown / unusable</option>
              <option value="Unauthorized Damage Claim">Disputed damage claim by owner</option>
              <option value="Early Return / Cancellation Issue">Return or cancellation conflict</option>
              <option value="Security Deposit Withholding">Unjustified deposit retention</option>
              <option value="Other Contract Breach">Other terms breach</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              Detailed Description <span className="text-destructive">*</span>
            </label>
            <textarea
              rows={4}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Provide a clear, factual explanation of the incident or discrepancy…"
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs focus:border-destructive focus:outline-hidden"
              required
            />
          </div>

          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] text-muted-foreground space-y-1">
            <span className="font-semibold text-foreground flex items-center gap-1">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-500" /> What happens next?
            </span>
            <p>
              1. Owner payout and security deposit release are immediately placed on hold.
              <br />
              2. Temporary in-app chat remains open for dispute communication.
              <br />
              3. Platform administration reviews both parties' handover photos and contract terms.
            </p>
          </div>

          <div className="mt-6 flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={onClose} disabled={submitting} className={btn}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={btnDanger}>
              {submitting ? "Filing Dispute…" : "Submit Formal Dispute"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
