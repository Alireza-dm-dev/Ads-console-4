import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import OpenAI from "openai";
import { buildBrandAnalyticsContext, formatBrandAnalyticsContext } from "@/modules/chatbot/context";
import { buildChatbotSystemPrompt } from "@/modules/chatbot/prompt";
import type { ChatbotDateRange } from "@/modules/chatbot/types";

export const runtime = "nodejs";
export const maxDuration = 30;

const VALID_RANGES = new Set<ChatbotDateRange>(["1", "7", "30", "90"]);
const MAX_MESSAGE_LENGTH = 2000;
const MODEL = process.env.OPENAI_CHAT_MODEL ?? "gpt-4o-mini";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "OpenAI API key is not configured. Add OPENAI_API_KEY to your .env file and restart the dev server." },
      { status: 500 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Request body must be a JSON object." }, { status: 400 });
  }

  const { message, range: rawRange, brandId: rawBrandId } = body as Record<string, unknown>;

  if (typeof message !== "string" || message.trim().length === 0) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.` },
      { status: 400 },
    );
  }

  const range: ChatbotDateRange = typeof rawRange === "string" && VALID_RANGES.has(rawRange as ChatbotDateRange)
    ? (rawRange as ChatbotDateRange)
    : "30";

  const brandId = typeof rawBrandId === "string" && rawBrandId.trim() ? rawBrandId.trim() : undefined;

  try {
    const context = await buildBrandAnalyticsContext({ brandId, range });
    const contextText = formatBrandAnalyticsContext(context);
    const systemPrompt = buildChatbotSystemPrompt(context.brandName, contextText);

    const openai = new OpenAI({ apiKey });

    const completion = await openai.chat.completions.create({
      model: MODEL,
      temperature: 0.2,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: message.trim() },
      ],
    });

    const answer = completion.choices[0]?.message?.content ?? "I could not generate an answer.";

    return NextResponse.json({
      answer,
      brandName: context.brandName,
      range,
      dateRange: { start: context.startDate, end: context.endDate },
      dataAvailability: {
        ga4: context.ga4.available,
        searchConsole: context.searchConsole.available,
        googleAds: context.googleAds.available,
      },
    });
  } catch (err) {
    const isOpenAIError = err instanceof OpenAI.APIError;
    if (isOpenAIError) {
      console.error("[chatbot] OpenAI API error", {
        status: err.status,
        code: err.code,
        type: err.type,
      });
    } else {
      console.error("[chatbot] Unexpected error", err);
    }

    return NextResponse.json(
      { error: "The chatbot could not generate an answer right now." },
      { status: 500 },
    );
  }
}
