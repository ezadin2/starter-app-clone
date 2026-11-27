import { confirmDialog, promptDialog } from "@/components/site/dialogs";
import { AgreementQR } from "@/components/dash/AgreementQR";
import { AgreementModal } from "@/components/dash/AgreementModal";
import { ensureAutomatedAgreement, finalizeAgreement, generateAgreementPdf } from "@/lib/agreements";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Banknote, BadgeCheck, Bell, CalendarCheck, Crown, Eye, FileDown, FileSignature, Home, ImagePlus, LayoutDashboard, ListPlus, MessageSquare, Plus, QrCode, Sparkles, Star, ShieldAlert, KeyRound, Camera, AlertTriangle, ShieldCheck, CheckCircle2, Lock, Landmark, Clock
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { DashShell, useRoleGate, type NavGroup } from "@/components/dash/DashShell";
import {
  BarsChart, DonutChart, Empty, NotificationsPanel, Panel, StatCard, StatGrid, Status, Table, TrendChart,
  ago, btn, btnAccent, btnDanger, fmtDate, input, seriesByMonth, td, useAction,
} from "@/components/dash/parts";
import { VerificationBadge } from "@/components/site/VerificationBadge";
import { supabase } from "@/integrations/supabase/client";
import { AMENITIES_BY_KIND, CATEGORIES, IMAGE_CHOICES, NEIGHBORHOODS, categoryLabel, formatETB, imageUrl, listingImages, type Kind, type Listing } from "@/lib/listings";
import { MAX_PHOTOS, compressPhoto } from "@/lib/photos";
import { api } from "@/lib/api-client";
import { canFeatureListing, isContactPhoneProvided, isValidEthiopianPhone, missingVehicleRequiredFields, priceLimitError } from "@/lib/listing-validation";
import { isPendingOwnerRequest } from "@/lib/booking-conflicts";
import { BookingChatModal } from "@/components/dash/BookingChatModal";
import { HandoverModal } from "@/components/dash/HandoverModal";
import { HandoverEvidenceModal } from "@/components/dash/HandoverEvidenceModal";
import { DisputeModal } from "@/components/dash/DisputeModal";

type Tab = "overview" | "listings" | "new" | "requests" | "agreements" | "payments" | "reviews" | "plans" | "notifications";

