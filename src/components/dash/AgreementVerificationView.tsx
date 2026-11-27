import { Link } from "@tanstack/react-router";
import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { Status } from "@/components/dash/parts";
import type { AgreementCheck } from "@/lib/agreement-verify.functions";

export function AgreementVerificationView({ agreement }: { agreement: AgreementCheck | null }) {
  const isCancelled = agreement?.status === "cancelled";
  const isValid = Boolean(agreement && !isCancelled);
  const verifiedDate = agreement?.verifiedAt || new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <PageShell>
      <div className="container-page flex justify-center py-12 sm:py-16">
        <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          <div className="bg-primary px-6 py-5 text-primary-foreground">
            <p className="text-xs font-semibold uppercase tracking-wider opacity-80">Agreement verification</p>
            <div className="mt-1.5 flex items-center gap-2">
              {isValid && <CheckCircle2 className="h-5 w-5 text-accent" />}
              {isCancelled && <ShieldAlert className="h-5 w-5 text-amber-300" />}
              {!agreement && <XCircle className="h-5 w-5 text-rose-300" />}
              <h1 className="text-xl font-bold">
                {isValid
                  ? "VERIFIED RENTAL AGREEMENT"
                  : isCancelled
                    ? "CANCELLED RENTAL AGREEMENT"
                    : "Agreement Not Found"}
              </h1>
            </div>
          </div>

          {agreement ? (
            <>
              <div className={`border-b border-border px-6 py-4 text-sm ${isValid ? "bg-emerald-50/70 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-200" : "bg-amber-50/70 text-amber-950 dark:bg-amber-950/30 dark:text-amber-200"}`}>
                {isValid
                  ? "This rental agreement has been successfully verified. The agreement exists in the rental platform's official records."
                  : "This rental agreement exists in FaydaRent's records, but its current status is Cancelled."}
              </div>
              <dl className="divide-y divide-border px-6 text-sm">
                {([
                  ["Agreement ID", <span className="font-mono font-semibold">{agreement.ref}</span>],
                  ["Owner", agreement.ownerName],
                  ["Renter", agreement.renterName],
                  ["Rental Item", agreement.listing],
                  [
                    "Rental Duration",
                    agreement.startDate && agreement.endDate
                      ? `${agreement.startDate} – ${agreement.endDate}`
                      : agreement.duration || "—",
                  ],
                  ["Rental Amount", agreement.rentalPrice || "—"],
                  ["Agreement Status", <Status s={isValid ? "Valid" : "Cancelled"} />],
                  ["Verification Date", verifiedDate],
                ] as const).map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-right font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <div className="px-6 py-6 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">
                Agreement Not Found. This agreement could not be verified in the rental platform's official records.
              </p>
              <p className="mt-2">
                Check that you scanned the complete QR code from a confirmed FaydaRent rental agreement.
              </p>
            </div>
          )}

          <div className="border-t border-border bg-muted/50 px-6 py-4 text-xs text-muted-foreground">
            Private contact, address, and payment account details are never shown publicly.{" "}
            <Link to="/safety" className="font-semibold text-accent">Safety tips</Link>
          </div>
        </div>
      </div>
    </PageShell>
  );
}