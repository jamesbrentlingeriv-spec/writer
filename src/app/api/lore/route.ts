// ─── Visus Scribe — Lore/Fact API ─────────────────────────────────────────
// GET  /api/lore?bookId=...         — List lore entries for a book
// POST /api/lore                    — Create a lore entry

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const bookId = searchParams.get("bookId");

    if (!bookId) {
      return Response.json({ error: "bookId is required" }, { status: 400 });
    }

    const loreEntries = await prisma.loreEntry.findMany({
      where: { bookId },
      orderBy: [{ category: "asc" }, { key: "asc" }],
    });

    return Response.json(loreEntries);
  } catch (error) {
    console.error("Error fetching lore entries:", error);
    return Response.json({ error: "Failed to fetch lore" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { bookId, category, key, content } = body;

    if (!bookId || !category || !key || !content) {
      return Response.json(
        { error: "bookId, category, key, and content are required" },
        { status: 400 }
      );
    }

    // Upsert: if (bookId, category, key) exists, update; otherwise create
    const loreEntry = await prisma.loreEntry.upsert({
      where: {
        bookId_category_key: { bookId, category, key },
      },
      update: { content },
      create: { bookId, category, key, content },
    });

    return Response.json(loreEntry, { status: 201 });
  } catch (error) {
    console.error("Error creating lore entry:", error);
    return Response.json({ error: "Failed to create lore entry" }, { status: 500 });
  }
}