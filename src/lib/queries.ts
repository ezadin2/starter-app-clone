import { queryOptions } from "@tanstack/react-query";
import { api, ApiClientError, type CategoryDto } from "./api-client";
import type { Listing } from "./listings";
import { isPubliclyAvailable } from "./listing-validation";

/**
 * Public listings query - fetched via centralized backend REST API.
 */
export const publicListingsQuery = queryOptions({
  queryKey: ["listings", "public"],
  queryFn: async (): Promise<Listing[]> => {
    return (await api.getListings()).filter(isPubliclyAvailable);
  },
});

/**
 * Single listing query by ID - fetched via centralized backend REST API.
 */
export const listingQuery = (id: string) =>
  queryOptions({
    queryKey: ["listing", id],
    queryFn: async (): Promise<Listing | null> => {
      // Old/static links (e.g. /rentals/p1) aren't UUIDs
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return null;
      }
      try {
        return await api.getListingById(id);
      } catch (err: unknown) {
        if (err instanceof ApiClientError && err.isNotFound()) {
          return null;
        }
        throw err;
      }
    },
  });

/**
 * Categories query - fetched via centralized backend REST API.
 */
export const categoriesQuery = queryOptions({
  queryKey: ["categories"],
  queryFn: async (): Promise<CategoryDto[]> => {
    return api.getCategories();
  },
});

/**
 * Backend health check query.
 */
export const backendHealthQuery = queryOptions({
  queryKey: ["backend-health"],
  queryFn: async () => {
    return api.health();
  },
});
