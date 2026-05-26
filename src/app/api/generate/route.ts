// ─── Visus Scribe — AI Generation API ────────────────────────────────────
// Streaming endpoint for AI generation via OpenRouter.
// POST /api/generate
//
// Body: {
//   model?: string,
//   messages: [{ role: "user", content: "..." }],
//   stream?: boolean,
//   temperature?: number,
//   maxTokens?: number,
//   topP?: number
// }

import { NextRequest } from "next/server";
import {
  generateCompletion,
  generateStream,
  type GenerationRequest,
  type AIGenerationConfig,
  DEFAULT_CONFIG,
} from "@/services/ai";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      model,
      messages = [],
      stream = true,
      temperature,
      maxTokens,
      topP,
    } = body;

    if (!messages.length) {
      return Response.json(
        { error: "No messages provided" },
        { status: 400 }
      );
    }

    const config: AIGenerationConfig = {
      ...DEFAULT_CONFIG,
      ...(model ? { model } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      ...(maxTokens !== undefined ? { maxTokens } : {}),
      ...(topP !== undefined ? { topP } : {}),
    };

    const request: GenerationRequest = {
      config,
      messages: messages.map((m: { role: string; content: string }) => ({
        role: m.role as "system" | "user" | "assistant",
        content: m.content,
      })),
      stream,
    };

    if (stream) {
      const encoder = new TextEncoder();
      const readableStream = new ReadableStream({
        async start(controller) {
          try {
            const generator = generateStream(request);
            for await (const chunk of generator) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ content: chunk })}\n\n`)
              );
            }
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
          } catch (error) {
            const errMsg =
              error instanceof Error ? error.message : "Generation failed";
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ error: errMsg })}\n\n`
              )
            );
            controller.close();
          }
        },
      });

      return new Response(readableStream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    }

    const result = await generateCompletion(request);
    return Response.json({ content: result });
  } catch (error) {
    console.error("Generation error:", error);
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Internal generation error",
      },
      { status: 500 }
    );
  }
}