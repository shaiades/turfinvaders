// Employee records (owner audit 2026-12-18, Phase 4) — the coaching paper
// trail: write-ups, Comeback/Training Plans, recognition, reviews, notes.
// Immutable rows (no edit path); the subject acknowledges once via a definer
// RPC. RLS scopes reads (subject sees own visible rows, Mentor their van,
// owner/Manager/HR everything). Reads fail-open to empty.

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type EmployeeRecordType =
  | "write_up"
  | "comeback_plan"
  | "training_plan"
  | "recognition"
  | "review"
  | "note";

export interface EmployeeRecord {
  id: string;
  user_id: string;
  type: EmployeeRecordType;
  title: string;
  body: string | null;
  visible_to_subject: boolean;
  acknowledged_at: string | null;
  created_by: string;
  created_at: string;
}

export const RECORD_TYPE_META: Record<
  EmployeeRecordType,
  { label: string; tone: string; needsAck: boolean }
> = {
  write_up: { label: "Write-up", tone: "text-destructive border-destructive/50", needsAck: true },
  comeback_plan: { label: "Comeback Plan", tone: "text-warning border-warning/50", needsAck: true },
  training_plan: { label: "Training Plan", tone: "text-neon border-neon/50", needsAck: true },
  recognition: { label: "Recognition", tone: "text-victory border-victory/50", needsAck: false },
  review: { label: "Review", tone: "text-foreground border-border", needsAck: false },
  note: { label: "Note", tone: "text-muted-foreground border-border", needsAck: false },
};

const keyFor = (userId: string) => ["employee_records", userId] as const;

export function useEmployeeRecords(userId: string | undefined) {
  return useQuery({
    enabled: !!userId,
    queryKey: keyFor(userId ?? ""),
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employee_records")
        .select("*")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) return [] as EmployeeRecord[];
      return (data ?? []) as unknown as EmployeeRecord[];
    },
  });
}

export function useCreateEmployeeRecord(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: {
      type: EmployeeRecordType;
      title: string;
      body: string;
      visibleToSubject: boolean;
    }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase.from("employee_records").insert({
        user_id: userId,
        type: args.type,
        title: args.title.trim(),
        body: args.body.trim() || null,
        visible_to_subject: args.visibleToSubject,
        created_by: auth.user?.id ?? "",
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keyFor(userId) });
    },
  });
}

export function useAcknowledgeRecord(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (recordId: string) => {
      const rpc = (fn: string, a: Record<string, unknown>) =>
        supabase.rpc(fn as never, a as never);
      const { error } = await rpc("acknowledge_employee_record", { _record_id: recordId });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keyFor(userId) });
    },
  });
}
