// ─── Visus Scribe — Long-Form Context Engine ──────────────────────────────
// Implements the "Sliding Window" recursive generation logic that enables
// 50,000+ word manuscripts without losing coherence or hitting context limits.
//
// Architecture:
//   Book → Chapter → SceneBeat (atomic generation unit)
//
// When generating Chapter N, the engine assembles a context payload that includes:
//   1. Global Book Outline (high-level structure)
//   2. Summaries of Chapters 1...(N-1) — the "sliding window" of prior context
//   3. Relevant Lore/Fact entries via lightweight keyword matching (RAG-lite)
//   4. The Scene Beats (section headings) for Chapter N

import { prisma } from "@/lib/prisma";
import { SUMMARY_PROMPT, OUTLINE_GENERATOR_PROMPT } from "@/lib/prompts";
import type { Chapter, LoreEntry } from "@prisma/client";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface OutlineChapter {
  chapterNumber: number;
  title: string;
  sceneBeats: { beatNumber: number; heading: string }[];
}

export interface BookOutline {
  title: string;
  chapters: OutlineChapter[];
}

export interface ChapterContext {
  /** The global book outline (JSON) */
  bookOutline: BookOutline;
  /** Summaries of all previous chapters */
  previousChapterSummaries: {
    chapterNumber: number;
    title: string;
    summary: string;
  }[];
  /** Relevant lore/fact entries for the current chapter */
  relevantLore: { category: string; key: string; content: string }[];
  /** The scene beats for the current chapter */
  currentChapterBeats: { beatNumber: number; heading: string }[];
  /** The genre of the book (FICTION or NONFICTION) */
  genre: string;
  /** The writing mode (NOVEL, BIOGRAPHY, etc.) */
  mode: string;
}

// ─── Context Assembly ────────────────────────────────────────────────────────

/**
 * Assembles the full context payload for generating a specific chapter.
 * This is the core "sliding window" logic.
 *
 * @param bookId - The book's ID
 * @param chapterNumber - The chapter to generate (1-indexed)
 * @returns A complete ChapterContext object ready for prompt assembly
 */
export async function assembleChapterContext(
  bookId: string,
  chapterNumber: number,
): Promise<ChapterContext> {
  // 1. Fetch the book with its complete outline
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      chapters: {
        where: { chapterNumber: { lt: chapterNumber } },
        orderBy: { chapterNumber: "asc" },
      },
      loreEntries: true,
    },
  });

  if (!book) {
    throw new Error(`Book ${bookId} not found`);
  }

  // 2. Parse the global outline
  const bookOutline: BookOutline = book.fullOutline
    ? JSON.parse(book.fullOutline as string)
    : { title: book.title, chapters: [] };

  // 3. Gather summaries of all previous chapters
  // These summaries are auto-generated after each chapter is written
  const previousChapterSummaries = book.chapters
    .filter((ch) => ch.summary)
    .map((ch) => ({
      chapterNumber: ch.chapterNumber,
      title: ch.title,
      summary: ch.summary!,
    }));

  // 4. Fetch the current chapter's scene beats
  const currentChapter = await prisma.chapter.findUnique({
    where: {
      bookId_chapterNumber: { bookId, chapterNumber },
    },
    include: {
      sceneBeats: {
        orderBy: { beatNumber: "asc" },
      },
    },
  });

  if (!currentChapter) {
    throw new Error(
      `Chapter ${chapterNumber} not found for book ${bookId}. ` +
        `Generate the outline first.`,
    );
  }

  const currentChapterBeats = currentChapter.sceneBeats.map((beat) => ({
    beatNumber: beat.beatNumber,
    heading: beat.heading,
  }));

  // 5. Match relevant lore entries via keyword overlap (lightweight RAG-lite)
  const relevantLore = matchRelevantLore(
    book.loreEntries,
    currentChapter,
    bookOutline,
    chapterNumber,
  );

  return {
    bookOutline,
    previousChapterSummaries,
    relevantLore,
    currentChapterBeats,
    genre: book.genre,
    mode: book.mode,
  };
}

