import { confirmDialog, promptDialog } from "@/components/site/dialogs";
import { AgreementQR } from "@/components/dash/AgreementQR";
import { AgreementModal } from "@/components/dash/AgreementModal";
import { generateAgreementPdf } from "@/lib/agreements";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, Banknote, Bell, CalendarCheck, CheckCircle2, Clock, FileDown, FileSignature, Heart, LayoutDashboard, MessageSquare, QrCode, Search, Star, ShieldCheck, CreditCard, KeyRound, Camera, ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { DashShell, useRoleGate, type NavGroup } from "@/components/dash/DashShell";
import {
  Empty, NotificationsPanel, Panel, StatCard, StatGrid, Status, Table, ago, btn, btnAccent, btnDanger, fmtDate, input, td, useAction,
} from "@/components/dash/parts";
import { ListingCard } from "@/components/site/ListingCard";
import { supabase } from "@/integrations/supabase/client";
import { publicListingsQuery } from "@/lib/queries";
import { CATEGORIES, formatETB } from "@/lib/listings";
import { api } from "@/lib/api-client";
import { BookingChatModal } from "@/components/dash/BookingChatModal";
import { PaymentModal } from "@/components/dash/PaymentModal";
import { PasscodeModal } from "@/components/dash/PasscodeModal";
import { HandoverModal } from "@/components/dash/HandoverModal";
import { HandoverEvidenceModal } from "@/components/dash/HandoverEvidenceModal";
import { DisputeModal } from "@/components/dash/DisputeModal";

type Tab = "overview" | "requests" | "saved" | "agreements" | "payments" | "reviews" | "support" | "notifications";

