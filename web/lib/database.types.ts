// Hand-maintained subset of the Supabase schema (migrations 0001–0018).
// Replace with `supabase gen types typescript` output once a project exists.
// Shape matches what supabase-js expects (Tables with Relationships, plus
// Views/Functions/Enums/CompositeTypes) so query results type correctly.

export type ConnectionType =
  | "romantic" | "friend" | "family" | "coworker"
  | "parent_child" | "sibling" | "mentor";
export type ConnectionStatus =
  | "pending" | "onboarding" | "active" | "archived" | "blocked";
export type PromptKind = "onboarding" | "daily" | "quiz" | "challenge";

export type Json =
  | string | number | boolean | null
  | { [key: string]: Json | undefined } | Json[];

// Shape of a single question inside a template/instance `questions` array.
export interface PromptQuestion {
  id: string;
  text: string;
  format?: "free_text" | "scale" | "choice";
  options?: string[];
  min?: number;
  max?: number;
  dimension?: string;
}

export interface Database {
  // postgrest-js (2.106+) reads this to pick result-typing behavior.
  __InternalSupabase: { PostgrestVersion: "12" };
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          username: string | null;
          display_name: string | null;
          avatar_url: string | null;
          birthday: string | null;
          life_stage: string | null;
          intake: Json;
          preferences: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          username?: string | null;
          display_name?: string | null;
          avatar_url?: string | null;
          birthday?: string | null;
          intake?: Json;
          preferences?: Json;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      connections: {
        Row: {
          id: string;
          type: ConnectionType;
          sub_type: string | null;
          status: ConnectionStatus;
          created_by: string | null;
          invite_code: string | null;
          invite_expires_at: string | null;
          onboarding_done: boolean;
          life_stage: string | null;
          start_date: string | null;
          metadata: Json;
          timezone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          type: ConnectionType;
          created_by: string;
          sub_type?: string | null;
          invite_code?: string | null;
          invite_expires_at?: string | null;
          timezone?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["connections"]["Insert"]
        > & {
          status?: ConnectionStatus;
          onboarding_done?: boolean;
          invite_code?: string | null;
        };
        Relationships: [];
      };
      connection_members: {
        Row: {
          connection_id: string;
          user_id: string;
          role: string;
          joined_at: string | null;
          onboarding_submitted: boolean;
        };
        Insert: {
          connection_id: string;
          user_id: string;
          role?: string;
          joined_at?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["connection_members"]["Insert"]
        >;
        Relationships: [];
      };
      prompt_templates: {
        Row: {
          id: string;
          kind: PromptKind;
          relationship_type: ConnectionType | null;
          framework: string | null;
          title: string | null;
          description: string | null;
          questions: PromptQuestion[];
          source: "seed" | "grok" | "user";
          config: Json;
          active: boolean;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      prompt_instances: {
        Row: {
          id: string;
          connection_id: string;
          template_id: string | null;
          kind: PromptKind;
          questions: PromptQuestion[];
          scheduled_for: string | null;
          status: "open" | "revealed" | "completed" | "skipped";
          revealed_at: string | null;
          created_at: string;
        };
        Insert: {
          connection_id: string;
          kind: PromptKind;
          questions: PromptQuestion[];
          template_id?: string | null;
          scheduled_for?: string | null;
          status?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["prompt_instances"]["Insert"]
        >;
        Relationships: [];
      };
      prompt_responses: {
        Row: {
          id: string;
          instance_id: string;
          user_id: string;
          answers: Json;
          submitted_at: string;
          edited_at: string | null;
        };
        Insert: {
          instance_id: string;
          user_id: string;
          answers: Json;
        };
        Update: { answers: Json; edited_at?: string | null };
        Relationships: [];
      };
      prompt_discussions: {
        Row: {
          id: string;
          instance_id: string;
          user_id: string;
          body: string;
          created_at: string;
        };
        Insert: { instance_id: string; user_id: string; body: string };
        Update: never;
        Relationships: [];
      };
      education_articles: {
        Row: {
          id: string;
          slug: string;
          title: string;
          summary: string | null;
          body: string;
          category: string | null;
          relationship_type: ConnectionType | null;
          life_stage: string | null;
          framework: string | null;
          evidence_rating: number | null;
          is_premium: boolean;
          published: boolean;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      relationship_insights: {
        Row: {
          id: string;
          connection_id: string;
          kind: string;
          audience: string;
          for_user: string | null;
          summary: string | null;
          payload: Json;
          model: string | null;
          safety_flags: Json;
          generated_at: string;
        };
        Insert: {
          connection_id: string;
          kind: string;
          audience?: string;
          for_user?: string | null;
          summary?: string | null;
          payload?: Json;
          model?: string | null;
          safety_flags?: Json;
        };
        // Service-role only (no client UPDATE policy). Used to finalize
        // rate-limit claim rows after Blueprint / digest generation.
        Update: {
          summary?: string | null;
          payload?: Json;
          model?: string | null;
          safety_flags?: Json;
        };
        Relationships: [];
      };
      insight_review_labels: {
        Row: {
          insight_id: string;
          categories: Json;
          created_at: string;
        };
        Insert: {
          insight_id: string;
          categories: Json;
        };
        Update: never;
        Relationships: [];
      };
      safety_events: {
        Row: {
          id: string;
          user_id: string;
          category: string;
          surfaced_resources: Json | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          category: string;
          surfaced_resources?: Json | null;
        };
        Update: never;
        Relationships: [];
      };
      connection_first_reveal_ga4: {
        Row: {
          connection_id: string;
          claimed_at: string;
        };
        Insert: {
          connection_id: string;
          claimed_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["connection_first_reveal_ga4"]["Insert"]
        >;
        Relationships: [];
      };
      connection_funnel_steps: {
        Row: {
          connection_id: string;
          step:
            | "invite_sent"
            | "partner_joined"
            | "answered_before_join"
            | "first_question_answered";
          claimed_at: string;
        };
        Insert: {
          connection_id: string;
          step:
            | "invite_sent"
            | "partner_joined"
            | "answered_before_join"
            | "first_question_answered";
          claimed_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["connection_funnel_steps"]["Insert"]
        >;
        Relationships: [];
      };
      user_funnel_steps: {
        Row: {
          user_id: string;
          step: "sign_up_completed";
          claimed_at: string;
        };
        Insert: {
          user_id: string;
          step: "sign_up_completed";
          claimed_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["user_funnel_steps"]["Insert"]
        >;
        Relationships: [];
      };
      retired_invite_codes: {
        Row: {
          code: string;
          reason: "used" | "regenerated";
          retired_at: string;
        };
        Insert: {
          code: string;
          reason: "used" | "regenerated";
          retired_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["retired_invite_codes"]["Insert"]
        >;
        Relationships: [];
      };
      stripe_events: {
        Row: {
          id: string;
          type: string;
          received_at: string;
        };
        Insert: { id: string; type: string };
        Update: never;
        Relationships: [];
      };
      audit_log: {
        Row: {
          id: string;
          user_id: string | null;
          action: string;
          target: string | null;
          meta: Json;
          created_at: string;
        };
        Insert: {
          user_id?: string | null;
          action: string;
          target?: string | null;
          meta?: Json;
        };
        Update: never;
        Relationships: [];
      };
      connection_goals: {
        Row: {
          id: string;
          connection_id: string;
          created_by: string | null;
          body: string;
          done_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          connection_id: string;
          created_by: string;
          body: string;
        };
        Update: { body?: string; done_at?: string | null };
        Relationships: [];
      };
      answer_reactions: {
        Row: {
          instance_id: string;
          user_id: string;
          target_user_id: string;
          question_id: string;
          emoji: string;
          created_at: string;
        };
        Insert: {
          instance_id: string;
          user_id: string;
          target_user_id: string;
          question_id: string;
          emoji: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["answer_reactions"]["Insert"]
        >;
        Relationships: [];
      };
      notification_log: {
        Row: {
          instance_id: string;
          user_id: string;
          kind: "your_turn" | "revealed" | "daily_ready" | "partner_joined" | "discussion_reply" | "turn_reminder" | "first_question" | "first_question_reminder" | "invite_waiting";
          sent_at: string;
        };
        Insert: {
          instance_id: string;
          user_id: string;
          kind: "your_turn" | "revealed" | "daily_ready" | "partner_joined" | "discussion_reply" | "turn_reminder" | "first_question" | "first_question_reminder" | "invite_waiting";
        };
        Update: never;
        Relationships: [];
      };
      // Migration 0034. No client DML (RPCs below); service role reads.
      push_subscriptions: {
        Row: {
          endpoint: string;
          user_id: string;
          p256dh: string;
          auth: string;
          created_at: string;
          last_used_at: string | null;
        };
        Insert: {
          endpoint: string;
          user_id: string;
          p256dh: string;
          auth: string;
          created_at?: string;
          last_used_at?: string | null;
        };
        Update: { last_used_at?: string | null };
        Relationships: [];
      };
      // Migration 0035. Creator-only under RLS; invite page reads server-side.
      invite_notes: {
        Row: {
          connection_id: string;
          author_id: string;
          note: string;
          updated_at: string;
        };
        Insert: {
          connection_id: string;
          author_id: string;
          note: string;
          updated_at?: string;
        };
        Update: { note?: string; updated_at?: string };
        Relationships: [];
      };
      // Migration 0037. Members read; each person grants/revokes their own.
      blueprint_intake_consent: {
        Row: { connection_id: string; user_id: string; granted_at: string };
        Insert: { connection_id: string; user_id: string; granted_at?: string };
        Update: never;
        Relationships: [];
      };
      // 0043: the one free Blueprint per connection. Server-written only.
      free_blueprint_claims: {
        Row: { connection_id: string; claimed_by: string | null; claimed_at: string };
        Insert: { connection_id: string; claimed_by?: string | null; claimed_at?: string };
        Update: never;
        Relationships: [];
      };
      subscriptions: {
        Row: {
          user_id: string;
          plan: string;
          status: string;
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          current_period_end: string | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          plan?: string;
          status?: string;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          current_period_end?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["subscriptions"]["Insert"]
        >;
        Relationships: [];
      };
    };
    Views: {
      // Read-only invoker view over partner_profile_rows(); same columns as
      // before 0016. Not updatable — do not INSERT/UPDATE/DELETE.
      partner_profiles: {
        Row: {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          username: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      accept_invite: { Args: { p_code: string }; Returns: string };
      has_premium: { Args: { uid: string }; Returns: boolean };
      // True when any joined member of the connection holds premium and the
      // caller is a member (migration 0022). Never says who pays.
      // 0046: free-plan cap, used by the connections insert policy.
      can_create_connection: { Args: Record<string, never>; Returns: boolean };
      connection_has_premium: { Args: { p_conn: string }; Returns: boolean };
      connection_today: { Args: { p_conn: string }; Returns: string };
      others_have_answered: {
        Args: { p_instance: string };
        Returns: boolean;
      };
      // Batch form (migration 0032). Same boolean-only privacy as the single RPC.
      others_have_answered_many: {
        Args: { p_instances: string[] };
        Returns: { instance_id: string; answered: boolean }[];
      };
      // Invite page only (migration 0033): has the inviter answered the first
      // questions? Boolean only; service role only, keyed by the invite code.
      invite_inviter_has_answered: {
        Args: { p_code: string };
        Returns: boolean;
      };
      // Migration 0051: service role only, boolean only.
      invite_inviter_answered_one: {
        Args: { p_code: string };
        Returns: boolean;
      };
      // Migration 0051: service role only; ids and a timezone.
      invite_waiting_candidates: {
        Args: {
          p_min_hours?: number;
          p_max_hours?: number;
          p_quiet_hours?: number;
          p_limit?: number;
        };
        Returns: {
          instance_id: string | null;
          connection_id: string;
          recipient_id: string;
          timezone: string | null;
        }[];
      };
      // Mission Control dashboard only (migration 0045): passcode-gated
      // aggregate counts. Not called by the app.
      mission_control_counts: {
        Args: {
          p_yesterday_start: string;
          p_yesterday_end: string;
          p_last7_start: string;
          p_last7_end: string;
          p_passcode: string;
        };
        Returns: {
          signups_yesterday: number;
          signups_7d: number;
          signups_all: number;
          signup_starts_yesterday: number;
          signup_starts_7d: number;
          signup_starts_all: number;
          reveals_yesterday: number;
          reveals_7d: number;
          reveals_all: number;
        }[];
      };
      // Web push (migration 0034): the caller's own device rows only.
      save_push_subscription: {
        Args: { p_endpoint: string; p_p256dh: string; p_auth: string };
        Returns: undefined;
      };
      delete_push_subscription: {
        Args: { p_endpoint: string };
        Returns: undefined;
      };
      // Migration 0036: service role only; ids, timezone and a first name.
      turn_reminder_candidates: {
        Args: { p_min_hours?: number; p_max_hours?: number; p_limit?: number };
        Returns: {
          instance_id: string;
          connection_id: string;
          recipient_id: string;
          answered_by_id: string;
          answered_by_name: string | null;
          timezone: string;
        }[];
      };
      // Migration 0048: service role only; ids, timezone and a first name.
      missed_notification_candidates: {
        Args: {
          p_min_minutes?: number;
          p_turn_max_hours?: number;
          p_reveal_max_hours?: number;
          p_limit?: number;
        };
        Returns: {
          kind: string;
          instance_id: string;
          connection_id: string;
          recipient_id: string;
          other_name: string | null;
          timezone: string | null;
        }[];
      };
      // Migration 0050: service role only; ids, timezone and a first name.
      first_question_candidates: {
        Args: {
          p_first_min_hours?: number;
          p_first_max_hours?: number;
          p_reminder_gap_hours?: number;
          p_reminder_max_hours?: number;
          p_quiet_hours?: number;
          p_limit?: number;
        };
        Returns: {
          kind: string;
          instance_id: string;
          connection_id: string;
          recipient_id: string;
          other_name: string | null;
          timezone: string | null;
        }[];
      };
      ensure_daily_prompt: {
        Args: { p_conn: string; p_date?: string };
        Returns: string;
      };
      ensure_daily_prompts_in_window: {
        Args: { p_from_hour?: number; p_to_hour?: number; p_limit?: number };
        Returns: number;
      };
      daily_reminder_candidates: {
        Args: { p_from_hour?: number; p_to_hour?: number; p_limit?: number };
        Returns: {
          instance_id: string;
          connection_id: string;
          recipient_id: string;
          other_name: string | null;
          question_text: string | null;
          timezone: string;
        }[];
      };
      connection_zodiac_compat: {
        Args: { p_conn: string };
        Returns: Json;
      };
      regenerate_invite: { Args: { p_conn: string }; Returns: string };
      claim_first_mutual_reveal_ga4: {
        Args: { p_connection_id: string };
        Returns: boolean;
      };
      claim_funnel_step: {
        Args: {
          p_connection_id: string;
          p_step:
            | "invite_sent"
            | "partner_joined"
            | "answered_before_join"
            | "first_question_answered";
        };
        Returns: boolean;
      };
      claim_user_funnel_step: {
        Args: { p_step: "sign_up_completed" };
        Returns: boolean;
      };
      partner_profile_rows: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          username: string | null;
        }[];
      };
    };
    Enums: {
      connection_type: ConnectionType;
      connection_status: ConnectionStatus;
      prompt_kind: PromptKind;
      prompt_source: "seed" | "grok" | "user";
    };
    CompositeTypes: { [_ in never]: never };
  };
}
