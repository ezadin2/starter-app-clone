import { useEffect, useState, type ReactNode } from "react";
import { BadgeCheck, CheckCircle2, MapPin, X, XCircle } from "lucide-react";
import { categoryLabel, formatETB, listingImages, type Listing } from "@/lib/listings";
import { btn, btnAccent, btnDanger } from "./parts";

const LABELS: [keyof Listing, string][] = [
  ["kind", "Type"], ["bedrooms", "Bedrooms"], ["bathrooms", "Bathrooms"], ["size_sqm", "Size (m²)"],
  ["furnishing", "Furnishing"], ["make", "Make"], ["model", "Model"], ["year", "Year"], ["seats", "Seats"],
  ["transmission", "Transmission"], ["fuel", "Fuel"], ["condition", "Condition"], ["deposit", "Deposit"],
  ["min_term", "Minimum term"], ["contact_phone", "Contact phone"],
];

export function ListingReviewModal({
  listing: l, onClose, onApprove, onReject, label = "Listing review", approveLabel = "Approve", extra,
}: {
  label?: string;
  approveLabel?: string;
  extra?: ReactNode;
  listing: Listing;
  onClose: () => void;
  onApprove?: (() => void) | undefined;
  onReject?: (() => void) | undefined;
}) {
  const imgs = listingImages(l);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [onClose]);

  const facts = LABELS
    .map(([k, label]) => [label, (l as any)[k]] as const)
    .filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== 0);
  const specs = Object.entries(l.specifications ?? {}).filter(([, v]) => v !== null && v !== "");

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-label={`Review ${l.title}`}>
      <div className="flex h-dvh w-full min-w-0 flex-col overflow-hidden bg-card shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:max-w-3xl sm:rounded-2xl sm:border sm:border-border">
        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label} · {l.status}</p>
            <h3 className="truncate text-base font-semibold sm:text-lg">{l.title}</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-5 w-5" /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {extra}
          <div>
            <div className="aspect-[16/9] overflow-hidden rounded-xl bg-muted">
              <img src={imgs[active]} alt={l.title} className="h-full w-full object-cover" />
            </div>
            {imgs.length > 1 && (
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {imgs.map((src, i) => (
                  <button key={i} type="button" onClick={() => setActive(i)} aria-label={`Photo ${i + 1}`}
                    className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 ${i === active ? "border-accent" : "border-transparent opacity-70"}`}>
                    <img src={src} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div className="min-w-0 space-y-1">
              <p className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" /><span className="truncate">{l.neighborhood}{l.city ? `, ${l.city}` : ""}</span></p>
              <p className="text-sm">{categoryLabel(l.category)} · Owner: <span className="font-medium">{l.owner_name}</span>{l.owner_verified && <BadgeCheck className="ml-1 inline h-4 w-4 text-accent" />}</p>
              <p className="text-sm text-muted-foreground">{l.available ? "Marked available" : "Marked unavailable"}{l.with_operator ? " · With operator/driver" : ""}</p>
            </div>
            <p className="text-xl font-bold text-accent">{formatETB(l.price)}<span className="text-sm font-normal text-muted-foreground">/{l.price_unit}</span></p>
          </div>

          <section>
            <h4 className="mb-1 text-sm font-semibold">Description</h4>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{l.description || "No description provided."}</p>
          </section>

          {(facts.length > 0 || specs.length > 0) && (
            <section>
              <h4 className="mb-2 text-sm font-semibold">Details</h4>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm min-[420px]:grid-cols-2">
                {[...facts, ...specs.map(([k, v]) => [k.replace(/_/g, " "), v] as const)].map(([k, v]) => (
                  <div key={String(k)} className="flex min-w-0 justify-between gap-3 border-b border-border/60 py-1">
                    <dt className="capitalize text-muted-foreground">{String(k)}</dt>
                    <dd className="min-w-0 truncate text-right font-medium">{typeof v === "boolean" ? (v ? "Yes" : "No") : typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {l.amenities?.length > 0 && (
            <section>
              <h4 className="mb-2 text-sm font-semibold">Amenities</h4>
              <div className="flex flex-wrap gap-1.5">{l.amenities.map((a) => <span key={a} className="rounded-full bg-muted px-2.5 py-1 text-xs">{a}</span>)}</div>
            </section>
          )}

          {l.rejection_reason && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">Previous rejection: {l.rejection_reason}</p>}
        </div>

        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" className={btn} onClick={onClose}>Close</button>
          {onReject && <button type="button" className={btnDanger} onClick={onReject}><XCircle className="h-4 w-4" />Reject</button>}
          {onApprove && <button type="button" className={btnAccent} onClick={onApprove}><CheckCircle2 className="h-4 w-4" />{approveLabel}</button>}
        </div>
      </div>
    </div>
  );
}
