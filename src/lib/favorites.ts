import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth";

const KEY = "faydarent:favorites";
const EVT = "faydarent:favorites";

function read(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

/** Saved listings: stored in the account when signed in, in this browser otherwise. */
export function useFavorites() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const [local, setLocal] = useState<string[]>([]);
  useEffect(() => {
    setLocal(read());
    const sync = () => setLocal(read());
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);
  const remote = useQuery({
    queryKey: ["favorites", userId],
    enabled: !!userId,
    queryFn: async () => {
      try {
        return await api.getFavorites();
      } catch {
        return [];
      }
    },
  });
  const ids = userId ? (remote.data ?? []) : local;
  const toggle = useCallback(async (id: string) => {
    if (!userId) {
      const cur = read();
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(EVT));
      return;
    }
    const has = ids.includes(id);
    try {
      if (has) {
        await api.removeFavorite(id);
      } else {
        await api.addFavorite(id);
      }
      toast.success(has ? "Removed from saved" : "Saved to your account");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg);
    }
    void qc.invalidateQueries({ queryKey: ["favorites"] });
    void qc.invalidateQueries({ queryKey: ["renter"] });
  }, [userId, ids, qc]);
  return { ids, toggle, has: (id: string) => ids.includes(id) };
}
