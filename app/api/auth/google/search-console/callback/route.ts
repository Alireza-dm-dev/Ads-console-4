import { NextRequest, NextResponse } from "next/server";
import { verifyOAuthState, OAUTH_STATE_COOKIE_NAME } from "@/lib/oauth-state";
import { saveOAuthConnection } from "@/modules/integrations/oauth-actions";
import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";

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

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);

  const code = searchParams.get("code");
  const urlState = searchParams.get("state");
  const googleError = searchParams.get("error");

  if (googleError) {
    return buildRedirect(origin, { error: "google_denied" });
  }

  const cookieState = request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;

  try {
    if (!urlState || !cookieState) throw new Error("State or cookie missing.");
    if (urlState !== cookieState) throw new Error("State mismatch.");
    const payload = verifyOAuthState(urlState);
    if (payload.platform !== "GOOGLE_SEARCH_CONSOLE") {
      throw new Error("State platform mismatch.");
    }
  } catch {
    return buildRedirect(origin, { error: "invalid_state" });
  }

  const clientId = process.env.SEARCH_CONSOLE_GOOGLE_CLIENT_ID;
  const clientSecret = process.env.SEARCH_CONSOLE_GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.SEARCH_CONSOLE_REDIRECT_URI ||
    `${origin}/api/auth/google/search-console/callback`;

  if (!clientId || !clientSecret) {
    return buildRedirect(origin, { error: "missing_oauth_env" });
  }

  if (!code) {
    return buildRedirect(origin, { error: "token_exchange_failed" });
  }

  let tokenData: Record<string, unknown>;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => "(unreadable)");
      console.error(
        "[oauth/sc-callback] token exchange failed — " +
        JSON.stringify({ status: tokenRes.status, body: errBody.slice(0, 500) }),
      );
      throw new Error(`Token endpoint returned ${tokenRes.status}.`);
    }

    tokenData = (await tokenRes.json()) as Record<string, unknown>;
  } catch {
    return buildRedirect(origin, { error: "token_exchange_failed" });
  }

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

  try {
    const user = await prisma.user.findFirstOrThrow();
    const brandId = await getActiveBrandId(user.id);

    await saveOAuthConnection({
      platform: "GOOGLE_SEARCH_CONSOLE",
      userId: user.id,
      brandId,
      tokens: { accessToken, refreshToken, expiresIn, scope },
    });
  } catch (err) {
    console.error(
      "[oauth/sc-callback] failed to persist connection — " +
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
    );
    return buildRedirect(origin, { error: "token_exchange_failed" });
  }

  return buildRedirect(origin, { connected: "GOOGLE_SEARCH_CONSOLE" });
}