export const Route = createFileRoute("/renter")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab | undefined; payment_ref?: string | undefined } => {
    let tab: Tab | undefined = undefined;
    if (s["tab"] === "bookings" || s["tab"] === "requests") {
      tab = "requests";
    } else if (typeof s["tab"] === "string") {
      tab = s["tab"] as Tab;
    }
    return {
      tab,
      payment_ref: typeof s["payment_ref"] === "string" ? s["payment_ref"] : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Renter hub — FaydaRent" },
      { name: "description", content: "Track your rental requests, saved listings, agreements and payments." },
      { property: "og:title", content: "Renter hub — FaydaRent" },
      { property: "og:description", content: "Everything you're renting, in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RenterPage,
});

function useRenterData(uid: string | null) {
  const opt = <T,>(key: string, fn: () => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => ({
    queryKey: ["renter", key, uid], enabled: !!uid,
    queryFn: async () => { const { data, error } = await fn(); if (error) throw new Error(error.message); return data ?? []; },
  });
  const bookings = useQuery({ queryKey: ["renter", "bookings", uid], enabled: !!uid, queryFn: () => api.getRenterBookings() });
  const favorites = useQuery({ queryKey: ["favorites", uid], enabled: !!uid, queryFn: async () => { const ids = await api.getFavorites(); return ids.map((id) => ({ listing_id: id })); } });
  const agreements = useQuery({ queryKey: ["renter", "agreements", uid], enabled: !!uid, queryFn: () => api.getRenterAgreements(), refetchInterval: 15000 });
  const payments = useQuery(opt("payments", () => supabase.from("payments").select("*").eq("renter_id", uid!).order("created_at", { ascending: false })));
  const reviews = useQuery(opt("reviews", () => supabase.from("reviews").select("*").eq("reviewer_id", uid!)));
  const reports = useQuery({ queryKey: ["renter", "reports", uid], enabled: !!uid, queryFn: () => api.getRenterReports() });
  const listings = useQuery(publicListingsQuery);
  return {
    bookings: bookings.data ?? [], favorites: favorites.data ?? [], agreements: agreements.data ?? [], payments: payments.data ?? [],
    reviews: reviews.data ?? [], reports: reports.data ?? [], listings: listings.data ?? [],
  };
}
type D = ReturnType<typeof useRenterData>;

function RenterPage() {
  const gate = useRoleGate("renter");
  const { tab = "overview", payment_ref } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const d = useRenterData(gate.userId);

  useEffect(() => {
    if (payment_ref) {
      const toastId = toast.loading("Verifying your payment with Chapa...");
      api.verifyChapaPayment(payment_ref)
        .then((res) => {
          toast.dismiss(toastId);
          toast.success("Payment verified! Submitted to FaydaRent administration for approval.");
          void qc.invalidateQueries({ queryKey: ["renter", "bookings"] });
          void qc.invalidateQueries({ queryKey: ["renter", "payments"] });
          void navigate({ search: { tab: "requests" }, replace: true });
        })
        .catch((err) => {
          toast.dismiss(toastId);
          toast.error(err?.message || "Could not verify payment status");
        });
    }
  }, [payment_ref]);

  if (!gate.ready) return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">Loading your hub…</div>;
  const go = (t: Tab) => void navigate({ search: { tab: t } });
  const toSign = d.agreements.filter((a) => a.status === "shared").length;
  const groups: NavGroup[] = [
    { title: "Main", items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "notifications", label: "Notifications", icon: Bell },
    ] },
    { title: "My renting", items: [
      { id: "requests", label: "My requests", icon: MessageSquare },
      { id: "saved", label: "Saved", icon: Heart, badge: d.favorites.length },
      { id: "agreements", label: "Agreements", icon: FileSignature, badge: toSign },
      { id: "payments", label: "Payments", icon: Banknote },
    ] },
    { title: "More", items: [
      { id: "reviews", label: "My reviews", icon: Star },
      { id: "support", label: "Help & reports", icon: AlertTriangle },
    ] },
  ];
  const titles: Record<Tab, [string, string]> = {
    overview: [`Hi, ${gate.name.split(" ")[0] || "there"}`, "Your rentals, requests and saved items."],
    requests: ["My requests", "Rental and viewing requests you've sent."],
    saved: ["Saved", "Listings you've saved for later."],
    agreements: ["Agreements", "Automatically generated rental agreements and verification QR codes."],
    payments: ["Payments", "Payments recorded for your rentals."],
    reviews: ["My reviews", "Review rentals once they're completed."],
    support: ["Help & reports", "Report a problem or open a dispute."],
    notifications: ["Notifications", "Updates on your requests and agreements."],
  };
  return (
    <DashShell role="renter" groups={groups} active={tab} onSelect={(t) => go(t as Tab)} title={titles[tab]?.[0] ?? "Renter hub"} subtitle={titles[tab]?.[1] ?? ""}
      actions={<Link to="/rentals" className={btnAccent}>Find rentals</Link>}>
      {tab === "overview" && <Overview d={d} go={go} />}
      {tab === "requests" && <RequestsTab d={d} />}
      {tab === "saved" && <SavedTab d={d} />}
      {tab === "agreements" && <AgreementsTab d={d} />}
      {tab === "payments" && <PaymentsTab d={d} />}
      {tab === "reviews" && <ReviewsTab d={d} />}
      {tab === "support" && <SupportTab d={d} uid={gate.userId!} />}
      {tab === "notifications" && <NotificationsPanel />}
    </DashShell>
  );
}

const titleOf = (d: D, id: string) => d.listings.find((l) => l.id === id)?.title ?? "Listing";

