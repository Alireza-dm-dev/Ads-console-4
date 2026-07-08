import { NextRequest, NextResponse } from "next/server";
import { createOAuthState, OAUTH_STATE_COOKIE_NAME } from "@/lib/oauth-state";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const clientId = process.env.SEARCH_CONSOLE_GOOGLE_CLIENT_ID;

  if (!clientId) {
    return NextResponse.json(
      { error: "SEARCH_CONSOLE_GOOGLE_CLIENT_ID is not configured." },
      { status: 500 },
    );
  }

  const { origin } = new URL(request.url);
  const redirectUri =
    process.env.SEARCH_CONSOLE_REDIRECT_URI ||
    `${origin}/api/auth/google/search-console/callback`;

  const state = createOAuthState("GOOGLE_SEARCH_CONSOLE");

  const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleAuthUrl.searchParams.set("client_id", clientId);
  googleAuthUrl.searchParams.set("redirect_uri", redirectUri);
  googleAuthUrl.searchParams.set("response_type", "code");
  googleAuthUrl.searchParams.set("access_type", "offline");
  googleAuthUrl.searchParams.set("prompt", "consent");
  googleAuthUrl.searchParams.set("scope", "openid email https://www.googleapis.com/auth/webmasters.readonly");
  googleAuthUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(googleAuthUrl.toString());

  response.cookies.set(OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