export const Route = createFileRoute("/owner")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab | undefined } => (typeof s["tab"] === "string" ? { tab: s["tab"] as Tab } : {}),
  head: () => ({
    meta: [
      { title: "Owner workspace — FaydaRent" },
      { name: "description", content: "Manage your listings, rental requests, agreements and payments." },
      { property: "og:title", content: "Owner workspace — FaydaRent" },
      { property: "og:description", content: "Everything an owner needs to rent out homes, vehicles and equipment." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OwnerPage,
});

function useOwnerData(uid: string | null) {
  const opt = <T,>(key: string, fn: () => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => ({
    queryKey: ["owner", key, uid], enabled: !!uid,
    queryFn: async () => { const { data, error } = await fn(); if (error) throw new Error(error.message); return data ?? []; },
  });
  const listings = useQuery({ queryKey: ["owner", "listings", uid], enabled: !!uid, queryFn: () => api.getOwnerListings() });
  const bookings = useQuery({ queryKey: ["owner", "bookings", uid], enabled: !!uid, queryFn: () => api.getOwnerBookings() });
  const agreements = useQuery({ queryKey: ["owner", "agreements", uid], enabled: !!uid, queryFn: () => api.getOwnerAgreements() });
  const payments = useQuery(opt("payments", () => supabase.from("payments").select("*").eq("owner_id", uid!).order("created_at", { ascending: false })));
  const profile = useQuery({ queryKey: ["owner", "profile", uid], enabled: !!uid, queryFn: async () => (await supabase.from("profiles").select("*").eq("id", uid!).single()).data });
  const ids = (listings.data ?? []).map((l) => l.id);
  const reviews = useQuery({
    queryKey: ["owner", "reviews", ids.join()], enabled: ids.length > 0,
    queryFn: async () => {
      const results = await Promise.all(ids.map((id) => api.getListingReviews(id).catch(() => [])));
      return results.flat();
    },
  });
  return {
    listings: listings.data ?? [], bookings: bookings.data ?? [], agreements: agreements.data ?? [],
    payments: payments.data ?? [], reviews: reviews.data ?? [], profile: profile.data,
  };
}
type D = ReturnType<typeof useOwnerData>;

function OwnerPage() {
  const gate = useRoleGate("owner");
  const { tab = "overview" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const d = useOwnerData(gate.userId);
  if (!gate.ready) return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">Loading your workspace…</div>;
  const go = (t: Tab) => void navigate({ search: { tab: t } });
  const pending = d.bookings.filter(isPendingOwnerRequest).length;
  const groups: NavGroup[] = [
    {
      title: "Main", items: [
        { id: "overview", label: "Overview", icon: LayoutDashboard },
        { id: "notifications", label: "Notifications", icon: Bell },
      ]
    },
    {
      title: "My rentals", items: [
        { id: "listings", label: "My listings", icon: Home },
        { id: "new", label: "Add listing", icon: ListPlus },
        { id: "requests", label: "Requests", icon: MessageSquare, badge: pending },
      ]
    },
    {
      title: "Business", items: [
        { id: "agreements", label: "Agreements", icon: FileSignature },
        { id: "payments", label: "Payments & earnings", icon: Banknote },
        { id: "reviews", label: "Reviews", icon: Star },
        { id: "plans", label: "Featured & plans", icon: Crown },
      ]
    },
  ];
  const titles: Record<Tab, [string, string]> = {
    overview: [`Hello, ${gate.name ? gate.name.split(" ")[0] : "Owner"}`, "Your listings, requests and earnings at a glance."],
    listings: ["My listings", "Homes, vehicles and equipment you rent out."],
    new: ["Add a listing", "Submitted listings are reviewed by our team before going live."],
    requests: ["Rental requests", "Accept, decline or complete requests from renters."],
    agreements: ["Agreements", "Automatically generated rental agreements and verification QR codes."],
    payments: ["Payments & earnings", "Record payments received and track your income."],
    reviews: ["Reviews", "What renters say about your listings."],
    plans: ["Featured listings & business plans", "Get more visibility, or rent at scale with a monthly plan."],
    notifications: ["Notifications", "Updates about your listings and renters."],
  };
  return (
    <DashShell role="owner" groups={groups} active={tab} onSelect={(t) => go(t as Tab)} title={titles[tab]?.[0] ?? "Owner workspace"} subtitle={titles[tab]?.[1] ?? ""}
      actions={tab !== "new" && <button className={btnAccent} onClick={() => go("new")}>Add listing</button>}>
      {tab === "overview" && <Overview d={d} go={go} />}
      {tab === "listings" && <ListingsTab d={d} go={go} uid={gate.userId!} />}
      {tab === "new" && <NewListing uid={gate.userId!} done={() => go("listings")} />}
      {tab === "requests" && <RequestsTab d={d} />}
      {tab === "agreements" && <AgreementsTab d={d} />}
      {tab === "payments" && <PaymentsTab d={d} />}
      {tab === "reviews" && <ReviewsTab d={d} />}
      {tab === "plans" && <PlansTab d={d} uid={gate.userId!} />}
      {tab === "notifications" && <NotificationsPanel />}
    </DashShell>
  );
}

function Overview({ d, go }: { d: D; go: (t: Tab) => void }) {
  const live = d.listings.filter((l) => l.status === "approved").length;
  const earned = d.payments.reduce((s, p) => s + Number(p.amount) - Number(p.commission_amount), 0);
  const views = d.listings.reduce((s, l) => s + l.views, 0);
  const avg = d.reviews.length ? (d.reviews.reduce((s, r) => s + r.rating, 0) / d.reviews.length).toFixed(1) : "—";
  const pending = d.bookings.filter(isPendingOwnerRequest).slice(0, 5);
  const title = (id: string) => d.listings.find((l) => l.id === id)?.title ?? "Listing";
  const statusMix = ["approved", "pending", "draft", "rejected"].map((s) => ({ name: s[0]!.toUpperCase() + s.slice(1), value: d.listings.filter((l) => l.status === s).length }));
  return (
    <>
      {d.profile && d.profile.verification_status !== "verified" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4">
          <div><p className="font-semibold">Verify your identity</p><p className="text-sm text-muted-foreground">Verified owners get more requests and a badge on every listing.</p></div>
          <div className="flex items-center gap-3"><VerificationBadge status={d.profile.verification_status as "not_verified"} /><Link to="/verify" className={btnAccent}>Start verification</Link></div>
        </div>
      )}
      <StatGrid>
        <StatCard icon={Home} label="Live listings" value={live} hint={`${d.listings.length} total`} />
        <StatCard icon={MessageSquare} label="Pending requests" value={d.bookings.filter(isPendingOwnerRequest).length} tone="warning" />
        <StatCard icon={Banknote} label="Net earnings" value={formatETB(earned)} hint="after platform commission" tone="primary" />
        <StatCard icon={Star} label="Average rating" value={avg} hint={`${d.reviews.length} reviews · ${views} views`} />
      </StatGrid>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Earnings — last 6 months"><TrendChart data={seriesByMonth(d.payments, (p) => p.created_at, (p) => Number(p.amount) - Number(p.commission_amount))} /></Panel>
        <Panel title="Listing status"><DonutChart data={statusMix} /></Panel>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Requests waiting for you" action={<button className={btn} onClick={() => go("requests")}>View all</button>}>
          {pending.length === 0 ? <Empty text="No pending requests right now." /> : (
            <ul className="-my-2 divide-y divide-border">
              {pending.map((b) => <RequestRow key={b.id} b={b} title={title(b.listing_id)} />)}
            </ul>
          )}
        </Panel>
        <Panel title="Top listings by views" action={<button className={btn} onClick={() => go("listings")}>Manage</button>}>
          {d.listings.length === 0 ? <Empty text="You haven't listed anything yet."><button className={btnAccent} onClick={() => go("new")}>Add your first listing</button></Empty> : (
            <ul className="-my-2 divide-y divide-border">
              {[...d.listings].sort((a, b) => b.views - a.views).slice(0, 5).map((l) => (
                <li key={l.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{l.title}</p><p className="text-xs text-muted-foreground">{categoryLabel(l.category)} · {formatETB(l.price)}/{l.price_unit}</p></div>
                  <Status s={l.status} /><span className="flex items-center gap-1 text-xs text-muted-foreground">{l.views}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Requests received per month"><BarsChart data={seriesByMonth(d.bookings, (b) => b.created_at)} /></Panel>
    </>
  );
}

function RequestRow({ b, title }: { b: D["bookings"][number]; title: string }) {
  const act = useAction();
  const qc = useQueryClient();
  const set = async (action: "accept" | "decline") => {
    const declined = action === "decline";
    const note = await promptDialog(declined ? "Add an optional reason for the renter." : "Add an optional message for the renter.", "", {
      title: declined ? "Decline request?" : "Accept request?", confirmLabel: declined ? "Decline request" : "Accept request",
      destructive: declined, maxLength: 300, placeholder: declined ? "For example: those dates are unavailable" : "For example: see you at handover",
    });
    if (note === null) return;
    await act(async () => {
      await api.ownerDecisionBooking(b.id, action, note.slice(0, 300));
      void qc.invalidateQueries({ queryKey: ["owner", "bookings"] });
    }, declined ? "Request declined" : "Request accepted! Dates reserved for 24h while renter completes payment.");
  };
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{b.renter_name || "Renter"} · <span className="capitalize">{b.kind}</span></p>
        <p className="text-xs text-muted-foreground">{title} · {fmtDate(b.start_date)} → {fmtDate(b.end_date)} · {formatETB(b.base_amount ?? b.total_amount ?? b.total)}</p>
        {b.message && <p className="mt-0.5 text-xs italic text-muted-foreground">“{b.message}”</p>}
      </div>
      <button className={btnAccent} onClick={() => void set("accept")}>Accept</button>
      <button className={btnDanger} onClick={() => void set("decline")}>Decline</button>
    </li>
  );
}

function ChangeRequestModal({
  listing,
  onClose,
  onSubmitted,
}: {
  listing: Listing;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(listing.title);
  const [price, setPrice] = useState(listing.price);
  const [description, setDescription] = useState(listing.description ?? "");
  const [neighborhood, setNeighborhood] = useState(listing.neighborhood ?? "");
  const [contactPhone, setContactPhone] = useState(listing.contact_phone ?? "");

  const specs: any = listing.specifications ?? {};
  const [areaSqm, setAreaSqm] = useState<number>(specs.areaSqm ?? listing.size_sqm ?? 0);
  const [bedrooms, setBedrooms] = useState<number>(specs.bedrooms ?? listing.bedrooms ?? 0);
  const [bathrooms, setBathrooms] = useState<number>(specs.bathrooms ?? listing.bathrooms ?? 0);
  const [make, setMake] = useState<string>(specs.make ?? listing.make ?? "");
  const [model, setModel] = useState<string>(specs.model ?? listing.model ?? "");
  const [year, setYear] = useState<number>(specs.year ?? listing.year ?? new Date().getFullYear());
  const [brand, setBrand] = useState<string>(specs.brand ?? listing.make ?? "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isContactPhoneProvided(contactPhone)) {
      toast.error("Enter a contact phone number before saving.");
      return;
    }
    if (!isValidEthiopianPhone(contactPhone)) {
      toast.error("Enter a valid Ethiopian phone number, e.g. 0912345678.");
      return;
    }
    {
      const pErr = priceLimitError(Number(price), listing.price_unit === "month" ? "month" : "day");
      if (pErr) { toast.error(pErr); return; }
    }
    const changes: any = {};

    if (title.trim() && title.trim() !== listing.title) changes.title = title.trim();
    if (Number(price) !== listing.price) changes.price = Number(price);
    if (description.trim() !== (listing.description ?? "")) changes.description = description.trim();
    if (neighborhood.trim() !== (listing.neighborhood ?? "")) changes.neighborhood = neighborhood.trim();
    if (contactPhone.trim() !== (listing.contact_phone ?? "")) changes.contact_phone = contactPhone.trim();

    const newSpecs: any = { ...specs };
    let specsChanged = false;

    if (listing.kind === "property") {
      if (areaSqm > 0 && areaSqm !== specs.areaSqm) { newSpecs.areaSqm = areaSqm; specsChanged = true; }
      if (bedrooms !== specs.bedrooms) { newSpecs.bedrooms = bedrooms; specsChanged = true; }
      if (bathrooms !== specs.bathrooms) { newSpecs.bathrooms = bathrooms; specsChanged = true; }
    } else if (listing.kind === "vehicle") {
      if (make.trim() && make.trim() !== specs.make) { newSpecs.make = make.trim(); specsChanged = true; }
      if (model.trim() && model.trim() !== specs.model) { newSpecs.model = model.trim(); specsChanged = true; }
      if (year && year !== specs.year) { newSpecs.year = Number(year); specsChanged = true; }
    } else if (listing.kind === "equipment") {
      if (brand.trim() && brand.trim() !== specs.brand) { newSpecs.brand = brand.trim(); specsChanged = true; }
      if (model.trim() && model.trim() !== specs.model) { newSpecs.model = model.trim(); specsChanged = true; }
    }

    if (specsChanged) {
      changes.specifications = newSpecs;
    }

    if (Object.keys(changes).length === 0) {
      toast.info("No modifications detected to submit.");
      return;
    }

    setBusy(true);
    try {
      await api.submitListingChangeRequest(listing.id, changes);
      toast.success("Change request submitted for admin review.");
      onSubmitted();
      onClose();
    } catch (err: any) {
      if (err?.data?.error === "PENDING_CHANGE_REQUEST_EXISTS") {
        toast.error("A change request is already pending review for this listing.");
      } else {
        toast.error(err?.message || "Failed to submit change request.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl">
        <h3 className="text-lg font-bold">Request Changes: {listing.title}</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Approved listings are governed. Edits are submitted as a change request for administrator review before taking effect.
        </p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold">Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={input + " mt-1"} maxLength={120} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold">Price (ETB/{listing.price_unit})</label>
              <input type="number" min={1} value={price} onChange={(e) => setPrice(Number(e.target.value))} className={input + " mt-1"} required />
            </div>
            <div>
              <label className="block text-xs font-semibold">Neighborhood</label>
              <input value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} className={input + " mt-1"} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Contact Phone</label>
            <input value={contactPhone} required maxLength={20} onChange={(e) => setContactPhone(e.target.value)} className={input + " mt-1"} />
          </div>
          <div>
            <label className="block text-xs font-semibold">Description</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={input + " mt-1 h-auto py-1 text-xs"} maxLength={2000} />
          </div>

          {listing.kind === "property" && (
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/60 bg-muted/30 p-2.5">
              <div>
                <label className="block text-[11px] font-medium">Bedrooms</label>
                <input type="number" min={0} value={bedrooms} onChange={(e) => setBedrooms(Number(e.target.value))} className={input + " mt-1 h-8 text-xs"} />
              </div>
              <div>
                <label className="block text-[11px] font-medium">Bathrooms</label>
                <input type="number" min={0} value={bathrooms} onChange={(e) => setBathrooms(Number(e.target.value))} className={input + " mt-1 h-8 text-xs"} />
              </div>
              <div>
                <label className="block text-[11px] font-medium">Size (m²)</label>
                <input type="number" min={0} value={areaSqm} onChange={(e) => setAreaSqm(Number(e.target.value))} className={input + " mt-1 h-8 text-xs"} />
              </div>
            </div>
          )}

          {listing.kind === "vehicle" && (
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/60 bg-muted/30 p-2.5">
              <div>
                <label className="block text-[11px] font-medium">Make</label>
                <input value={make} onChange={(e) => setMake(e.target.value)} className={input + " mt-1 h-8 text-xs"} />
              </div>
              <div>
                <label className="block text-[11px] font-medium">Model</label>
                <input value={model} onChange={(e) => setModel(e.target.value)} className={input + " mt-1 h-8 text-xs"} />
              </div>
              <div>
                <label className="block text-[11px] font-medium">Year</label>
                <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className={input + " mt-1 h-8 text-xs"} />
              </div>
            </div>
          )}

          {listing.kind === "equipment" && (
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/60 bg-muted/30 p-2.5">
              <div>
                <label className="block text-[11px] font-medium">Brand</label>
                <input value={brand} onChange={(e) => setBrand(e.target.value)} className={input + " mt-1 h-8 text-xs"} />
              </div>
              <div>
                <label className="block text-[11px] font-medium">Model</label>
                <input value={model} onChange={(e) => setModel(e.target.value)} className={input + " mt-1 h-8 text-xs"} />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3">
            <button type="button" disabled={busy} onClick={onClose} className={btn}>Cancel</button>
            <button type="submit" disabled={busy} className={btnAccent}>{busy ? "Submitting…" : "Submit Change Request"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ListingsTab({ d, go, uid }: { d: D; go: (t: Tab) => void; uid: string }) {
  const act = useAction();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Listing | null>(null);
  const [changeRequestListing, setChangeRequestListing] = useState<Listing | null>(null);

  if (editing) return <NewListing uid={uid} existing={editing} done={() => setEditing(null)} />;
  if (d.listings.length === 0) return <Panel title="My listings"><Empty text="No listings yet."><button className={btnAccent} onClick={() => go("new")}>Add listing</button></Empty></Panel>;

  const handleArchive = async (l: Listing) => {
    if (!await confirmDialog(`Archive "${l.title}"? This listing will no longer accept new booking requests.`)) return;
    try {
      const res = await api.deleteListing(l.id);
      toast.success(res?.message || "Listing archived successfully");
      void qc.invalidateQueries({ queryKey: ["owner", "listings"] });
    } catch (err: any) {
      if (err?.data?.error === "LISTING_HAS_ACTIVE_BOOKINGS" || err?.message?.includes("active or upcoming bookings")) {
        toast.error("Cannot archive listing: active or upcoming bookings exist.");
      } else {
        toast.error(err?.message || "Failed to archive listing");
      }
    }
  };

  return (
    <>
      {changeRequestListing && (
        <ChangeRequestModal
          listing={changeRequestListing}
          onClose={() => setChangeRequestListing(null)}
          onSubmitted={() => {
            void qc.invalidateQueries({ queryKey: ["owner", "listings"] });
          }}
        />
      )}
      <Panel title={`${d.listings.length} listings`}>
        <Table head={["Listing", "Price", "Status", "Available", "Views", "Actions"]}>
          {d.listings.map((l) => (
            <tr key={l.id}>
              <td className={td}>
                <div className="flex items-center gap-3">
                  <img src={listingImages(l)[0]} alt="" className="h-10 w-14 shrink-0 rounded-md bg-muted object-cover" />
                  <div className="min-w-0">
                    <Link to="/rentals/$id" params={{ id: l.id }} className="font-medium hover:text-accent">{l.title}</Link>
                    <p className="text-xs text-muted-foreground">{categoryLabel(l.category)} · {l.neighborhood}</p>
                    {l.rejection_reason && <p className="text-xs text-destructive">Rejected: {l.rejection_reason}</p>}
                    {l.change_request_pending && (
                      <span className="mt-1 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                        Change Request Pending
                      </span>
                    )}
                  </div>
                </div>
              </td>
              <td className={td + " whitespace-nowrap"}>{formatETB(l.price)}/{l.price_unit}</td>
              <td className={td}><Status s={l.status} />{l.premium && <span className="ml-1 text-[11px] font-semibold text-accent">Featured</span>}</td>
              <td className={td}>
                <input
                  type="checkbox"
                  checked={l.available}
                  disabled={l.status === "archived"}
                  onChange={(e) => void act(async () => {
                    await api.toggleListingAvailability(l.id, e.target.checked);
                    void qc.invalidateQueries({ queryKey: ["owner", "listings"] });
                  }, "Availability updated")}
                  aria-label="Available"
                />
              </td>
              <td className={td}>{l.views}</td>
              <td className={td}>
                <div className="flex flex-wrap gap-1">
                  {(l.status === "draft" || l.status === "rejected") && (
                    <button className={btnAccent} onClick={() => void act(async () => {
                      await api.updateListing(l.id, { status: "pending" });
                      void qc.invalidateQueries({ queryKey: ["owner", "listings"] });
                    }, "Submitted for review")}>
                      Submit
                    </button>
                  )}
                  {l.status === "approved" ? (
                    <button
                      className={btn}
                      disabled={l.change_request_pending}
                      onClick={() => setChangeRequestListing(l)}
                      title={l.change_request_pending ? "A change request is already pending review" : "Request changes to live listing"}
                    >
                      Request Changes
                    </button>
                  ) : (
                    <button className={btn} onClick={() => setEditing(l)}>Edit</button>
                  )}
                  {canFeatureListing(l) && <button className={btn} onClick={() => go("plans")}>Feature it</button>}
                  {l.status !== "archived" && (
                    <button className={btnDanger} onClick={() => void handleArchive(l)}>Archive</button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}

const PLANS = [
  { id: "business_basic", name: "Business Basic", price: 1500, perks: ["Up to 15 active listings", "Bulk request management", "Monthly earnings report"] },
  { id: "business_pro", name: "Business Pro", price: 4000, perks: ["Unlimited listings", "2 featured listings included", "Priority support & dedicated contact"] },
] as const;

function PlansTab({ d, uid }: { d: D; uid: string }) {
  const act = useAction();
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: async () => (await supabase.from("platform_settings").select("*").eq("id", 1).single()).data });
  const { data: subs = [] } = useQuery({ queryKey: ["owner", "subs", uid], queryFn: async () => (await supabase.from("subscriptions").select("*").eq("owner_id", uid).order("created_at", { ascending: false })).data ?? [] });
  const { data: requests = [] } = useQuery({ queryKey: ["owner", "billing", uid], queryFn: async () => { const all = await api.getRenterReports(); return all.filter((r) => r.kind === "support" && r.reason.startsWith("Billing:")); } });
  const active = subs.find((s) => s.status === "active");
  const request = (reason: string, details: string, listingId: string | null = null) =>
    act(() => api.createReport({ kind: "support", reason, details, listingId }), "Request sent — our team will confirm payment and activate it");
  const featurable = d.listings.filter(canFeatureListing);
  return (
    <div className="space-y-6">
      <Panel title="Featured listings">
        <p className="text-sm text-muted-foreground">Featured listings appear first on the homepage and in search, with a Featured label. Fee: <span className="font-semibold text-foreground">{formatETB(settings?.premium_fee ?? 0)}</span> per listing per month.</p>
        {featurable.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">You have no approved, available listings left to feature. Unavailable listings can't be featured.</p> : (
          <ul className="mt-3 divide-y divide-border">
            {featurable.map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-2">
                <span className="flex-1 text-sm font-medium">{l.title}</span>
                <button className={btnAccent} onClick={() => void request(`Billing: Feature "${l.title.slice(0, 150)}"`, `Owner requests featured placement. Fee ${settings?.premium_fee ?? 0} ETB/month.`, l.id)}>Request featured</button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Business subscriptions">
        {active && <p className="mb-4 rounded-md bg-accent-soft p-3 text-sm">Current plan: <span className="font-semibold">{PLANS.find((p) => p.id === active.plan)?.name}</span> · since {fmtDate(active.starts_at)}{active.ends_at && ` · until ${fmtDate(active.ends_at)}`}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {PLANS.map((p) => (
            <div key={p.id} className="rounded-xl border border-border p-4">
              <p className="font-semibold">{p.name}</p>
              <p className="mt-1 font-display text-2xl font-bold">{formatETB(p.price)}<span className="text-xs font-medium text-muted-foreground"> /month</span></p>
              <ul className="mt-3 space-y-1 text-sm text-muted-foreground">{p.perks.map((x) => <li key={x}>• {x}</li>)}</ul>
              <button disabled={active?.plan === p.id} className={btnAccent + " mt-4 h-9 w-full justify-center"} onClick={() => void request(`Billing: Subscribe to ${p.name}`, `Owner requests the ${p.id} plan at ${p.price} ETB/month.`)}>{active?.plan === p.id ? "Your plan" : "Request this plan"}</button>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Payment is made by bank transfer or telebirr. Our team activates the plan once payment is confirmed.</p>
      </Panel>
      {requests.length > 0 && (
        <Panel title="Your billing requests">
          <ul className="-my-2 divide-y divide-border">{requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-3"><Status s={r.status} /><span className="text-sm">{r.reason.replace("Billing: ", "")}</span><span className="text-xs text-muted-foreground">{ago(r.created_at)}</span>{r.admin_note && <p className="w-full text-xs text-muted-foreground">Team: {r.admin_note}</p>}</li>
          ))}</ul>
        </Panel>
      )}
    </div>
  );
}

function PhotoPicker({ photos, setPhotos }: { photos: string[]; setPhotos: (p: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <fieldset>
      <legend className="text-sm font-medium">Photos <span className="font-normal text-muted-foreground">({photos.length}/{MAX_PHOTOS}) — the first photo is the cover</span></legend>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {photos.map((p, i) => (
          <div key={i} className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-muted">
            <img src={imageUrl(p)} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-card/90 p-0.5 text-[11px]">
              {i > 0 ? <button type="button" onClick={() => setPhotos([p, ...photos.filter((_, j) => j !== i)])}>Cover</button> : <span className="font-semibold text-accent">Cover</span>}
              <button type="button" className="text-destructive" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>Remove</button>
            </div>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <label className="grid aspect-[4/3] cursor-pointer place-items-center rounded-lg border-2 border-dashed border-input text-center text-xs text-muted-foreground hover:border-accent">
            <span><ImagePlus className="mx-auto h-5 w-5" />{busy ? "Processing…" : "Add photos"}</span>
            <input type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={async (e) => {
              const files = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - photos.length);
              e.target.value = "";
              setBusy(true);
              try { setPhotos([...photos, ...(await Promise.all(files.map((f) => compressPhoto(f))))]); }
              catch (err) { toast.error(err instanceof Error ? err.message : "Could not read photo"); }
              setBusy(false);
            }} />
          </label>
        )}
      </div>
    </fieldset>
  );
}

function NewListing({ uid, done, existing }: { uid: string; done: () => void; existing?: Listing }) {
  const act = useAction();
  const qc = useQueryClient();
  const { verified } = useAuth();
  const [kind, setKind] = useState<Kind>((existing?.kind as Kind) ?? "property");
  const [photos, setPhotos] = useState<string[]>(Array.isArray(existing?.images) ? existing.images.filter((i) => typeof i === "string" && i.trim()) : []);
  const [busy, setBusy] = useState(false);
  const v = existing;
  const existingSpecs: any = v?.specifications ?? {};
  const submit = async (e: React.FormEvent<HTMLFormElement>, status: "draft" | "pending") => {
    e.preventDefault();
    if (status === "pending" && !verified) {
      toast.error("Fayda verification is required before submitting listings for review.", {
        description: "Please verify your Ethiopian National ID under Trust & Verification.",
      });
      return;
    }
    const f = new FormData((e.currentTarget as HTMLElement & { form?: HTMLFormElement })["form"] ?? e.currentTarget);
    const n = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
    const s = (k: string) => (f.get(k) ? String(f.get(k)).trim() : null);
    if (kind === "vehicle") {
      const missing = missingVehicleRequiredFields({ make: s("make"), model: s("model"), year: n("year"), seats: n("seats") });
      if (missing.length > 0) {
        toast.error(`Enter the vehicle's ${missing.join(", ")} before continuing.`);
        return;
      }
    }
    if (!isContactPhoneProvided(s("contact_phone"))) {
      toast.error("Enter a contact phone number before continuing.");
      return;
    }
    if (!isValidEthiopianPhone(s("contact_phone"))) {
      toast.error("Enter a valid Ethiopian phone number, e.g. 0912345678.");
      return;
    }
    {
      const pErr = priceLimitError(n("price"), kind === "property" ? "month" : "day");
      if (pErr) { toast.error(pErr); return; }
    }
    if (status === "pending" && photos.length === 0) { toast.error("Add at least one photo before submitting for review"); return; }
    let specifications: Record<string, any> = {};
    if (kind === "property") {
      specifications = {
        bedrooms: n("bedrooms") ?? 0,
        bathrooms: n("bathrooms") ?? 0,
        areaSqm: n("size_sqm") ?? 0,
        furnished: s("furnishing") === "furnished",
        propertyType: s("property_type") ?? s("category") ?? "apartment",
        utilitiesIncluded: f.getAll("utilities").map(String),
      };
    } else if (kind === "vehicle") {
      specifications = {
        make: s("make") ?? "",
        model: s("model") ?? "",
        year: n("year") ?? new Date().getFullYear(),
        transmission: s("transmission") ?? "automatic",
        fuelType: s("fuel") ?? "petrol",
        seatingCapacity: n("seats") ?? 5,
        mileageLimitDailyKm: n("mileage_limit"),
      };
    } else if (kind === "equipment") {
      specifications = {
        brand: s("brand") ?? s("make") ?? "",
        model: s("model") ?? "",
        equipmentType: s("equipment_type") ?? s("category") ?? "construction",
        powerSource: s("power_source") ?? "electric_cord",
        operatorRequired: f.get("with_operator") === "on",
        accessoriesIncluded: (s("accessories") ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      };
    }

    const row = {
      kind, category: s("category")!, title: s("title")!.slice(0, 120), description: (s("description") ?? "").slice(0, 2000),
      neighborhood: s("neighborhood") ?? "", price: n("price") ?? 0, price_unit: kind === "property" ? "month" : "day",
      bedrooms: n("bedrooms") ?? 0, bathrooms: n("bathrooms") ?? 0, size_sqm: n("size_sqm"), furnishing: s("furnishing"),
      min_term: n("min_term") ?? 1, deposit: s("deposit"), make: s("make") ?? s("brand"), model: s("model"), year: n("year"), seats: n("seats"),
      transmission: s("transmission"), fuel: s("fuel"), with_operator: f.get("with_operator") === "on", contact_phone: s("contact_phone"),
      amenities: f.getAll("amenities").map(String), images: photos.length ? photos : IMAGE_CHOICES[kind],
      specifications,
    };
    setBusy(true);
    const ok = await act(
      () => v ? api.updateListing(v.id, { ...row, status }) : api.createListing({ ...row, status }),
      status === "draft" ? "Saved as draft" : v ? "Changes submitted for review" : "Submitted for review",
    );
    setBusy(false);
    if (ok) { void qc.invalidateQueries({ queryKey: ["listings"] }); void qc.invalidateQueries({ queryKey: ["owner", "listings"] }); done(); }
  };
  const lbl = "block text-sm font-medium";
  return (
    <Panel title={v ? `Edit: ${v.title}` : "Listing details"} className="max-w-3xl">
      {!verified && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Fayda National ID verification is required to submit listings for review. You may still save drafts.</span>
          </div>
          <Link to="/verify" search={{}} className="font-semibold underline ml-2 whitespace-nowrap">Verify now</Link>
        </div>
      )}
      <form key={kind} className="space-y-5" onSubmit={(e) => void submit(e, "pending")}>
        <div className="grid grid-cols-3 gap-2">
          {(["property", "vehicle", "equipment"] as Kind[]).map((k) => (
            <button type="button" key={k} onClick={() => setKind(k)} className={`rounded-lg border p-3 text-sm font-semibold capitalize ${kind === k ? "border-accent bg-accent-soft text-accent" : "border-input"}`}>{k}</button>
          ))}
        </div>
        <PhotoPicker photos={photos} setPhotos={setPhotos} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={lbl}>Category<select name="category" required defaultValue={v?.category} className={input + " mt-1"}>{CATEGORIES.filter((c) => c.kind === kind).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          <label className={lbl}>Neighborhood / location<input name="neighborhood" required defaultValue={v?.neighborhood} list="owner-neighborhoods" maxLength={80} placeholder="Pick or type, e.g. Lebu" className={input + " mt-1"} /><datalist id="owner-neighborhoods">{NEIGHBORHOODS.map((n) => <option key={n} value={n} />)}</datalist></label>
          <label className={lbl + " sm:col-span-2"}>Title<input name="title" required defaultValue={v?.title} maxLength={120} className={input + " mt-1"} /></label>
          <label className={lbl + " sm:col-span-2"}>Description<textarea name="description" defaultValue={v?.description} rows={3} maxLength={2000} className={input + " mt-1 h-auto py-2"} /></label>
          <label className={lbl}>{kind === "property" ? "Monthly rent (ETB)" : "Price per day (ETB)"}<input name="price" type="number" min={kind === "property" ? 500 : 100} max={kind === "property" ? 1000000 : 200000} required defaultValue={v?.price} className={input + " mt-1"} /></label>
          <label className={lbl}>Contact phone<input name="contact_phone" required defaultValue={v?.contact_phone ?? ""} maxLength={20} placeholder="e.g. 0912345678" className={input + " mt-1"} /></label>
          {kind === "property" && <>
            <label className={lbl}>Property Type<select name="property_type" defaultValue={existingSpecs.propertyType ?? v?.category ?? "apartment"} className={input + " mt-1"}><option value="apartment">Apartment</option><option value="house">House / Villa</option><option value="commercial">Commercial Space</option><option value="room">Room / Shared</option></select></label>
            <label className={lbl}>Bedrooms<input name="bedrooms" type="number" min={0} defaultValue={v?.bedrooms ?? 1} className={input + " mt-1"} /></label>
            <label className={lbl}>Bathrooms<input name="bathrooms" type="number" min={0} defaultValue={v?.bathrooms ?? 1} className={input + " mt-1"} /></label>
            <label className={lbl}>Size (m²)<input name="size_sqm" type="number" min={1} defaultValue={v?.size_sqm ?? ""} className={input + " mt-1"} /></label>
            <label className={lbl}>Furnishing<select name="furnishing" defaultValue={v?.furnishing ?? "unfurnished"} className={input + " mt-1"}><option value="unfurnished">Unfurnished</option><option value="semi-furnished">Semi-furnished</option><option value="furnished">Furnished</option></select></label>
            <label className={lbl}>Minimum term (months)<input name="min_term" type="number" min={1} defaultValue={v?.min_term ?? 1} className={input + " mt-1"} /></label>
            <label className={lbl}>Deposit<input name="deposit" defaultValue={v?.deposit ?? ""} placeholder="e.g. 2 months" className={input + " mt-1"} /></label>
            <div className="sm:col-span-2 space-y-1.5">
              <span className="block text-xs font-semibold text-muted-foreground">Utilities Included</span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {["Water", "Electricity", "Internet", "Backup Generator"].map((u) => (
                  <label key={u} className="flex items-center gap-2 text-xs">
                    <input type="checkbox" name="utilities" value={u.toLowerCase()} defaultChecked={Array.isArray(existingSpecs.utilitiesIncluded) && existingSpecs.utilitiesIncluded.includes(u.toLowerCase())} />
                    {u}
                  </label>
                ))}
              </div>
            </div>
          </>}
          {kind === "vehicle" && <>
            <label className={lbl}>Make<input name="make" defaultValue={v?.make ?? existingSpecs.make ?? ""} required className={input + " mt-1"} placeholder="e.g. Toyota" /></label>
            <label className={lbl}>Model<input name="model" defaultValue={v?.model ?? existingSpecs.model ?? ""} required className={input + " mt-1"} placeholder="e.g. RAV4" /></label>
            <label className={lbl}>Year<input name="year" type="number" min={1980} max={2030} defaultValue={v?.year ?? existingSpecs.year ?? new Date().getFullYear()} required className={input + " mt-1"} /></label>
            <label className={lbl}>Seats<input name="seats" type="number" min={1} defaultValue={v?.seats ?? existingSpecs.seatingCapacity ?? 5} required className={input + " mt-1"} /></label>
            <label className={lbl}>Transmission<select name="transmission" defaultValue={v?.transmission ?? existingSpecs.transmission ?? "automatic"} className={input + " mt-1"}><option value="automatic">Automatic</option><option value="manual">Manual</option></select></label>
            <label className={lbl}>Fuel<select name="fuel" defaultValue={v?.fuel ?? existingSpecs.fuelType ?? "petrol"} className={input + " mt-1"}><option value="petrol">Petrol</option><option value="diesel">Diesel</option><option value="electric">Electric</option><option value="hybrid">Hybrid</option></select></label>
            <label className={lbl}>Daily Mileage Limit (km)<input name="mileage_limit" type="number" min={10} placeholder="e.g. 150 (leave empty for unlimited)" defaultValue={existingSpecs.mileageLimitDailyKm ?? ""} className={input + " mt-1"} /></label>
            <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2"><input type="checkbox" name="with_operator" defaultChecked={v?.with_operator} /> Driver included</label>
          </>}
          {kind === "equipment" && <>
            <label className={lbl}>Brand / Manufacturer<input name="brand" defaultValue={existingSpecs.brand ?? v?.make ?? ""} required className={input + " mt-1"} placeholder="e.g. Caterpillar, Sony, Honda" /></label>
            <label className={lbl}>Model<input name="model" defaultValue={v?.model ?? existingSpecs.model ?? ""} required className={input + " mt-1"} placeholder="e.g. 320D, FX3, EU2200i" /></label>
            <label className={lbl}>Equipment Type<select name="equipment_type" defaultValue={existingSpecs.equipmentType ?? "construction"} className={input + " mt-1"}><option value="construction">Heavy Construction</option><option value="generator">Power & Generator</option><option value="camera_audio">Camera & Production</option><option value="power_tools">Power Tools & Handheld</option><option value="events">Sound & Event Gear</option></select></label>
            <label className={lbl}>Power Source<select name="power_source" defaultValue={existingSpecs.powerSource ?? "electric_cord"} className={input + " mt-1"}><option value="electric_cord">Electric Cord</option><option value="battery">Battery Powered</option><option value="petrol">Petrol / Diesel Engine</option><option value="solar">Solar</option><option value="manual">Manual / Hydraulic</option></select></label>
            <label className={lbl + " sm:col-span-2"}>Accessories Included<input name="accessories" placeholder="e.g. Tripod, 2 Batteries, Carry Case, Cables" defaultValue={Array.isArray(existingSpecs.accessoriesIncluded) ? existingSpecs.accessoriesIncluded.join(", ") : ""} className={input + " mt-1"} /></label>
            <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2"><input type="checkbox" name="with_operator" defaultChecked={v?.with_operator ?? existingSpecs.operatorRequired} /> Operator / technician included</label>
          </>}
        </div>
        <fieldset>
          <legend className="text-sm font-medium">Features</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {AMENITIES_BY_KIND[kind].map((a) => <label key={a} className="flex items-center gap-2 text-sm"><input type="checkbox" name="amenities" value={a} defaultChecked={Array.isArray(v?.amenities) && v.amenities.includes(a)} />{a}</label>)}
          </div>
        </fieldset>
        {v?.status === "approved" && <p className="text-xs text-muted-foreground">Changing the title, description, price, photos or category sends the listing back for a quick review.</p>}
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <button disabled={busy} className={btnAccent + " h-9"}><BadgeCheck className="h-4 w-4" />{v ? "Save & submit" : "Submit for review"}</button>
          <button type="button" disabled={busy} className={btn + " h-9"} onClick={(e) => {
            const form = (e.currentTarget as HTMLButtonElement).form!;
            if (!form.reportValidity()) return;
            void submit({ preventDefault() { }, currentTarget: form } as unknown as React.FormEvent<HTMLFormElement>, "draft");
          }}>Save as draft</button>
          {v && <button type="button" className={btn + " h-9"} onClick={done}>Cancel</button>}
        </div>
      </form>
    </Panel>
  );
}

function RequestsTab({ d }: { d: D }) {
  const act = useAction();
  const qc = useQueryClient();
  const { name: ownerFullName } = useAuth();
  const [chatBooking, setChatBooking] = useState<any | null>(null);
  const [handoverBooking, setHandoverBooking] = useState<{ booking: any; stage: "check_in" | "check_out" } | null>(null);
  const [evidenceBooking, setEvidenceBooking] = useState<any | null>(null);
  const [disputeBooking, setDisputeBooking] = useState<any | null>(null);
  const [activeAgreement, setActiveAgreement] = useState<{ agreement: any; title: string; initialView: "agreement" | "qr" } | null>(null);
  const [retryingAgreement, setRetryingAgreement] = useState<string | null>(null);

  // Drafts stay hidden from renters; finish any left behind by an interrupted save.
  const finalizing = useRef(new Set<string>());
  useEffect(() => {
    const drafts = d.agreements.filter((a: any) => String(a.status ?? "").toLowerCase() === "draft" && !finalizing.current.has(a.id));
    if (!drafts.length) return;
    drafts.forEach((a: any) => finalizing.current.add(a.id));
    void Promise.allSettled(drafts.map((a: any) => finalizeAgreement(a.id, a.terms))).then(() => {
      void qc.invalidateQueries({ queryKey: ["owner", "agreements"] });
      void qc.invalidateQueries({ queryKey: ["renter", "agreements"] });
    });
  }, [d.agreements, qc]);

  const retryAgreement = async (booking: any) => {
    setRetryingAgreement(booking.id);
    try {
      const result = await ensureAutomatedAgreement({
        booking,
        ...(ownerFullName ? { ownerName: ownerFullName } : {}),
        listingTitle: booking.listing_title || title(booking.listing_id),
      });
      await qc.invalidateQueries({ queryKey: ["owner", "agreements"] });
      void qc.invalidateQueries({ queryKey: ["renter", "agreements"] });
      setActiveAgreement({ agreement: result.agreement, title: booking.listing_title || title(booking.listing_id), initialView: "agreement" });
      toast.success("Agreement saved for both owner and renter.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the agreement. Please retry.");
    } finally {
      setRetryingAgreement(null);
    }
  };

  const title = (id: string) => d.listings.find((l) => l.id === id)?.title ?? "Listing";

  const handleDecision = async (id: string, action: "accept" | "decline") => {
    let declineReason = "";
    if (action === "decline") {
      const res = await promptDialog("Tell the renter why this request is being declined (optional).", "", { title: "Decline request?", confirmLabel: "Decline request", destructive: true, placeholder: "For example: the item is unavailable on those dates" });
      if (res === null) return;
      declineReason = res.trim();
    }

    await act(async () => {
      await api.ownerDecisionBooking(id, action, declineReason);
      void qc.invalidateQueries({ queryKey: ["owner", "bookings"] });
    }, action === "accept" ? "Request accepted! Dates reserved for 24h while renter completes payment." : "Request declined");
  };

  const visibleBookings = d.bookings.filter(
    (b: any) =>
      b.status !== "pending_admin_review" &&
      b.status !== "pending" &&
      b.status !== "rejected_by_admin",
  );

  if (visibleBookings.length === 0) {
    return (
      <Panel title="Rental Requests">
        <Empty text="No rental requests currently assigned to your listings. All requests undergo platform screening first." />
      </Panel>
    );
  }

  return (
    <>
      <Panel title={`${visibleBookings.length} rental requests`}>
        <div className="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground flex items-center justify-between">
          <span>
            <strong className="text-foreground">FaydaRent Privacy Protection:</strong> Renter direct contact details are shielded to protect against disintermediation and preserve platform dispute coverage. Communicate via in-app chat once payment is confirmed.
          </span>
        </div>

        <Table head={["Verified Renter", "Listing", "Dates & Duration", "Your Payout", "Status", "Actions"]}>
          {visibleBookings.map((b: any) => {
            const isPendingOwner = b.status === "pending_owner_approval";
            const canChat = ["confirmed", "active", "disputed", "completed"].includes(b.status);
            const hasHandover = ["active", "completed", "disputed"].includes(b.status);

            return (
              <tr key={b.id}>
                <td className={td}>
                  <div className="flex min-w-0 flex-col items-start gap-1.5 font-medium">
                    <span className="whitespace-nowrap">{b.renter_display_name || b.renter_name || "Verified Renter"}</span>
                    {(b.renter_fayda_verified || b.status !== "declined_by_owner") && (
                      <span className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Fayda Verified
                      </span>
                    )}
                  </div>
                  {b.renter_note && (
                    <p className="text-xs text-muted-foreground mt-0.5 max-w-xs line-clamp-2 italic">
                      “{b.renter_note}”
                    </p>
                  )}
                  <p className="text-[11px] text-muted-foreground mt-0.5">{ago(b.created_at)}</p>
                </td>
                <td className={td}>
                  <p className="font-medium">{b.listing_title || title(b.listing_id)}</p>
                  <p className="text-xs capitalize text-muted-foreground">{b.duration_units ?? b.units ?? 1} {b.duration_unit ?? "days"}</p>
                </td>
                <td className={td + " whitespace-nowrap"}>
                  <p className="font-medium">{fmtDate(b.start_date)} → {fmtDate(b.end_date)}</p>
                </td>
                <td className={td}>
                  <span className="font-bold text-foreground">{formatETB(b.base_amount ?? b.total)}</span>
                  {Number(b.deposit_amount) > 0 && (
                    <p className="text-[11px] text-muted-foreground">+{formatETB(b.deposit_amount)} deposit held</p>
                  )}
                  {b.payout_status === "eligible" ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 mt-1">
                      Handover Approved — Payout &lt;24h
                    </span>
                  ) : b.payout_status === "transferred" ? (
                    <span className="inline-flex items-center gap-1 rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 dark:text-blue-300 mt-1">
                      Payout Disbursed
                    </span>
                  ) : b.payout_status === "not_eligible" && b.status === "active" ? (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300 mt-1">
                      Handover Pending Admin Approval
                    </span>
                  ) : b.payout_status ? (
                    <p className="text-[10px] font-medium text-muted-foreground mt-0.5">
                      Payout: {b.payout_status.replace(/_/g, " ")}
                    </p>
                  ) : null}
                </td>
                <td className={td}>
                  <div className="min-w-[8rem] space-y-1">
                    <Status s={b.status} />
                    {b.status === "accepted_awaiting_payment" && (
                      <p className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">Awaiting payment (24h)</p>
                    )}
                    {b.status === "payment_submitted" && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">Payment in verification</p>
                    )}
                    {b.status === "confirmed" && (
                      <p className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">Ready for Check-in</p>
                    )}
                    {b.status === "active" && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">Active rental in progress</p>
                    )}
                  </div>
                </td>
                <td className={td}>
                  <div className="flex w-full sm:min-w-[15rem] sm:max-w-[22rem] flex-wrap items-center gap-1.5">
                    {isPendingOwner && (
                      <>
                        <button
                          className={btnAccent}
                          onClick={() => void handleDecision(b.id, "accept")}
                        >
                          Accept
                        </button>
                        <button
                          className={btnDanger}
                          onClick={() => void handleDecision(b.id, "decline")}
                        >
                          Decline
                        </button>
                      </>
                    )}

                    {canChat && (
                      <button
                        className={btnAccent}
                        onClick={() => setChatBooking(b)}
                        title="Open in-app secure chat"
                      >
                        Chat
                      </button>
                    )}

                    {b.status === "confirmed" && (
                      <button
                        className={btnAccent + " h-auto min-h-8 whitespace-nowrap"}
                        onClick={() => setHandoverBooking({ booking: b, stage: "check_in" })}
                        title="Enter renter 6-digit passcode and record initial condition"
                      >
                        Physical Check-in
                      </button>
                    )}

                    {b.status === "active" && (
                      <>
                        <button
                          className={btnAccent}
                          onClick={() => setHandoverBooking({ booking: b, stage: "check_out" })}
                          title="Record return condition and complete return"
                        >
                          Return Check-out
                        </button>
                        <button
                          className={btnDanger}
                          onClick={() => setDisputeBooking(b)}
                          title="Flag dispute or damage"
                        >
                          Dispute
                        </button>
                      </>
                    )}

                    {hasHandover && (
                      <button
                        className={btn}
                        onClick={() => setEvidenceBooking(b)}
                        title="View certified handover photos and records"
                      >
                        Evidence
                      </button>
                    )}
                    {(() => {
                      const ag = d.agreements.find((a) => (a.booking_id ?? a.bookingId) === b.id);
                      if (!ag) return hasHandover ? (
                        <div className="mt-1 flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
                            Agreement not generated
                          </span>
                          <button className={btn + " disabled:opacity-60"} disabled={retryingAgreement !== null} onClick={() => void retryAgreement(b)}>
                            {retryingAgreement === b.id ? "Saving agreement…" : "Retry Agreement"}
                          </button>
                        </div>
                      ) : null;
                      const itemTitle = b.listing_title || title(b.listing_id);
                      return (
                        <div className="mt-1 flex w-full flex-wrap items-center gap-1.5 border-t border-border pt-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Rental Confirmed · Agreement Generated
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

      {chatBooking && (
        <BookingChatModal
          bookingId={chatBooking.id}
          listingTitle={chatBooking.listing_title || title(chatBooking.listing_id)}
          onClose={() => setChatBooking(null)}
          viewer="owner"
        />
      )}

      {handoverBooking && (
        <HandoverModal
          booking={handoverBooking.booking}
          bookingId={handoverBooking.booking.id}
          stage={handoverBooking.stage}
          itemTitle={handoverBooking.booking.listing_title || title(handoverBooking.booking.listing_id)}
          {...(ownerFullName ? { ownerName: ownerFullName } : {})}
          isOwner={true}
          onSuccess={() => {
            void qc.invalidateQueries({ queryKey: ["owner", "bookings"] });
            void qc.invalidateQueries({ queryKey: ["owner", "agreements"] });
            setHandoverBooking(null);
          }}
          onClose={() => setHandoverBooking(null)}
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

      {evidenceBooking && (
        <HandoverEvidenceModal
          bookingId={evidenceBooking.id}
          onClose={() => setEvidenceBooking(null)}
        />
      )}

      {disputeBooking && (
        <DisputeModal
          bookingId={disputeBooking.id}
          onSuccess={() => {
            void qc.invalidateQueries({ queryKey: ["owner", "bookings"] });
            setDisputeBooking(null);
          }}
          onClose={() => setDisputeBooking(null)}
        />
      )}
    </>
  );
}

function AgreementsTab({ d }: { d: D }) {
  const title = (id: string) => d.listings.find((l) => l.id === id)?.title ?? "Listing";
  const [selected, setSelected] = useState<{ agreement: any; title: string; initialView: "agreement" | "qr" } | null>(null);
  return (
    <>
      <Panel title="Automated Rental Agreements">
        {d.agreements.length === 0 ? <Empty text="Agreements are generated automatically once payment is confirmed and you verify the renter's check-in passcode." /> : (
          <div className="space-y-4">
            {d.agreements.map((a) => (
              <div key={a.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="flex-1 font-medium">{title(a.listing_id)}</p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Rental Confirmed · Agreement Generated
                  </span>
                  <Status s={a.status} />
                </div>
                <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 font-sans text-xs">{a.terms}</pre>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className={btn} onClick={() => setSelected({ agreement: a, title: title(a.listing_id), initialView: "agreement" })}>
                    View Agreement
                  </button>
                  <button className={btn} onClick={() => void generateAgreementPdf({ id: a.id, terms: a.terms, status: a.status, title: title(a.listing_id) })}>
                    Download PDF
                  </button>
                  <button className={btnAccent} onClick={() => setSelected({ agreement: a, title: title(a.listing_id), initialView: "qr" })}>
                    View QR Code
                  </button>
                </div>
                {(a.status === "shared" || a.status === "accepted") && <AgreementQR id={a.id} title={title(a.listing_id)} status={a.status} date={a.accepted_at ?? a.shared_at ?? a.created_at} />}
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
  const act = useAction();
  const qc = useQueryClient();
  const [bankName, setBankName] = useState("Commercial Bank of Ethiopia (CBE)");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [savingPayout, setSavingPayout] = useState(false);

  const { data: payoutMethods = [] } = useQuery({
    queryKey: ["owner", "payout_methods"],
    queryFn: () => api.getOwnerPayoutMethods().catch(() => []),
  });

  const { data: ownerPayouts = [] } = useQuery({
    queryKey: ["owner", "payouts"],
    queryFn: () => api.getOwnerPayouts().catch(() => []),
  });

  const defaultPayout = payoutMethods.find((p: any) => p.is_default) || payoutMethods[0];

  const handleSavePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountNumber.trim() || !accountName.trim()) {
      toast.error("Please enter both account number and account holder name.");
      return;
    }
    setSavingPayout(true);
    try {
      await api.saveOwnerPayoutMethod({
        bankName,
        accountNumber: accountNumber.trim(),
        accountHolderName: accountName.trim(),
        isDefault: true,
      });
      toast.success("Payout bank account saved and securely encrypted.");
      setAccountNumber("");
      void qc.invalidateQueries({ queryKey: ["owner", "payout_methods"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save payout method");
    } finally {
      setSavingPayout(false);
    }
  };

  const payable = d.bookings.filter((b) =>
    ["accepted", "approved", "confirmed", "active", "completed"].includes(b.status),
  );
  const gross = d.payments.reduce((s, p) => s + Number(p.amount), 0);
  const fee = d.payments.reduce((s, p) => s + Number(p.commission_amount), 0);
  const title = (bid: string) => { const b = d.bookings.find((x) => x.id === bid); return d.listings.find((l) => l.id === b?.listing_id)?.title ?? "Rental"; };

  return (
    <div className="space-y-6">
      <StatGrid>
        <StatCard icon={Banknote} label="Gross received" value={formatETB(gross)} />
        <StatCard icon={Banknote} label="Platform commission" value={formatETB(fee)} tone="warning" />
        <StatCard icon={Banknote} label="Net earnings" value={formatETB(gross - fee)} tone="primary" />
        <StatCard
          icon={CalendarCheck}
          label="Active rentals"
          value={d.bookings.filter((b) => ["accepted", "approved", "confirmed", "active"].includes(b.status)).length}
        />
      </StatGrid>

      {/* Payout Bank Account Section */}
      <Panel title="Payout Settlement Bank Account">
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Landmark className="h-5 w-5 text-accent" />
              <h4 className="font-semibold text-base">Direct Bank Settlement</h4>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              FaydaRent holds rental proceeds safely in platform custody. When physical handover is complete and approved by administration, your net rental payout is released to your registered account within 24 hours.
            </p>

            {defaultPayout ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{defaultPayout.bank_name}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    Active Payout Account
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Account:</span>
                  <span className="font-mono font-medium">{defaultPayout.account_number_masked}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Beneficiary:</span>
                  <span className="font-medium">{defaultPayout.account_name}</span>
                </div>
                <div className="flex items-center gap-1 pt-1 text-[11px] text-muted-foreground">
                  Encrypted with AES-256-GCM. Unmasked account numbers are never exposed.
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs text-amber-800 dark:text-amber-300">
                <p className="font-medium">No payout bank account configured.</p>
                <p className="mt-1">Add your bank account below to enable automated settlement disbursements.</p>
              </div>
            )}
          </div>

          <form onSubmit={handleSavePayout} className="space-y-3 rounded-xl border border-border bg-card p-4">
            <h5 className="font-semibold text-sm">
              {defaultPayout ? "Update Payout Bank Account" : "Add Payout Bank Account"}
            </h5>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Bank / Provider</label>
              <select
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className={input}
              >
                <option value="Commercial Bank of Ethiopia (CBE)">Commercial Bank of Ethiopia (CBE)</option>
                <option value="Telebirr">Telebirr SuperApp</option>
                <option value="Awash Bank">Awash Bank</option>
                <option value="Dashen Bank">Dashen Bank</option>
                <option value="Bank of Abyssinia (BOA)">Bank of Abyssinia (BOA)</option>
                <option value="Cooperative Bank of Oromia (Coop)">Cooperative Bank of Oromia (Coop)</option>
                <option value="Zemen Bank">Zemen Bank</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Account Number / Phone</label>
              <input
                type="text"
                required
                placeholder="e.g. 1000123456789 or 0911223344"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                className={input}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Account Holder Full Name</label>
              <input
                type="text"
                required
                placeholder="Must match your Fayda verified name"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                className={input}
              />
            </div>
            <button
              type="submit"
              disabled={savingPayout}
              className={btnAccent + " w-full justify-center"}
            >
              {savingPayout ? "Encrypting & Saving…" : "Save Secure Payout Method"}
            </button>
          </form>
        </div>
      </Panel>

      {/* Payout Settlements Schedule */}
      <Panel title="Rental Payouts & Settlement Schedule">
        {ownerPayouts.length === 0 ? (
          <Empty text="No rental payout settlements generated yet. Settlements are created when renters complete verified payments." />
        ) : (
          <Table head={["Rental Asset", "Amount", "Settlement Status", "Bank Account", "Release Window"]}>
            {ownerPayouts.map((p: any) => {
              const isEligible = p.status === "eligible";
              const isDisbursed = p.status === "transferred";
              const isPending = p.status === "not_eligible";
              return (
                <tr key={p.id}>
                  <td className={td}>
                    <p className="font-semibold text-foreground">{p.listing_title}</p>
                    <p className="text-[11px] text-muted-foreground font-mono">Booking: {p.booking_id?.substring(0, 8)}</p>
                  </td>
                  <td className={td}>
                    <span className="font-bold text-foreground text-sm">{formatETB(p.amount)}</span>
                  </td>
                  <td className={td}>
                    <div>
                      {isEligible && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                          Handover Approved — Payout &lt;24h
                        </span>
                      )}
                      {isDisbursed && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/20 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:text-blue-300">
                          Disbursed to Bank
                        </span>
                      )}
                      {isPending && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                          Pending Check-in &amp; Admin Approval
                        </span>
                      )}
                    </div>
                  </td>
                  <td className={td}>
                    <p className="font-medium text-xs">{p.account_bank_name || defaultPayout?.bank_name || "Bank Account"}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{p.account_number_masked || defaultPayout?.account_number_masked || "On File"}</p>
                  </td>
                  <td className={td}>
                    {isEligible && p.eligible_at ? (
                      <div>
                        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Release: {fmtDate(p.eligible_at)}</p>
                        <p className="text-[10px] text-muted-foreground">Within 24 hours of admin handover approval</p>
                      </div>
                    ) : isDisbursed && p.transferred_at ? (
                      <div>
                        <p className="text-xs font-medium text-muted-foreground">Disbursed {fmtDate(p.transferred_at)}</p>
                        {p.provider_tx_reference && (
                          <p className="font-mono text-[10px] text-muted-foreground truncate max-w-[150px]">{p.provider_tx_reference}</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">Held safely in platform custody</p>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <Panel title="Record a payment">
          {payable.length === 0 ? <Empty text="Accept a rental request to record payments." /> : (
            <form className="space-y-3" onSubmit={(e) => {
              e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget;
              const booking = payable.find((b) => b.id === String(f.get("booking")));
              if (!booking?.owner_id || !booking.renter_id) { toast.error("Choose a rental to record this payment against."); return; }
              void act(() => supabase.from("payments").insert({
                booking_id: booking.id, amount: Number(f.get("amount")), method: String(f.get("method")), reference: String(f.get("reference") ?? "").slice(0, 100),
                owner_id: booking.owner_id, renter_id: booking.renter_id,
              } as never), "Payment recorded").then((ok) => ok && form.reset());
            }}>
              <select name="booking" required className={input}>{payable.map((b) => <option key={b.id} value={b.id}>{title(b.id)} — {b.renter_name}</option>)}</select>
              <input name="amount" type="number" min={1} required placeholder="Amount (ETB)" className={input} />
              <select name="method" className={input}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="telebirr">telebirr</option><option value="other">Other</option></select>
              <input name="reference" placeholder="Reference (optional)" className={input} />
              <button className={btnAccent + " h-9 w-full justify-center"}>Record payment</button>
            </form>
          )}
        </Panel>
        <Panel title="Payment history">
          {d.payments.length === 0 ? <Empty text="No payments recorded yet." /> : (
            <Table head={["Date", "Rental", "Amount", "Method", "Net"]}>
              {d.payments.map((p) => (
                <tr key={p.id}><td className={td}>{fmtDate(p.created_at)}</td><td className={td}>{title(p.booking_id)}</td><td className={td + " font-medium"}>{formatETB(p.amount)}</td><td className={td + " capitalize"}>{p.method.replace("_", " ")}</td><td className={td}>{formatETB(Number(p.amount) - Number(p.commission_amount))}</td></tr>
              ))}
            </Table>
          )}
        </Panel>
      </div>
    </div>
  );
}

function ReviewsTab({ d }: { d: D }) {
  const title = (id: string) => d.listings.find((l) => l.id === id)?.title ?? "Listing";
  return (
    <Panel title={`${d.reviews.length} reviews`}>
      {d.reviews.length === 0 ? <Empty text="No reviews yet. Renters can review after a completed rental." /> : (
        <ul className="-my-2 divide-y divide-border">
          {d.reviews.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex items-center gap-2"><span className="text-accent">{"★".repeat(r.rating)}<span className="text-border">{"★".repeat(5 - r.rating)}</span></span><span className="text-sm font-medium">{r.reviewer_name}</span><span className="text-xs text-muted-foreground">· {title(r.listing_id)} · {ago(r.created_at)}</span></div>
              {r.comment && <p className="mt-1 text-sm text-muted-foreground">{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
