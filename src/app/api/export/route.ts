// ─── Visus Scribe — Export API ────────────────────────────────────────────
// POST /api/export  — Export a book to .docx or .epub
// Body: { bookId, format: "docx" | "epub" }

import { NextRequest } from "next/server";
import { exportBook } from "@/services/export";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { bookId, format = "docx" } = body;

    if (!bookId) {
      return Response.json({ error: "bookId is required" }, { status: 400 });
    }

    if (format !== "docx" && format !== "epub") {
      return Response.json(
        { error: "format must be 'docx' or 'epub'" },
        { status: 400 }
      );
    }

    const result = await exportBook(bookId, format);

    return new Response(new Uint8Array(result.buffer), {
      headers: {
        "Content-Type": result.mimeType,
        "Content-Disposition": `attachment; filename="${result.filename}"`,
      },
    });
  } catch (error) {
    console.error("Export error:", error);
    return Response.json(
      { error: error instanceof Error ? error.message : "Export failed" },
      { status: 500 }
    );
  }
}