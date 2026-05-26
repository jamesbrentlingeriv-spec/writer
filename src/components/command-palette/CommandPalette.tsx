"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Wand2,
  PenLine,
  Sparkles,
  Loader2,
  Zap,
  FileText,
} from "lucide-react";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  bookId: string;
  chapterId?: string;
  genre: string;
}

interface Command {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  action: "expand" | "rewrite" | "summarize" | "next_scene" | "continue";
  promptBuilder: (selectedText: string) => string;
}

export function CommandPalette({
  open,
  onClose,
  genre,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedText, setSelectedText] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedContent, setGeneratedContent] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Read currently selected text from the editor on open
  useEffect(() => {
    if (!open) return;

    const id = setTimeout(() => {
      const selection = window.getSelection();
      setSelectedText(selection?.toString() || "");
      setQuery("");
      setSelectedIndex(0);
      setGeneratedContent("");
      inputRef.current?.focus();
    }, 0);

    return () => clearTimeout(id);
  }, [open]);

  const commands: Command[] = [
    {
      id: "expand",
      label: "Expand Prose",
      description: "Add detail, sensory description, and depth to the selected text",
      icon: <Wand2 className="w-4 h-4" />,
      action: "expand" as const,
      promptBuilder: (text: string) =>
        `Expand the following text with more detail, sensory description, and depth. Double or triple the length while maintaining quality and pacing. Add vivid imagery, internal monologue (for fiction), or supporting examples (for nonfiction).\n\nText to expand:\n${text}`,
    },
    {
      id: "rewrite",
      label: "Rewrite Style",
      description: "Rewrite the selected text in a different style or tone",
      icon: <Sparkles className="w-4 h-4" />,
      action: "rewrite" as const,
      promptBuilder: (text: string) =>
        `Rewrite the following text. Improve the prose quality, vary sentence structure, and make it more engaging while preserving the core meaning.\n\nText to rewrite:\n${text}`,
    },
    {
      id: "summarize",
      label: "Summarize",
      description: "Create a concise summary of the selected text",
      icon: <FileText className="w-4 h-4" />,
      action: "summarize" as const,
      promptBuilder: (text: string) =>
        `Summarize the following text concisely. Capture key points and essential information.\n\nText to summarize:\n${text}`,
    },
    {
      id: "next_scene",
      label: "Generate Next Scene",
      description: "Continue the narrative with the next logical scene beat",
      icon: <Zap className="w-4 h-4" />,
      action: "next_scene" as const,
      promptBuilder: (text: string) =>
        `Based on the following text, write the next scene. Continue the narrative naturally with consistent tone and style. Write vivid prose.\n\nPrevious text:\n${text}\n\nWrite the next scene:`,
    },
    {
      id: "continue",
      label: "Continue Writing",
      description: "Continue from where the selected text leaves off",
      icon: <PenLine className="w-4 h-4" />,
      action: "continue" as const,
      promptBuilder: (text: string) =>
        `Continue writing from where the following text ends. Maintain the same tone, style, and narrative voice. Write the next 300-500 words.\n\nText:\n${text}\n\nContinue from here:`,
    },
  ];

  const filteredCommands = commands.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(query.toLowerCase()) ||
      cmd.description.toLowerCase().includes(query.toLowerCase())
  );

  // Clamp selected index when list shrinks
  const effectiveIndex = Math.min(selectedIndex, Math.max(0, filteredCommands.length - 1));
  const selectedCommand = filteredCommands[effectiveIndex];

  const executeCommand = useCallback(
    async (command: Command) => {
      if (isGenerating) return;
      setIsGenerating(true);
      setGeneratedContent("");

      const prompt = command.promptBuilder(
        selectedText || "Write engaging prose for this section."
      );

      try {
        const response = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "OPENROUTER",
            messages: [
              {
                role: "user",
                content: `You are writing a ${genre === "FICTION" ? "fiction" : genre === "CHILDRENS" ? "children's" : "nonfiction"} book. ${genre === "CHILDRENS" ? "Use simple language and short sentences. " : ""}\n\n${prompt}`,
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
                setGeneratedContent(accumulated);
              }
            } catch {
              continue;
            }
          }
        }
      } catch (err) {
        console.error("Command generation failed:", err);
        setGeneratedContent("Generation failed. Check your OpenRouter API key and internet connection.");
      } finally {
        setIsGenerating(false);
      }
    },
    [selectedText, genre, isGenerating]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        Math.min(prev + 1, filteredCommands.length - 1)
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selectedCommand) {
        executeCommand(selectedCommand);
      }
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generatedContent).catch(() => {
      // clipboard API may fail in some environments
    });
    alert("Copied to clipboard! Paste it into the editor.");
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-neutral-800">
          <div className="flex items-center gap-2 text-neutral-500 text-sm mb-1">
            <Sparkles className="w-4 h-4" />
            AI Command Palette
          </div>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              selectedText
                ? `AI action on \u201C${selectedText.slice(0, 60)}${selectedText.length > 60 ? "..." : ""}\u201D...`
                : "Type a command or select one below..."
            }
            className="w-full px-3 py-2 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-emerald-500 text-sm"
          />
        </div>

        {!generatedContent && !isGenerating && (
          <div className="max-h-64 overflow-y-auto p-2">
            {filteredCommands.length === 0 ? (
              <p className="px-3 py-4 text-sm text-neutral-600 text-center">
                No commands matching &ldquo;{query}&rdquo;
              </p>
            ) : (
              filteredCommands.map((cmd, index) => (
                <button
                  key={cmd.id}
                  onClick={() => executeCommand(cmd)}
                  className={`w-full text-left px-3 py-3 rounded-lg transition-colors flex items-start gap-3 ${
                    index === effectiveIndex
                      ? "bg-emerald-900/30 border border-emerald-800/50"
                      : "hover:bg-neutral-800"
                  }`}
                >
                  <div className="p-1.5 rounded-lg bg-neutral-800 text-emerald-400 shrink-0 mt-0.5">
                    {cmd.icon}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-neutral-200">
                      {cmd.label}
                    </div>
                    <div className="text-xs text-neutral-500 mt-0.5">
                      {cmd.description}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {(isGenerating || generatedContent) && (
          <div className="p-4 max-h-80 overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs text-neutral-500 flex items-center gap-1.5">
                {isGenerating ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3 h-3 text-emerald-400" />
                    Result
                  </>
                )}
              </span>
              {generatedContent && !isGenerating && (
                <button
                  onClick={copyToClipboard}
                  className="text-xs px-3 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-neutral-200 transition-colors"
                >
                  Copy to Clipboard
                </button>
              )}
            </div>
            <div className="text-neutral-300 font-serif whitespace-pre-wrap text-sm leading-relaxed">
              {generatedContent || (
                <span className="text-neutral-600 italic">
                  AI is generating content...
                </span>
              )}
            </div>
          </div>
        )}

        <div className="px-4 py-2 border-t border-neutral-800 flex items-center justify-between text-[10px] text-neutral-600">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1 py-0.5 rounded bg-neutral-800">&#8593;&#8595;</kbd> Navigate
            </span>
            <span>
              <kbd className="px-1 py-0.5 rounded bg-neutral-800">Enter</kbd> Execute
            </span>
          </div>
          <span>
            <kbd className="px-1 py-0.5 rounded bg-neutral-800">Esc</kbd> Close
          </span>
        </div>
      </div>
    </div>
  );
}