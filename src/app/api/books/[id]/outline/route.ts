// ─── Visus Scribe — Outline Generation API ───────────────────────────────
// POST /api/books/[id]/outline  — Generate the full book outline from a concept
// This uses the AI to create the hierarchical structure, then saves it to the DB.

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateCompletion, DEFAULT_CONFIG } from "@/services/ai";
import { buildOutlinePrompt } from "@/lib/long-form-engine";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: bookId } = await params;
    const body = await req.json();
    const { concept, targetChapters = 12 } = body;

    // Get the book to determine genre/mode
    const book = await prisma.book.findUnique({ where: { id: bookId } });
    if (!book) {
      return Response.json({ error: "Book not found" }, { status: 404 });
    }

    // Build the outline generation prompt
    const prompt = buildOutlinePrompt(
      concept,
      book.genre,
      book.mode,
      targetChapters
    );

    // Call AI to generate the outline
    let outlineJson: string;
    try {
      outlineJson = await generateCompletion(
        {
          config: DEFAULT_CONFIG,
          messages: [{ role: "user", content: prompt }],
        }
      );
    } catch (aiError) {
      return Response.json(
        { error: `AI generation failed: ${aiError instanceof Error ? aiError.message : "Unknown"}` },
        { status: 502 }
      );
    }

    // Extract JSON from the response (sometimes models wrap in markdown)
    const jsonMatch = outlineJson.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return Response.json(
        { error: "AI did not return valid JSON outline", raw: outlineJson },
        { status: 500 }
      );
    }

    let outline;
    try {
      outline = JSON.parse(jsonMatch[0]);
    } catch {
      return Response.json(
        { error: "Failed to parse outline JSON", raw: outlineJson },
        { status: 500 }
      );
    }

    // Validate outline structure
    if (!outline.chapters || !Array.isArray(outline.chapters)) {
      return Response.json(
        { error: "Outline must contain a 'chapters' array" },
        { status: 500 }
      );
    }

    // Save the outline and create chapter/beat records
    await prisma.$transaction(async (_tx) => {
      const tx = _tx as typeof prisma;
      // Save the full outline JSON to the book
      await tx.book.update({
        where: { id: bookId },
        data: {
          fullOutline: JSON.stringify(outline),
          title: outline.title || book.title,
        },
      });

      // Delete existing chapters and beats for this book (regenerate)
      await tx.sceneBeat.deleteMany({
        where: { chapter: { bookId } },
      });
      await tx.chapter.deleteMany({
        where: { bookId },
      });

      // Create chapters and scene beats
      for (const chapter of outline.chapters) {
        const createdChapter = await tx.chapter.create({
          data: {
            bookId,
            chapterNumber: chapter.chapterNumber,
            title: chapter.title,
            status: "OUTLINE",
          },
        });

        if (chapter.sceneBeats && Array.isArray(chapter.sceneBeats)) {
          for (const beat of chapter.sceneBeats) {
            await tx.sceneBeat.create({
              data: {
                chapterId: createdChapter.id,
                beatNumber: beat.beatNumber,
                heading: beat.heading,
                content: "",
                status: "PENDING",
              },
            });
          }
        }
      }
    });

    // Return the updated book
    const updatedBook = await prisma.book.findUnique({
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
      },
    });

    return Response.json(updatedBook);
  } catch (error) {
    console.error("Outline generation error:", error);
    return Response.json(
      { error: error instanceof Error ? error.message : "Failed to generate outline" },
      { status: 500 }
    );
  }
}