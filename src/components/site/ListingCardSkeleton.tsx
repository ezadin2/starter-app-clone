import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Placeholder that mirrors ListingCard's real structure so the grid holds its
 * shape while rentals load, instead of showing a status message.
 */
export function ListingCardSkeleton({ layout = "grid" }: { layout?: "grid" | "list" }) {
  return (
    <article
      aria-hidden="true"
      className={cn(
        "min-w-0 overflow-hidden rounded-xl border border-border bg-card",
        layout === "list" && "sm:grid sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)]",
      )}
    >
      <div className="aspect-[4/3] overflow-hidden bg-muted">
        <Skeleton className="h-full w-full rounded-none" />
      </div>
      <div className="flex min-w-0 flex-col gap-3 p-4">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <div className="flex items-center gap-4">
          <Skeleton className="h-4 w-10" />
          <Skeleton className="h-4 w-10" />
          <Skeleton className="h-4 w-14" />
        </div>
        <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border pt-3">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-11 w-32 rounded-md" />
        </div>
      </div>
    </article>
  );
}

export function ListingCardSkeletonGrid({
  layout = "grid",
  count = 6,
}: {
  layout?: "grid" | "list";
  count?: number;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn("mt-6 grid gap-6", layout === "grid" && "sm:grid-cols-2 xl:grid-cols-3")}
    >
      <span className="sr-only">Loading rentals</span>
      {Array.from({ length: count }, (_, i) => (
        <ListingCardSkeleton key={i} layout={layout} />
      ))}
    </div>
  );
}
