export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      activity_tests: {
        Row: {
          answers: NonNullable<Json>
          created_at: string
          id: string
          max_score: number
          rep_id: string
          score: number
          source: string
          taken_on: string
          version: number
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          max_score?: number
          rep_id: string
          score: number
          source?: string
          taken_on: string
          version?: number
        }
        Update: {
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          max_score?: number
          rep_id?: string
          score?: number
          source?: string
          taken_on?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "activity_tests_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      arcade_drops: {
        Row: {
          canvasser_id: string
          created_at: string
          id: string
          pin_id: string | null
          points: number
        }
        ComputedFields: never
        Insert: {
          canvasser_id: string
          created_at?: string
          id?: string
          pin_id?: string | null
          points?: number
        }
        Update: {
          canvasser_id?: string
          created_at?: string
          id?: string
          pin_id?: string | null
          points?: number
        }
        Relationships: [
          {
            foreignKeyName: "arcade_drops_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      arcade_flags: {
        Row: {
          coach_private: boolean
          feed_live: boolean
          feed_push: boolean
          feed_push_daily_cap: number
          id: number
          score_v2: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coach_private?: boolean
          feed_live?: boolean
          feed_push?: boolean
          feed_push_daily_cap?: number
          id?: number
          score_v2?: boolean
          updated_at?: string
        }
        Update: {
          coach_private?: boolean
          feed_live?: boolean
          feed_push?: boolean
          feed_push_daily_cap?: number
          id?: number
          score_v2?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      arcade_rules: {
        Row: {
          id: boolean
          rules: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          rules?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          rules?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      assignment_run_items: {
        Row: {
          assigned_user_id: string | null
          assigned_user_name: string | null
          created_at: string
          id: string
          reasons: NonNullable<Json>
          run_id: string
          score: number | null
          team_id: string | null
          team_name: string | null
          turf_id: string | null
          turf_name: string | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_user_id?: string | null
          assigned_user_name?: string | null
          created_at?: string
          id?: string
          reasons?: NonNullable<Json>
          run_id: string
          score?: number | null
          team_id?: string | null
          team_name?: string | null
          turf_id?: string | null
          turf_name?: string | null
          zip?: string | null
        }
        Update: {
          assigned_user_id?: string | null
          assigned_user_name?: string | null
          created_at?: string
          id?: string
          reasons?: NonNullable<Json>
          run_id?: string
          score?: number | null
          team_id?: string | null
          team_name?: string | null
          turf_id?: string | null
          turf_name?: string | null
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assignment_run_items_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_run_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "assignment_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_run_items_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_run_items_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      assignment_runs: {
        Row: {
          created_at: string
          id: string
          mode: string
          ran_at: string
          run_date: string
          status: string
          summary: NonNullable<Json>
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mode?: string
          ran_at?: string
          run_date: string
          status?: string
          summary?: NonNullable<Json>
          triggered_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          mode?: string
          ran_at?: string
          run_date?: string
          status?: string
          summary?: NonNullable<Json>
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assignment_runs_triggered_by_fkey"
            columns: ["triggered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_days: {
        Row: {
          computed_at: string
          day: string
          first_in: string | null
          minutes_late: number
          override_by: string | null
          override_reason: string | null
          source: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          day: string
          first_in?: string | null
          minutes_late?: number
          override_by?: string | null
          override_reason?: string | null
          source?: string
          status: string
          user_id: string
        }
        Update: {
          computed_at?: string
          day?: string
          first_in?: string | null
          minutes_late?: number
          override_by?: string | null
          override_reason?: string | null
          source?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      attendance_overrides: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          office: string
          override_date: string
          rep_key: string
          rep_name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          office: string
          override_date: string
          rep_key: string
          rep_name: string
          status: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          office?: string
          override_date?: string
          rep_key?: string
          rep_name?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      block_cards: {
        Row: {
          address: string | null
          agent: string | null
          bo: string | null
          board_id: string
          canvass_stats: string | null
          card_date: string | null
          comments: string | null
          created_at: string
          group_title: string | null
          iss: string | null
          lat: number | null
          lead_name: string | null
          lng: number | null
          missing_from_report: boolean | null
          monday_item_id: string
          office_location: string
          ol: string | null
          phone: string | null
          pm: string | null
          products: string | null
          report_reps: string[] | null
          reps: string[]
          rs: string | null
          sale: string | null
          sale_price: number | null
          source: string | null
          updated_at: string
          wcc: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          agent?: string | null
          bo?: string | null
          board_id: string
          canvass_stats?: string | null
          card_date?: string | null
          comments?: string | null
          created_at?: string
          group_title?: string | null
          iss?: string | null
          lat?: number | null
          lead_name?: string | null
          lng?: number | null
          missing_from_report?: boolean | null
          monday_item_id: string
          office_location?: string
          ol?: string | null
          phone?: string | null
          pm?: string | null
          products?: string | null
          report_reps?: string[] | null
          reps?: string[]
          rs?: string | null
          sale?: string | null
          sale_price?: number | null
          source?: string | null
          updated_at?: string
          wcc?: string | null
        }
        Update: {
          address?: string | null
          agent?: string | null
          bo?: string | null
          board_id?: string
          canvass_stats?: string | null
          card_date?: string | null
          comments?: string | null
          created_at?: string
          group_title?: string | null
          iss?: string | null
          lat?: number | null
          lead_name?: string | null
          lng?: number | null
          missing_from_report?: boolean | null
          monday_item_id?: string
          office_location?: string
          ol?: string | null
          phone?: string | null
          pm?: string | null
          products?: string | null
          report_reps?: string[] | null
          reps?: string[]
          rs?: string | null
          sale?: string | null
          sale_price?: number | null
          source?: string | null
          updated_at?: string
          wcc?: string | null
        }
        Relationships: []
      }
      bounties: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          ends_at: string
          id: string
          label: string
          multiplier: number
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          ends_at: string
          id?: string
          label: string
          multiplier?: number
          starts_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string
          id?: string
          label?: string
          multiplier?: number
          starts_at?: string
        }
        Relationships: []
      }
      call_logs: {
        Row: {
          canvasser_id: string
          created_at: string
          disposition: Database["public"]["Enums"]["pin_type"]
          id: string
          log_date: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          canvasser_id: string
          created_at?: string
          disposition: Database["public"]["Enums"]["pin_type"]
          id?: string
          log_date?: string
          note?: string | null
        }
        Update: {
          canvasser_id?: string
          created_at?: string
          disposition?: Database["public"]["Enums"]["pin_type"]
          id?: string
          log_date?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_logs_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      canvasser_aliases: {
        Row: {
          alias_norm: string
          alias_raw: string
          created_at: string
          created_by: string | null
          id: string
          profile_id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alias_norm: string
          alias_raw: string
          created_at?: string
          created_by?: string | null
          id?: string
          profile_id: string
          source?: string
          updated_at?: string
        }
        Update: {
          alias_norm?: string
          alias_raw?: string
          created_at?: string
          created_by?: string | null
          id?: string
          profile_id?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "canvasser_aliases_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      canvasser_arcade_ledger: {
        Row: {
          canvasser_id: string
          category: string
          created_at: string
          day: string
          id: string
          meta: NonNullable<Json>
          points: number
          source_id: string
          source_kind: string
        }
        ComputedFields: never
        Insert: {
          canvasser_id: string
          category: string
          created_at?: string
          day: string
          id?: string
          meta?: NonNullable<Json>
          points: number
          source_id: string
          source_kind: string
        }
        Update: {
          canvasser_id?: string
          category?: string
          created_at?: string
          day?: string
          id?: string
          meta?: NonNullable<Json>
          points?: number
          source_id?: string
          source_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "canvasser_arcade_ledger_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      canvasser_badges: {
        Row: {
          badge_id: string
          earned_at: string
          seen: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          badge_id: string
          earned_at?: string
          seen?: boolean
          user_id: string
        }
        Update: {
          badge_id?: string
          earned_at?: string
          seen?: boolean
          user_id?: string
        }
        Relationships: []
      }
      canvasser_combo_state: {
        Row: {
          best: number
          canvasser_id: string
          count: number
          day: string
          last_at: string
        }
        ComputedFields: never
        Insert: {
          best?: number
          canvasser_id: string
          count?: number
          day: string
          last_at?: string
        }
        Update: {
          best?: number
          canvasser_id?: string
          count?: number
          day?: string
          last_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "canvasser_combo_state_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      canvasser_photos: {
        Row: {
          cartoon_full_url: string | null
          cartoon_meta: Json | null
          cartoon_portrait_url: string | null
          cartoon_prompt: string | null
          cartoon_status: string
          name: string
          name_norm: string
          photo_path: string | null
          profile_id: string
          source_hash: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cartoon_full_url?: string | null
          cartoon_meta?: Json | null
          cartoon_portrait_url?: string | null
          cartoon_prompt?: string | null
          cartoon_status?: string
          name: string
          name_norm: string
          photo_path?: string | null
          profile_id: string
          source_hash?: string | null
          updated_at?: string
        }
        Update: {
          cartoon_full_url?: string | null
          cartoon_meta?: Json | null
          cartoon_portrait_url?: string | null
          cartoon_prompt?: string | null
          cartoon_status?: string
          name?: string
          name_norm?: string
          photo_path?: string | null
          profile_id?: string
          source_hash?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "canvasser_photos_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      canvasser_stats: {
        Row: {
          contacts_made: number
          created_at: string
          doors_knocked: number
          id: string
          period: string
          period_start: string
          revenue_generated: number
          sales_closed: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contacts_made?: number
          created_at?: string
          doors_knocked?: number
          id?: string
          period: string
          period_start: string
          revenue_generated?: number
          sales_closed?: number
          user_id: string
        }
        Update: {
          contacts_made?: number
          created_at?: string
          doors_knocked?: number
          id?: string
          period?: string
          period_start?: string
          revenue_generated?: number
          sales_closed?: number
          user_id?: string
        }
        Relationships: []
      }
      cd_scorecards: {
        Row: {
          canvasser_id: string
          created_at: string
          id: string
          last_fix_done: boolean | null
          mentor_help: string | null
          mentor_id: string | null
          mentor_signed_at: string | null
          next_step: string | null
          rep_blocker: string | null
          rep_confirmed_leads: number | null
          rep_fix: string | null
          rep_musts: NonNullable<Json>
          rep_signed_at: string | null
          rep_sit_rate: number | null
          rep_sits: number | null
          rep_win: string | null
          updated_at: string
          verdict: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          canvasser_id: string
          created_at?: string
          id?: string
          last_fix_done?: boolean | null
          mentor_help?: string | null
          mentor_id?: string | null
          mentor_signed_at?: string | null
          next_step?: string | null
          rep_blocker?: string | null
          rep_confirmed_leads?: number | null
          rep_fix?: string | null
          rep_musts?: NonNullable<Json>
          rep_signed_at?: string | null
          rep_sit_rate?: number | null
          rep_sits?: number | null
          rep_win?: string | null
          updated_at?: string
          verdict?: string | null
          week_start: string
        }
        Update: {
          canvasser_id?: string
          created_at?: string
          id?: string
          last_fix_done?: boolean | null
          mentor_help?: string | null
          mentor_id?: string | null
          mentor_signed_at?: string | null
          next_step?: string | null
          rep_blocker?: string | null
          rep_confirmed_leads?: number | null
          rep_fix?: string | null
          rep_musts?: NonNullable<Json>
          rep_signed_at?: string | null
          rep_sit_rate?: number | null
          rep_sits?: number | null
          rep_win?: string | null
          updated_at?: string
          verdict?: string | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "cd_scorecards_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_messages: {
        Row: {
          created_at: string
          id: string
          reaction: string | null
          recipient_id: string
          replied_at: string | null
          reply_video_path: string | null
          seen_at: string | null
          sender_id: string
          team_id: string | null
          text: string | null
          video_path: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reaction?: string | null
          recipient_id: string
          replied_at?: string | null
          reply_video_path?: string | null
          seen_at?: string | null
          sender_id: string
          team_id?: string | null
          text?: string | null
          video_path?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          reaction?: string | null
          recipient_id?: string
          replied_at?: string | null
          reply_video_path?: string | null
          seen_at?: string | null
          sender_id?: string
          team_id?: string | null
          text?: string | null
          video_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coach_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_messages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      coaching_notes: {
        Row: {
          author_user_id: string
          canvasser_id: string
          created_at: string
          id: string
          note_text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_user_id: string
          canvasser_id: string
          created_at?: string
          id?: string
          note_text: string
          updated_at?: string
        }
        Update: {
          author_user_id?: string
          canvasser_id?: string
          created_at?: string
          id?: string
          note_text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coaching_notes_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_clawbacks: {
        Row: {
          amount: number
          canvasser_id: string
          created_at: string
          id: string
          kind: string
          lead_id: string
          line_id: string
          run_id: string
          source_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          canvasser_id: string
          created_at?: string
          id?: string
          kind: string
          lead_id: string
          line_id: string
          run_id: string
          source_run_id?: string | null
        }
        Update: {
          amount?: number
          canvasser_id?: string
          created_at?: string
          id?: string
          kind?: string
          lead_id?: string
          line_id?: string
          run_id?: string
          source_run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commission_clawbacks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_clawbacks_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "payroll_run_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_clawbacks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_clawbacks_source_run_id_fkey"
            columns: ["source_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      company_costs: {
        Row: {
          cogs_pct: number | null
          month: string
          office: string
          office_payroll: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cogs_pct?: number | null
          month: string
          office: string
          office_payroll?: number | null
          updated_at?: string
        }
        Update: {
          cogs_pct?: number | null
          month?: string
          office?: string
          office_payroll?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      company_settings: {
        Row: {
          company_name: string
          global_visibility: boolean
          id: boolean
          objections_quickpick_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_name?: string
          global_visibility?: boolean
          id?: boolean
          objections_quickpick_enabled?: boolean
          updated_at?: string
        }
        Update: {
          company_name?: string
          global_visibility?: boolean
          id?: boolean
          objections_quickpick_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      company_targets: {
        Row: {
          annual_goal: number
          id: boolean
          monthly_collected_target: number
          oc_target: number | null
          sd_target: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annual_goal?: number
          id?: boolean
          monthly_collected_target?: number
          oc_target?: number | null
          sd_target?: number | null
          updated_at?: string
        }
        Update: {
          annual_goal?: number
          id?: boolean
          monthly_collected_target?: number
          oc_target?: number | null
          sd_target?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      contest_bounties: {
        Row: {
          active: boolean
          categories: string[]
          created_at: string
          created_by: string | null
          ends_on: string
          id: string
          label: string
          multiplier: number
          starts_on: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          categories?: string[]
          created_at?: string
          created_by?: string | null
          ends_on: string
          id?: string
          label: string
          multiplier?: number
          starts_on: string
        }
        Update: {
          active?: boolean
          categories?: string[]
          created_at?: string
          created_by?: string | null
          ends_on?: string
          id?: string
          label?: string
          multiplier?: number
          starts_on?: string
        }
        Relationships: []
      }
      contest_ledger: {
        Row: {
          category: string
          created_at: string
          id: string
          locked_at: string | null
          meta: NonNullable<Json>
          month: string
          occurred_on: string | null
          points: number
          rep_name: string
          source_id: string
          source_kind: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          locked_at?: string | null
          meta?: NonNullable<Json>
          month: string
          occurred_on?: string | null
          points: number
          rep_name: string
          source_id: string
          source_kind: string
          status: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          locked_at?: string | null
          meta?: NonNullable<Json>
          month?: string
          occurred_on?: string | null
          points?: number
          rep_name?: string
          source_id?: string
          source_kind?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      contest_proofs: {
        Row: {
          category: string
          created_at: string
          customer_name: string | null
          deny_reason: string | null
          id: string
          link_url: string | null
          note: string
          points_awarded: number | null
          rep_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          sat_on: string | null
          status: string
          storage_path: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          customer_name?: string | null
          deny_reason?: string | null
          id?: string
          link_url?: string | null
          note: string
          points_awarded?: number | null
          rep_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sat_on?: string | null
          status?: string
          storage_path?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          customer_name?: string | null
          deny_reason?: string | null
          id?: string
          link_url?: string | null
          note?: string
          points_awarded?: number | null
          rep_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sat_on?: string | null
          status?: string
          storage_path?: string | null
        }
        Relationships: []
      }
      contest_rules: {
        Row: {
          id: boolean
          rules: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          rules?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          rules?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      customer_homes_legacy: {
        Row: {
          address: string | null
          board_name: string | null
          created_at: string
          customer_name: string | null
          lat: number | null
          lng: number | null
          monday_item_id: string
          office_location: string
          products: string | null
          sale: string | null
          sold_on: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          board_name?: string | null
          created_at?: string
          customer_name?: string | null
          lat?: number | null
          lng?: number | null
          monday_item_id: string
          office_location?: string
          products?: string | null
          sale?: string | null
          sold_on?: string | null
        }
        Update: {
          address?: string | null
          board_name?: string | null
          created_at?: string
          customer_name?: string | null
          lat?: number | null
          lng?: number | null
          monday_item_id?: string
          office_location?: string
          products?: string | null
          sale?: string | null
          sold_on?: string | null
        }
        Relationships: []
      }
      daily_logs: {
        Row: {
          canvasser_id: string
          confirmed_leads: number
          created_at: string
          ctc: number
          demos_sits: number
          doors_knocked: number
          future_leads: number
          id: string
          leads_called_in: number
          log_date: string
          next_days: number
          no_demo: number
          no_shows: number
          non_core: number
          not_home: number
          not_interested: number
          notes: string | null
          office_location: string
          one_legs: number
          people_talked_to: number
          renters: number
          sales: number
          team_id: string | null
          unmarked: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canvasser_id: string
          confirmed_leads?: number
          created_at?: string
          ctc?: number
          demos_sits?: number
          doors_knocked?: number
          future_leads?: number
          id?: string
          leads_called_in?: number
          log_date?: string
          next_days?: number
          no_demo?: number
          no_shows?: number
          non_core?: number
          not_home?: number
          not_interested?: number
          notes?: string | null
          office_location?: string
          one_legs?: number
          people_talked_to?: number
          renters?: number
          sales?: number
          team_id?: string | null
          unmarked?: number
          updated_at?: string
        }
        Update: {
          canvasser_id?: string
          confirmed_leads?: number
          created_at?: string
          ctc?: number
          demos_sits?: number
          doors_knocked?: number
          future_leads?: number
          id?: string
          leads_called_in?: number
          log_date?: string
          next_days?: number
          no_demo?: number
          no_shows?: number
          non_core?: number
          not_home?: number
          not_interested?: number
          notes?: string | null
          office_location?: string
          one_legs?: number
          people_talked_to?: number
          renters?: number
          sales?: number
          team_id?: string | null
          unmarked?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_logs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_metrics: {
        Row: {
          blowouts: number
          canvasser_id: string
          created_at: string
          future: number
          id: string
          killed: number
          leads_called_in: number
          leads_confirmed: number
          leads_generated: number
          leads_submitted: number
          metric_date: string
          no_answers: number
          office_location: string
          outside_leads: number
          pending: number
          pitch_missed: number
          resets: number
          sales: number
          sits_ran_today: number
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blowouts?: number
          canvasser_id: string
          created_at?: string
          future?: number
          id?: string
          killed?: number
          leads_called_in?: number
          leads_confirmed?: number
          leads_generated?: number
          leads_submitted?: number
          metric_date?: string
          no_answers?: number
          office_location?: string
          outside_leads?: number
          pending?: number
          pitch_missed?: number
          resets?: number
          sales?: number
          sits_ran_today?: number
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          blowouts?: number
          canvasser_id?: string
          created_at?: string
          future?: number
          id?: string
          killed?: number
          leads_called_in?: number
          leads_confirmed?: number
          leads_generated?: number
          leads_submitted?: number
          metric_date?: string
          no_answers?: number
          office_location?: string
          outside_leads?: number
          pending?: number
          pitch_missed?: number
          resets?: number
          sales?: number
          sits_ran_today?: number
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_metrics_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_metrics_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      day_off_requests: {
        Row: {
          absence_date: string
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          deny_reason: string | null
          id: string
          kind: string
          paid_hours: number | null
          reason: string | null
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          absence_date: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          deny_reason?: string | null
          id?: string
          kind: string
          paid_hours?: number | null
          reason?: string | null
          requested_by: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id: string
        }
        Update: {
          absence_date?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          deny_reason?: string | null
          id?: string
          kind?: string
          paid_hours?: number | null
          reason?: string | null
          requested_by?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      employee_records: {
        Row: {
          acknowledged_at: string | null
          body: string | null
          created_at: string
          created_by: string
          id: string
          title: string
          type: string
          user_id: string
          visible_to_subject: boolean
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          body?: string | null
          created_at?: string
          created_by?: string
          id?: string
          title: string
          type: string
          user_id: string
          visible_to_subject?: boolean
        }
        Update: {
          acknowledged_at?: string | null
          body?: string | null
          created_at?: string
          created_by?: string
          id?: string
          title?: string
          type?: string
          user_id?: string
          visible_to_subject?: boolean
        }
        Relationships: []
      }
      eod_push_log: {
        Row: {
          day_iso: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          day_iso: string
          sent_at?: string
        }
        Update: {
          day_iso?: string
          sent_at?: string
        }
        Relationships: []
      }
      feed_events: {
        Row: {
          actor_name: string | null
          body: string
          color: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          meta: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_name?: string | null
          body: string
          color?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          meta?: NonNullable<Json>
        }
        Update: {
          actor_name?: string | null
          body?: string
          color?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          meta?: NonNullable<Json>
        }
        Relationships: []
      }
      feed_push_log: {
        Row: {
          feed_event_id: string | null
          id: string
          pushed_at: string
        }
        ComputedFields: never
        Insert: {
          feed_event_id?: string | null
          id?: string
          pushed_at?: string
        }
        Update: {
          feed_event_id?: string | null
          id?: string
          pushed_at?: string
        }
        Relationships: []
      }
      field_pins: {
        Row: {
          canvasser_id: string
          created_at: string
          device_lat: number | null
          device_lng: number | null
          distance_m: number | null
          id: string
          is_remote_drop: boolean
          lat: number
          lng: number
          log_date: string
          note: string | null
          objection: string | null
          pin_type: Database["public"]["Enums"]["pin_type"]
        }
        ComputedFields: never
        Insert: {
          canvasser_id: string
          created_at?: string
          device_lat?: number | null
          device_lng?: number | null
          distance_m?: number | null
          id?: string
          is_remote_drop?: boolean
          lat: number
          lng: number
          log_date?: string
          note?: string | null
          objection?: string | null
          pin_type: Database["public"]["Enums"]["pin_type"]
        }
        Update: {
          canvasser_id?: string
          created_at?: string
          device_lat?: number | null
          device_lng?: number | null
          distance_m?: number | null
          id?: string
          is_remote_drop?: boolean
          lat?: number
          lng?: number
          log_date?: string
          note?: string | null
          objection?: string | null
          pin_type?: Database["public"]["Enums"]["pin_type"]
        }
        Relationships: [
          {
            foreignKeyName: "field_pins_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      geocode_cache: {
        Row: {
          address_norm: string
          created_at: string
          lat: number | null
          lng: number | null
        }
        ComputedFields: never
        Insert: {
          address_norm: string
          created_at?: string
          lat?: number | null
          lng?: number | null
        }
        Update: {
          address_norm?: string
          created_at?: string
          lat?: number | null
          lng?: number | null
        }
        Relationships: []
      }
      gratitude_entries: {
        Row: {
          created_at: string
          entry_date: string
          id: string
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_date: string
          id?: string
          text: string
          user_id: string
        }
        Update: {
          created_at?: string
          entry_date?: string
          id?: string
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gratitude_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      house_notes: {
        Row: {
          author_id: string
          created_at: string
          id: string
          lat: number
          lng: number
          note: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          created_at?: string
          id?: string
          lat: number
          lng: number
          note: string
        }
        Update: {
          author_id?: string
          created_at?: string
          id?: string
          lat?: number
          lng?: number
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "house_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hype_events: {
        Row: {
          canvasser_id: string | null
          canvasser_name: string | null
          created_at: string
          id: string
          kind: string
          message: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          canvasser_id?: string | null
          canvasser_name?: string | null
          created_at?: string
          id?: string
          kind: string
          message: string
          payload?: NonNullable<Json>
        }
        Update: {
          canvasser_id?: string | null
          canvasser_name?: string | null
          created_at?: string
          id?: string
          kind?: string
          message?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      in_house_pings: {
        Row: {
          accuracy_m: number | null
          created_at: string
          handled_at: string | null
          handled_by: string | null
          id: string
          lat: number
          lead_address: string | null
          lead_name: string | null
          lng: number
          located_address: string | null
          monday_item_id: string
          note: string | null
          ping_date: string
          rep_id: string
          rep_name: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          lat: number
          lead_address?: string | null
          lead_name?: string | null
          lng: number
          located_address?: string | null
          monday_item_id: string
          note?: string | null
          ping_date?: string
          rep_id: string
          rep_name?: string | null
          status?: string
        }
        Update: {
          accuracy_m?: number | null
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          lat?: number
          lead_address?: string | null
          lead_name?: string | null
          lng?: number
          located_address?: string | null
          monday_item_id?: string
          note?: string | null
          ping_date?: string
          rep_id?: string
          rep_name?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "in_house_pings_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "in_house_pings_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_tokens: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          superseded_at: string | null
          token: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          superseded_at?: string | null
          token?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          superseded_at?: string | null
          token?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      kombat_rep_aliases: {
        Row: {
          board_name: string
          created_at: string
          created_by: string | null
          note: string | null
          profile_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          board_name: string
          created_at?: string
          created_by?: string | null
          note?: string | null
          profile_id: string
          updated_at?: string
        }
        Update: {
          board_name?: string
          created_at?: string
          created_by?: string | null
          note?: string | null
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kombat_rep_aliases_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_events: {
        Row: {
          amount: number | null
          canvasser_id: string | null
          count: number
          created_at: string
          id: string
          kind: string
          occurred_at: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          canvasser_id?: string | null
          count?: number
          created_at?: string
          id?: string
          kind?: string
          occurred_at?: string
          team_id: string
        }
        Update: {
          amount?: number | null
          canvasser_id?: string | null
          count?: number
          created_at?: string
          id?: string
          kind?: string
          occurred_at?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_events_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_issued_notifications: {
        Row: {
          monday_item_id: string
          notified_at: string
          rep_name: string
        }
        ComputedFields: never
        Insert: {
          monday_item_id: string
          notified_at?: string
          rep_name: string
        }
        Update: {
          monday_item_id?: string
          notified_at?: string
          rep_name?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          address: string | null
          canvasser_id: string
          created_at: string
          customer_name: string | null
          deny_reason: string | null
          id: string
          is_sale: boolean
          monday_item_id: string | null
          notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sale_amount: number | null
          sale_cancelled_at: string | null
          status: Database["public"]["Enums"]["lead_status"]
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          canvasser_id: string
          created_at?: string
          customer_name?: string | null
          deny_reason?: string | null
          id?: string
          is_sale?: boolean
          monday_item_id?: string | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_amount?: number | null
          sale_cancelled_at?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          canvasser_id?: string
          created_at?: string
          customer_name?: string | null
          deny_reason?: string | null
          id?: string
          is_sale?: boolean
          monday_item_id?: string | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_amount?: number | null
          sale_cancelled_at?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      lunch_warning_sent: {
        Row: {
          sent_at: string
          time_entry_id: string
        }
        ComputedFields: never
        Insert: {
          sent_at?: string
          time_entry_id: string
        }
        Update: {
          sent_at?: string
          time_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lunch_warning_sent_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: true
            referencedRelation: "time_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lunch_warning_sent_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: true
            referencedRelation: "timesheet_day_detail"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_periods: {
        Row: {
          created_at: string
          id: string
          meal_end: string | null
          meal_start: string
          time_entry_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          meal_end?: string | null
          meal_start?: string
          time_entry_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          meal_end?: string | null
          meal_start?: string
          time_entry_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_periods_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "time_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_periods_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "timesheet_day_detail"
            referencedColumns: ["id"]
          },
        ]
      }
      mentor_contacts: {
        Row: {
          phone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          phone: string
          updated_at?: string
          user_id: string
        }
        Update: {
          phone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mentor_contacts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      monday_write_locks: {
        Row: {
          acquired_at: string
          expires_at: string
          holder: string
          lock_key: string
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string
          expires_at: string
          holder: string
          lock_key: string
        }
        Update: {
          acquired_at?: string
          expires_at?: string
          holder?: string
          lock_key?: string
        }
        Relationships: []
      }
      money_push_log: {
        Row: {
          dedupe_key: string
          kind: string
          pushed_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          dedupe_key: string
          kind: string
          pushed_at?: string
          user_id: string
        }
        Update: {
          dedupe_key?: string
          kind?: string
          pushed_at?: string
          user_id?: string
        }
        Relationships: []
      }
      nightly_approvals: {
        Row: {
          applied_at: string | null
          approvals_item_id: string
          block_board_id: string
          block_item_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          lead_date: string | null
          lead_name: string | null
          office: string | null
          proposed_add_names: string[]
          reason: string | null
          result_note: string | null
          snapshot_rep_names: string[]
          snapshot_statuses: Json | null
          state: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          approvals_item_id: string
          block_board_id: string
          block_item_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          lead_date?: string | null
          lead_name?: string | null
          office?: string | null
          proposed_add_names?: string[]
          reason?: string | null
          result_note?: string | null
          snapshot_rep_names?: string[]
          snapshot_statuses?: Json | null
          state?: string
        }
        Update: {
          applied_at?: string | null
          approvals_item_id?: string
          block_board_id?: string
          block_item_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          lead_date?: string | null
          lead_name?: string | null
          office?: string | null
          proposed_add_names?: string[]
          reason?: string | null
          result_note?: string | null
          snapshot_rep_names?: string[]
          snapshot_statuses?: Json | null
          state?: string
        }
        Relationships: []
      }
      no_show_confirmers: {
        Row: {
          active: boolean
          created_at: string
          id: string
          link_column_title: string
          name: string
          phone: string
          phone_column_title: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          link_column_title: string
          name: string
          phone: string
          phone_column_title?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          link_column_title?: string
          name?: string
          phone?: string
          phone_column_title?: string | null
        }
        Relationships: []
      }
      no_show_escalations: {
        Row: {
          address: string | null
          appt_time: string | null
          board_id: string | null
          called_at: string | null
          card_date: string | null
          confirmer_id: string
          confirmer_name: string
          created_at: string
          customer_phone: string | null
          id: string
          lead_name: string | null
          monday_item_id: string
          monday_synced_at: string | null
          notified_at: string | null
          office_location: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          appt_time?: string | null
          board_id?: string | null
          called_at?: string | null
          card_date?: string | null
          confirmer_id: string
          confirmer_name: string
          created_at?: string
          customer_phone?: string | null
          id?: string
          lead_name?: string | null
          monday_item_id: string
          monday_synced_at?: string | null
          notified_at?: string | null
          office_location?: string | null
          token?: string
        }
        Update: {
          address?: string | null
          appt_time?: string | null
          board_id?: string | null
          called_at?: string | null
          card_date?: string | null
          confirmer_id?: string
          confirmer_name?: string
          created_at?: string
          customer_phone?: string | null
          id?: string
          lead_name?: string | null
          monday_item_id?: string
          monday_synced_at?: string | null
          notified_at?: string | null
          office_location?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "no_show_escalations_confirmer_id_fkey"
            columns: ["confirmer_id"]
            isOneToOne: false
            referencedRelation: "no_show_confirmers"
            referencedColumns: ["id"]
          },
        ]
      }
      objection_attempts: {
        Row: {
          canvasser_id: string
          created_at: string
          deny_reason: string | null
          id: string
          objection_id: string
          points_awarded: number | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          canvasser_id: string
          created_at?: string
          deny_reason?: string | null
          id?: string
          objection_id: string
          points_awarded?: number | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          storage_path: string
        }
        Update: {
          canvasser_id?: string
          created_at?: string
          deny_reason?: string | null
          id?: string
          objection_id?: string
          points_awarded?: number | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "objection_attempts_objection_id_fkey"
            columns: ["objection_id"]
            isOneToOne: false
            referencedRelation: "objections"
            referencedColumns: ["id"]
          },
        ]
      }
      objections: {
        Row: {
          active: boolean
          created_at: string
          door_key: string | null
          id: string
          model_video_path: string | null
          prompt: string | null
          sort: number
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          door_key?: string | null
          id?: string
          model_video_path?: string | null
          prompt?: string | null
          sort?: number
          title: string
        }
        Update: {
          active?: boolean
          created_at?: string
          door_key?: string | null
          id?: string
          model_video_path?: string | null
          prompt?: string | null
          sort?: number
          title?: string
        }
        Relationships: []
      }
      offices: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      ooh_dispatch_decisions: {
        Row: {
          action: string
          board_id: string | null
          candidates: Json | null
          created_at: string
          drive_minutes: number | null
          form_item_id: string | null
          id: string
          issued: boolean
          lead_item_id: string | null
          lead_name: string | null
          mode: string
          office: string | null
          reason: string | null
          rep_name: string | null
          score: number | null
          strength: number | null
          trigger: string
        }
        ComputedFields: never
        Insert: {
          action: string
          board_id?: string | null
          candidates?: Json | null
          created_at?: string
          drive_minutes?: number | null
          form_item_id?: string | null
          id?: string
          issued?: boolean
          lead_item_id?: string | null
          lead_name?: string | null
          mode: string
          office?: string | null
          reason?: string | null
          rep_name?: string | null
          score?: number | null
          strength?: number | null
          trigger: string
        }
        Update: {
          action?: string
          board_id?: string | null
          candidates?: Json | null
          created_at?: string
          drive_minutes?: number | null
          form_item_id?: string | null
          id?: string
          issued?: boolean
          lead_item_id?: string | null
          lead_name?: string | null
          mode?: string
          office?: string | null
          reason?: string | null
          rep_name?: string | null
          score?: number | null
          strength?: number | null
          trigger?: string
        }
        Relationships: []
      }
      ooh_dispatch_writes: {
        Row: {
          actor: string
          board_id: string | null
          column_id: string
          column_label: string | null
          created_at: string
          form_item_id: string | null
          id: string
          item_id: string
          lead_name: string | null
          mode: string
          new_value: string | null
          old_value: string | null
          reason: string | null
          trigger: string | null
        }
        ComputedFields: never
        Insert: {
          actor?: string
          board_id?: string | null
          column_id: string
          column_label?: string | null
          created_at?: string
          form_item_id?: string | null
          id?: string
          item_id: string
          lead_name?: string | null
          mode: string
          new_value?: string | null
          old_value?: string | null
          reason?: string | null
          trigger?: string | null
        }
        Update: {
          actor?: string
          board_id?: string | null
          column_id?: string
          column_label?: string | null
          created_at?: string
          form_item_id?: string | null
          id?: string
          item_id?: string
          lead_name?: string | null
          mode?: string
          new_value?: string | null
          old_value?: string | null
          reason?: string | null
          trigger?: string | null
        }
        Relationships: []
      }
      ooh_missing_report_alerts: {
        Row: {
          alerted_at: string
          board_id: string | null
          lead_item_id: string
          office: string | null
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string
          board_id?: string | null
          lead_item_id: string
          office?: string | null
        }
        Update: {
          alerted_at?: string
          board_id?: string | null
          lead_item_id?: string
          office?: string | null
        }
        Relationships: []
      }
      ooh_processed_reports: {
        Row: {
          board_id: string | null
          customer_key: string | null
          form_item_id: string
          outcome: string | null
          processed_at: string
          target_item_id: string | null
          trigger_uuid: string | null
        }
        ComputedFields: never
        Insert: {
          board_id?: string | null
          customer_key?: string | null
          form_item_id: string
          outcome?: string | null
          processed_at?: string
          target_item_id?: string | null
          trigger_uuid?: string | null
        }
        Update: {
          board_id?: string | null
          customer_key?: string | null
          form_item_id?: string
          outcome?: string | null
          processed_at?: string
          target_item_id?: string | null
          trigger_uuid?: string | null
        }
        Relationships: []
      }
      ooh_report_queue: {
        Row: {
          board_id: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          details_line: string | null
          error: string | null
          form_item_id: string
          id: string
          lead_id: string | null
          office: string | null
          on_block: number | null
          partner: string | null
          plan: Json | null
          raw: Json | null
          reason: string | null
          rep_name: string | null
          result: number | null
          status: string
          target_item_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          board_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          details_line?: string | null
          error?: string | null
          form_item_id: string
          id?: string
          lead_id?: string | null
          office?: string | null
          on_block?: number | null
          partner?: string | null
          plan?: Json | null
          raw?: Json | null
          reason?: string | null
          rep_name?: string | null
          result?: number | null
          status?: string
          target_item_id?: string | null
          updated_at?: string
        }
        Update: {
          board_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          details_line?: string | null
          error?: string | null
          form_item_id?: string
          id?: string
          lead_id?: string | null
          office?: string | null
          on_block?: number | null
          partner?: string | null
          plan?: Json | null
          raw?: Json | null
          reason?: string | null
          rep_name?: string | null
          result?: number | null
          status?: string
          target_item_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      ooh_sales_processing_pending: {
        Row: {
          board_id: string | null
          created_at: string
          customer_key: string | null
          customer_name: string | null
          filled_at: string | null
          form_item_id: string
          sp_item_id: string | null
          values: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          board_id?: string | null
          created_at?: string
          customer_key?: string | null
          customer_name?: string | null
          filled_at?: string | null
          form_item_id: string
          sp_item_id?: string | null
          values: NonNullable<Json>
        }
        Update: {
          board_id?: string | null
          created_at?: string
          customer_key?: string | null
          customer_name?: string | null
          filled_at?: string | null
          form_item_id?: string
          sp_item_id?: string | null
          values?: NonNullable<Json>
        }
        Relationships: []
      }
      ooh_salesproc_followups: {
        Row: {
          advantage: string | null
          attempts: number
          created_at: string
          customer: string | null
          deposit_amount: number | null
          done: boolean
          finance_labels: Json | null
          form_item_id: string
          lead_item_id: string
          outcome: string | null
          reload_labels: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advantage?: string | null
          attempts?: number
          created_at?: string
          customer?: string | null
          deposit_amount?: number | null
          done?: boolean
          finance_labels?: Json | null
          form_item_id: string
          lead_item_id: string
          outcome?: string | null
          reload_labels?: Json | null
          updated_at?: string
        }
        Update: {
          advantage?: string | null
          attempts?: number
          created_at?: string
          customer?: string | null
          deposit_amount?: number | null
          done?: boolean
          finance_labels?: Json | null
          form_item_id?: string
          lead_item_id?: string
          outcome?: string | null
          reload_labels?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      ooh_uncovered_alerts: {
        Row: {
          alerted_at: string
          board_id: string | null
          lead_item_id: string
          office: string | null
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string
          board_id?: string | null
          lead_item_id: string
          office?: string | null
        }
        Update: {
          alerted_at?: string
          board_id?: string | null
          lead_item_id?: string
          office?: string | null
        }
        Relationships: []
      }
      payroll_run_lines: {
        Row: {
          base_pay: number
          canvasser_id: string
          commission: number
          commission_adjustment: number
          display_name: string
          dt_hours: number
          exceptions: NonNullable<Json>
          hourly_rate: number
          hours: number
          id: string
          meal_premium_count: number
          meal_premium_pay: number
          monster_bonus: number
          ot_hours: number
          ot_premium_pay: number
          rank: string | null
          reg_hours: number
          regular_rate: number
          rest_premium_count: number
          rest_premium_pay: number
          run_id: string
          sick_hours: number
          sick_pay: number
          sit_bonus: number
          snapshot: NonNullable<Json>
          total_pay: number
        }
        ComputedFields: never
        Insert: {
          base_pay?: number
          canvasser_id: string
          commission?: number
          commission_adjustment?: number
          display_name: string
          dt_hours?: number
          exceptions?: NonNullable<Json>
          hourly_rate?: number
          hours?: number
          id?: string
          meal_premium_count?: number
          meal_premium_pay?: number
          monster_bonus?: number
          ot_hours?: number
          ot_premium_pay?: number
          rank?: string | null
          reg_hours?: number
          regular_rate?: number
          rest_premium_count?: number
          rest_premium_pay?: number
          run_id: string
          sick_hours?: number
          sick_pay?: number
          sit_bonus?: number
          snapshot?: NonNullable<Json>
          total_pay?: number
        }
        Update: {
          base_pay?: number
          canvasser_id?: string
          commission?: number
          commission_adjustment?: number
          display_name?: string
          dt_hours?: number
          exceptions?: NonNullable<Json>
          hourly_rate?: number
          hours?: number
          id?: string
          meal_premium_count?: number
          meal_premium_pay?: number
          monster_bonus?: number
          ot_hours?: number
          ot_premium_pay?: number
          rank?: string | null
          reg_hours?: number
          regular_rate?: number
          rest_premium_count?: number
          rest_premium_pay?: number
          run_id?: string
          sick_hours?: number
          sick_pay?: number
          sit_bonus?: number
          snapshot?: NonNullable<Json>
          total_pay?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_run_lines_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_runs: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string
          id: string
          notes: string | null
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          status: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by: string
          id?: string
          notes?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          status?: string
          week_start: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          notes?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          status?: string
          week_start?: string
        }
        Relationships: []
      }
      plan_pm_alert_log: {
        Row: {
          alerted_at: string
          monday_item_id: string
          status_note_date: string
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string
          monday_item_id: string
          status_note_date: string
        }
        Update: {
          alerted_at?: string
          monday_item_id?: string
          status_note_date?: string
        }
        Relationships: []
      }
      production_job_notes: {
        Row: {
          monday_item_id: string
          notes_digest: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          monday_item_id: string
          notes_digest?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          monday_item_id?: string
          notes_digest?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_job_notes_monday_item_id_fkey"
            columns: ["monday_item_id"]
            isOneToOne: true
            referencedRelation: "active_jobs_map"
            referencedColumns: ["monday_item_id"]
          },
          {
            foreignKeyName: "production_job_notes_monday_item_id_fkey"
            columns: ["monday_item_id"]
            isOneToOne: true
            referencedRelation: "production_jobs"
            referencedColumns: ["monday_item_id"]
          },
        ]
      }
      production_job_overrides: {
        Row: {
          based_on_note_date: string | null
          homeowner_status: string
          monday_item_id: string
          note: string | null
          set_at: string
          set_by: string
        }
        ComputedFields: never
        Insert: {
          based_on_note_date?: string | null
          homeowner_status: string
          monday_item_id: string
          note?: string | null
          set_at?: string
          set_by: string
        }
        Update: {
          based_on_note_date?: string | null
          homeowner_status?: string
          monday_item_id?: string
          note?: string | null
          set_at?: string
          set_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_job_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      production_jobs: {
        Row: {
          address: string | null
          advantage_plus: boolean
          board_id: string
          completion_date: string | null
          created_at: string
          delayed_until: string | null
          geo_source: string | null
          group_id: string
          group_title: string
          homeowner_name: string | null
          homeowner_status: string
          homeowner_status_note_date: string | null
          homeowner_status_reason: string | null
          lat: number | null
          lng: number | null
          monday_item_id: string
          office_location: string | null
          pm_monday_ids: number[]
          pm_name: string | null
          prev_schedule_end: string | null
          prev_schedule_start: string | null
          projects: string | null
          referral_status: string | null
          reloaded: string | null
          reloads: string | null
          rep_monday_ids: number[]
          reps: string[]
          reviews_status: string | null
          sale_amount: number
          schedule_end: string | null
          schedule_start: string | null
          status_label: string | null
          updated_at: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          advantage_plus?: boolean
          board_id: string
          completion_date?: string | null
          created_at?: string
          delayed_until?: string | null
          geo_source?: string | null
          group_id: string
          group_title: string
          homeowner_name?: string | null
          homeowner_status?: string
          homeowner_status_note_date?: string | null
          homeowner_status_reason?: string | null
          lat?: number | null
          lng?: number | null
          monday_item_id: string
          office_location?: string | null
          pm_monday_ids?: number[]
          pm_name?: string | null
          prev_schedule_end?: string | null
          prev_schedule_start?: string | null
          projects?: string | null
          referral_status?: string | null
          reloaded?: string | null
          reloads?: string | null
          rep_monday_ids?: number[]
          reps?: string[]
          reviews_status?: string | null
          sale_amount?: number
          schedule_end?: string | null
          schedule_start?: string | null
          status_label?: string | null
          updated_at?: string
          zip?: string | null
        }
        Update: {
          address?: string | null
          advantage_plus?: boolean
          board_id?: string
          completion_date?: string | null
          created_at?: string
          delayed_until?: string | null
          geo_source?: string | null
          group_id?: string
          group_title?: string
          homeowner_name?: string | null
          homeowner_status?: string
          homeowner_status_note_date?: string | null
          homeowner_status_reason?: string | null
          lat?: number | null
          lng?: number | null
          monday_item_id?: string
          office_location?: string | null
          pm_monday_ids?: number[]
          pm_name?: string | null
          prev_schedule_end?: string | null
          prev_schedule_start?: string | null
          projects?: string | null
          referral_status?: string | null
          reloaded?: string | null
          reloads?: string | null
          rep_monday_ids?: number[]
          reps?: string[]
          reviews_status?: string | null
          sale_amount?: number
          schedule_end?: string | null
          schedule_start?: string | null
          status_label?: string | null
          updated_at?: string
          zip?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          avg_commission: number
          consecutive_weeks_3_plus_sits: number
          consecutive_weeks_7_plus_sits: number
          created_at: string
          current_rank: string | null
          display_name: string
          id: string
          is_active: boolean
          is_placeholder: boolean
          level: number
          merged_into: string | null
          monthly_goal: number
          non_person: boolean
          office_location: string
          pay_lock_evaluated_week: string | null
          pay_lock_prev_reverted_on: string | null
          pay_lock_prev_status: string | null
          pay_lock_prev_warned_on: string | null
          pay_lock_reverted_on: string | null
          pay_lock_status: string
          pay_lock_warned_on: string | null
          recruits_count: number
          rolling_4_week_sit_avg: number
          status: Database["public"]["Enums"]["canvasser_status"]
          suspension_tracked: boolean
          team_id: string | null
          updated_at: string
          van_locked_at: string | null
          van_locked_by: string | null
          weekly_income_goal: number
          weekly_volume_goal: number | null
          xp: number
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          avg_commission?: number
          consecutive_weeks_3_plus_sits?: number
          consecutive_weeks_7_plus_sits?: number
          created_at?: string
          current_rank?: string | null
          display_name: string
          id: string
          is_active?: boolean
          is_placeholder?: boolean
          level?: number
          merged_into?: string | null
          monthly_goal?: number
          non_person?: boolean
          office_location?: string
          pay_lock_evaluated_week?: string | null
          pay_lock_prev_reverted_on?: string | null
          pay_lock_prev_status?: string | null
          pay_lock_prev_warned_on?: string | null
          pay_lock_reverted_on?: string | null
          pay_lock_status?: string
          pay_lock_warned_on?: string | null
          recruits_count?: number
          rolling_4_week_sit_avg?: number
          status?: Database["public"]["Enums"]["canvasser_status"]
          suspension_tracked?: boolean
          team_id?: string | null
          updated_at?: string
          van_locked_at?: string | null
          van_locked_by?: string | null
          weekly_income_goal?: number
          weekly_volume_goal?: number | null
          xp?: number
        }
        Update: {
          avatar_url?: string | null
          avg_commission?: number
          consecutive_weeks_3_plus_sits?: number
          consecutive_weeks_7_plus_sits?: number
          created_at?: string
          current_rank?: string | null
          display_name?: string
          id?: string
          is_active?: boolean
          is_placeholder?: boolean
          level?: number
          merged_into?: string | null
          monthly_goal?: number
          non_person?: boolean
          office_location?: string
          pay_lock_evaluated_week?: string | null
          pay_lock_prev_reverted_on?: string | null
          pay_lock_prev_status?: string | null
          pay_lock_prev_warned_on?: string | null
          pay_lock_reverted_on?: string | null
          pay_lock_status?: string
          pay_lock_warned_on?: string | null
          recruits_count?: number
          rolling_4_week_sit_avg?: number
          status?: Database["public"]["Enums"]["canvasser_status"]
          suspension_tracked?: boolean
          team_id?: string | null
          updated_at?: string
          van_locked_at?: string | null
          van_locked_by?: string | null
          weekly_income_goal?: number
          weekly_volume_goal?: number | null
          xp?: number
        }
        Relationships: [
          {
            foreignKeyName: "profiles_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_team_fk"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_van_locked_by_fkey"
            columns: ["van_locked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purpose_admin_config: {
        Row: {
          created_at: string
          enable_post_workshop_edits: boolean
          id: boolean
          leadership_visibility_notice: string
          sales_rep_feature_enabled: boolean
          show_existing_crm_summary: boolean
          show_optional_weekly_reflection: boolean
          updated_at: string
          workshop_launch_mode: string
          workshop_version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enable_post_workshop_edits?: boolean
          id?: boolean
          leadership_visibility_notice?: string
          sales_rep_feature_enabled?: boolean
          show_existing_crm_summary?: boolean
          show_optional_weekly_reflection?: boolean
          updated_at?: string
          workshop_launch_mode?: string
          workshop_version?: number
        }
        Update: {
          created_at?: string
          enable_post_workshop_edits?: boolean
          id?: boolean
          leadership_visibility_notice?: string
          sales_rep_feature_enabled?: boolean
          show_existing_crm_summary?: boolean
          show_optional_weekly_reflection?: boolean
          updated_at?: string
          workshop_launch_mode?: string
          workshop_version?: number
        }
        Relationships: []
      }
      purpose_answers: {
        Row: {
          answer_type: string
          answer_value_date: string | null
          answer_value_json: Json | null
          answer_value_number: number | null
          answer_value_text: string | null
          answer_version: number
          answered_at: string
          created_at: string
          id: string
          is_current: boolean
          module_key: string
          purpose_profile_id: string
          question_key: string
          required: boolean
          updated_at: string
          user_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          answer_type: string
          answer_value_date?: string | null
          answer_value_json?: Json | null
          answer_value_number?: number | null
          answer_value_text?: string | null
          answer_version?: number
          answered_at?: string
          created_at?: string
          id?: string
          is_current?: boolean
          module_key: string
          purpose_profile_id: string
          question_key: string
          required?: boolean
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          answer_type?: string
          answer_value_date?: string | null
          answer_value_json?: Json | null
          answer_value_number?: number | null
          answer_value_text?: string | null
          answer_version?: number
          answered_at?: string
          created_at?: string
          id?: string
          is_current?: boolean
          module_key?: string
          purpose_profile_id?: string
          question_key?: string
          required?: boolean
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "purpose_answers_purpose_profile_id_user_id_fkey"
            columns: ["purpose_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "purpose_profiles"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      purpose_beliefs: {
        Row: {
          belief_categories_json: Json | null
          belief_source_categories_json: Json | null
          belief_to_question: string | null
          ceiling_reason_category: string | null
          ceiling_reason_free_text: string | null
          ceiling_type: string | null
          created_at: string
          current_ceiling_amount: number | null
          development_gap_categories_json: Json | null
          fact_statement: string | null
          id: string
          old_belief_statement: string | null
          possibility_statement: string | null
          primary_constraint_category: string | null
          purpose_profile_id: string
          stated_ceiling_reason: string | null
          story_statement: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          belief_categories_json?: Json | null
          belief_source_categories_json?: Json | null
          belief_to_question?: string | null
          ceiling_reason_category?: string | null
          ceiling_reason_free_text?: string | null
          ceiling_type?: string | null
          created_at?: string
          current_ceiling_amount?: number | null
          development_gap_categories_json?: Json | null
          fact_statement?: string | null
          id?: string
          old_belief_statement?: string | null
          possibility_statement?: string | null
          primary_constraint_category?: string | null
          purpose_profile_id: string
          stated_ceiling_reason?: string | null
          story_statement?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          belief_categories_json?: Json | null
          belief_source_categories_json?: Json | null
          belief_to_question?: string | null
          ceiling_reason_category?: string | null
          ceiling_reason_free_text?: string | null
          ceiling_type?: string | null
          created_at?: string
          current_ceiling_amount?: number | null
          development_gap_categories_json?: Json | null
          fact_statement?: string | null
          id?: string
          old_belief_statement?: string | null
          possibility_statement?: string | null
          primary_constraint_category?: string | null
          purpose_profile_id?: string
          stated_ceiling_reason?: string | null
          story_statement?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purpose_beliefs_purpose_profile_id_user_id_fkey"
            columns: ["purpose_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "purpose_profiles"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      purpose_goals: {
        Row: {
          chosen: boolean
          confidence_rating: number | null
          created_at: string
          goal_description: string | null
          goal_title: string | null
          goal_type: string
          id: string
          life_area: string | null
          measurable_outcome: string | null
          purpose_profile_id: string
          target_date: string | null
          updated_at: string
          user_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          chosen?: boolean
          confidence_rating?: number | null
          created_at?: string
          goal_description?: string | null
          goal_title?: string | null
          goal_type: string
          id?: string
          life_area?: string | null
          measurable_outcome?: string | null
          purpose_profile_id: string
          target_date?: string | null
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          chosen?: boolean
          confidence_rating?: number | null
          created_at?: string
          goal_description?: string | null
          goal_title?: string | null
          goal_type?: string
          id?: string
          life_area?: string | null
          measurable_outcome?: string | null
          purpose_profile_id?: string
          target_date?: string | null
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "purpose_goals_purpose_profile_id_user_id_fkey"
            columns: ["purpose_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "purpose_profiles"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      purpose_if_then_plans: {
        Row: {
          created_at: string
          full_if_then_statement: string | null
          id: string
          purpose_profile_id: string
          response_statement: string | null
          trigger_statement: string | null
          trigger_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_if_then_statement?: string | null
          id?: string
          purpose_profile_id: string
          response_statement?: string | null
          trigger_statement?: string | null
          trigger_type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          full_if_then_statement?: string | null
          id?: string
          purpose_profile_id?: string
          response_statement?: string | null
          trigger_statement?: string | null
          trigger_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purpose_if_then_plans_purpose_profile_id_user_id_fkey"
            columns: ["purpose_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "purpose_profiles"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      purpose_leadership_notes: {
        Row: {
          author_user_id: string
          created_at: string
          id: string
          note_text: string
          note_type: string
          purpose_profile_id: string
          updated_at: string
          visible_to_rep: boolean
        }
        ComputedFields: never
        Insert: {
          author_user_id: string
          created_at?: string
          id?: string
          note_text: string
          note_type?: string
          purpose_profile_id: string
          updated_at?: string
          visible_to_rep?: boolean
        }
        Update: {
          author_user_id?: string
          created_at?: string
          id?: string
          note_text?: string
          note_type?: string
          purpose_profile_id?: string
          updated_at?: string
          visible_to_rep?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "purpose_leadership_notes_author_user_id_fkey"
            columns: ["author_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purpose_leadership_notes_purpose_profile_id_fkey"
            columns: ["purpose_profile_id"]
            isOneToOne: false
            referencedRelation: "purpose_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purpose_profiles: {
        Row: {
          completed_at: string | null
          created_at: string
          current_module: string | null
          current_step: string | null
          id: string
          last_reviewed_at: string | null
          leadership_follow_up_date: string | null
          leadership_next_action: string | null
          leadership_status: string | null
          role: string
          started_at: string
          status: string
          updated_at: string
          user_id: string
          version_number: number
          workshop_completed: boolean
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          current_module?: string | null
          current_step?: string | null
          id?: string
          last_reviewed_at?: string | null
          leadership_follow_up_date?: string | null
          leadership_next_action?: string | null
          leadership_status?: string | null
          role?: string
          started_at?: string
          status?: string
          updated_at?: string
          user_id: string
          version_number?: number
          workshop_completed?: boolean
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          current_module?: string | null
          current_step?: string | null
          id?: string
          last_reviewed_at?: string | null
          leadership_follow_up_date?: string | null
          leadership_next_action?: string | null
          leadership_status?: string | null
          role?: string
          started_at?: string
          status?: string
          updated_at?: string
          user_id?: string
          version_number?: number
          workshop_completed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "purpose_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purpose_reflections: {
        Row: {
          answer_text: string
          created_at: string
          id: string
          prompt_key: string
          purpose_profile_id: string
          reflection_date: string
          updated_at: string
          user_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          answer_text: string
          created_at?: string
          id?: string
          prompt_key?: string
          purpose_profile_id: string
          reflection_date?: string
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          answer_text?: string
          created_at?: string
          id?: string
          prompt_key?: string
          purpose_profile_id?: string
          reflection_date?: string
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "purpose_reflections_purpose_profile_id_user_id_fkey"
            columns: ["purpose_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "purpose_profiles"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      purpose_revision_log: {
        Row: {
          action: string
          actor: string | null
          happened_at: string
          id: number
          new_row: Json | null
          old_row: Json | null
          purpose_profile_id: string
          row_id: string
          table_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          happened_at?: string
          id?: never
          new_row?: Json | null
          old_row?: Json | null
          purpose_profile_id: string
          row_id: string
          table_name: string
          user_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          happened_at?: string
          id?: never
          new_row?: Json | null
          old_row?: Json | null
          purpose_profile_id?: string
          row_id?: string
          table_name?: string
          user_id?: string
        }
        Relationships: []
      }
      purpose_safety_flags: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          cleared_at: string | null
          cleared_by: string | null
          created_at: string
          flagged_at: string
          id: string
          module_key: string | null
          purpose_profile_id: string
          question_key: string | null
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          created_at?: string
          flagged_at?: string
          id?: string
          module_key?: string | null
          purpose_profile_id: string
          question_key?: string | null
          source?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          created_at?: string
          flagged_at?: string
          id?: string
          module_key?: string | null
          purpose_profile_id?: string
          question_key?: string | null
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purpose_safety_flags_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purpose_safety_flags_cleared_by_fkey"
            columns: ["cleared_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purpose_safety_flags_purpose_profile_id_user_id_fkey"
            columns: ["purpose_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "purpose_profiles"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      purpose_whys: {
        Row: {
          answer_categories_json: Json | null
          answer_category: string | null
          answer_text: string | null
          created_at: string
          id: string
          is_core_why: boolean
          level_number: number
          prompt_text: string | null
          purpose_profile_id: string
          updated_at: string
          user_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          answer_categories_json?: Json | null
          answer_category?: string | null
          answer_text?: string | null
          created_at?: string
          id?: string
          is_core_why?: boolean
          level_number: number
          prompt_text?: string | null
          purpose_profile_id: string
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          answer_categories_json?: Json | null
          answer_category?: string | null
          answer_text?: string | null
          created_at?: string
          id?: string
          is_core_why?: boolean
          level_number?: number
          prompt_text?: string | null
          purpose_profile_id?: string
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "purpose_whys_purpose_profile_id_user_id_fkey"
            columns: ["purpose_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "purpose_profiles"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rep_commission_notes: {
        Row: {
          actual_amount: number | null
          created_at: string
          estimated_amount: number | null
          id: string
          monday_item_id: string
          next_payroll: boolean
          paid_at: string | null
          rep_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_amount?: number | null
          created_at?: string
          estimated_amount?: number | null
          id?: string
          monday_item_id: string
          next_payroll?: boolean
          paid_at?: string | null
          rep_id: string
          updated_at?: string
        }
        Update: {
          actual_amount?: number | null
          created_at?: string
          estimated_amount?: number | null
          id?: string
          monday_item_id?: string
          next_payroll?: boolean
          paid_at?: string | null
          rep_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rep_commission_notes_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rep_day_bonuses: {
        Row: {
          amount: number
          bonus_date: string
          created_at: string
          id: string
          job_count: number
          jobs: NonNullable<Json>
          locked_at: string | null
          rep_name: string
          status: string
          tier: string
          updated_at: string
          volume: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          bonus_date: string
          created_at?: string
          id?: string
          job_count: number
          jobs?: NonNullable<Json>
          locked_at?: string | null
          rep_name: string
          status: string
          tier: string
          updated_at?: string
          volume: number
        }
        Update: {
          amount?: number
          bonus_date?: string
          created_at?: string
          id?: string
          job_count?: number
          jobs?: NonNullable<Json>
          locked_at?: string | null
          rep_name?: string
          status?: string
          tier?: string
          updated_at?: string
          volume?: number
        }
        Relationships: []
      }
      rep_job_visits: {
        Row: {
          created_at: string
          id: string
          monday_item_id: string
          rep_id: string
          visited_on: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          monday_item_id: string
          rep_id: string
          visited_on: string
        }
        Update: {
          created_at?: string
          id?: string
          monday_item_id?: string
          rep_id?: string
          visited_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "rep_job_visits_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rep_photos: {
        Row: {
          cartoon_full_url: string | null
          cartoon_meta: Json | null
          cartoon_portrait_url: string | null
          cartoon_prompt: string | null
          cartoon_status: string
          monday_user_id: number
          name: string
          name_norm: string
          photo_url: string | null
          source_hash: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cartoon_full_url?: string | null
          cartoon_meta?: Json | null
          cartoon_portrait_url?: string | null
          cartoon_prompt?: string | null
          cartoon_status?: string
          monday_user_id: number
          name: string
          name_norm: string
          photo_url?: string | null
          source_hash?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          cartoon_full_url?: string | null
          cartoon_meta?: Json | null
          cartoon_portrait_url?: string | null
          cartoon_prompt?: string | null
          cartoon_status?: string
          monday_user_id?: number
          name?: string
          name_norm?: string
          photo_url?: string | null
          source_hash?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      rep_sale_notifications: {
        Row: {
          monday_item_id: string
          notified_at: string
        }
        ComputedFields: never
        Insert: {
          monday_item_id: string
          notified_at?: string
        }
        Update: {
          monday_item_id?: string
          notified_at?: string
        }
        Relationships: []
      }
      repcard_canvasser_results: {
        Row: {
          active: boolean
          appts_set: number
          avg_distance_mi: number | null
          avg_doors_per_day: number | null
          close_ratio_pct: number | null
          door_knocked_days: number
          doors_knocked: number
          first_door_knock: string | null
          id: string
          imported_at: string
          last_door_knock: string | null
          office: string | null
          period_end: string
          period_start: string
          rep_name: string
          repcard_user_id: number | null
          source: string
          talk_ratio_pct: number | null
          talked_to: number
          team: string | null
          time_in_field_hours: number | null
          verified_door_knock: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          appts_set?: number
          avg_distance_mi?: number | null
          avg_doors_per_day?: number | null
          close_ratio_pct?: number | null
          door_knocked_days?: number
          doors_knocked?: number
          first_door_knock?: string | null
          id?: string
          imported_at?: string
          last_door_knock?: string | null
          office?: string | null
          period_end: string
          period_start: string
          rep_name: string
          repcard_user_id?: number | null
          source?: string
          talk_ratio_pct?: number | null
          talked_to?: number
          team?: string | null
          time_in_field_hours?: number | null
          verified_door_knock?: number
        }
        Update: {
          active?: boolean
          appts_set?: number
          avg_distance_mi?: number | null
          avg_doors_per_day?: number | null
          close_ratio_pct?: number | null
          door_knocked_days?: number
          doors_knocked?: number
          first_door_knock?: string | null
          id?: string
          imported_at?: string
          last_door_knock?: string | null
          office?: string | null
          period_end?: string
          period_start?: string
          rep_name?: string
          repcard_user_id?: number | null
          source?: string
          talk_ratio_pct?: number | null
          talked_to?: number
          team?: string | null
          time_in_field_hours?: number | null
          verified_door_knock?: number
        }
        Relationships: []
      }
      repcard_territory_history: {
        Row: {
          assigned_at: string | null
          assigned_by_name: string | null
          color: string | null
          id: string
          imported_at: string
          office: string | null
          polygon_coordinates: NonNullable<Json>
          rep_name: string | null
          repcard_area_id: number | null
          repcard_user_id: number | null
          source: string
          team: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          assigned_by_name?: string | null
          color?: string | null
          id?: string
          imported_at?: string
          office?: string | null
          polygon_coordinates: NonNullable<Json>
          rep_name?: string | null
          repcard_area_id?: number | null
          repcard_user_id?: number | null
          source?: string
          team?: string | null
        }
        Update: {
          assigned_at?: string | null
          assigned_by_name?: string | null
          color?: string | null
          id?: string
          imported_at?: string
          office?: string | null
          polygon_coordinates?: NonNullable<Json>
          rep_name?: string | null
          repcard_area_id?: number | null
          repcard_user_id?: number | null
          source?: string
          team?: string | null
        }
        Relationships: []
      }
      report_collections: {
        Row: {
          actual_amount: number
          anticipated_date: string | null
          board_id: string
          board_name: string
          collected_date: string | null
          collection_month: string
          created_at: string
          customer_name: string | null
          date_deposited: string | null
          group_title: string | null
          in_bank: string | null
          milestone: string | null
          monday_item_id: string
          notes: string | null
          office: string | null
          payment_type: string | null
          planned_amount: number
          status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_amount?: number
          anticipated_date?: string | null
          board_id: string
          board_name: string
          collected_date?: string | null
          collection_month: string
          created_at?: string
          customer_name?: string | null
          date_deposited?: string | null
          group_title?: string | null
          in_bank?: string | null
          milestone?: string | null
          monday_item_id: string
          notes?: string | null
          office?: string | null
          payment_type?: string | null
          planned_amount?: number
          status?: string | null
          updated_at?: string
        }
        Update: {
          actual_amount?: number
          anticipated_date?: string | null
          board_id?: string
          board_name?: string
          collected_date?: string | null
          collection_month?: string
          created_at?: string
          customer_name?: string | null
          date_deposited?: string | null
          group_title?: string | null
          in_bank?: string | null
          milestone?: string | null
          monday_item_id?: string
          notes?: string | null
          office?: string | null
          payment_type?: string | null
          planned_amount?: number
          status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      report_sale_reloads: {
        Row: {
          board_id: string
          board_name: string
          created_at: string
          date_went: string | null
          due_date: string | null
          name: string | null
          parent_item_id: string
          report_month: string
          reps: string[]
          result: string | null
          subitem_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          board_id: string
          board_name: string
          created_at?: string
          date_went?: string | null
          due_date?: string | null
          name?: string | null
          parent_item_id: string
          report_month: string
          reps?: string[]
          result?: string | null
          subitem_id: string
          updated_at?: string
        }
        Update: {
          board_id?: string
          board_name?: string
          created_at?: string
          date_went?: string | null
          due_date?: string | null
          name?: string | null
          parent_item_id?: string
          report_month?: string
          reps?: string[]
          result?: string | null
          subitem_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      report_sales: {
        Row: {
          advantage_plus: string | null
          board_id: string
          board_name: string
          cancel_amt: number
          created_at: string
          customer_name: string | null
          date_sold: string | null
          marketing_home: string | null
          monday_item_id: string
          office: string | null
          phone: string | null
          report_month: string
          reps: string[]
          sale_amt: number
          sales_count: string | null
          source: string | null
          updated_at: string
          wcc: string | null
        }
        ComputedFields: never
        Insert: {
          advantage_plus?: string | null
          board_id: string
          board_name: string
          cancel_amt?: number
          created_at?: string
          customer_name?: string | null
          date_sold?: string | null
          marketing_home?: string | null
          monday_item_id: string
          office?: string | null
          phone?: string | null
          report_month: string
          reps?: string[]
          sale_amt?: number
          sales_count?: string | null
          source?: string | null
          updated_at?: string
          wcc?: string | null
        }
        Update: {
          advantage_plus?: string | null
          board_id?: string
          board_name?: string
          cancel_amt?: number
          created_at?: string
          customer_name?: string | null
          date_sold?: string | null
          marketing_home?: string | null
          monday_item_id?: string
          office?: string | null
          phone?: string | null
          report_month?: string
          reps?: string[]
          sale_amt?: number
          sales_count?: string | null
          source?: string | null
          updated_at?: string
          wcc?: string | null
        }
        Relationships: []
      }
      respawn_requests: {
        Row: {
          approved_shifts: string[] | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          late: boolean
          monday_item_id: string | null
          office: string
          reason: string | null
          rep_name: string
          shifts: string[]
          status: string
          updated_at: string
          user_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          approved_shifts?: string[] | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          late?: boolean
          monday_item_id?: string | null
          office: string
          reason?: string | null
          rep_name: string
          shifts?: string[]
          status?: string
          updated_at?: string
          user_id: string
          week_start: string
        }
        Update: {
          approved_shifts?: string[] | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          late?: boolean
          monday_item_id?: string | null
          office?: string
          reason?: string | null
          rep_name?: string
          shifts?: string[]
          status?: string
          updated_at?: string
          user_id?: string
          week_start?: string
        }
        Relationships: []
      }
      respawn_recurring: {
        Row: {
          approved_shifts: string[] | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          monday_item_id: string | null
          office: string
          reason: string | null
          rep_name: string
          shifts: string[]
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          approved_shifts?: string[] | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          monday_item_id?: string | null
          office: string
          reason?: string | null
          rep_name: string
          shifts?: string[]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          approved_shifts?: string[] | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          monday_item_id?: string | null
          office?: string
          reason?: string | null
          rep_name?: string
          shifts?: string[]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rest_breaks: {
        Row: {
          break_end: string | null
          break_start: string
          created_at: string
          id: string
          time_entry_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          break_end?: string | null
          break_start?: string
          created_at?: string
          id?: string
          time_entry_id: string
          user_id: string
        }
        Update: {
          break_end?: string | null
          break_start?: string
          created_at?: string
          id?: string
          time_entry_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rest_breaks_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "time_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rest_breaks_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "timesheet_day_detail"
            referencedColumns: ["id"]
          },
        ]
      }
      rest_reminder_sent: {
        Row: {
          sent_at: string
          stage: number
          time_entry_id: string
        }
        ComputedFields: never
        Insert: {
          sent_at?: string
          stage: number
          time_entry_id: string
        }
        Update: {
          sent_at?: string
          stage?: number
          time_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rest_reminder_sent_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "time_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rest_reminder_sent_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "timesheet_day_detail"
            referencedColumns: ["id"]
          },
        ]
      }
      scorecard_push_log: {
        Row: {
          canvasser_id: string
          mentor_id: string
          pushed_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          canvasser_id: string
          mentor_id: string
          pushed_at?: string
          week_start: string
        }
        Update: {
          canvasser_id?: string
          mentor_id?: string
          pushed_at?: string
          week_start?: string
        }
        Relationships: []
      }
      sick_leave_ledger: {
        Row: {
          absence_id: string | null
          created_at: string
          created_by: string | null
          entry_date: string
          hours: number
          id: number
          kind: string
          note: string | null
          user_id: string
          week_start: string | null
        }
        ComputedFields: never
        Insert: {
          absence_id?: string | null
          created_at?: string
          created_by?: string | null
          entry_date: string
          hours: number
          id?: never
          kind: string
          note?: string | null
          user_id: string
          week_start?: string | null
        }
        Update: {
          absence_id?: string | null
          created_at?: string
          created_by?: string | null
          entry_date?: string
          hours?: number
          id?: never
          kind?: string
          note?: string | null
          user_id?: string
          week_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sick_leave_ledger_absence_id_fkey"
            columns: ["absence_id"]
            isOneToOne: false
            referencedRelation: "day_off_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          active_monday_board_oc: string | null
          active_monday_board_sd: string | null
          auto_unassign_stale_areas_enabled: boolean
          confirmer_dial_credit: boolean
          confirmer_recycle_credit: boolean
          created_at: string
          daily_assignment_enabled: boolean
          daily_assignment_excluded_teams: string[]
          daily_assignment_rest_days: number
          daily_assignment_turfs_per_canvasser: number
          dispatch_pairing: Json | null
          id: boolean
          incoming_leads_board_id: string | null
          live_dispatch_mode: string
          mentor_text_enabled: boolean
          monday_api_token: string | null
          monday_template_board_id: string | null
          monday_webhook_secret: string | null
          monday_webhooks: NonNullable<Json>
          nightly_auto_issue_enabled: boolean
          office_timeoff_approver_ids: string[]
          ooh_autocreate: boolean
          ooh_form_url: string | null
          ooh_go_live_at: string | null
          ooh_writeback_board_allowlist: string | null
          ooh_writeback_mode: string
          profile_photo_remind_later: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_monday_board_oc?: string | null
          active_monday_board_sd?: string | null
          auto_unassign_stale_areas_enabled?: boolean
          confirmer_dial_credit?: boolean
          confirmer_recycle_credit?: boolean
          created_at?: string
          daily_assignment_enabled?: boolean
          daily_assignment_excluded_teams?: string[]
          daily_assignment_rest_days?: number
          daily_assignment_turfs_per_canvasser?: number
          dispatch_pairing?: Json | null
          id?: boolean
          incoming_leads_board_id?: string | null
          live_dispatch_mode?: string
          mentor_text_enabled?: boolean
          monday_api_token?: string | null
          monday_template_board_id?: string | null
          monday_webhook_secret?: string | null
          monday_webhooks?: NonNullable<Json>
          nightly_auto_issue_enabled?: boolean
          office_timeoff_approver_ids?: string[]
          ooh_autocreate?: boolean
          ooh_form_url?: string | null
          ooh_go_live_at?: string | null
          ooh_writeback_board_allowlist?: string | null
          ooh_writeback_mode?: string
          profile_photo_remind_later?: boolean
          updated_at?: string
        }
        Update: {
          active_monday_board_oc?: string | null
          active_monday_board_sd?: string | null
          auto_unassign_stale_areas_enabled?: boolean
          confirmer_dial_credit?: boolean
          confirmer_recycle_credit?: boolean
          created_at?: string
          daily_assignment_enabled?: boolean
          daily_assignment_excluded_teams?: string[]
          daily_assignment_rest_days?: number
          daily_assignment_turfs_per_canvasser?: number
          dispatch_pairing?: Json | null
          id?: boolean
          incoming_leads_board_id?: string | null
          live_dispatch_mode?: string
          mentor_text_enabled?: boolean
          monday_api_token?: string | null
          monday_template_board_id?: string | null
          monday_webhook_secret?: string | null
          monday_webhooks?: NonNullable<Json>
          nightly_auto_issue_enabled?: boolean
          office_timeoff_approver_ids?: string[]
          ooh_autocreate?: boolean
          ooh_form_url?: string | null
          ooh_go_live_at?: string | null
          ooh_writeback_board_allowlist?: string | null
          ooh_writeback_mode?: string
          profile_photo_remind_later?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      teams: {
        Row: {
          captain_id: string | null
          color: string
          created_at: string
          id: string
          name: string
          office_id: string | null
          office_location: string
        }
        ComputedFields: never
        Insert: {
          captain_id?: string | null
          color?: string
          created_at?: string
          id?: string
          name: string
          office_id?: string | null
          office_location?: string
        }
        Update: {
          captain_id?: string | null
          color?: string
          created_at?: string
          id?: string
          name?: string
          office_id?: string | null
          office_location?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_captain_id_fkey"
            columns: ["captain_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_office_id_fkey"
            columns: ["office_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
        ]
      }
      territories: {
        Row: {
          canvasser_id: string | null
          color: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          polygon: NonNullable<Json>
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canvasser_id?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          polygon: NonNullable<Json>
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          canvasser_id?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          polygon?: NonNullable<Json>
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "territories_canvasser_id_fkey"
            columns: ["canvasser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "territories_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "territories_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      time_clock_exceptions: {
        Row: {
          created_at: string
          early_from: string | null
          exception_date: string
          granted_by: string
          id: string
          late_until: string | null
          reason: string
          revoked_at: string | null
          revoked_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          early_from?: string | null
          exception_date: string
          granted_by: string
          id?: string
          late_until?: string | null
          reason: string
          revoked_at?: string | null
          revoked_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          early_from?: string | null
          exception_date?: string
          granted_by?: string
          id?: string
          late_until?: string | null
          reason?: string
          revoked_at?: string | null
          revoked_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      time_entries: {
        Row: {
          billable_hours: number
          clock_in: string
          clock_out: string | null
          created_at: string
          entry_source: string
          flag_reasons: string[]
          id: string
          log_date: string
          meal_status: string
          needs_correction: boolean
          rest_break_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          second_meal_status: string
          updated_at: string
          user_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          billable_hours?: number
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          entry_source?: string
          flag_reasons?: string[]
          id?: string
          log_date?: string
          meal_status?: string
          needs_correction?: boolean
          rest_break_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          second_meal_status?: string
          updated_at?: string
          user_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          billable_hours?: number
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          entry_source?: string
          flag_reasons?: string[]
          id?: string
          log_date?: string
          meal_status?: string
          needs_correction?: boolean
          rest_break_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          second_meal_status?: string
          updated_at?: string
          user_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: []
      }
      time_entry_audit: {
        Row: {
          action: string
          actor: string | null
          happened_at: string
          id: number
          new_row: Json | null
          old_row: Json | null
          reason: string | null
          time_entry_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          happened_at?: string
          id?: never
          new_row?: Json | null
          old_row?: Json | null
          reason?: string | null
          time_entry_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          happened_at?: string
          id?: never
          new_row?: Json | null
          old_row?: Json | null
          reason?: string | null
          time_entry_id?: string
        }
        Relationships: []
      }
      time_week_attestations: {
        Row: {
          created_at: string
          hours_at_attestation: number | null
          id: string
          note: string | null
          status: string
          superseded_at: string | null
          user_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hours_at_attestation?: number | null
          id?: string
          note?: string | null
          status: string
          superseded_at?: string | null
          user_id: string
          week_start: string
        }
        Update: {
          created_at?: string
          hours_at_attestation?: number | null
          id?: string
          note?: string | null
          status?: string
          superseded_at?: string | null
          user_id?: string
          week_start?: string
        }
        Relationships: []
      }
      turf_assignment_history: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          assigned_user_id: string | null
          id: string
          turf_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          assigned_user_id?: string | null
          id?: string
          turf_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          assigned_user_id?: string | null
          id?: string
          turf_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "turf_assignment_history_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turf_assignment_history_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turf_assignment_history_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      turfs: {
        Row: {
          assigned_at: string | null
          assigned_by: string | null
          assigned_user_id: string | null
          color: string
          created_at: string
          created_by: string | null
          doors_est: number | null
          doors_src: string | null
          id: string
          name: string
          notes: string | null
          polygon_coordinates: NonNullable<Json>
          source: string
          updated_at: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          assigned_by?: string | null
          assigned_user_id?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          doors_est?: number | null
          doors_src?: string | null
          id?: string
          name: string
          notes?: string | null
          polygon_coordinates: NonNullable<Json>
          source?: string
          updated_at?: string
          zip?: string | null
        }
        Update: {
          assigned_at?: string | null
          assigned_by?: string | null
          assigned_user_id?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          doors_est?: number | null
          doors_src?: string | null
          id?: string
          name?: string
          notes?: string | null
          polygon_coordinates?: NonNullable<Json>
          source?: string
          updated_at?: string
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "turfs_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turfs_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turfs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      van_scrub_state: {
        Row: {
          pass: number
          pass_started_at: string
          team_id: string
          updated_at: string
          zip: string
          zip_started_at: string
        }
        ComputedFields: never
        Insert: {
          pass?: number
          pass_started_at?: string
          team_id: string
          updated_at?: string
          zip: string
          zip_started_at?: string
        }
        Update: {
          pass?: number
          pass_started_at?: string
          team_id?: string
          updated_at?: string
          zip?: string
          zip_started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "van_scrub_state_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      vanwars_config: {
        Row: {
          id: number
          mode: string
          sale_weight: number
          sit_weight: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          mode?: string
          sale_weight?: number
          sit_weight?: number
          updated_at?: string
        }
        Update: {
          id?: number
          mode?: string
          sale_weight?: number
          sit_weight?: number
          updated_at?: string
        }
        Relationships: []
      }
      vanwars_wins: {
        Row: {
          color: string | null
          crowned_at: string
          id: string
          kind: string
          period: string | null
          team_id: string | null
          team_name: string
          war_score: number | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          crowned_at?: string
          id?: string
          kind?: string
          period?: string | null
          team_id?: string | null
          team_name: string
          war_score?: number | null
          week_start: string
        }
        Update: {
          color?: string | null
          crowned_at?: string
          id?: string
          kind?: string
          period?: string | null
          team_id?: string | null
          team_name?: string
          war_score?: number | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "vanwars_wins_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_logs: {
        Row: {
          created_at: string
          data: Json | null
          id: string
          raw_payload: Json | null
          source: string | null
          step: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: Json | null
          id?: string
          raw_payload?: Json | null
          source?: string | null
          step?: string | null
        }
        Update: {
          created_at?: string
          data?: Json | null
          id?: string
          raw_payload?: Json | null
          source?: string | null
          step?: string | null
        }
        Relationships: []
      }
      weekly_goal_push_log: {
        Row: {
          sent_at: string
          week_start_iso: string
        }
        ComputedFields: never
        Insert: {
          sent_at?: string
          week_start_iso: string
        }
        Update: {
          sent_at?: string
          week_start_iso?: string
        }
        Relationships: []
      }
      zip_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          captain_id: string
          created_at: string
          zip: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          captain_id: string
          created_at?: string
          zip: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          captain_id?: string
          created_at?: string
          zip?: string
        }
        Relationships: [
          {
            foreignKeyName: "zip_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zip_assignments_captain_id_fkey"
            columns: ["captain_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      zip_performance: {
        Row: {
          appts: number
          bad: number
          confirmed: number
          issued: number
          last_lead_at: string | null
          leads_30d: number
          leads_90d: number
          leads_all: number
          office: string | null
          peak_hours: number[]
          revenue: number
          sits: number
          sold: number
          source: string
          top_city: string | null
          updated_at: string
          zip: string
        }
        ComputedFields: never
        Insert: {
          appts?: number
          bad?: number
          confirmed?: number
          issued?: number
          last_lead_at?: string | null
          leads_30d?: number
          leads_90d?: number
          leads_all?: number
          office?: string | null
          peak_hours?: number[]
          revenue?: number
          sits?: number
          sold?: number
          source?: string
          top_city?: string | null
          updated_at?: string
          zip: string
        }
        Update: {
          appts?: number
          bad?: number
          confirmed?: number
          issued?: number
          last_lead_at?: string | null
          leads_30d?: number
          leads_90d?: number
          leads_all?: number
          office?: string | null
          peak_hours?: number[]
          revenue?: number
          sits?: number
          sold?: number
          source?: string
          top_city?: string | null
          updated_at?: string
          zip?: string
        }
        Relationships: []
      }
      zip_scrub_log: {
        Row: {
          completed_at: string
          id: number
          team_id: string | null
          zip: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          id?: never
          team_id?: string | null
          zip: string
        }
        Update: {
          completed_at?: string
          id?: never
          team_id?: string | null
          zip?: string
        }
        Relationships: [
          {
            foreignKeyName: "zip_scrub_log_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      active_jobs_map: {
        Row: {
          city: string | null
          lat: number | null
          lng: number | null
          monday_item_id: string | null
          office_location: string | null
          projects: string | null
          street: string | null
        }
        ComputedFields: never
        Insert: {
          city?: never
          lat?: never
          lng?: never
          monday_item_id?: string | null
          office_location?: string | null
          projects?: string | null
          street?: never
        }
        Update: {
          city?: never
          lat?: never
          lng?: never
          monday_item_id?: string | null
          office_location?: string | null
          projects?: string | null
          street?: never
        }
        Relationships: []
      }
      commission_clawback_outstanding: {
        Row: {
          canvasser_id: string | null
          customer_name: string | null
          direction: string | null
          display_name: string | null
          lead_id: string | null
          outstanding: number | null
          paid_commission: number | null
          paid_week: string | null
          recovered: number | null
          sale_amount: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      customer_homes: {
        Row: {
          address: string | null
          last_name: string | null
          lat: number | null
          lng: number | null
          monday_item_id: string | null
          office_location: string | null
          products: string | null
          sold_on: string | null
          source: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      sick_leave_balances: {
        Row: {
          accrued_hours: number | null
          balance_hours: number | null
          used_hours: number | null
          used_this_year: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      timesheet_day_detail: {
        Row: {
          billable_hours: number | null
          break_windows: string | null
          clock_in: string | null
          clock_out: string | null
          display_name: string | null
          entry_source: string | null
          first_meal_start: string | null
          flag_reasons: string[] | null
          id: string | null
          last_meal_end: string | null
          log_date: string | null
          meal_count: number | null
          meal_minutes: number | null
          meal_status: string | null
          meal_windows: string | null
          needs_correction: boolean | null
          rest_break_count: number | null
          rest_break_minutes: number | null
          rest_break_status: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          second_meal_status: string | null
          team_name: string | null
          user_id: string | null
          void_reason: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      accrue_sick_leave: { Args: Record<PropertyKey, never>; Returns: number }
      active_job_ring_doors: {
        Args: { _week_start: string }
        Returns: {
          doors: number
          monday_item_id: string
        }[]
      }
      admin_create_time_entry: {
        Args: {
          _clock_in: string
          _clock_out: string
          _reason: string
          _user_id: string
        }
        Returns: string
      }
      admin_set_meal: {
        Args: {
          _meal_end: string
          _meal_start: string
          _reason: string
          _time_entry_id: string
        }
        Returns: undefined
      }
      admin_set_shift_status: {
        Args: {
          _entry_id: string
          _meal: string
          _reason: string
          _rest: string
        }
        Returns: undefined
      }
      admin_update_time_entry: {
        Args: {
          _clock_in: string
          _clock_out: string
          _id: string
          _reason: string
        }
        Returns: undefined
      }
      apply_sick_usage: { Args: { _absence_id: string }; Returns: undefined }
      approve_payroll_run: { Args: { _run_id: string }; Returns: undefined }
      approve_time_entry: { Args: { _id: string }; Returns: undefined }
      arcade_award: {
        Args: {
          _cat: string
          _cid: string
          _day: string
          _meta: Json
          _pts: number
          _sid: string
          _skind: string
        }
        Returns: undefined
      }
      arcade_bounty_mult: { Args: { _cat: string }; Returns: number }
      arcade_lifetime_xp: {
        Args: Record<PropertyKey, never>
        Returns: {
          appts: number
          sits: number
          solds: number
        }[]
      }
      arcade_rule_num: {
        Args: { _default: number; _path: string[] }
        Returns: number
      }
      archive_agent: { Args: { _user_id: string }; Returns: undefined }
      assert_time_adjust_rights: { Args: { _target: string }; Returns: boolean }
      attest_shift: {
        Args: { _entry_id: string; _meal?: string; _rest?: string }
        Returns: undefined
      }
      attest_week: {
        Args: { _confirm: boolean; _note?: string; _week_start: string }
        Returns: string
      }
      auto_archive_agents: { Args: Record<PropertyKey, never>; Returns: number }
      auto_clock_out_expired: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      calc_monthly_paycheck: {
        Args: { _canvasser_id: string; _month_start: string }
        Returns: {
          month_end: string
          month_start: string
          sale_price_total: number
          total_pay: number
          total_points: number
          total_sales: number
          total_sits: number
          volume_bonus: number
          volume_bonus_ot_true_up: number
          weekly_pay_total: number
        }[]
      }
      calc_weekly_paycheck: {
        Args: { _canvasser_id: string; _week_start: string }
        Returns: {
          base_pay: number
          commission: number
          commission_rate: number
          dt_hours: number
          exceptions: Json
          hourly_rate: number
          hours: number
          meal_premium_count: number
          meal_premium_pay: number
          monster_bonus: number
          ot_hours: number
          ot_premium_pay: number
          points: number
          rank: string
          reg_hours: number
          regular_rate: number
          rest_premium_count: number
          rest_premium_pay: number
          sale_price_total: number
          sales: number
          sick_hours: number
          sick_pay: number
          sit_bonus: number
          sits: number
          total_pay: number
          week_end: string
          week_start: string
        }[]
      }
      cancel_day_off: { Args: { _id: string }; Returns: undefined }
      captain_edit_needs_review: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      claim_block_card_transition: {
        Args: {
          _claim_ol?: boolean
          _claim_outcome?: boolean
          _expected_ol?: Json
          _expected_outcome?: Json
          _ol_data?: Json
          _outcome_data?: Json
          _pulse_id: string
        }
        Returns: Json
      }
      claim_lead_status_transition: {
        Args: {
          _attributed_date: string
          _canvasser_id: string
          _expected: Json
          _marker_data: Json
          _new_bucket: string
          _office: string
          _pulse_id: string
        }
        Returns: Json
      }
      claim_roster_spot: { Args: Record<PropertyKey, never>; Returns: Json }
      compute_sick_paid_hours: {
        Args: { _d: string; _user_id: string }
        Returns: number
      }
      copy_base_name: { Args: { name: string }; Returns: string }
      create_payroll_run: { Args: { _week_start: string }; Returns: string }
      crew_clock_in: { Args: { _user_ids: string[] }; Returns: Json }
      crew_clock_out: { Args: { _user_ids: string[] }; Returns: Json }
      crew_end_break: { Args: { _user_ids: string[] }; Returns: Json }
      crew_end_lunch: { Args: { _user_ids: string[] }; Returns: Json }
      crew_start_break: { Args: { _user_ids: string[] }; Returns: Json }
      crew_start_lunch: { Args: { _user_ids: string[] }; Returns: Json }
      customer_last_name: { Args: { name: string }; Returns: string }
      ensure_purpose_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          completed_at: string | null
          created_at: string
          current_module: string | null
          current_step: string | null
          id: string
          last_reviewed_at: string | null
          leadership_follow_up_date: string | null
          leadership_next_action: string | null
          leadership_status: string | null
          role: string
          started_at: string
          status: string
          updated_at: string
          user_id: string
          version_number: number
          workshop_completed: boolean
        }
        SetofOptions: {
          from: "*"
          to: "purpose_profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      evaluate_canvasser_suspension: {
        Args: { _canvasser_id: string }
        Returns: undefined
      }
      fold_display_name: { Args: { _s: string }; Returns: string }
      get_activity_test_team_stats: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_purpose_whys_for_leadership: {
        Args: { _purpose_profile_id: string }
        Returns: {
          answer_categories_json: Json
          answer_category: string
          answer_text: string
          is_core_why: boolean
          level_number: number
          prompt_text: string
          updated_at: string
          visibility: string
        }[]
      }
      global_visibility_on: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      grant_time_clock_exception: {
        Args: {
          _date: string
          _early_from: string
          _late_until: string
          _reason: string
          _user_id: string
        }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      increment_leads_generated: {
        Args: { _canvasser_id: string; _metric_date: string; _office: string }
        Returns: undefined
      }
      is_office_worker: { Args: { _user_id: string }; Returns: boolean }
      is_privileged_account: { Args: { _user_id: string }; Returns: boolean }
      is_pseudo_source_name: { Args: { _name: string }; Returns: boolean }
      is_time_admin: { Args: { _uid: string }; Returns: boolean }
      merge_canvassers: {
        Args: { _keep_name?: string; _keeper: string; _loser_ids: string[] }
        Returns: Json
      }
      merge_profiles: {
        Args: { _dupe: string; _keeper: string }
        Returns: undefined
      }
      money_push: {
        Args: {
          _body: string
          _dedupe: string
          _kind: string
          _title: string
          _url: string
          _user: string
        }
        Returns: undefined
      }
      my_team_id: { Args: { _user_id: string }; Returns: string }
      normalize_display_name: { Args: { _s: string }; Returns: string }
      office_timeoff_approver_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      prepare_profile_deletion: {
        Args: { _target: string }
        Returns: undefined
      }
      reactivate_agent: { Args: { _user_id: string }; Returns: undefined }
      real_owner_count: { Args: Record<PropertyKey, never>; Returns: number }
      recompute_day_entries: {
        Args: { _d: string; _user_id: string }
        Returns: undefined
      }
      reconcile_lead_day: {
        Args: { _pulse_id: string; _reason: string; _target_date: string }
        Returns: Json
      }
      record_canvasser_alias: {
        Args: {
          _created_by: string
          _exclude: string[]
          _norm: string
          _raw: string
          _source: string
          _target: string
        }
        Returns: string
      }
      refresh_canvasser_rank: {
        Args: { _canvasser_id: string }
        Returns: string
      }
      release_write_lock: {
        Args: { p_holder: string; p_key: string }
        Returns: undefined
      }
      rename_canvasser: {
        Args: { _ids: string[]; _new_name: string }
        Returns: Json
      }
      reopen_payroll_run: {
        Args: { _reason: string; _run_id: string }
        Returns: undefined
      }
      review_day_off: {
        Args: { _approve: boolean; _deny_reason?: string; _id: string }
        Returns: undefined
      }
      review_objection_attempt: {
        Args: { _attempt_id: string; _deny_reason?: string; _status: string }
        Returns: Json
      }
      revoke_time_clock_exception: { Args: { _id: string }; Returns: undefined }
      run_auto_unassign_stale_areas: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      run_daily_area_assignment: {
        Args: { _task?: string }
        Returns: undefined
      }
      run_nightly_approvals_build: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      run_nightly_auto_issue: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      run_nightly_morning_issue: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      run_ooh_watchdog: { Args: Record<PropertyKey, never>; Returns: undefined }
      save_purpose_answer: {
        Args: {
          _answer_type: string
          _date?: string
          _json?: Json
          _module_key: string
          _number?: number
          _question_key: string
          _required?: boolean
          _text?: string
          _visibility?: string
        }
        Returns: Json
      }
      send_coach_message: {
        Args: {
          _recipient?: string
          _team?: string
          _text?: string
          _video_path?: string
        }
        Returns: Json
      }
      send_daily_wrap_push: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      send_lunch_warnings: { Args: Record<PropertyKey, never>; Returns: number }
      send_rest_reminders: { Args: Record<PropertyKey, never>; Returns: number }
      send_weekly_goal_push: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      set_user_role: {
        Args: {
          _new_role: Database["public"]["Enums"]["app_role"]
          _target_user: string
        }
        Returns: undefined
      }
      sick_balance: { Args: { _user_id: string }; Returns: number }
      submit_day_off: {
        Args: {
          _dates: string[]
          _kind: string
          _reason?: string
          _user_id: string
        }
        Returns: Json
      }
      submit_purpose_profile: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      try_acquire_write_lock: {
        Args: { p_holder: string; p_key: string; p_ttl_sec?: number }
        Returns: boolean
      }
      void_time_entry: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      week_is_frozen: { Args: { _d: string }; Returns: boolean }
      weekly_rank_and_pay_lock_refresh: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "owner"
        | "captain"
        | "canvasser"
        | "office_staff"
        | "sales_rep"
        | "confirmer"
        | "bookkeeper"
        | "hr"
        | "office"
        | "production"
        | "receptionist"
        | "production_manager"
      canvasser_status:
        | "active"
        | "suspended"
        | "inactive"
        | "suspension_review"
      lead_status: "pending" | "confirmed" | "denied"
      pin_type:
        | "not_home"
        | "talked_to"
        | "lead"
        | "knock"
        | "not_interested"
        | "renter"
        | "appt"
        | "go_back"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: [
        "owner",
        "captain",
        "canvasser",
        "office_staff",
        "sales_rep",
        "confirmer",
        "bookkeeper",
        "hr",
        "office",
        "production",
        "receptionist",
        "production_manager",
      ],
      canvasser_status: [
        "active",
        "suspended",
        "inactive",
        "suspension_review",
      ],
      lead_status: ["pending", "confirmed", "denied"],
      pin_type: [
        "not_home",
        "talked_to",
        "lead",
        "knock",
        "not_interested",
        "renter",
        "appt",
        "go_back",
      ],
    },
  },
} as const
