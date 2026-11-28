"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  ConfirmationDialog,
  Input,
  Textarea,
} from "@/components/ui";
import type { TopicNoteRecord } from "@/lib/workspace";

export type TopicNotesEditorProps = {
  topicOrder: number;
  topicTitle: string;
  legacyNoteValue: string;
  structuredNotes: readonly TopicNoteRecord[];
  onLegacyNoteChange?: (order: number, note: string) => void;
  onSaveNote?: (input: {
    id?: string;
    topicOrder: number;
    title: string;
    content: string;
  }) => void;
  onDeleteNote?: (noteId: string) => void;
};

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Just now";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function TopicNotesEditor({
  topicOrder,
  topicTitle,
  legacyNoteValue,
  structuredNotes,
  onLegacyNoteChange,
  onSaveNote,
  onDeleteNote,
}: TopicNotesEditorProps) {
  const [addingExtra, setAddingExtra] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [pendingDeleteNote, setPendingDeleteNote] = useState<TopicNoteRecord | null>(null);

  const primaryNote = structuredNotes[0] ?? null;
  const extraNotes = structuredNotes.slice(1);
  const primaryContent = primaryNote ? primaryNote.content : legacyNoteValue;

  function handleAddExtraNote() {
    if (!onSaveNote) return;
    if (!newTitle.trim() && !newContent.trim()) return;
    onSaveNote({
      topicOrder,
      title: newTitle.trim() || topicTitle,
      content: newContent,
    });
    setNewTitle("");
    setNewContent("");
    setAddingExtra(false);
  }

  function startEdit(note: TopicNoteRecord) {
    setEditingId(note.id);
    setEditTitle(note.title);
    setEditContent(note.content);
  }

  function handleSaveEdit(noteId: string) {
    if (!onSaveNote) return;
    if (!editTitle.trim() && !editContent.trim()) return;
    onSaveNote({
      id: noteId,
      topicOrder,
      title: editTitle.trim() || topicTitle,
      content: editContent,
    });
    setEditingId(null);
  }

  return (
    <div className="space-y-3 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
            Topic notes
          </span>
          {primaryNote && (
            <Badge variant="default" size="sm">
              Saved · {formatTimestamp(primaryNote.updatedAt)}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          {primaryNote && onDeleteNote && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPendingDeleteNote(primaryNote)}
            >
              Delete note
            </Button>
          )}
          {onSaveNote && primaryNote && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAddingExtra((v) => !v)}
            >
              {addingExtra ? "Cancel" : "+ Add note"}
            </Button>
          )}
        </div>
      </div>

      {/* Primary note editor (keeps `Notes for <topic>` accessible label intact) */}
      <div className="space-y-2">
        {onSaveNote && (
          <Input
            aria-label={`Note title for ${topicTitle}`}
            placeholder={`Note title (defaults to ${topicTitle})`}
            value={primaryNote ? primaryNote.title : ""}
            onChange={(e) => {
              onSaveNote({
                id: primaryNote?.id,
                topicOrder,
                title: e.target.value,
                content: primaryContent,
              });
            }}
          />
        )}
        <Textarea
          label={`Notes for ${topicTitle}`}
          placeholder="Add personal study notes, reminders, or key formulas for this topic..."
          rows={3}
          value={primaryContent}
          onChange={(e) => {
            const val = e.target.value;
            if (onSaveNote && primaryNote) {
              onSaveNote({
                id: primaryNote.id,
                topicOrder,
                title: primaryNote.title || topicTitle,
                content: val,
              });
            } else {
              onLegacyNoteChange?.(topicOrder, val);
            }
          }}
          hint="Notes save automatically to your browser."
        />
      </div>

      {/* Additional structured notes for this topic */}
      {addingExtra && (
        <Card padding="sm" className="space-y-2.5 bg-ink">
          <Input
            label="New note title"
            placeholder="e.g. Exam formula sheet"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <Textarea
            label="New note content"
            placeholder="Write your note..."
            rows={3}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setAddingExtra(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!newTitle.trim() && !newContent.trim()}
              onClick={handleAddExtraNote}
            >
              Save note
            </Button>
          </div>
        </Card>
      )}

      {extraNotes.length > 0 && (
        <div className="space-y-2">
          {extraNotes.map((note) => {
            const isEditing = editingId === note.id;
            return (
              <Card key={note.id} padding="sm" className="bg-ink space-y-2">
                {isEditing ? (
                  <div className="space-y-2">
                    <Input
                      aria-label="Edit note title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                    <Textarea
                      aria-label="Edit note content"
                      rows={3}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!editTitle.trim() && !editContent.trim()}
                        onClick={() => handleSaveEdit(note.id)}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-medium text-paper">
                          {note.title || topicTitle}
                        </p>
                        <p className="font-mono text-[11px] text-paper-dim">
                          Updated {formatTimestamp(note.updatedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {onSaveNote && (
                          <Button variant="ghost" size="sm" onClick={() => startEdit(note)}>
                            Edit
                          </Button>
                        )}
                        {onDeleteNote && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPendingDeleteNote(note)}
                          >
                            Delete
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-paper-dim whitespace-pre-wrap leading-relaxed">
                      {note.content}
                    </p>
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmationDialog
        open={pendingDeleteNote !== null}
        title="Delete note?"
        description={
          pendingDeleteNote
            ? `Delete "${pendingDeleteNote.title || topicTitle}"? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete note"
        variant="danger"
        onCancel={() => setPendingDeleteNote(null)}
        onConfirm={() => {
          if (pendingDeleteNote && onDeleteNote) {
            onDeleteNote(pendingDeleteNote.id);
          }
          setPendingDeleteNote(null);
        }}
      />
    </div>
  );
}
