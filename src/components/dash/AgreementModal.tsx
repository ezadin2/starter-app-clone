import { useState } from "react";
import { CheckCircle2, FileDown, QrCode, X } from "lucide-react";
import { AgreementQR } from "./AgreementQR";
import { btn, btnAccent } from "./parts";
import { agreementRef, generateAgreementPdf } from "@/lib/agreements";

export interface AgreementModalProps {
  agreement: {
    id: string;
    terms: string;
    status: string;
    created_at?: string;
    accepted_at?: string | null;
    shared_at?: string | null;
  };
  title: string;
  initialView?: "agreement" | "qr";
  onClose: () => void;
}

export function AgreementModal({ agreement, title, initialView = "agreement", onClose }: AgreementModalProps) {
  const [view, setView] = useState<"agreement" | "qr">(initialView);
  const [downloading, setDownloading] = useState(false);
  const ref = agreementRef(agreement.id);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await generateAgreementPdf({
        id: agreement.id,
        terms: agreement.terms,
        status: agreement.status,
        title,
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-primary px-5 py-4 text-primary-foreground">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider opacity-80">Official Rental Agreement</p>
            <h2 className="mt-0.5 text-base font-bold">{title} · {ref}</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-5 py-3">
          <div className="flex gap-2">
            <button className={view === "agreement" ? btnAccent : btn} onClick={() => setView("agreement")}>
              View Agreement
            </button>
            <button className={view === "qr" ? btnAccent : btn} onClick={() => setView("qr")}>
              View QR Code
            </button>
          </div>
          <button className={btnAccent} disabled={downloading} onClick={() => void handleDownload()}>
            {downloading ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          {view === "agreement" ? (
            <pre className="whitespace-pre-wrap rounded-xl border border-border bg-muted/40 p-4 font-sans text-xs leading-relaxed text-foreground">
              {agreement.terms}
            </pre>
          ) : (
            <AgreementQR
              id={agreement.id}
              title={title}
              status={agreement.status}
              date={agreement.accepted_at ?? agreement.shared_at ?? agreement.created_at ?? new Date().toISOString()}
            />
          )}
        </div>
      </div>
    </div>
  );
}