"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  BookOpen,
  Loader2,
  ArrowLeft,
  Download,
  Sparkles,
  ChevronRight,
  ChevronDown,
  PanelRight,
  PanelRightClose,
  Layers,
  Wand2,
  Check,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BookEditor } from "@/components/editor/BookEditor";
import { BookSidebar } from "@/components/sidebar/BookSidebar";
import { CommandPalette } from "@/components/command-palette/CommandPalette";

interface BookWithChapters {
  id: string;
  title: string;
  subtitle: string | null;
  genre: string;
  mode: string;
  fullOutline: string | null;
  chapters: ChapterWithBeats[];
  loreEntries: LoreEntry[];
}

interface ChapterWithBeats {
  id: string;
  chapterNumber: number;
  title: string;
  summary: string | null;
  status: string;
  sceneBeats: SceneBeat[];
}

interface SceneBeat {
  id: string;
  beatNumber: number;
  heading: string;
  content: string;
  status: string;
}

interface LoreEntry {
  id: string;
  category: string;
  key: string;
  content: string;
}

interface WriteProgress {
  active: boolean;
  currentChapter?: number;
  currentBeat?: number;
  chapterTitle?: string;
  beatHeading?: string;
  totalChapters?: number;
  totalBeats?: number;
  statusText?: string;
}

interface OutlineChapter {
  chapterNumber: number;
  title: string;
  sceneBeats?: { beatNumber: number; heading: string }[];
}

interface BookOutline {
  title: string;
  chapters: OutlineChapter[];
}

