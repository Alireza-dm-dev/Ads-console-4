import { NextRequest, NextResponse } from "next/server";
import { verifyOAuthState, OAUTH_STATE_COOKIE_NAME } from "@/lib/oauth-state";
import { saveOAuthConnection } from "@/modules/integrations/oauth-actions";
import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import type { IntegrationPlatform } from "@/lib/generated/prisma/client";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Builds a redirect to /connect-google with a result param and always
 * deletes the OAuth state cookie, regardless of outcome.
 */
function buildRedirect(
  origin: string,
  result: { error: string } | { connected: string },
): NextResponse {
  const qs =
    "error" in result
      ? `error=${result.error}`
      : `connected=${result.connected}`;
  const response = NextResponse.redirect(`${origin}/connect-google?${qs}`);
  response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  return response;
}

/**
 * Resolves the current user and their active brand (cookie-based).
 * Uses the same getActiveBrandId() that account listing, selection, sync,
 * and connection-status display use — so the Integration is always saved
 * to the brand the user sees in the sidebar.
 */
async function getCurrentUserAndBrand(): Promise<{ userId: string; brandId: string }> {
  const user = await prisma.user.findFirstOrThrow();
  const brandId = await getActiveBrandId(user.id);
  return { userId: user.id, brandId };
}

// ---------------------------------------------------------------------------
// Route Handler
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);

  const code       = searchParams.get("code");
  const urlState   = searchParams.get("state");
  const googleError = searchParams.get("error");

  // Google returned an error (e.g. user cancelled the consent screen).
  if (googleError) {
    return buildRedirect(origin, { error: "google_denied" });
  }

  // --- CSRF / state validation -------------------------------------------
  const cookieState = request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;

  let platform: string;
  try {
    if (!urlState || !cookieState) {
      throw new Error("State or cookie missing.");
    }
    if (urlState !== cookieState) {
      throw new Error("State mismatch.");
    }
    const payload = verifyOAuthState(urlState);
    platform = payload.platform;
  } catch {
    return buildRedirect(origin, { error: "invalid_state" });
  }

  // --- Environment vars --------------------------------------------------
  const clientId     = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri  =
    process.env.GOOGLE_REDIRECT_URI || `${origin}/api/auth/google/callback`;

  if (!clientId || !clientSecret) {
    return buildRedirect(origin, { error: "missing_oauth_env" });
  }

  // Guard against a callback hit with no code (e.g. direct browser navigation).
  if (!code) {
    return buildRedirect(origin, { error: "token_exchange_failed" });
  }

  // --- Token exchange (server-side only) ---------------------------------
  // Never log clientSecret, code, access tokens, or refresh tokens.
  // On failure, the Google error body is logged server-side only so the
  // terminal shows the exact error code (e.g. invalid_grant, redirect_uri_mismatch)
  // without exposing credentials to the client.
  let tokenData: Record<string, unknown>;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id:     clientId,
        client_secret: clientSecret,
        redirect_uri:  redirectUri,
        grant_type:    "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => "(unreadable)");
      console.error(
        "[oauth/callback] token exchange failed — " +
        JSON.stringify({ status: tokenRes.status, platform, body: errBody.slice(0, 500) }),
      );
      throw new Error(`Token endpoint returned ${tokenRes.status}.`);
    }

    tokenData = (await tokenRes.json()) as Record<string, unknown>;
  } catch {
    return buildRedirect(origin, { error: "token_exchange_failed" });
  }

  // --- Token extraction --------------------------------------------------
  const accessToken =
    typeof tokenData.access_token === "string" ? tokenData.access_token : null;

  if (!accessToken) {
    return buildRedirect(origin, { error: "missing_access_token" });
  }

  const refreshToken =
    typeof tokenData.refresh_token === "string" ? tokenData.refresh_token : undefined;
  const expiresIn =
    typeof tokenData.expires_in === "number" ? tokenData.expires_in : undefined;
  const scope =
    typeof tokenData.scope === "string" ? tokenData.scope : undefined;

  // --- Persist (encrypted) tokens ----------------------------------------
  try {
    const { userId, brandId } = await getCurrentUserAndBrand();

    await saveOAuthConnection({
      platform: platform as IntegrationPlatform,
      userId,
      brandId,
      tokens: { accessToken, refreshToken, expiresIn, scope },
    });
  } catch (err) {
    console.error(
      "[oauth/callback] failed to persist connection — " +
      JSON.stringify({ platform, error: err instanceof Error ? err.message : String(err) }),
    );
    return buildRedirect(origin, { error: "token_exchange_failed" });
  }

  return buildRedirect(origin, { connected: platform });
}