/**
 * Lightweight relevance matching for lore/fact entries.
 * Matches entries whose key or category appears in the chapter title,
 * scene beat headings, or adjacent chapter outline sections.
 *
 * In the future, this can be upgraded to full embedding-based RAG.
 */
function matchRelevantLore(
  allLore: LoreEntry[],
  currentChapter: Chapter,
  bookOutline: BookOutline,
  chapterNumber: number,
): { category: string; key: string; content: string }[] {
  if (allLore.length === 0) return [];

  // Build a relevance text from the current chapter's metadata
  const chapterOutlineEntry = bookOutline.chapters.find(
    (c) => c.chapterNumber === chapterNumber,
  );
  const relevanceText = [
    currentChapter.title,
    ...(chapterOutlineEntry?.sceneBeats.map((b) => b.heading) ?? []),
  ]
    .join(" ")
    .toLowerCase();

  // Score each lore entry by keyword overlap
  const scored = allLore.map((entry) => {
    const entryText = `${entry.category} ${entry.key}`.toLowerCase();
    const entryWords = entryText.split(/\s+/);
    const relevanceWords = relevanceText.split(/\s+/);

    let score = 0;
    for (const word of entryWords) {
      if (word.length < 3) continue; // skip short words
      if (relevanceWords.includes(word)) {
        score += 1;
      }
      // Partial match
      for (const rWord of relevanceWords) {
        if (
          rWord.length >= 3 &&
          (rWord.includes(word) || word.includes(rWord))
        ) {
          score += 0.5;
        }
      }
    }
    return { entry, score };
  });

  // Return entries with any match, sorted by relevance score, top 10
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((s) => ({
      category: s.entry.category,
      key: s.entry.key,
      content: s.entry.content,
    }));
}

// ─── Prompt Building ─────────────────────────────────────────────────────────

/**
 * Builds the full user prompt for generating a chapter draft.
 * This is what gets sent to the AI alongside the system prompt.
 */
export function buildChapterDraftPrompt(context: ChapterContext): string {
  const {
    bookOutline,
    previousChapterSummaries,
    relevantLore,
    currentChapterBeats,
    genre,
    mode,
  } = context;

  const sections: string[] = [];

  // SECTION: Book identity
  sections.push(
    `BOOK: "${bookOutline.title}"`,
    `GENRE: ${genre} | MODE: ${mode}`,
    "",
  );

  // SECTION: Global outline (for structural awareness)
  sections.push("─── GLOBAL BOOK OUTLINE ───");
  for (const ch of bookOutline.chapters) {
    sections.push(
      `  Chapter ${ch.chapterNumber}: ${ch.title}` +
        (ch.sceneBeats.length > 0
          ? ` [${ch.sceneBeats.map((b) => b.heading).join(" → ")}]`
          : ""),
    );
  }
  sections.push("");

  // SECTION: Previous chapter summaries (sliding window)
  if (previousChapterSummaries.length > 0) {
    sections.push("─── PREVIOUS CHAPTER SUMMARIES (for continuity) ───");
    for (const ch of previousChapterSummaries) {
      sections.push(
        `  Chapter ${ch.chapterNumber}: ${ch.title}`,
        `  Summary: ${ch.summary}`,
        "",
      );
    }
  } else {
    sections.push("─── PREVIOUS CHAPTERS: None (this is Chapter 1) ───", "");
  }

  // SECTION: Relevant lore / fact sheet
  if (relevantLore.length > 0) {
    sections.push("─── RELEVANT LORE / FACT SHEET ───");
    for (const entry of relevantLore) {
      sections.push(
        `  [${entry.category}] ${entry.key}:`,
        `  ${entry.content}`,
        "",
      );
    }
  } else {
    sections.push("─── LORE/FACTS: None defined yet ───", "");
  }

  // SECTION: Current chapter scene beats (what to write)
  sections.push("─── SCENE BEATS FOR THIS CHAPTER ───");
  for (const beat of currentChapterBeats) {
    sections.push(`  Beat ${beat.beatNumber}: ${beat.heading}`);
  }
  sections.push("");

  // INSTRUCTION
  sections.push(
    "─── INSTRUCTION ───",
    "Write the complete prose for this chapter, following the scene beats above. " +
      "Maintain continuity with previous chapters. " +
      (genre === "FICTION"
        ? "Write vivid prose with sensory details, natural dialogue, and strong narrative voice."
        : genre === "CHILDRENS"
        ? "Use simple language and short sentences. Choose easy words that kids can understand. Keep paragraphs short. Use repetition and rhythm. Make the story fun and engaging for young readers."
        : "Write clear, authoritative, well-structured nonfiction with logical flow.") +
      " Do not summarize—write the full narrative text for each beat.",
  );

  return sections.join("\n");
}

