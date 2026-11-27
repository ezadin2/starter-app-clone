import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { ShieldCheck, ShieldAlert, Lock, ArrowRight, Loader2, RefreshCw, CheckCircle2 } from "lucide-react";
import { PageShell, PageHeading } from "@/components/site/PageShell";
import { VerificationBadge } from "@/components/site/VerificationBadge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { api, ApiClientError } from "@/lib/api-client";
import type { VerificationStatus } from "@/lib/listings";

export interface VerifySearchParams {
  status?: string;
  code?: string;
  message?: string;
}

export const Route = createFileRoute("/verify")({
  validateSearch: (search: Record<string, unknown>): VerifySearchParams => ({
    ...(typeof search["status"] === "string" ? { status: search["status"] } : {}),
    ...(typeof search["code"] === "string" ? { code: search["code"] } : {}),
    ...(typeof search["message"] === "string" ? { message: search["message"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Fayda Identity Verification — FaydaRent" },
      { name: "description", content: "Verify your Ethiopian National Digital ID (Fayda) via eSignet to unlock renting and listing capabilities on FaydaRent." },
      { property: "og:title", content: "Fayda Identity Verification — FaydaRent" },
      { property: "og:description", content: "Official Fayda eSignet identity verification for renters and owners." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VerifyPage,
});

function VerifyPage() {
  const search = Route.useSearch();
  const { session, loading: authLoading, refreshProfile } = useAuth();

  const [status, setStatus] = useState<VerificationStatus>("not_verified");
  const [legalName, setLegalName] = useState<string | null>(null);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Load authoritative verification status
  const loadStatus = async () => {
    if (!session) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await api.getFaydaStatus();
      setStatus(res.verificationStatus);
      if (res.legalName) setLegalName(res.legalName);
      if (res.verifiedAt) setVerifiedAt(res.verifiedAt);
      await refreshProfile();
    } catch (err: any) {
      if (err instanceof ApiClientError && err.status === 404) {
        setStatus("not_verified");
      } else {
        setErrorMsg(err.message || "Failed to load verification status");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading) {
      void loadStatus();
    }
  }, [authLoading, session]);

  // Handle URL query parameters from OIDC callback redirect
  useEffect(() => {
    if (search.status === "success") {
      void loadStatus();
    } else if (search.status === "error") {
      let msg = "Verification could not be completed.";
      if (search.code === "IDENTITY_ALREADY_LINKED") {
        msg = "This Fayda National ID identity is already linked to another FaydaRent account. Please log in with your original account.";
      } else if (search.code === "TRANSACTION_EXPIRED") {
        msg = "The verification session timed out. Please initiate a new verification.";
      } else if (search.message) {
        msg = decodeURIComponent(search.message);
      }
      setErrorMsg(msg);
    }
  }, [search.status, search.code, search.message]);

  const handleStartVerification = async () => {
    if (!session) {
      window.location.href = "/signin?next=/verify";
      return;
    }
    try {
      setIsRedirecting(true);
      setErrorMsg(null);
      const { authorizationUrl } = await api.initiateFaydaVerification();
      // Redirect browser directly to official Fayda eSignet portal
      window.location.href = authorizationUrl;
    } catch (err: any) {
      setIsRedirecting(false);
      setErrorMsg(err.message || "Failed to initiate verification with Fayda eSignet.");
    }
  };

  return (
    <PageShell>
      <PageHeading
        eyebrow="Trust & Security"
        title="Fayda National ID Verification"
        intro="Anchor your FaydaRent account to your Ethiopian National ID via eSignet to unlock rental requests and listing publication."
      />

      <div className="container-page mt-10 grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <section className="rounded-xl border border-border bg-card p-6 shadow-card">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <div>
              <h2 className="text-lg font-bold">Verification Status</h2>
              <p className="text-xs text-muted-foreground">Official VeriFayda 2.0 / eSignet Integration</p>
            </div>
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : (
              <VerificationBadge status={status} />
            )}
          </div>

          {search.status === "success" && (
            <div className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>Identity successfully verified! Your account is now fully activated for rentals and listings.</span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Verification Notice</p>
                <p>{errorMsg}</p>
              </div>
            </div>
          )}

          {status === "verified" ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-lg border border-border bg-muted/30 p-4">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="h-8 w-8 text-emerald-500" />
                  <div>
                    <h3 className="font-bold text-foreground">Verified Citizen Identity</h3>
                    {legalName && (
                      <p className="text-sm text-muted-foreground">
                        Verified Name: <strong className="text-foreground">{legalName}</strong>
                      </p>
                    )}
                    {verifiedAt && (
                      <p className="text-xs text-muted-foreground">
                        Verified on: {new Date(verifiedAt).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                Your account holds verified status. You can now submit binding rental requests and publish asset listings across Ethiopia.
              </p>
              <div className="flex gap-3 pt-2">
                <Button variant="outline" size="sm" onClick={() => void loadStatus()}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Refresh Status
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              <ol className="space-y-3 text-sm text-muted-foreground">
                <li className="flex gap-2">
                  <span className="font-bold text-foreground">1.</span>
                  <span>Click below to be redirected to the official VeriFayda eSignet portal.</span>
                </li>
                <li className="flex gap-2">
                  <span className="font-bold text-foreground">2.</span>
                  <span>Authenticate using your Fayda National ID number and SMS OTP or Biometrics.</span>
                </li>
                <li className="flex gap-2">
                  <span className="font-bold text-foreground">3.</span>
                  <span>Fayda securely returns a verified status to FaydaRent without exposing sensitive tokens.</span>
                </li>
              </ol>

              <div className="pt-4">
                <Button
                  variant="accent"
                  size="lg"
                  className="w-full sm:w-auto"
                  onClick={handleStartVerification}
                  disabled={isRedirecting || loading}
                >
                  {isRedirecting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Redirecting to Fayda eSignet…
                    </>
                  ) : (
                    <>
                      Verify with Fayda National ID <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </section>

        <aside className="rounded-xl border border-border bg-card p-6">
          <h2 className="flex items-center gap-2 font-bold">
            <Lock className="h-4 w-4 text-accent" /> Privacy & Security Commitment
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>We <strong>never</strong> store your raw National Identification Number (FIN/FAN) or biometric data.</li>
            <li>We <strong>never</strong> ask for your Telebirr PIN, bank credentials, or Fayda OTP on this platform.</li>
            <li>Identity verification is cryptographically linked to your account using privacy-preserving hashes.</li>
            <li>Verification proves real-world personal identity and accountability; it does not constitute property title deeds.</li>
          </ul>
        </aside>
      </div>
    </PageShell>
  );
}
