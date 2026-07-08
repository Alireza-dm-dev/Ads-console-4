/**
 * GET & POST /api/cron/daily-sync
 *
 * Runs a 90-day sync for GA4, Search Console, and Google Ads across every
 * ACTIVE Brand. Intended to be called once per day by an external scheduler.
 *
 * GET is required for Vercel Cron (which only sends GET requests).
 * POST is supported for manual testing via curl or external schedulers
 * that use POST.
 *
 * Security: rejects requests whose Authorization header does not exactly
 * match `Bearer ${CRON_SECRET}`. Returns 401 before touching the DB.
 *
 * Isolation: each brand × platform combination runs in its own try/catch
 * so a failure in one never prevents the others from running.
 *
 * Never logs or returns the secret, access tokens, developer token, or
 * Authorization headers.
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncGoogleAdsMetrics } from "@/modules/integrations/google-ads";
import { syncGa4Metrics } from "@/modules/integrations/ga4";
import { syncSearchConsoleMetrics } from "@/modules/integrations/search-console";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Safe per-platform result shape included in the response body. */
interface PlatformSyncResult {
  ok: boolean;
  syncedCount?: number;
  error?: string;
  mode?: string;
  details?: string;
}

interface BrandSyncResult {
  brandId: string;
  brandName: string;
  googleAds: PlatformSyncResult;
  ga4: PlatformSyncResult;
  searchConsole: PlatformSyncResult;
}

async function runPlatformSync(
  fn: () => Promise<{ ok: true; syncedCount: number; mode?: string; details?: string } | { ok: false; error: string }>,
): Promise<PlatformSyncResult> {
  try {
    const result = await fn();
    if (result.ok) {
      return { ok: true, syncedCount: result.syncedCount, mode: result.mode, details: result.details };
    }
    return { ok: false, error: result.error };
  } catch {
    return { ok: false, error: "unexpected_error" };
  }
}

async function handleDailySync(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const brands = await prisma.brand.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });

  const results: BrandSyncResult[] = [];

  for (const brand of brands) {
    const [googleAds, ga4, searchConsole] = await Promise.all([
      runPlatformSync(() => syncGoogleAdsMetrics({ brandId: brand.id, lookbackDays: 90 })),
      runPlatformSync(() => syncGa4Metrics({ brandId: brand.id, mode: "incremental" })),
      runPlatformSync(() => syncSearchConsoleMetrics({ brandId: brand.id, lookbackDays: 90, mode: "full" })),
    ]);

    results.push({
      brandId: brand.id,
      brandName: brand.name,
      googleAds,
      ga4,
      searchConsole,
    });
  }

  return NextResponse.json({
    ok: true,
    brandCount: brands.length,
    results,
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return handleDailySync(request);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return handleDailySync(request);
}