/**
 * Builds a prompt for generating a chapter summary (used after draft completion).
 */
export function buildSummaryPrompt(
  chapterTitle: string,
  content: string,
): string {
  return `${SUMMARY_PROMPT}\n\nChapter Title: ${chapterTitle}\n\nChapter Content:\n${content}`;
}

/**
 * Builds a prompt for generating the full book outline from a concept.
 */
export function buildOutlinePrompt(
  concept: string,
  genre: string,
  mode: string,
  targetChapters: number = 12,
): string {
  return `${OUTLINE_GENERATOR_PROMPT}

Book Concept: ${concept}
Genre: ${genre}
Mode: ${mode}
Target Chapters: ${targetChapters}

Generate a complete hierarchical book outline. Each chapter should have 3-5 scene beats.
Output ONLY valid JSON — no other text.`;
}

// ─── Chapter Management ──────────────────────────────────────────────────────

/**
 * Save a generated chapter summary to the database (for the sliding window).
 */
export async function saveChapterSummary(
  chapterId: string,
  summary: string,
): Promise<void> {
  await prisma.chapter.update({
    where: { id: chapterId },
    data: {
      summary,
      status: "COMPLETE",
    },
  });
}

/**
 * Re-summarize all chapters for a book. Useful when chapters are edited
 * and summaries need to be regenerated.
 */
export async function regenerateAllSummaries(
  bookId: string,
  summarizerFn: (title: string, content: string) => Promise<string>,
): Promise<void> {
  const chapters = await prisma.chapter.findMany({
    where: { bookId },
    include: { sceneBeats: { orderBy: { beatNumber: "asc" } } },
    orderBy: { chapterNumber: "asc" },
  });

  for (const chapter of chapters) {
    const fullContent = chapter.sceneBeats.map((b) => b.content).join("\n\n");

    if (fullContent.trim()) {
      const summary = await summarizerFn(chapter.title, fullContent);
      await saveChapterSummary(chapter.id, summary);
    }
  }
}

/**
 * Estimate the total word count for a book.
 */
export async function getBookWordCount(bookId: string): Promise<number> {
  const chapters = await prisma.chapter.findMany({
    where: { bookId },
    include: { sceneBeats: true },
  });

  let totalWords = 0;
  for (const chapter of chapters) {
    for (const beat of chapter.sceneBeats) {
      totalWords += beat.content.split(/\s+/).filter(Boolean).length;
    }
  }
  return totalWords;
}

/**
 * Get progress statistics for a book.
 */
export async function getBookProgress(bookId: string): Promise<{
  totalChapters: number;
  completedChapters: number;
  totalBeats: number;
  completedBeats: number;
  wordCount: number;
}> {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      chapters: {
        include: { sceneBeats: true },
      },
    },
  });

  if (!book) throw new Error(`Book ${bookId} not found`);

  const totalChapters = book.chapters.length;
  const completedChapters = book.chapters.filter(
    (c) => c.status === "COMPLETE",
  ).length;
  const totalBeats = book.chapters.reduce(
    (sum, c) => sum + c.sceneBeats.length,
    0,
  );
  const completedBeats = book.chapters.reduce(
    (sum, c) =>
      sum + c.sceneBeats.filter((b) => b.status === "COMPLETE").length,
    0,
  );

  let wordCount = 0;
  for (const chapter of book.chapters) {
    for (const beat of chapter.sceneBeats) {
      wordCount += beat.content.split(/\s+/).filter(Boolean).length;
    }
  }

  return {
    totalChapters,
    completedChapters,
    totalBeats,
    completedBeats,
    wordCount,
  };
}
