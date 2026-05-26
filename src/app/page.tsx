"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Plus,
  Trash2,
  FileText,
  Loader2,
  BookMarked,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface BookSummary {
  id: string;
  title: string;
  subtitle: string | null;
  genre: string;
  mode: string;
  updatedAt: string;
  _count: {
    chapters: number;
    loreEntries: number;
  };
}

export default function DashboardPage() {
  const router = useRouter();
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const didFetch = useRef(false);

  useEffect(() => {
    if (didFetch.current) return;
    didFetch.current = true;

    const fetchBooks = async () => {
      try {
        const res = await fetch("/api/books");
        if (res.ok) {
          const data = await res.json();
          setBooks(data);
        }
      } catch (err) {
        console.error("Failed to fetch books:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchBooks();
  }, []);

  const deleteBook = async (id: string) => {
    if (!confirm("Delete this book and all its chapters?")) return;
    try {
      await fetch(`/api/books/${id}`, { method: "DELETE" });
      setBooks((prev) => prev.filter((b) => b.id !== id));
    } catch (err) {
      console.error("Failed to delete book:", err);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-6 py-16">
      <div className="mb-12">
        <h1 className="text-4xl font-bold tracking-tight flex items-center gap-3">
          <BookOpen className="w-9 h-9 text-emerald-400" />
          Visus Scribe
        </h1>
        <p className="mt-3 text-neutral-400 text-lg max-w-xl">
          A private, uncensored AI book studio. Generate full-length fiction and
          nonfiction manuscripts with absolute creative freedom.
        </p>
      </div>

      <div className="flex items-center justify-between mb-8">
        <h2 className="text-xl font-semibold text-neutral-200">Your Books</h2>
        <Button
          onClick={() => setShowCreateModal(true)}
          className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
        >
          <Plus className="w-4 h-4" />
          New Book
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-neutral-500" />
        </div>
      ) : books.length === 0 ? (
        <div className="text-center py-20 border border-dashed border-neutral-800 rounded-xl">
          <BookMarked className="w-12 h-12 text-neutral-600 mx-auto mb-4" />
          <p className="text-neutral-500 text-lg">No books yet.</p>
          <p className="text-neutral-600 mt-1">
            Create your first book to get started.
          </p>
          <Button
            onClick={() => setShowCreateModal(true)}
            className="mt-6 bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
          >
            <Plus className="w-4 h-4" />
            Create Your First Book
          </Button>
        </div>
      ) : (
        <div className="grid gap-4">
          {books.map((book) => (
            <div
              key={book.id}
              className="group flex items-center justify-between p-5 rounded-xl border border-neutral-800 bg-neutral-900/50 hover:bg-neutral-900 hover:border-neutral-700 transition-all cursor-pointer"
              onClick={() => router.push(`/book/${book.id}`)}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3">
                  <FileText className="w-5 h-5 text-emerald-500 shrink-0" />
                  <div>
                    <h3 className="font-semibold text-neutral-100 truncate">
                      {book.title}
                    </h3>
                    {book.subtitle && (
                      <p className="text-sm text-neutral-500 truncate">
                        {book.subtitle}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 mt-2 ml-8">
                  <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
                    {book.genre}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
                    {book.mode.replace(/_/g, " ")}
                  </span>
                  <span className="text-xs text-neutral-600">
                    {book._count.chapters} chapter
                    {book._count.chapters !== 1 ? "s" : ""}
                  </span>
                  <span className="text-xs text-neutral-600">
                    {book._count.loreEntries} lore entr
                    {book._count.loreEntries !== 1 ? "ies" : "y"}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteBook(book.id);
                  }}
                  className="p-2 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-red-900/50 hover:text-red-400 text-neutral-600 transition-all"
                  title="Delete book"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <ArrowRight className="w-5 h-5 text-neutral-600 group-hover:text-neutral-400 transition-colors" />
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreateModal && (
        <CreateBookModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(id) => {
            setShowCreateModal(false);
            router.push(`/book/${id}`);
          }}
        />
      )}
    </div>
  );
}

function CreateBookModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [genre, setGenre] = useState("FICTION");
  const [mode, setMode] = useState("NOVEL");
  const [creating, setCreating] = useState(false);

  // Reset mode when genre changes to a valid default
  const handleGenreChange = (newGenre: string) => {
    setGenre(newGenre);
    if (newGenre === "FICTION") setMode("NOVEL");
    else if (newGenre === "NONFICTION") setMode("TECHNICAL_GUIDE");
    else if (newGenre === "CHILDRENS") setMode("PICTURE_BOOK");
  };

  const handleCreate = async () => {
    if (!title.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          subtitle: subtitle || null,
          genre,
          mode,
        }),
      });
      if (res.ok) {
        const book = await res.json();
        onCreated(book.id);
      }
    } catch (err) {
      console.error("Failed to create book:", err);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-8 w-full max-w-lg shadow-2xl">
        <h2 className="text-2xl font-bold mb-6">Create New Book</h2>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-400 mb-1">
              Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter book title..."
              className="w-full px-4 py-2.5 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-400 mb-1">
              Subtitle
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Optional subtitle..."
              className="w-full px-4 py-2.5 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-400 mb-1">
                Genre
              </label>
              <select
                value={genre}
                onChange={(e) => handleGenreChange(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-100 focus:outline-none focus:border-emerald-500 transition-colors"
              >
                <option value="FICTION">Fiction</option>
                <option value="NONFICTION">Nonfiction</option>
                <option value="CHILDRENS">Childrens Book</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-neutral-400 mb-1">
                Mode
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-100 focus:outline-none focus:border-emerald-500 transition-colors"
              >
                {genre === "FICTION" ? (
                  <>
                    <option value="NOVEL">Novel</option>
                    <option value="ANTHOLOGY">Anthology</option>
                  </>
                ) : genre === "NONFICTION" ? (
                  <>
                    <option value="TECHNICAL_GUIDE">Technical Guide</option>
                    <option value="BIOGRAPHY">Biography</option>
                    <option value="ESSAY">Essay</option>
                  </>
                ) : (
                  <>
                    <option value="PICTURE_BOOK">Picture Book</option>
                    <option value="EARLY_READER">Early Reader</option>
                    <option value="CHAPTER_BOOK">Chapter Book</option>
                    <option value="MIDDLE_GRADE">Middle Grade</option>
                  </>
                )}
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-8">
          <Button
            variant="outline"
            onClick={onClose}
            className="border-neutral-700 text-neutral-300 hover:bg-neutral-800"
          >
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={!title.trim() || creating}
            className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
          >
            {creating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            Create Book
          </Button>
        </div>
      </div>
    </div>
  );
}
