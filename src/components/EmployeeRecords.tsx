// Employee records UI (owner audit 2026-12-18, Phase 4).
//
// EmployeeRecordsPanel — the manager/mentor/HR surface on the rep profile:
//   the paper trail newest-first + a create form (type chips, title, body,
//   visible-to-subject toggle). Backs the role cards' Coach → Comeback Plan →
//   seat-change governor ladder and "write-ups with HR".
// MyRecordsCard — the rep's own surface (Mission ▸ 1-on-1): visible records
//   with an "I've read this" acknowledge button; silent when empty.

import { useState } from "react";
import { FileText, ShieldAlert } from "lucide-react";
import { ArcadePanel } from "@/components/arcade";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  RECORD_TYPE_META,
  useAcknowledgeRecord,
  useCreateEmployeeRecord,
  useEmployeeRecords,
  type EmployeeRecord,
  type EmployeeRecordType,
} from "@/hooks/useEmployeeRecords";

const CREATE_TYPES: EmployeeRecordType[] = [
  "write_up",
  "comeback_plan",
  "training_plan",
  "recognition",
  "review",
  "note",
];

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function RecordRow({ r }: { r: EmployeeRecord }) {
  const meta = RECORD_TYPE_META[r.type];
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border border-border/60 bg-surface/50 px-3 py-2">
      <button
        type="button"
        className="w-full min-h-11 md:min-h-0 flex items-center justify-between gap-2 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="min-w-0 flex items-center gap-2">
          <span
            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.tone}`}
          >
            {meta.label}
          </span>
          <span className="truncate text-sm">{r.title}</span>
        </span>
        <span className="shrink-0 text-[10px] md:text-xs text-muted-foreground">
          {fmtDate(r.created_at)}
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-1 text-xs md:text-sm text-muted-foreground">
          {r.body && <p className="whitespace-pre-wrap text-foreground/90">{r.body}</p>}
          <p>
            {r.visible_to_subject
              ? r.acknowledged_at
                ? `Acknowledged ${fmtDate(r.acknowledged_at)}`
                : meta.needsAck
                  ? "Not acknowledged yet"
                  : "Visible to them"
              : "Manager-only (they can't see this)"}
          </p>
        </div>
      )}
    </div>
  );
}

export function EmployeeRecordsPanel({
  userId,
  displayName,
  canCreate,
}: {
  userId: string;
  displayName: string | null;
  canCreate: boolean;
}) {
  const recordsQ = useEmployeeRecords(userId);
  const create = useCreateEmployeeRecord(userId);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<EmployeeRecordType>("note");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [visible, setVisible] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const records = recordsQ.data ?? [];

  const submit = () => {
    setErr(null);
    create.mutate(
      { type, title, body, visibleToSubject: visible },
      {
        onSuccess: () => {
          setCreating(false);
          setTitle("");
          setBody("");
          setType("note");
          setVisible(true);
        },
        onError: (e) => setErr(e instanceof Error ? e.message : "Could not save"),
      },
    );
  };

  return (
    <ArcadePanel
      title="Records & Coaching Forms"
      action={
        canCreate && !creating ? (
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 md:min-h-8"
            onClick={() => setCreating(true)}
          >
            <FileText className="h-4 w-4 mr-1" /> New record
          </Button>
        ) : undefined
      }
    >
      {creating && (
        <div className="mb-4 rounded-md border border-border/60 bg-muted/20 p-3 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {CREATE_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`min-h-11 md:min-h-8 rounded border px-2.5 py-1 text-xs font-medium ${
                  type === t ? RECORD_TYPE_META[t].tone + " bg-muted/40" : "border-border text-muted-foreground"
                }`}
              >
                {RECORD_TYPE_META[t].label}
              </button>
            ))}
          </div>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`Title — e.g. "Week of Dec 15: under 4 confirmed, plan set"`}
            maxLength={120}
            className="text-base md:text-xs"
          />
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="What happened, what was agreed, by when. This is the record."
            maxLength={4000}
            rows={4}
            className="text-base md:text-xs"
          />
          <label className="flex items-center gap-2 text-xs md:text-sm min-h-11 md:min-h-0">
            <input
              type="checkbox"
              checked={visible}
              onChange={(e) => setVisible(e.target.checked)}
              className="h-4 w-4"
            />
            {displayName ?? "They"} can see this and must acknowledge it
          </label>
          <div className="flex gap-2">
            <Button
              size="sm"
              className="min-h-11 md:min-h-8"
              disabled={create.isPending || title.trim() === ""}
              onClick={submit}
            >
              Save to record
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 md:min-h-8"
              onClick={() => {
                setCreating(false);
                setErr(null);
              }}
            >
              Cancel
            </Button>
          </div>
          {err && <p className="text-xs text-destructive">{err}</p>}
          <p className="text-[10px] md:text-xs text-muted-foreground">
            Records can't be edited once saved — the paper trail stays honest. Owners can delete.
          </p>
        </div>
      )}

      {records.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Clean record — no write-ups, plans, or notes yet.
        </p>
      ) : (
        <div className="space-y-2">
          {records.map((r) => (
            <RecordRow key={r.id} r={r} />
          ))}
        </div>
      )}
    </ArcadePanel>
  );
}

/** The rep's own view: visible records, newest first, with one-tap
 *  acknowledgment where it's required. Renders nothing when the record is
 *  clean — no empty panel on the Mission. */
export function MyRecordsCard({ userId }: { userId: string }) {
  const recordsQ = useEmployeeRecords(userId);
  const ack = useAcknowledgeRecord(userId);
  const records = recordsQ.data ?? [];
  if (records.length === 0) return null;

  return (
    <ArcadePanel title="Your Record">
      <div className="space-y-2">
        {records.map((r) => {
          const meta = RECORD_TYPE_META[r.type];
          const needsAck = meta.needsAck && !r.acknowledged_at;
          return (
            <div
              key={r.id}
              className={`rounded-md border px-3 py-2 ${
                needsAck ? "border-warning/60 bg-warning/5" : "border-border/60 bg-surface/50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 flex items-center gap-2">
                  {needsAck && <ShieldAlert className="h-4 w-4 shrink-0 text-warning" />}
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.tone}`}
                  >
                    {meta.label}
                  </span>
                  <span className="truncate text-sm">{r.title}</span>
                </span>
                <span className="shrink-0 text-[10px] md:text-xs text-muted-foreground">
                  {fmtDate(r.created_at)}
                </span>
              </div>
              {r.body && (
                <p className="mt-1.5 whitespace-pre-wrap text-xs md:text-sm text-foreground/90">
                  {r.body}
                </p>
              )}
              {needsAck ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2 min-h-11 md:min-h-8 text-warning border-warning/50"
                  disabled={ack.isPending}
                  onClick={() => ack.mutate(r.id)}
                >
                  I've read this
                </Button>
              ) : r.acknowledged_at ? (
                <p className="mt-1 text-[10px] md:text-xs text-muted-foreground">
                  Acknowledged {fmtDate(r.acknowledged_at)}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </ArcadePanel>
  );
}
