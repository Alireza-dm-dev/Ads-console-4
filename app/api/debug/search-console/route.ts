import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getValidGoogleAccessToken } from "@/modules/integrations/oauth-actions";

interface Check {
  label: string;
  status: "pass" | "fail" | "skip" | "info";
  detail?: string;
}

async function fetchSafe(url: string, init?: RequestInit): Promise<{ status: number; contentType: string; body: string; isJson: boolean }> {
  const res = await fetch(url, init);
  const contentType = res.headers.get("content-type") ?? "";
  const body = await res.text();
  return { status: res.status, contentType, body, isJson: contentType.includes("json") };
}

export async function GET(): Promise<NextResponse> {
  const checks: Check[] = [];
  let accessToken: string | null = null;

  const user = await prisma.user.findFirst();
  if (!user) return NextResponse.json({ checks: [{ label: "User", status: "fail", detail: "No user" }] });

  const sc = await prisma.integration.findFirst({
    where: { userId: user.id, platform: "GOOGLE_SEARCH_CONSOLE", status: "CONNECTED" },
    select: { id: true, scopes: true },
  });

  if (!sc) {
    checks.push({ label: "SC Integration", status: "fail", detail: "Not connected" });
    return NextResponse.json({ checks });
  }
  checks.push({ label: "SC Integration", status: "pass", detail: sc.id });

  const hasScope = sc.scopes.some((s) => s.includes("webmasters"));
  checks.push({ label: "Stored scope", status: hasScope ? "pass" : "fail", detail: sc.scopes.join(", ") });

  const tokenResult = await getValidGoogleAccessToken(sc.id);
  if (!tokenResult.ok) {
    checks.push({ label: "Access token", status: "fail", detail: tokenResult.error });
    return NextResponse.json({ checks });
  }
  accessToken = tokenResult.accessToken;
  checks.push({ label: "Access token", status: "pass" });

  // Live scope + email via tokeninfo
  let email = "";
  try {
    const ti = await fetchSafe(`https://oauth2.googleapis.com/tokeninfo?access_token=${accessToken}`);
    if (ti.isJson) {
      const info = JSON.parse(ti.body);
      const liveScope = info.scope ?? "";
      email = info.email ?? "";
      checks.push({
        label: "Live token scope",
        status: liveScope.includes("webmasters") ? "pass" : "fail",
        detail: liveScope,
      });
      checks.push({ label: "Connected email", status: "info", detail: email });
    }
  } catch {
    checks.push({ label: "Live token scope", status: "skip", detail: "tokeninfo failed" });
  }

  // Control: userinfo (proves googleapis.com is reachable)
  try {
    const ui = await fetchSafe("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    checks.push({
      label: "googleapis.com control",
      status: ui.status === 200 ? "pass" : "fail",
      detail: `oauth2/v2/userinfo → ${ui.status}`,
    });
  } catch {
    checks.push({ label: "googleapis.com control", status: "fail", detail: "unreachable" });
  }

  // A. Canonical endpoint — authenticated
  const authHeaders = { Authorization: `Bearer ${accessToken}`, Accept: "application/json" };
  try {
    const r = await fetchSafe("https://www.googleapis.com/webmasters/v3/sites", { headers: authHeaders });
    checks.push({
      label: "A. GET www.googleapis.com (auth)",
      status: r.status === 200 ? "pass" : "fail",
      detail: `${r.status} ${r.isJson ? "JSON" : "HTML"} — ${r.body.slice(0, 400)}`,
    });

    if (r.status === 200 && r.isJson) {
      try {
        const data = JSON.parse(r.body);
        const sites = Array.isArray(data.siteEntry) ? data.siteEntry : [];
        checks.push({
          label: "Sites from canonical",
          status: sites.length > 0 ? "pass" : "info",
          detail: sites.length > 0
            ? sites.map((s: Record<string, unknown>) => s.siteUrl).join(", ")
            : "Empty siteEntry",
        });
      } catch {
        checks.push({ label: "Sites from canonical", status: "fail", detail: "parse error" });
      }
    }
  } catch (e: unknown) {
    checks.push({ label: "A. GET www.googleapis.com (auth)", status: "fail", detail: `fetch error: ${e}` });
  }

  // B. With ?alt=json
  try {
    const r = await fetchSafe("https://www.googleapis.com/webmasters/v3/sites?alt=json", { headers: authHeaders });
    checks.push({
      label: "B. GET with ?alt=json",
      status: r.status === 200 ? "pass" : "fail",
      detail: `${r.status} ${r.isJson ? "JSON" : "HTML"} — ${r.body.slice(0, 300)}`,
    });
  } catch (e: unknown) {
    checks.push({ label: "B. GET with ?alt=json", status: "fail", detail: `${e}` });
  }

  // C. searchconsole.googleapis.com host
  try {
    const r = await fetchSafe("https://searchconsole.googleapis.com/webmasters/v3/sites", { headers: authHeaders });
    checks.push({
      label: "C. GET searchconsole.googleapis.com (auth)",
      status: r.status === 200 ? "pass" : "fail",
      detail: `${r.status} ${r.isJson ? "JSON" : "HTML"} — ${r.body.slice(0, 300)}`,
    });

    if (r.status === 200 && r.isJson) {
      try {
        const data = JSON.parse(r.body);
        const sites = Array.isArray(data.siteEntry) ? data.siteEntry : [];
        checks.push({
          label: "Sites from searchconsole host",
          status: sites.length > 0 ? "pass" : "info",
          detail: sites.length > 0
            ? sites.map((s: Record<string, unknown>) => s.siteUrl).join(", ")
            : "Empty siteEntry",
        });
      } catch {
        checks.push({ label: "Sites from searchconsole host", status: "fail", detail: "parse error" });
      }
    }
  } catch (e: unknown) {
    checks.push({ label: "C. GET searchconsole.googleapis.com (auth)", status: "fail", detail: `${e}` });
  }

  // D. Discovery doc
  try {
    const r = await fetchSafe("https://www.googleapis.com/discovery/v1/apis/searchconsole/v1/rest");
    checks.push({
      label: "D. Discovery doc (no auth)",
      status: r.status === 200 ? "pass" : "info",
      detail: `${r.status} ${r.isJson ? "JSON" : "HTML"}`,
    });
  } catch (e: unknown) {
    checks.push({ label: "D. Discovery doc", status: "info", detail: `${e}` });
  }

  // Determine which endpoint (if any) returned sites
  const canonicalCheck = checks.find((c) => c.label.startsWith("A."));
  const altHostCheck = checks.find((c) => c.label.startsWith("C."));
  const canonicalOk = canonicalCheck?.detail?.startsWith("200");
  const altHostOk = altHostCheck?.detail?.startsWith("200");

  let recommendation = "";
  if (canonicalOk) {
    recommendation = "Canonical endpoint works. Site listing should work normally.";
  } else if (altHostOk) {
    recommendation = "searchconsole.googleapis.com works but www.googleapis.com does not. Switch the app to use searchconsole.googleapis.com.";
  } else {
    recommendation = "Both endpoints failed. Check the response details above. The API may need time to propagate after enabling, or there may be a project/network issue.";
  }

  return NextResponse.json({ checks, recommendation, workingHost: canonicalOk ? "www" : altHostOk ? "searchconsole" : null });
}
