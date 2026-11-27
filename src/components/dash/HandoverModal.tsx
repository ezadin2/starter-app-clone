import React, { useState } from "react";
import { Camera, CheckCircle2, ShieldAlert, X, Upload, AlertTriangle } from "lucide-react";
import { api } from "@/lib/api-client";
import { ensureAutomatedAgreement } from "@/lib/agreements";
import { toast } from "sonner";
import { btn, btnAccent, btnDanger } from "./parts";
import { compressPhoto } from "@/lib/photos";

export interface HandoverModalProps {
  booking?: any;
  bookingId?: string;
  stage: "check_in" | "check_out";
  itemTitle?: string;
  ownerName?: string;
  isOwner?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function HandoverModal({
  booking,
  bookingId,
  stage,
  itemTitle,
  ownerName,
  isOwner,
  onClose,
  onSuccess,
}: HandoverModalProps) {
  const isCheckIn = stage === "check_in";
  const bId = booking?.id || bookingId;
  const title =
    booking?.listing?.title ||
    booking?.listing_title ||
    itemTitle ||
    "Rental item";

  const [passcode, setPasscode] = useState("");
  const [odometer, setOdometer] = useState<string>("");
  const [fuelLevel, setFuelLevel] = useState<string>("");
  const [conditionNotes, setConditionNotes] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [damageReported, setDamageReported] = useState(false);
  const [damageDescription, setDamageDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Check if vehicle
  const isVehicle =
    booking?.listing?.category_specs?.vehicle_type ||
    booking?.listing?.kind === "vehicle" ||
    booking?.category === "vehicles" ||
    booking?.kind === "vehicle" ||
    title.toLowerCase().includes("car") ||
    title.toLowerCase().includes("van") ||
    title.toLowerCase().includes("suv") ||
    title.toLowerCase().includes("toyota") ||
    title.toLowerCase().includes("vitz");

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    try {
      const newUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file) continue;
        if (photos.length + newUrls.length >= 6) break;
        const compressed = await compressPhoto(file, 1000, 0.72);
        newUrls.push(compressed);
      }
      setPhotos((prev) => [...prev, ...newUrls].slice(0, 6));
    } catch (err: any) {
      toast.error(err?.message || "Failed to process photo");
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isCheckIn && !passcode.trim()) {
      toast.error("Please enter the renter's 6-digit Check-in Passcode.");
      return;
    }

    if (!conditionNotes.trim()) {
      toast.error("Please provide condition inspection notes.");
      return;
    }

    if (photos.length === 0) {
      toast.error("Please upload at least 1 inspection photo for digital evidence.");
      return;
    }

    if (!isCheckIn && damageReported && !damageDescription.trim()) {
      toast.error("Please describe the damage or discrepancies found.");
      return;
    }

