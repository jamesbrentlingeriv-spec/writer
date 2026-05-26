"use client";

import { useState } from "react";
import {
  Users,
  MapPin,
  Lightbulb,
  BookOpen,
  Plus,
  Trash2,
  Loader2,
  Save,
  X,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

interface LoreEntry {
  id: string;
  category: string;
  key: string;
  content: string;
}

interface BookSidebarProps {
  bookId: string;
  loreEntries: LoreEntry[];
  genre: string;
  onLoreUpdated: () => void;
}

const CATEGORIES = [
  { id: "CHARACTER", label: "Characters", icon: Users, color: "text-blue-400" },
  { id: "LOCATION", label: "Locations", icon: MapPin, color: "text-emerald-400" },
  { id: "FACT", label: "Facts", icon: Lightbulb, color: "text-amber-400" },
  { id: "CONCEPT", label: "Concepts", icon: BookOpen, color: "text-purple-400" },
  { id: "RESEARCH", label: "Research", icon: BookOpen, color: "text-rose-400" },
];

export function BookSidebar({
  bookId,
  loreEntries,
  genre,
  onLoreUpdated,
}: BookSidebarProps) {
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set(["CHARACTER", "LOCATION"])
  );
  const [editingEntry, setEditingEntry] = useState<{
    id?: string;
    category: string;
    key: string;
    content: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const toggleCategory = (category: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const grouped = CATEGORIES.map((cat) => ({
    ...cat,
    entries: (loreEntries || []).filter((e) => e.category === cat.id),
  }));

  const handleSaveEntry = async () => {
    if (!editingEntry || !editingEntry.key.trim() || !editingEntry.content.trim()) return;

    setSaving(true);
    try {
      const res = await fetch("/api/lore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId,
          category: editingEntry.category,
          key: editingEntry.key.trim(),
          content: editingEntry.content.trim(),
        }),
      });

      if (res.ok) {
        setEditingEntry(null);
        onLoreUpdated();
      }
    } catch (err) {
      console.error("Failed to save lore entry:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    if (!confirm("Delete this lore entry?")) return;
    try {
      await fetch(`/api/lore/${id}`, { method: "DELETE" });
      onLoreUpdated();
    } catch (err) {
      console.error("Failed to delete lore entry:", err);
    }
  };

  return (
    <aside className="w-72 border-l border-neutral-800 overflow-y-auto shrink-0 bg-neutral-900/50">
      <div className="p-4 border-b border-neutral-800">
        <h3 className="text-sm font-semibold text-neutral-300 flex items-center gap-2">
          <BookOpen className="w-4 h-4" />
          {genre === "FICTION" ? "Book Lore" : genre === "CHILDRENS" ? "Book Notes" : "Fact Sheet"}
        </h3>
        <p className="text-xs text-neutral-600 mt-1">
        {genre === "FICTION"
            ? "Characters, locations, and world-building."
            : genre === "CHILDRENS"
            ? "Characters, places, and story ideas."
            : "Key concepts, facts, and research."}
        </p>
      </div>

      <div className="p-2">
        {grouped.map((cat) => (
          <div key={cat.id} className="mb-1">
            <button
              onClick={() => toggleCategory(cat.id)}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-neutral-800 text-sm transition-colors"
            >
              <div className="flex items-center gap-2">
                {expandedCategories.has(cat.id) ? (
                  <ChevronDown className="w-3.5 h-3.5 text-neutral-600" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-600" />
                )}
                <cat.icon className={`w-3.5 h-3.5 ${cat.color}`} />
                <span className="text-neutral-400">{cat.label}</span>
              </div>
              <span className="text-xs text-neutral-600">
                {cat.entries.length}
              </span>
            </button>

            {expandedCategories.has(cat.id) && (
              <div className="ml-2 mt-1 space-y-0.5">
                {cat.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between px-2 py-1.5 rounded hover:bg-neutral-800 group cursor-pointer"
                    onClick={() =>
                      setEditingEntry({
                        id: entry.id,
                        category: entry.category,
                        key: entry.key,
                        content: entry.content,
                      })
                    }
                  >
                    <span className="text-sm text-neutral-400 truncate flex-1">
                      {entry.key}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteEntry(entry.id);
                      }}
                      className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-red-900/50 text-neutral-600 hover:text-red-400 transition-all"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}

                {/* Add new entry button */}
                <button
                  onClick={() =>
                    setEditingEntry({
                      category: cat.id,
                      key: "",
                      content: "",
                    })
                  }
                  className="w-full text-left px-2 py-1.5 rounded text-xs text-neutral-600 hover:text-neutral-400 hover:bg-neutral-800 flex items-center gap-1 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  Add {cat.label.slice(0, -1)}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Edit Modal */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 w-full max-w-md shadow-2xl mx-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">
                {editingEntry.id ? "Edit Entry" : "New Entry"}
              </h3>
              <button
                onClick={() => setEditingEntry(null)}
                className="p-1 rounded-lg hover:bg-neutral-800 text-neutral-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">
                  Category
                </label>
                <select
                  value={editingEntry.category}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, category: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-200 text-sm focus:outline-none focus:border-emerald-500"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">
                  Name / Key
                </label>
                <input
                  type="text"
                  value={editingEntry.key}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, key: e.target.value })
                  }
                  placeholder={genre === "FICTION" ? "e.g., Marcus Chen" : genre === "CHILDRENS" ? "e.g., Rascal the Raccoon" : "e.g., CAP Theorem"}
                  className="w-full px-3 py-2 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-200 text-sm placeholder-neutral-600 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">
                  Details
                </label>
                <textarea
                  value={editingEntry.content}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, content: e.target.value })
                  }
                  rows={6}
                  placeholder={
                    genre === "FICTION"
                      ? "Appearance, personality, backstory, motivations..."
                      : genre === "CHILDRENS"
                      ? "What they look like, what they do, why kids will love them..."
                      : "Definition, examples, significance..."
                  }
                  className="w-full px-3 py-2 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-200 text-sm placeholder-neutral-600 focus:outline-none focus:border-emerald-500 resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => setEditingEntry(null)}
                className="px-4 py-2 rounded-lg text-sm text-neutral-400 hover:bg-neutral-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEntry}
                disabled={saving || !editingEntry.key.trim() || !editingEntry.content.trim()}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium transition-colors"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}