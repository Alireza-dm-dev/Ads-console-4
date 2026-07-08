import { NextRequest, NextResponse } from "next/server";
import { createOAuthState, OAUTH_STATE_COOKIE_NAME } from "@/lib/oauth-state";

const ALLOWED_PLATFORMS = [
  "GOOGLE_ADS",
  "GOOGLE_ANALYTICS_4",
] as const;

type AllowedPlatform = (typeof ALLOWED_PLATFORMS)[number];

const PLATFORM_SCOPES: Record<AllowedPlatform, string> = {
  GOOGLE_ADS:
    "openid email https://www.googleapis.com/auth/adwords",
  GOOGLE_ANALYTICS_4:
    "openid email https://www.googleapis.com/auth/analytics.readonly",
};

function isAllowedPlatform(value: string | null): value is AllowedPlatform {
  return value !== null && (ALLOWED_PLATFORMS as readonly string[]).includes(value);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get("platform");

  if (!isAllowedPlatform(platform)) {
    return NextResponse.json(
      { error: "Invalid or missing platform parameter." },
      { status: 400 },
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;

  if (!clientId) {
    return NextResponse.json(
      {
        error:
          "OAuth environment variables are not configured. Contact the administrator.",
      },
      { status: 500 },
    );
  }

  const { origin } = new URL(request.url);
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI || `${origin}/api/auth/google/callback`;

  const state = createOAuthState(platform);

  const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleAuthUrl.searchParams.set("client_id",              clientId);
  googleAuthUrl.searchParams.set("redirect_uri",           redirectUri);
  googleAuthUrl.searchParams.set("response_type",          "code");
  googleAuthUrl.searchParams.set("access_type",            "offline");
  googleAuthUrl.searchParams.set("prompt",                 "consent");
  googleAuthUrl.searchParams.set("include_granted_scopes", "true");
  googleAuthUrl.searchParams.set("scope",                  PLATFORM_SCOPES[platform]);
  googleAuthUrl.searchParams.set("state",                  state);

  const response = NextResponse.redirect(googleAuthUrl.toString());

  response.cookies.set(OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: "lax",
    secure:   process.env.NODE_ENV === "production",
    path:     "/",
    maxAge:   600, // 10 minutes — matches verifyOAuthState default
  });

  return response;
}