    setSubmitting(true);
    try {
      if (isCheckIn) {
        await api.checkInHandover(bId, {
          passcode: passcode.trim(),
          ...(odometer ? { odometerReading: Number(odometer) } : {}),
          ...(fuelLevel ? { fuelLevelPercent: Number(fuelLevel) } : {}),
          conditionNotes: conditionNotes.trim(),
          photoUrls: photos,
        });
        let agreementGenerated = false;
        if (booking) {
          try {
            await ensureAutomatedAgreement({
              booking,
              ...(ownerName ? { ownerName } : {}),
              listingTitle: title,
            });
            agreementGenerated = true;
          } catch (agErr) {
            console.error("Automatic agreement generation error:", agErr);
          }
        }
        toast.success("Rental confirmed & passcode verified!", {
          description: agreementGenerated
            ? "The rental agreement and verification QR code have been automatically generated for both parties."
            : "Check-in succeeded, but the agreement could not be saved. Use Retry Agreement on this rental request.",
        });
      } else {
        await api.checkOutHandover(bId, {
          ...(odometer ? { odometerReading: Number(odometer) } : {}),
          ...(fuelLevel ? { fuelLevelPercent: Number(fuelLevel) } : {}),
          conditionNotes: conditionNotes.trim(),
          photoUrls: photos,
          damageReported,
          ...(damageReported ? { damageDescription: damageDescription.trim() } : {}),
        });
        if (damageReported) {
          toast.warning("Return inspection recorded with damage dispute", {
            description: "Booking has transitioned to Disputed status for platform review.",
          });
        } else {
          toast.success("Return confirmed! Rental completed.", {
            description: "24-hour review window opened before financial settlement.",
          });
        }
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Handover submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl my-8">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Camera className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-base">
                {isCheckIn ? "Physical Handover Check-in" : "Rental Return Check-out"}
              </h3>
              <p className="text-xs text-muted-foreground">Digital Inspection Evidence & Passcode Verification</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-xs">
          {/* Check-in Passcode Input (Owner entering renter's code) */}
          {isCheckIn && (
            <div className="rounded-xl border border-accent/30 bg-accent/5 p-4 space-y-2">
              <label className="block text-xs font-bold text-foreground">
                Renter 6-Digit Check-in Passcode <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                maxLength={6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value.replace(/\D/g, ""))}
                placeholder="e.g. 492815"
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 font-mono text-center text-xl font-bold tracking-widest text-accent focus:border-accent focus:outline-hidden"
                required
              />
              <p className="text-[11px] text-muted-foreground">
                Ask the renter to show their Check-in Passcode from their FaydaRent dashboard.
              </p>
            </div>
          )}

          {/* Vehicle Metrics */}
          {isVehicle && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Odometer Reading (km)</label>
                <input
                  type="number"
                  min="0"
                  value={odometer}
                  onChange={(e) => setOdometer(e.target.value)}
                  placeholder="e.g. 45000"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Fuel Level (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={fuelLevel}
                  onChange={(e) => setFuelLevel(e.target.value)}
                  placeholder="e.g. 90"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {/* Condition Notes */}
          <div>
            <label className="block text-xs font-semibold mb-1">
              Inspection & Condition Notes <span className="text-destructive">*</span>
            </label>
            <textarea
              rows={3}
              value={conditionNotes}
              onChange={(e) => setConditionNotes(e.target.value)}
              placeholder={
                isCheckIn
                  ? "Describe physical condition, existing cosmetic blemishes, cleanliness, accessories included…"
                  : "Describe return condition, cleanliness, fuel level, operational check…"
              }
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs focus:border-accent focus:outline-hidden"
              required
            />
          </div>

          {/* Photo Evidence Upload */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="font-semibold text-foreground">
                Inspection Photos ({photos.length}/6) <span className="text-destructive">*</span>
              </label>
              <span className="text-[11px] text-muted-foreground">Front, Rear, Sides, Interior</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {photos.map((url, i) => (
                <div key={i} className="relative aspect-4/3 rounded-lg overflow-hidden border border-border bg-muted">
                  <img src={url} alt={`Evidence ${i + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    className="absolute top-1 right-1 rounded-full bg-black/70 p-1 text-white hover:bg-black"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}

              {photos.length < 6 && (
                <label className="flex aspect-4/3 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-border bg-muted/20 text-muted-foreground transition hover:border-accent hover:bg-accent/5">
                  <Upload className="h-4 w-4 mb-1" />
                  <span className="text-[10px] font-medium">{uploading ? "Compressing…" : "Upload Photo"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploading}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Check-out Damage Toggle */}
          {!isCheckIn && (
            <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5 text-xs text-foreground">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Were any damages or discrepancies found?
                </span>
                <input
                  type="checkbox"
                  checked={damageReported}
                  onChange={(e) => setDamageReported(e.target.checked)}
                  className="h-4 w-4 rounded accent-destructive"
                />
              </div>

              {damageReported && (
                <div className="pt-2 border-t border-border space-y-1 animate-in fade-in-50">
                  <label className="block text-[11px] font-bold text-destructive">
                    Damage / Discrepancy Description <span className="text-destructive">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={damageDescription}
                    onChange={(e) => setDamageDescription(e.target.value)}
                    placeholder="Specify damages, dents, scratches, missing tools, or excess mileage..."
                    className="w-full rounded-lg border border-destructive/40 bg-background p-2 text-xs"
                    required={damageReported}
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Reporting damage pauses automatic payout disbursement and security deposit refund pending review.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="mt-6 flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={onClose} disabled={submitting} className={btn}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className={damageReported ? btnDanger : btnAccent + " font-bold px-4"}
            >
              {submitting
                ? "Submitting Evidence…"
                : isCheckIn
                  ? "Verify Passcode & Activate Rental"
                  : damageReported
                    ? "Submit Return with Damage Dispute"
                    : "Confirm Return & Complete Rental"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