function Overview({ d, go }: { d: D; go: (t: Tab) => void }) {
  const { verified } = useAuth();
  const active = d.bookings.filter((b) => ["active", "confirmed", "approved"].includes(b.status));
  const awaiting = d.bookings.filter((b) => ["pending", "accepted"].includes(b.status));
  const paid = d.payments.filter((p) => ["verified", "provider_verified"].includes((p as { status?: string }).status ?? "")).reduce((s, p) => s + Number(p.amount), 0);
  const next = [...active].sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  const toSign = d.agreements.filter((a) => a.status === "shared");
  const saved = new Set(d.favorites.map((f) => f.listing_id));
  const recs = d.listings.filter((l) => !saved.has(l.id)).slice(0, 3);
  return (
    <>
      {!verified && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-900 dark:text-amber-200 mb-2">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-6 w-6 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <p className="font-semibold text-sm">Fayda National ID Verification Required</p>
              <p className="text-xs text-muted-foreground">Verify your identity with Fayda eSignet to unlock rental requests and booking confirmations.</p>
            </div>
          </div>
          <Link to="/verify" className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 whitespace-nowrap">
            Verify with Fayda
          </Link>
        </div>
      )}
      <StatGrid>
        <StatCard icon={CalendarCheck} label="Active rentals" value={active.length} />
        <StatCard icon={Clock} label="Awaiting action" value={awaiting.length} tone="warning" />
        <StatCard icon={Heart} label="Saved listings" value={d.favorites.length} tone="primary" />
        <StatCard icon={Banknote} label="Total paid" value={formatETB(paid)} />
      </StatGrid>
      {toSign.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent-soft p-4">
          <div><p className="font-semibold">{toSign.length} agreement{toSign.length > 1 ? "s" : ""} waiting for you</p><p className="text-sm text-muted-foreground">Read and accept the terms your owner shared.</p></div>
          <button className={btnAccent} onClick={() => go("agreements")}>Review now</button>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <Panel title="Next rental">
          {!next ? <Empty text="No upcoming rentals."><Link to="/rentals" className={btnAccent}>Browse rentals</Link></Empty> : (
            <div>
              <p className="font-display text-lg font-bold">{titleOf(d, next.listing_id)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{fmtDate(next.start_date)} → {fmtDate(next.end_date)}</p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">Total</p><p className="font-semibold">{formatETB(next.total)}</p></div>
                <div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">Status</p><Status s={next.status} /></div>
              </div>
              {next.owner_note && <p className="mt-3 text-sm italic text-muted-foreground">Owner: “{next.owner_note}”</p>}
              <Link to="/rentals/$id" params={{ id: next.listing_id }} className={btn + " mt-4"}>View listing</Link>
            </div>
          )}
        </Panel>
        <Panel title="Recent requests" action={<button className={btn} onClick={() => go("requests")}>View all</button>}>
          {d.bookings.length === 0 ? <Empty text="You haven't sent any requests yet." /> : (
            <ul className="-my-2 divide-y divide-border">
              {d.bookings.slice(0, 5).map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{titleOf(d, b.listing_id)}</p><p className="text-xs text-muted-foreground">{fmtDate(b.start_date)} · {formatETB(b.total)} · {ago(b.created_at)}</p></div>
                  <Status s={b.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Browse by category">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => <Link key={c.id} to="/rentals" search={{ category: c.id }} className={btn}>{c.label}</Link>)}
        </div>
      </Panel>
      {recs.length > 0 && (
        <Panel title="Recommended for you">
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">{recs.map((l) => <ListingCard key={l.id} l={l} />)}</div>
        </Panel>
      )}
    </>
  );
}

function RequestsTab({ d }: { d: D }) {
  const act = useAction();
  const qc = useQueryClient();
  const [paymentBooking, setPaymentBooking] = useState<any | null>(null);
  const [chatBooking, setChatBooking] = useState<any | null>(null);
  const [passcodeBookingId, setPasscodeBookingId] = useState<string | null>(null);
  const [evidenceBookingId, setEvidenceBookingId] = useState<string | null>(null);
  const [disputeBookingId, setDisputeBookingId] = useState<string | null>(null);
  const [activeAgreement, setActiveAgreement] = useState<{ agreement: any; title: string; initialView: "agreement" | "qr" } | null>(null);
  const [checkoutBooking, setCheckoutBooking] = useState<any | null>(null);

  if (d.bookings.length === 0) {
    return (
      <Panel title="My requests">
        <Empty text="No requests yet.">
          <Link to="/rentals" className={btnAccent}>Find something to rent</Link>
        </Empty>
      </Panel>
    );
  }

  return (
    <>
      <Panel title={`${d.bookings.length} rental requests`}>
        {/* Transparent Workflow Notice */}
        <div className="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
          <p className="font-semibold text-foreground">FaydaRent 4-Stage Transaction Flow:</p>
          <p className="mt-0.5">
            1. Admin Review ➔ 2. Owner Acceptance ➔ 3. Platform Escrow Payment ➔ 4. Confirmed & In-App Handover Chat. Contact details are kept private to protect you against fraudulent claims.
          </p>
        </div>

        <Table head={["Listing", "Dates & Duration", "Price Breakdown", "Stage & Status", "Actions"]}>
          {d.bookings.map((b: any) => {
            const isAwaitingPayment =
              b.status === "accepted_awaiting_payment" ||
              b.status === "accepted" ||
              b.status === "payment_rejected";
            const canChat = ["confirmed", "active", "disputed", "completed"].includes(b.status);
            const canCancel = [
              "pending_admin_review",
              "pending",
              "pending_owner_approval",
              "accepted_awaiting_payment",
              "accepted",
            ].includes(b.status);

            return (
              <tr key={b.id}>
                <td className={td}>
                  <Link to="/rentals/$id" params={{ id: b.listing_id }} className="font-semibold hover:text-accent">
                    {b.listing?.title || titleOf(d, b.listing_id)}
                  </Link>
                  <p className="text-xs text-muted-foreground mt-0.5">{b.listing?.city || "Listing"} · {b.kind}</p>
                  {b.owner_note && (
                    <p className="text-xs text-muted-foreground italic mt-1">Owner note: “{b.owner_note}”</p>
                  )}
                  {b.admin_rejection_reason && (
                    <p className="text-xs text-destructive mt-1">Admin note: {b.admin_rejection_reason}</p>
                  )}
                </td>
                <td className={td + " whitespace-nowrap"}>
                  <p className="font-medium">{fmtDate(b.start_date)} → {fmtDate(b.end_date)}</p>
                  <p className="text-xs text-muted-foreground">{b.duration_units ?? b.units ?? 1} {b.duration_unit ?? "days"}</p>
                </td>
                <td className={td}>
                  <span className="font-bold text-accent text-sm">{formatETB(b.total_amount ?? b.total)}</span>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Rent: {formatETB(b.base_amount ?? b.total)}
                    {Number(b.service_fee) > 0 && ` · Fee: ${formatETB(b.service_fee)}`}
                    {Number(b.deposit_amount) > 0 && ` · Deposit: ${formatETB(b.deposit_amount)}`}
                  </p>
                </td>
                <td className={td}>
                  <div className="space-y-1">
                    <Status s={b.status} />
                    {b.status === "pending_admin_review" && (
                      <p className="text-[10px] text-muted-foreground">Screening request details…</p>
                    )}
                    {b.status === "pending_owner_approval" && (
                      <p className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">Forwarded to owner</p>
                    )}
                    {b.status === "accepted_awaiting_payment" && (
                      <p className="text-[10px] text-blue-600 dark:text-blue-400 font-bold">24h payment window open</p>
                    )}
                    {b.status === "payment_submitted" && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">Verifying transaction code…</p>
                    )}
                    {b.status === "payment_rejected" && (
                      <p className="text-[10px] text-destructive font-semibold">Payment verification failed</p>
                    )}
                    {b.status === "confirmed" && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">Ready for handover</p>
                    )}
                    {b.status === "active" && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">Rental Active</p>
                    )}
                    {b.status === "completed" && (
                      <p className="text-[10px] text-muted-foreground font-semibold">Returned & Completed</p>
                    )}
                    {b.status === "disputed" && (
                      <p className="text-[10px] text-destructive font-bold">Dispute in Admin Review</p>
                    )}
                  </div>
                </td>
                <td className={td}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isAwaitingPayment && (
                      <button
                        className={btnAccent + " font-bold px-3"}
                        onClick={() => setPaymentBooking(b)}
                      >
                        Pay Now
                      </button>
                    )}

                    {b.status === "confirmed" && (
                      <button
                        className={btnAccent + " font-bold px-2.5"}
                        onClick={() => setPasscodeBookingId(b.id)}
                        title="View the 6-digit passcode to provide at physical handover"
                      >
                        Passcode
                      </button>
                    )}

                    {b.status === "active" && (
                      <button
                        className={btnAccent + " font-bold px-2.5"}
                        onClick={() => setCheckoutBooking(b)}
                      >
                        Return Asset
                      </button>
                    )}

                    {["active", "completed", "disputed"].includes(b.status) && (
                      <button
                        className={btn + " px-2.5"}
                        onClick={() => setEvidenceBookingId(b.id)}
                        title="View certified handover photos and checklist"
                      >
                        Evidence
                      </button>
                    )}

                    {["active", "completed"].includes(b.status) && (
                      <button
                        className={btnDanger + " px-2.5"}
                        onClick={() => setDisputeBookingId(b.id)}
                        title="Open rental dispute"
                      >
                        Dispute
                      </button>
                    )}

                    {canChat && (
                      <button
                        className={btnAccent}
                        onClick={() => setChatBooking(b)}
                      >
                        Handover Chat
                      </button>
                    )}

                    {canCancel && (
                      <button
                        className={btnDanger}
                        onClick={async () => {
                          if (await confirmDialog("This rental request will be marked as cancelled.", { title: "Cancel rental request?", confirmLabel: "Cancel request", cancelLabel: "Keep request", destructive: true })) {
                            void act(
                              () => api.updateBookingStatus(b.id, { status: "cancelled" }),
                              "Request cancelled",
                            );
                          }
                        }}
                      >
                        Cancel
                      </button>
                    )}
                    {(() => {
                      const ag = d.agreements.find((a) => (a.booking_id ?? a.bookingId) === b.id);
                      if (!ag) return ["active", "completed", "disputed"].includes(b.status) ? (
                        <p className="mt-1 w-full text-xs text-muted-foreground">Agreement pending — the owner can retry saving it.</p>
                      ) : null;
                      const itemTitle = b.listing?.title || titleOf(d, b.listing_id);
                      return (
                        <div className="mt-1 flex w-full flex-wrap items-center gap-1.5 border-t border-border pt-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Rental Confirmed · Agreement Ready
                          </span>
                          <button className={btn} onClick={() => setActiveAgreement({ agreement: ag, title: itemTitle, initialView: "agreement" })}>
                            View Agreement
                          </button>
                          <button className={btn} onClick={() => void generateAgreementPdf({ id: ag.id, terms: ag.terms, status: ag.status, title: itemTitle })}>
                            Download PDF
                          </button>
                          <button className={btnAccent} onClick={() => setActiveAgreement({ agreement: ag, title: itemTitle, initialView: "qr" })}>
                            View QR Code
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      </Panel>

      {paymentBooking && (
        <PaymentModal
          booking={paymentBooking}
          onClose={() => setPaymentBooking(null)}
          onSuccess={() => {
            void qc.invalidateQueries({ queryKey: ["renter", "bookings"] });
          }}
        />
      )}

      {chatBooking && (
        <BookingChatModal
          bookingId={chatBooking.id}
          listingTitle={chatBooking.listing?.title || titleOf(d, chatBooking.listing_id)}
          onClose={() => setChatBooking(null)}
          viewer="renter"
        />
      )}

      {passcodeBookingId && (
        <PasscodeModal
          bookingId={passcodeBookingId}
          onClose={() => setPasscodeBookingId(null)}
        />
      )}
      {activeAgreement && (
        <AgreementModal
          agreement={activeAgreement.agreement}
          title={activeAgreement.title}
          initialView={activeAgreement.initialView}
          onClose={() => setActiveAgreement(null)}
        />
      )}

      {checkoutBooking && (
        <HandoverModal
          booking={checkoutBooking}
          stage="check_out"
          onClose={() => setCheckoutBooking(null)}
          onSuccess={() => {
            void qc.invalidateQueries({ queryKey: ["renter", "bookings"] });
          }}
        />
      )}

      {evidenceBookingId && (
        <HandoverEvidenceModal
          bookingId={evidenceBookingId}
          onClose={() => setEvidenceBookingId(null)}
        />
      )}

      {disputeBookingId && (
        <DisputeModal
          bookingId={disputeBookingId}
          onClose={() => setDisputeBookingId(null)}
          onSuccess={() => {
            void qc.invalidateQueries({ queryKey: ["renter", "bookings"] });
          }}
        />
      )}
    </>
  );
}

function SavedTab({ d }: { d: D }) {
  const ids = new Set(d.favorites.map((f) => f.listing_id));
  const saved = d.listings.filter((l) => ids.has(l.id));
  return (
    <Panel title={`${saved.length} saved`}>
      {saved.length === 0 ? <Empty text="Tap the heart on any listing to save it here."><Link to="/rentals" className={btnAccent}>Browse rentals</Link></Empty> : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">{saved.map((l) => <ListingCard key={l.id} l={l} />)}</div>
      )}
    </Panel>
  );
}

function AgreementsTab({ d }: { d: D }) {
  const [selected, setSelected] = useState<{ agreement: any; title: string; initialView: "agreement" | "qr" } | null>(null);
  return (
    <>
      <Panel title="Automated Rental Agreements">
        {d.agreements.length === 0 ? <Empty text="Your rental agreement will be generated automatically once your payment is confirmed and the owner verifies your check-in passcode." /> : (
          <div className="space-y-4">
            {d.agreements.map((a) => (
              <div key={a.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="flex-1 font-medium">{titleOf(d, a.listing_id)}</p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Rental Confirmed · Agreement Ready
                  </span>
                  <Status s={a.status} />
                </div>
                <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 font-sans text-xs">{a.terms}</pre>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className={btn} onClick={() => setSelected({ agreement: a, title: titleOf(d, a.listing_id), initialView: "agreement" })}>
                    View Agreement
                  </button>
                  <button className={btn} onClick={() => void generateAgreementPdf({ id: a.id, terms: a.terms, status: a.status, title: titleOf(d, a.listing_id) })}>
                    Download PDF
                  </button>
                  <button className={btnAccent} onClick={() => setSelected({ agreement: a, title: titleOf(d, a.listing_id), initialView: "qr" })}>
                    View QR Code
                  </button>
                </div>
                {(a.status === "shared" || a.status === "accepted") && <AgreementQR id={a.id} title={titleOf(d, a.listing_id)} status={a.status} date={a.accepted_at ?? a.shared_at ?? a.created_at} />}
              </div>
            ))}
          </div>
        )}
      </Panel>
      {selected && (
        <AgreementModal
          agreement={selected.agreement}
          title={selected.title}
          initialView={selected.initialView}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}

function PaymentsTab({ d }: { d: D }) {
  const title = (bid: string) => titleOf(d, d.bookings.find((b) => b.id === bid)?.listing_id ?? "");
  return (
    <Panel title="Payments">
      {d.payments.length === 0 ? <Empty text="No payments recorded yet. Owners record payments after you pay them." /> : (
        <Table head={["Date", "Rental", "Amount", "Method", "Reference"]}>
          {d.payments.map((p) => <tr key={p.id}><td className={td}>{fmtDate(p.created_at)}</td><td className={td}>{title(p.booking_id)}</td><td className={td + " font-medium"}>{formatETB(p.amount)}</td><td className={td + " capitalize"}>{p.method.replace("_", " ")}</td><td className={td}>{p.reference || "—"}</td></tr>)}
        </Table>
      )}
    </Panel>
  );
}

function ReviewsTab({ d }: { d: D }) {
  const act = useAction();
  const todo = d.bookings.filter((b) => b.status === "completed" && !d.reviews.some((r) => r.booking_id === b.id));
  return (
    <>
      <Panel title="Waiting for your review">
        {todo.length === 0 ? <Empty text="Nothing to review right now." /> : (
          <div className="space-y-4">
            {todo.map((b) => (
              <form key={b.id} className="rounded-lg border border-border p-4" onSubmit={(e) => {
                e.preventDefault(); const f = new FormData(e.currentTarget);
                void act(() => api.createReview({ bookingId: b.id, listingId: b.listing_id, rating: Number(f.get("rating")), comment: String(f.get("comment") ?? "").slice(0, 1000) }), "Thanks for your review");
              }}>
                <p className="font-medium">{titleOf(d, b.listing_id)}</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <select name="rating" defaultValue="5" className={input + " w-32"}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}</select>
                  <input name="comment" maxLength={1000} placeholder="How was it?" className={input + " flex-1"} />
                  <button className={btnAccent + " h-9"}>Submit</button>
                </div>
              </form>
            ))}
          </div>
        )}
      </Panel>
      <Panel title="Reviews you've written">
        {d.reviews.length === 0 ? <Empty text="No reviews yet." /> : (
          <ul className="-my-2 divide-y divide-border">{d.reviews.map((r) => <li key={r.id} className="py-3"><span className="text-accent">{"★".repeat(r.rating)}</span> <span className="text-sm font-medium">{titleOf(d, r.listing_id)}</span>{r.comment && <p className="text-sm text-muted-foreground">{r.comment}</p>}</li>)}</ul>
        )}
      </Panel>
    </>
  );
}

function SupportTab({ d, uid }: { d: D; uid: string }) {
  const act = useAction();
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
      <Panel title="Report a problem">
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget;
          const booking = String(f.get("booking") || "");
          void act(() => api.createReport({
            kind: String(f.get("kind")),
            reason: String(f.get("reason")).slice(0, 200),
            details: String(f.get("details") ?? "").slice(0, 2000),
            bookingId: booking || null,
            listingId: booking ? d.bookings.find((b) => b.id === booking)?.listing_id ?? null : null,
          }), "Report sent to our team").then((ok) => ok && form.reset());
        }}>
          <select name="kind" className={input}><option value="support">Support question</option><option value="rental">Problem with a rental</option><option value="dispute">Dispute with owner</option><option value="listing">Misleading listing</option></select>
          <select name="booking" className={input}><option value="">Not about a specific rental</option>{d.bookings.map((b) => <option key={b.id} value={b.id}>{titleOf(d, b.listing_id)} · {fmtDate(b.start_date)}</option>)}</select>
          <input name="reason" required minLength={3} maxLength={200} placeholder="Short summary" className={input} />
          <textarea name="details" rows={4} maxLength={2000} placeholder="What happened?" className={input + " h-auto py-2"} />
          <button className={btnAccent + " h-9 w-full justify-center"}>Send report</button>
        </form>
      </Panel>
      <Panel title="Your reports">
        {d.reports.length === 0 ? <Empty text="You haven't filed any reports." /> : (
          <ul className="-my-2 divide-y divide-border">{d.reports.map((r) => (
            <li key={r.id} className="py-3"><div className="flex items-center gap-2"><Status s={r.status} /><span className="text-xs uppercase text-muted-foreground">{r.kind}</span><span className="text-xs text-muted-foreground">{ago(r.created_at)}</span></div><p className="mt-1 text-sm font-medium">{r.reason}</p>{r.admin_note && <p className="text-sm text-muted-foreground">Team: {r.admin_note}</p>}</li>
          ))}</ul>
        )}
      </Panel>
    </div>
  );
}
