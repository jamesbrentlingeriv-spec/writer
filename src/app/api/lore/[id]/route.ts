// ─── Visus Scribe — Single Lore Entry API ─────────────────────────────────
// PATCH  /api/lore/[id]  — Update a lore entry
// DELETE /api/lore/[id]  — Delete a lore entry

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { key, content, category } = body;

    const updateData: Record<string, string> = {};
    if (key !== undefined) updateData.key = key;
    if (content !== undefined) updateData.content = content;
    if (category !== undefined) updateData.category = category;

    const loreEntry = await prisma.loreEntry.update({
      where: { id },
      data: updateData,
    });

    return Response.json(loreEntry);
  } catch (error) {
    console.error("Error updating lore entry:", error);
    return Response.json({ error: "Failed to update lore entry" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await prisma.loreEntry.delete({ where: { id } });
    return Response.json({ success: true });
  } catch (error) {
    console.error("Error deleting lore entry:", error);
    return Response.json({ error: "Failed to delete lore entry" }, { status: 500 });
  }
}