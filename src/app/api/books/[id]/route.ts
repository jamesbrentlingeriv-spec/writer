// ─── Visus Scribe — Single Book API ───────────────────────────────────────
// GET    /api/books/[id]  — Get a book with all chapters and lore
// PATCH  /api/books/[id]  — Update book details
// DELETE /api/books/[id]  — Delete a book

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const book = await prisma.book.findUnique({
      where: { id },
      include: {
        chapters: {
          orderBy: { chapterNumber: "asc" },
          include: {
            sceneBeats: {
              orderBy: { beatNumber: "asc" },
            },
          },
        },
        loreEntries: {
          orderBy: [{ category: "asc" }, { key: "asc" }],
        },
      },
    });

    if (!book) {
      return Response.json({ error: "Book not found" }, { status: 404 });
    }

    return Response.json(book);
  } catch (error) {
    console.error("Error fetching book:", error);
    return Response.json({ error: "Failed to fetch book" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { title, subtitle, fullOutline } = body;

    const updateData: Record<string, unknown> = {};
    if (title !== undefined) updateData.title = title;
    if (subtitle !== undefined) updateData.subtitle = subtitle;
    if (fullOutline !== undefined) updateData.fullOutline = fullOutline;

    const book = await prisma.book.update({
      where: { id },
      data: updateData,
    });

    return Response.json(book);
  } catch (error) {
    console.error("Error updating book:", error);
    return Response.json({ error: "Failed to update book" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await prisma.book.delete({ where: { id } });
    return Response.json({ success: true });
  } catch (error) {
    console.error("Error deleting book:", error);
    return Response.json({ error: "Failed to delete book" }, { status: 500 });
  }
}