// ─── Visus Scribe — Books API ─────────────────────────────────────────────
// GET  /api/books       — List all books
// POST /api/books       — Create a new book

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const books = await prisma.book.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        _count: {
          select: {
            chapters: true,
            loreEntries: true,
          },
        },
      },
    });
    return Response.json(books);
  } catch (error) {
    console.error("Error fetching books:", error);
    return Response.json({ error: "Failed to fetch books" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, subtitle, genre, mode } = body;

    if (!title || !genre || !mode) {
      return Response.json(
        { error: "title, genre, and mode are required" },
        { status: 400 }
      );
    }

    const book = await prisma.book.create({
      data: {
        title,
        subtitle: subtitle || null,
        genre,
        mode,
      },
    });

    return Response.json(book, { status: 201 });
  } catch (error) {
    console.error("Error creating book:", error);
    return Response.json({ error: "Failed to create book" }, { status: 500 });
  }
}