export default function BookEditorPage() {
  const params = useParams();
  const router = useRouter();
  const bookId = params.id as string;

  const [book, setBook] = useState<BookWithChapters | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedChapter, setSelectedChapter] = useState(1);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [outlineExpanded, setOutlineExpanded] = useState(true);
  const [showConceptModal, setShowConceptModal] = useState(false);
  const [generatingOutline, setGeneratingOutline] = useState(false);
  const [writeProgress, setWriteProgress] = useState<WriteProgress>({
    active: false,
  });
  const [outlineConfirmed, setOutlineConfirmed] = useState(false);
  const didFetch = useRef(false);

  useEffect(() => {
    if (didFetch.current) return;
    didFetch.current = true;

    const fetchBook = async () => {
      try {
        const res = await fetch(`/api/books/${bookId}`);
        if (res.ok) {
          const data = await res.json();
          setBook(data);
        }
      } catch (err) {
        console.error("Failed to fetch book:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchBook();
  }, [bookId]);

  // Keyboard shortcut for command palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const generateOutline = async (concept: string) => {
    setGeneratingOutline(true);
    try {
      const res = await fetch(`/api/books/${bookId}/outline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concept, targetChapters: 12 }),
      });
      if (res.ok) {
        const updatedBook = await res.json();
        setBook(updatedBook);
        setOutlineConfirmed(false);
        if (updatedBook.chapters.length > 0) {
          setSelectedChapter(updatedBook.chapters[0].chapterNumber);
        }
      } else {
        const err = await res.json();
        alert(`Failed to generate outline: ${err.error}`);
      }
    } catch (err) {
      console.error("Outline generation failed:", err);
      alert("Failed to generate outline. Check your OpenRouter API key and internet connection.");
    } finally {
      setGeneratingOutline(false);
      setShowConceptModal(false);
    }
  };

  const writeFullBook = async () => {
    setWriteProgress({ active: true, statusText: "Starting..." });
    setOutlineConfirmed(true);

    try {
      const response = await fetch(`/api/books/${bookId}/write`, {
        method: "POST",
      });

      if (!response.ok) {
        const err = await response.json();
        alert(`Failed to write book: ${err.error}`);
        setWriteProgress({ active: false });
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error("No stream reader");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === "data: [DONE]") continue;

          try {
            const jsonStr = trimmed.startsWith("data: ")
              ? trimmed.slice(6)
              : trimmed;
            const data = JSON.parse(jsonStr);

            if (data.type === "error") {
              setWriteProgress((prev) => ({
                ...prev,
                statusText: `Error: ${data.error}`,
              }));
              continue;
            }

            if (data.type === "chapter_start") {
              setWriteProgress((prev) => ({
                ...prev,
                currentChapter: data.chapterNumber,
                chapterTitle: data.chapterTitle,
                totalChapters: data.totalChapters,
                statusText: `Writing Chapter ${data.chapterNumber}: ${data.chapterTitle}...`,
              }));
            }

            if (data.type === "beat_start") {
              setWriteProgress((prev) => ({
                ...prev,
                currentBeat: data.beatNumber,
                beatHeading: data.beatHeading,
                totalBeats: data.totalBeats,
                statusText: `Chapter ${data.chapterNumber} - Beat ${data.beatNumber}: ${data.beatHeading}...`,
              }));
            }

            if (data.type === "chapter_done") {
              setWriteProgress((prev) => ({
                ...prev,
                currentBeat: undefined,
                beatHeading: undefined,
                statusText: `Chapter ${data.chapterNumber} complete!`,
              }));
            }

            if (data.type === "complete") {
              setWriteProgress((prev) => ({
                ...prev,
                active: false,
                statusText: "Book complete!",
              }));
              // Refresh book data
              const res = await fetch(`/api/books/${bookId}`);
              if (res.ok) {
                const refreshed = await res.json();
                setBook(refreshed);
              }
            }
          } catch {
            continue;
          }
        }
      }
    } catch (err) {
      console.error("Full book write failed:", err);
      setWriteProgress({
        active: false,
        statusText: "Write failed. Check your connection.",
      });
    }
  };

  const handleExport = async (format: "docx" | "epub") => {
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId, format }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download =
          format === "docx"
            ? `${book?.title || "book"}.docx`
            : `${book?.title || "book"}.epub`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        alert("Export failed. Make sure chapters have content.");
      }
    } catch (err) {
      console.error("Export failed:", err);
      alert("Export failed.");
    }
  };

  const getCurrentChapter = (): ChapterWithBeats | undefined => {
    return book?.chapters.find((c) => c.chapterNumber === selectedChapter);
  };

  const refreshBook = async () => {
    try {
      const res = await fetch(`/api/books/${bookId}`);
      if (res.ok) {
        const data = await res.json();
        setBook(data);
      }
    } catch (err) {
      console.error("Failed to refresh book:", err);
    }
  };

  // Parse the outline for display
  const parsedOutline: BookOutline | null = book?.fullOutline
    ? (JSON.parse(book.fullOutline) as BookOutline)
    : null;

  // Check if any chapter has content
  const hasContent = book?.chapters.some((c) =>
    c.sceneBeats.some((b) => b.content.trim().length > 0)
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-10 h-10 animate-spin text-emerald-500" />
      </div>
    );
  }

  if (!book) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <p className="text-neutral-400 text-lg">Book not found.</p>
        <Button
          onClick={() => router.push("/")}
          className="bg-emerald-600 hover:bg-emerald-500"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>
      </div>
    );
  }

  const currentChapter = getCurrentChapter();

  return (
    <div className="h-screen flex flex-col bg-neutral-950">
      <header className="h-12 border-b border-neutral-800 flex items-center px-4 gap-3 shrink-0 bg-neutral-950/80 backdrop-blur-sm">
        <button
          onClick={() => router.push("/")}
          className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 transition-colors"
          aria-label="Back to dashboard"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 min-w-0 flex-1">
          <BookOpen className="w-5 h-5 text-emerald-400 shrink-0" />
          <h1 className="font-semibold text-neutral-200 truncate">
            {book.title}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative group">
            <Button
              size="sm"
              variant="outline"
              className="border-neutral-700 text-neutral-300 hover:bg-neutral-800 gap-1.5 text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </Button>
            <div className="absolute right-0 top-full mt-1 w-36 bg-neutral-800 border border-neutral-700 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
              <button
                onClick={() => handleExport("docx")}
                className="w-full text-left px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-700 rounded-t-lg"
              >
                .docx (Word)
              </button>
              <button
                onClick={() => handleExport("epub")}
                className="w-full text-left px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-700 rounded-b-lg"
              >
                .epub (E-Book)
              </button>
            </div>
          </div>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => setCommandPaletteOpen(true)}
            className="text-neutral-500 hover:text-neutral-300 gap-1.5 text-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <kbd className="hidden sm:inline px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 text-[10px]">
              &#8984;K
            </kbd>
          </Button>

          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 transition-colors"
            aria-label="Toggle sidebar"
          >
            {sidebarOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRight className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        <aside className="w-64 border-r border-neutral-800 overflow-y-auto shrink-0 bg-neutral-900/50">
          <div className="p-4">
            <button
              onClick={() => setOutlineExpanded(!outlineExpanded)}
              className="flex items-center gap-2 text-sm font-semibold text-neutral-300 hover:text-neutral-100 w-full"
            >
              {outlineExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
              <Layers className="w-4 h-4" />
              Chapters
            </button>
          </div>

          {outlineExpanded && (
            <div className="px-2 pb-4 space-y-0.5">
              {book.chapters.map((chapter) => (
                <button
                  key={chapter.id}
                  onClick={() => setSelectedChapter(chapter.chapterNumber)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                    selectedChapter === chapter.chapterNumber
                      ? "bg-emerald-900/40 text-emerald-300 border border-emerald-800/50"
                      : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-neutral-600">
                      {chapter.chapterNumber}.
                    </span>
                    <span className="truncate">{chapter.title}</span>
                  </div>
                  {chapter.status === "COMPLETE" && (
                    <div className="mt-1 ml-6 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  )}
                  {chapter.status === "DRAFTING" && (
                    <div className="mt-1 ml-6 w-1.5 h-1.5 rounded-full bg-amber-500" />
                  )}
                </button>
              ))}
            </div>
          )}
        </aside>

        <main className="flex-1 overflow-y-auto bg-neutral-950">
          {!book.fullOutline ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-6">
              <Wand2 className="w-16 h-16 text-neutral-700 mb-6" />
              <h2 className="text-2xl font-bold text-neutral-300 mb-3">
                {"Let's Build Your Book"}
              </h2>
              <p className="text-neutral-500 max-w-md mb-8">
                First, generate the book outline. The AI will create a
                hierarchical structure: chapters and scene beats tailored to{" "}
                {book.genre === "FICTION" ? "your story" : book.genre === "CHILDRENS" ? "your children's book" : "your topic"}.
              </p>
              <Button
                onClick={() => setShowConceptModal(true)}
                disabled={generatingOutline}
                className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
              >
                {generatingOutline ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Wand2 className="w-5 h-5" />
                )}
                Generate Book Outline
              </Button>
            </div>
          ) : writeProgress.active || (parsedOutline && !outlineConfirmed && !hasContent) ? (
            <div className="max-w-2xl mx-auto px-8 py-12">
              {/* Show outline preview + confirmation */}
              {parsedOutline && !writeProgress.active && (
                <>
                  <div className="mb-8">
                    <h2 className="text-2xl font-bold text-neutral-100 mb-2">
                      Book Outline
                    </h2>
                    <p className="text-neutral-500 text-sm">
                      Here is the outline the AI generated. Review it, then
                      decide if you want to write the full book.
                    </p>
                  </div>

                  <div className="space-y-3 mb-8">
                    {parsedOutline.chapters.map((ch) => (
                      <div
                        key={ch.chapterNumber}
                        className="border border-neutral-800 rounded-xl p-4 bg-neutral-900/50"
                      >
                        <h3 className="font-semibold text-neutral-200 mb-2">
                          Chapter {ch.chapterNumber}: {ch.title}
                        </h3>
                        {ch.sceneBeats && ch.sceneBeats.length > 0 && (
                          <div className="space-y-1">
                            {ch.sceneBeats.map((beat) => (
                              <div
                                key={beat.beatNumber}
                                className="flex items-start gap-2 text-sm"
                              >
                                <span className="text-emerald-500 mt-0.5 shrink-0">
                                  &#9656;
                                </span>
                                <span className="text-neutral-400">
                                  {beat.heading}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 mb-8">
                    <div className="flex items-start gap-3">
                      <AlertCircle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-neutral-200 font-medium mb-2">
                          Does this outline look good?
                        </p>
                        <p className="text-neutral-500 text-sm">
                          If you approve, the AI will write every chapter and
                          scene beat automatically. This may take a few minutes.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Button
                      onClick={writeFullBook}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2 flex-1"
                    >
                      <Wand2 className="w-4 h-4" />
                      Yes, Write the Full Book
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setShowConceptModal(true)}
                      className="border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                    >
                      No, Try Again
                    </Button>
                  </div>
                </>
              )}

              {/* Show writing progress */}
              {writeProgress.active && (
                <div className="flex flex-col items-center justify-center py-16">
                  <div className="relative mb-8">
                    <Loader2 className="w-16 h-16 animate-spin text-emerald-500" />
                    {writeProgress.currentChapter &&
                      writeProgress.totalChapters && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="text-xs font-bold text-emerald-400">
                            {writeProgress.currentChapter}/
                            {writeProgress.totalChapters}
                          </span>
                        </div>
                      )}
                  </div>
                  <h3 className="text-xl font-bold text-neutral-200 mb-4">
                    Writing Your Book
                  </h3>
                  <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 w-full max-w-md">
                    <div className="flex items-center gap-3">
                      {writeProgress.beatHeading ? (
                        <Loader2 className="w-5 h-5 animate-spin text-amber-400 shrink-0" />
                      ) : writeProgress.currentChapter ? (
                        <Check className="w-5 h-5 text-emerald-400 shrink-0" />
                      ) : null}
                      <div className="text-sm text-neutral-300">
                        {writeProgress.statusText}
                      </div>
                    </div>
                    {writeProgress.chapterTitle && (
                      <div className="mt-3 pt-3 border-t border-neutral-800">
                        <div className="flex items-center justify-between text-xs text-neutral-500">
                          <span>
                            Chapter {writeProgress.currentChapter} of{" "}
                            {writeProgress.totalChapters}
                          </span>
                          {writeProgress.currentBeat &&
                            writeProgress.totalBeats && (
                              <span>
                                Beat {writeProgress.currentBeat} of{" "}
                                {writeProgress.totalBeats}
                              </span>
                            )}
                        </div>
                        {writeProgress.totalChapters && (
                          <div className="mt-2 w-full bg-neutral-800 rounded-full h-1.5">
                            <div
                              className="bg-emerald-500 h-1.5 rounded-full transition-all duration-300"
                              style={{
                                width: `${
                                  ((writeProgress.currentChapter || 1) - 1) /
                                  writeProgress.totalChapters *
                                  100
                                }%`,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : currentChapter ? (
            <div className="h-full flex flex-col">
              <div className="px-6 py-3 border-b border-neutral-800 flex items-center justify-between bg-neutral-900/30">
                <span className="text-sm text-neutral-400">
                  Editing Chapter {currentChapter.chapterNumber}:{" "}
                  {currentChapter.title}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => handleExport("docx")}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export as .docx
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleExport("epub")}
                    variant="outline"
                    className="border-emerald-700 text-emerald-400 hover:bg-emerald-900/30 gap-1.5 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export as .epub
                  </Button>
                </div>
              </div>
              <BookEditor
                bookId={bookId}
                chapter={currentChapter}
                genre={book.genre}
                onChapterUpdated={(updated: ChapterWithBeats) => {
                  setBook((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      chapters: prev.chapters.map((c) =>
                        c.id === updated.id ? updated : c
                      ),
                    };
                  });
                }}
              />
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-neutral-600">
              Select a chapter from the left sidebar.
            </div>
          )}
        </main>

        {sidebarOpen && (
          <BookSidebar
            bookId={bookId}
            loreEntries={book.loreEntries}
            genre={book.genre}
            onLoreUpdated={refreshBook}
          />
        )}
      </div>

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        bookId={bookId}
        chapterId={currentChapter?.id}
        genre={book.genre}
      />

      {showConceptModal && (
        <ConceptModal
          onClose={() => setShowConceptModal(false)}
          onSubmit={generateOutline}
          loading={generatingOutline}
          genre={book.genre}
        />
      )}
    </div>
  );
}

function ConceptModal({
  onClose,
  onSubmit,
  loading,
  genre,
}: {
  onClose: () => void;
  onSubmit: (concept: string) => void;
  loading: boolean;
  genre: string;
}) {
  const [concept, setConcept] = useState("");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-8 w-full max-w-lg shadow-2xl">
        <h2 className="text-2xl font-bold mb-2">Generate Book Outline</h2>
        <p className="text-neutral-400 text-sm mb-6">
          Describe your{" "}
          {genre === "FICTION" ? "story concept" : genre === "CHILDRENS" ? "children's book idea" : "book topic"} in detail.
          The AI will generate a full chapter-by-chapter outline.
        </p>

        <textarea
          value={concept}
          onChange={(e) => setConcept(e.target.value)}
          placeholder={
            genre === "FICTION"
              ? "e.g., A cyberpunk noir set in Neo-Tokyo 2089. A washed-up detective discovers a conspiracy that blurs the line between human consciousness and AI..."
              : genre === "CHILDRENS"
              ? "e.g., A friendly raccoon named Rascal learns how to make friends in the big forest. Teaches kids about kindness and sharing..."
              : "e.g., A comprehensive guide to distributed systems architecture, covering CAP theorem, consensus algorithms, and real-world patterns at scale..."
          }
          rows={6}
          className="w-full px-4 py-3 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-emerald-500 transition-colors resize-none"
        />

        <div className="flex justify-end gap-3 mt-6">
          <Button
            variant="outline"
            onClick={onClose}
            className="border-neutral-700 text-neutral-300 hover:bg-neutral-800"
          >
            Cancel
          </Button>
          <Button
            onClick={() => concept.trim() && onSubmit(concept.trim())}
            disabled={!concept.trim() || loading}
            className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4" />
            )}
            Generate Outline
          </Button>
        </div>
      </div>
    </div>
  );
}