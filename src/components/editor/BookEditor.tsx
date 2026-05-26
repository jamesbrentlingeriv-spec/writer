"use client";

import { useState, useCallback, useRef } from "react";
import { Loader2, Wand2, Check } from "lucide-react";

interface SceneBeat {
  id: string;
  beatNumber: number;
  heading: string;
  content: string;
  status: string;
}

interface ChapterWithBeats {
  id: string;
  chapterNumber: number;
  title: string;
  summary: string | null;
  status: string;
  sceneBeats: SceneBeat[];
}

interface BookEditorProps {
  bookId: string;
  chapter: ChapterWithBeats;
  genre: string;
  onChapterUpdated: (chapter: ChapterWithBeats) => void;
}

export function BookEditor({
  bookId,
  chapter,
  genre,
  onChapterUpdated,
}: BookEditorProps) {
  const [selectedBeatIndex, setSelectedBeatIndex] = useState<number>(0);
  const [editingContent, setEditingContent] = useState<string>(
    chapter.sceneBeats[0]?.content ?? ""
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedIndicator, setSavedIndicator] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentBeat = chapter.sceneBeats[selectedBeatIndex];

  const handleBeatSelect = useCallback(
    (index: number) => {
      setSelectedBeatIndex(index);
      setEditingContent(chapter.sceneBeats[index]?.content ?? "");
    },
    [chapter.sceneBeats]
  );

  // Auto-save with debounce
  const handleContentChange = useCallback(
    (content: string) => {
      setEditingContent(content);

      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }

      saveTimerRef.current = setTimeout(async () => {
        const beat = chapter.sceneBeats[selectedBeatIndex];
        if (!beat) return;

        setIsSaving(true);
        try {
          const res = await fetch(`/api/books/${bookId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ beatId: beat.id, content }),
          });

          if (!res.ok) throw new Error("Save failed");

          setSavedIndicator(true);
          setTimeout(() => setSavedIndicator(false), 2000);

          const updatedBeats = chapter.sceneBeats.map((b, i) =>
            i === selectedBeatIndex ? { ...b, content } : b
          );
          onChapterUpdated({ ...chapter, sceneBeats: updatedBeats });
        } catch (err) {
          console.error("Auto-save failed:", err);
        } finally {
          setIsSaving(false);
        }
      }, 1000);
    },
    [selectedBeatIndex, chapter, bookId, onChapterUpdated]
  );

  // Generate prose for the current beat via AI streaming
  const generateBeatContent = useCallback(async () => {
    if (!currentBeat) return;

    try {
      const updatedBeats = chapter.sceneBeats.map((b, i) =>
        i === selectedBeatIndex ? { ...b, status: "GENERATING" } : b
      );
      onChapterUpdated({ ...chapter, sceneBeats: updatedBeats });

      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "OPENROUTER",
          messages: [
            {
              role: "user",
              content: `Write the prose for the following scene beat from a ${genre === "FICTION" ? "fiction" : genre === "CHILDRENS" ? "children's" : "nonfiction"} book. Use simple language and short sentences. Write vivid, detailed prose. Do not summarize.\n\nChapter: ${chapter.chapterNumber}. ${chapter.title}\nScene Beat: ${currentBeat.heading}\n\nWrite the complete prose for this beat now:`,
            },
          ],
          stream: true,
          maxTokens: 2048,
        }),
      });

      if (!response.ok) throw new Error("Generation failed");

      const reader = response.body?.getReader();
      if (!reader) throw new Error("No stream reader");

      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === "data: [DONE]") continue;

          try {
            const jsonStr = trimmed.startsWith("data: ")
              ? trimmed.slice(6)
              : trimmed;
            const parsed = JSON.parse(jsonStr);
            if (parsed.content) {
              accumulated += parsed.content;
              setEditingContent(accumulated);
            }
          } catch {
            continue;
          }
        }
      }

      handleContentChange(accumulated);

      const finalBeats = chapter.sceneBeats.map((b, i) =>
        i === selectedBeatIndex
          ? { ...b, content: accumulated, status: "COMPLETE" }
          : b
      );
      onChapterUpdated({ ...chapter, sceneBeats: finalBeats });
    } catch (err) {
      console.error("Generation failed:", err);
      alert("Generation failed. Check your OpenRouter API key and internet connection.");
    }
  }, [currentBeat, chapter, selectedBeatIndex, genre, onChapterUpdated, handleContentChange]);

  if (!currentBeat) {
    return (
      <div className="flex items-center justify-center h-full text-neutral-600">
        No scene beat selected.
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-8 py-12">
      <div className="mb-10 pb-8 border-b border-neutral-800">
        <div className="flex items-center justify-between mb-4">
          <div className="text-xs font-mono text-neutral-600 uppercase tracking-widest">
            Chapter {chapter.chapterNumber}
          </div>
          <div className="flex items-center gap-2">
            {isSaving && (
              <span className="text-xs text-neutral-500 flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Saving...
              </span>
            )}
            {savedIndicator && !isSaving && (
              <span className="text-xs text-emerald-500 flex items-center gap-1">
                <Check className="w-3 h-3" />
                Saved
              </span>
            )}
          </div>
        </div>
        <h2 className="text-3xl font-bold text-neutral-100 mb-2">
          {chapter.title}
        </h2>
        {chapter.summary && (
          <p className="text-sm text-neutral-500 italic mt-2">
            Summary: {chapter.summary}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 mb-8 overflow-x-auto pb-2">
        {chapter.sceneBeats.map((beat, index) => (
          <button
            key={beat.id}
            onClick={() => handleBeatSelect(index)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              selectedBeatIndex === index
                ? "bg-emerald-900/40 text-emerald-300 border border-emerald-800/50"
                : "bg-neutral-900 text-neutral-500 border border-neutral-800 hover:border-neutral-700 hover:text-neutral-400"
            }`}
          >
            {beat.beatNumber}.{" "}
            {beat.heading.length > 25
              ? beat.heading.slice(0, 25) + "..."
              : beat.heading}
            {beat.status === "COMPLETE" && (
              <span className="ml-1.5 text-emerald-500">&#10003;</span>
            )}
            {beat.status === "GENERATING" && (
              <Loader2 className="ml-1.5 w-3 h-3 inline animate-spin text-amber-500" />
            )}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-lg font-semibold text-neutral-200">
            {currentBeat.heading}
          </h3>
          <p className="text-xs text-neutral-600 mt-0.5">
            Beat {currentBeat.beatNumber} of {chapter.sceneBeats.length}
          </p>
        </div>
        <button
          onClick={generateBeatContent}
          disabled={currentBeat.status === "GENERATING"}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
        >
          {currentBeat.status === "GENERATING" ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4" />
              Generate Prose
            </>
          )}
        </button>
      </div>

      <div className="relative">
        <textarea
          value={editingContent}
          onChange={(e) => handleContentChange(e.target.value)}
          placeholder={`Write or generate the prose for \u201C${currentBeat.heading}\u201D...\n\nTip: Press the \u201CGenerate Prose\u201D button to have AI write this scene beat.`}
          rows={Math.max(20, editingContent.split("\n").length + 5)}
          className="w-full px-6 py-5 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-200 placeholder-neutral-600 focus:outline-none focus:border-emerald-700/50 focus:ring-1 focus:ring-emerald-700/30 transition-all resize-none font-serif text-base leading-relaxed"
        />

        {editingContent.length === 0 && (
          <div className="absolute bottom-4 left-6 text-xs text-neutral-600">
            Press{" "}
            <kbd className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 text-[10px]">
              &#8984;K
            </kbd>{" "}
            for AI commands
          </div>
        )}
      </div>

      <div className="mt-3 text-xs text-neutral-600 text-right">
        {editingContent.split(/\s+/).filter(Boolean).length} words
      </div>
    </div>
  );
}