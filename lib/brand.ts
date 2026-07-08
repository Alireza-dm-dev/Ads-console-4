/**
 * Server only. Do not import from Client Components.
 *
 * Shared helpers for resolving the active brand and listing a user's brands.
 * These are plain async functions — call them from Server Components, Server
 * Actions, or Route Handlers. `getActiveBrandId` reads a cookie-based
 * selection first, falling back to the user's oldest active brand when the
 * cookie is absent or invalid.
 */

import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { BrandStatus } from "@/lib/generated/prisma/client";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Cookie name for the user-selected active brand.
 *
 * In production (HTTPS) we use the `__Host-` prefix which enforces Secure,
 * Path=/, and no Domain attribute. In development (HTTP) the prefix is
 * omitted so the browser accepts the cookie over localhost without TLS.
 */
export const ACTIVE_BRAND_COOKIE_NAME =
  process.env.NODE_ENV === "production" ? "__Host-active-brand" : "active-brand";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Safe brand fields returned to callers — no internal FKs or relation objects. */
export interface BrandSummary {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  industry: string | null;
  country: string | null;
  timezone: string | null;
  status: BrandStatus;
  createdAt: Date;
  updatedAt: Date;
}

const brandSummarySelect = {
  id: true,
  name: true,
  slug: true,
  websiteUrl: true,
  industry: true,
  country: true,
  timezone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Returns all ACTIVE brands belonging to the given user, ordered by name.
 * Returns an empty array (never throws) if the user has no active brands.
 */
export async function getBrandsForUser(userId: string): Promise<BrandSummary[]> {
  return prisma.brand.findMany({
    where: { userId, status: BrandStatus.ACTIVE },
    select: brandSummarySelect,
    orderBy: { name: "asc" },
  });
}

/**
 * Returns the first ACTIVE brand for the given user (ordered by creation date,
 * oldest first). Throws a clear error if the user has no active brands — this
 * is a misconfiguration that should never happen in a seeded environment.
 */
export async function getFirstBrandForUser(userId: string): Promise<BrandSummary> {
  const brand = await prisma.brand.findFirst({
    where: { userId, status: BrandStatus.ACTIVE },
    select: brandSummarySelect,
    orderBy: { createdAt: "asc" },
  });

  if (!brand) {
    throw new Error(
      `No active brand found for user "${userId}". ` +
        "Ensure the database has been seeded and the user owns at least one active brand.",
    );
  }

  return brand;
}

/**
 * Resolves the active brand ID for a user.
 *
 * Reads the `__Host-active-brand` cookie first. If the cookie value is a
 * valid brand id that is ACTIVE and owned by `userId`, that id is returned.
 * If the cookie is absent, the brand is archived, or it belongs to a different
 * user, the function silently falls back to the user's oldest active brand
 * via `getFirstBrandForUser`. Only throws if the user has no active brands at
 * all — which is a misconfiguration, not a normal cookie miss.
 */
export async function getActiveBrandId(userId: string): Promise<string> {
  const jar = await cookies();
  const cookieValue = jar.get(ACTIVE_BRAND_COOKIE_NAME)?.value;

  if (cookieValue) {
    const match = await prisma.brand.findFirst({
      where: { id: cookieValue, userId, status: BrandStatus.ACTIVE },
      select: { id: true },
    });
    if (match) return match.id;
  }

  const fallback = await getFirstBrandForUser(userId);
  return fallback.id;
}

