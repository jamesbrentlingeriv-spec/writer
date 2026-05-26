// ─── Visus Scribe — Full Book Write API ────────────────────────────────────
// POST /api/books/[id]/write  — Write all chapters of a book in one automated pass
// Returns a streaming response with progress updates.

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  generateCompletion,
  DEFAULT_CONFIG,
} from "@/services/ai";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: bookId } = await params;

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      include: {
        chapters: {
          orderBy: { chapterNumber: "asc" },
          include: {
            sceneBeats: {
              orderBy: { beatNumber: "asc" },
            },
          },
        },
        loreEntries: true,
      },
    });

    if (!book) {
      return Response.json({ error: "Book not found" }, { status: 404 });
    }

    if (!book.fullOutline) {
      return Response.json(
        { error: "Generate an outline first" },
        { status: 400 }
      );
    }

    const outline = JSON.parse(book.fullOutline as string);
    const chapters = book.chapters;

    const encoder = new TextEncoder();
    const readableStream = new ReadableStream({
      async start(controller) {
        try {
          const totalChapters = chapters.length;

          for (let ci = 0; ci < totalChapters; ci++) {
            const chapter = chapters[ci];

            // Mark chapter as DRAFTING
            await prisma.chapter.update({
              where: { id: chapter.id },
              data: { status: "DRAFTING" },
            });

            // Send progress: starting chapter
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "chapter_start",
                  chapterNumber: chapter.chapterNumber,
                  chapterTitle: chapter.title,
                  totalChapters,
                })}\n\n`
              )
            );

            // Build context from previous chapters
            const previousSummaries: string[] = [];
            for (let pi = 0; pi < ci; pi++) {
              const prevChapter = chapters[pi];
              if (prevChapter.summary) {
                previousSummaries.push(
                  `Chapter ${prevChapter.chapterNumber}: ${prevChapter.title}\nSummary: ${prevChapter.summary}`
                );
              }
            }

            const loreContext =
              book.loreEntries.length > 0
                ? `\n\nLORE / FACT SHEET:\n${book.loreEntries
                    .map(
                      (e) => `[${e.category}] ${e.key}: ${e.content}`
                    )
                    .join("\n")}`
                : "";

            const genre = book.genre;
            const styleInstruction =
              genre === "FICTION"
                ? "Write vivid prose with sensory details, natural dialogue, and strong narrative voice."
                : genre === "CHILDRENS"
                ? "Use simple language and short sentences. Choose easy words that kids can understand. Keep paragraphs short. Use repetition and rhythm. Make the story fun and engaging for young readers."
                : "Write clear, authoritative, well-structured nonfiction with logical flow.";

            // Write each scene beat
            const beats = chapter.sceneBeats;
            const totalBeats = beats.length;

            for (let bi = 0; bi < totalBeats; bi++) {
              const beat = beats[bi];

              // Send progress: starting beat
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    type: "beat_start",
                    chapterNumber: chapter.chapterNumber,
                    beatNumber: beat.beatNumber,
                    beatHeading: beat.heading,
                    totalBeats,
                  })}\n\n`
                )
              );

              // Mark beat as GENERATING
              await prisma.sceneBeat.update({
                where: { id: beat.id },
                data: { status: "GENERATING" },
              });

              // Build the prompt for this beat
              const beatPrompt = `You are writing a ${genre === "FICTION" ? "fiction" : genre === "CHILDRENS" ? "children's" : "nonfiction"} book titled "${book.title}".

GLOBAL OUTLINE:
${outline.chapters
  .map(
    (c: { chapterNumber: number; title: string; sceneBeats?: { beatNumber: number; heading: string }[] }) =>
      `  Chapter ${c.chapterNumber}: ${c.title}${
        c.sceneBeats
          ? ` [${c.sceneBeats.map((b) => b.heading).join(" → ")}]`
          : ""
      }`
  )
  .join("\n")}

${
  previousSummaries.length > 0
    ? `PREVIOUS CHAPTERS:\n${previousSummaries.join("\n\n")}`
    : "This is Chapter 1 — no previous chapters yet."
}${loreContext}

CURRENT CHAPTER: Chapter ${chapter.chapterNumber}: ${chapter.title}

SCENE BEAT TO WRITE (Beat ${beat.beatNumber}/${totalBeats}): "${beat.heading}"

INSTRUCTION:
Write the complete prose for this scene beat. ${styleInstruction}
Do not summarize. Write the full narrative text for this beat only.
Make sure it flows naturally with the other beats in this chapter.`;

              // Generate content
              let content = "";
              try {
                content = await generateCompletion({
                  config: {
                    ...DEFAULT_CONFIG,
                    maxTokens: 2048,
                  },
                  messages: [{ role: "user", content: beatPrompt }],
                });
              } catch {
                content = `[AI generation failed for this beat. You can write it manually.]`;
              }

              // Save the content
              await prisma.sceneBeat.update({
                where: { id: beat.id },
                data: { content, status: "COMPLETE" },
              });

              // Send progress: beat done
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    type: "beat_done",
                    chapterNumber: chapter.chapterNumber,
                    beatNumber: beat.beatNumber,
                    content,
                  })}\n\n`
                )
              );
            }

            // Generate chapter summary
            const fullChapterContent = beats
              .map((b) => b.content)
              .filter(Boolean)
              .join("\n\n");

            let summary = "";
            if (fullChapterContent.trim()) {
              try {
                summary = await generateCompletion({
                  config: {
                    ...DEFAULT_CONFIG,
                    maxTokens: 500,
                  },
                  messages: [
                    {
                      role: "user",
                      content: `Summarize the following chapter concisely. Capture key plot points, character developments, and important revelations. This summary will be used as context for writing subsequent chapters. Keep it under 500 words.\n\nChapter Title: ${chapter.title}\n\nChapter Content:\n${fullChapterContent}`,
                    },
                  ],
                });
              } catch {
                summary = `Chapter ${chapter.chapterNumber}: ${chapter.title}`;
              }
            }

            // Mark chapter as COMPLETE with summary
            await prisma.chapter.update({
              where: { id: chapter.id },
              data: { summary, status: "COMPLETE" },
            });

            // Send progress: chapter done
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "chapter_done",
                  chapterNumber: chapter.chapterNumber,
                  chapterTitle: chapter.title,
                })}\n\n`
              )
            );
          }

          // All done
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "complete" })}\n\n`
            )
          );
          controller.close();
        } catch (error) {
          const errMsg =
            error instanceof Error ? error.message : "Write failed";
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "error", error: errMsg })}\n\n`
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
  } catch (error) {
    console.error("Full book write error:", error);
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to write book",
      },
      { status: 500 }
    );
  }
}