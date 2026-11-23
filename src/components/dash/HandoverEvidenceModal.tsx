import React, { useState, useEffect } from "react";
import { Camera, X, CheckCircle2, AlertTriangle, Clock, Gauge, Fuel } from "lucide-react";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { btn } from "./parts";

export interface HandoverEvidenceModalProps {
  bookingId: string;
  onClose: () => void;
}

export function HandoverEvidenceModal({ bookingId, onClose }: HandoverEvidenceModalProps) {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        const data = await api.getHandoverRecords(bookingId);
        if (mounted) setRecords(data);
      } catch (err: any) {
        toast.error(err?.message || "Failed to load handover evidence");
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [bookingId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl border border-border bg-card p-6 shadow-2xl my-8">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Camera className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-base">Digital Handover Evidence</h3>
              <p className="text-xs text-muted-foreground">Certified Inspection Records & Timestamps</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-6 text-xs">
          {loading ? (
            <div className="py-12 text-center text-xs text-muted-foreground">Loading evidence records…</div>
          ) : records.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              No handover evidence recorded yet.
            </div>
          ) : (
            records.map((rec) => {
              const isCheckIn = rec.stage === "check_in";
              return (
                <div
                  key={rec.id}
                  className="rounded-xl border border-border bg-muted/20 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <span className="font-bold text-sm flex items-center gap-1.5">
                      {isCheckIn ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      ) : rec.damage_reported ? (
                        <AlertTriangle className="h-4 w-4 text-destructive" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-blue-500" />
                      )}
                      {isCheckIn ? "Check-in Handover" : "Return Check-out"}
                    </span>
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(rec.created_at).toLocaleString()}
                    </span>
                  </div>

                  {(rec.odometer_reading != null || rec.fuel_level_percent != null) && (
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {rec.odometer_reading != null && (
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <Gauge className="h-3.5 w-3.5 text-foreground" />
                          Odometer: <strong className="text-foreground">{rec.odometer_reading} km</strong>
                        </div>
                      )}
                      {rec.fuel_level_percent != null && (
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <Fuel className="h-3.5 w-3.5 text-foreground" />
                          Fuel: <strong className="text-foreground">{rec.fuel_level_percent}%</strong>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <span className="text-[11px] font-semibold text-muted-foreground">Inspection Notes:</span>
                    <p className="mt-1 text-foreground leading-relaxed">{rec.condition_notes}</p>
                  </div>

                  {rec.damage_reported && (
                    <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5">
                      <span className="font-bold text-destructive flex items-center gap-1">
                        <AlertTriangle className="h-3.5 w-3.5" /> Damage / Discrepancy Reported:
                      </span>
                      <p className="mt-1 text-xs text-destructive">{rec.damage_description}</p>
                    </div>
                  )}

                  {rec.photo_urls && rec.photo_urls.length > 0 && (
                    <div>
                      <span className="text-[11px] font-semibold text-muted-foreground block mb-2">
                        Inspection Photos ({rec.photo_urls.length}):
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {rec.photo_urls.map((photo: string, idx: number) => (
                          <a
                            key={idx}
                            href={photo}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group relative aspect-4/3 rounded-lg overflow-hidden border border-border bg-black/10"
                          >
                            <img
                              src={photo}
                              alt={`Evidence photo ${idx + 1}`}
                              className="h-full w-full object-cover transition group-hover:scale-105"
                            />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button onClick={onClose} className={btn}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
