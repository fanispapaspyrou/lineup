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
    PostgrestVersion: "17.1"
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
      custom_sources: {
        Row: {
          canonical_url: string
          consecutive_failures: number
          content_hash: string | null
          created_at: string
          fetch_url: string
          id: number
          kind: string
          last_checked_at: string | null
          paused_at: string | null
          seen_urls: string[]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canonical_url: string
          consecutive_failures?: number
          content_hash?: string | null
          created_at?: string
          fetch_url: string
          id?: never
          kind: string
          last_checked_at?: string | null
          paused_at?: string | null
          seen_urls?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          canonical_url?: string
          consecutive_failures?: number
          content_hash?: string | null
          created_at?: string
          fetch_url?: string
          id?: never
          kind?: string
          last_checked_at?: string | null
          paused_at?: string | null
          seen_urls?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      digests: {
        Row: {
          event_ids: number[]
          id: number
          kind: string
          resend_id: string | null
          sent_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          event_ids?: number[]
          id?: never
          kind: string
          resend_id?: string | null
          sent_at?: string
          status: string
          user_id: string
        }
        Update: {
          event_ids?: number[]
          id?: never
          kind?: string
          resend_id?: string | null
          sent_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          access_type: string | null
          added_by: string | null
          apply_deadline: string | null
          audience: string[]
          canonical_url: string
          city: string | null
          cost: string | null
          country: string | null
          dedupe_hash: string | null
          duplicate_of: number | null
          eligibility: string | null
          ends_at: string | null
          expected_size: number | null
          extract_attempts: number
          first_seen_at: string
          hands_on: number | null
          rated_at: string | null
          closes_at: string | null
          id: number
          is_online: boolean
          listing_text: string | null
          location_text: string
          max_age: number | null
          min_age: number | null
          organiser: string | null
          origin: string
          participation: string | null
          payoff: number | null
          perks: string | null
          prizes: string | null
          register_steps: string | null
          register_url: string | null
          registration: string | null
          results_date: string | null
          scouted_city_id: string | null
          selectivity: string | null
          skill_level: string | null
          source: string
          source_id: string
          starts_at: string | null
          status: string
          summary: string | null
          tags: string[]
          timezone: string
          title: string
          travel_support: string | null
          type: string
          unverified_fields: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_type?: string | null
          added_by?: string | null
          apply_deadline?: string | null
          audience?: string[]
          canonical_url: string
          city?: string | null
          cost?: string | null
          country?: string | null
          dedupe_hash?: string | null
          duplicate_of?: number | null
          eligibility?: string | null
          ends_at?: string | null
          expected_size?: number | null
          extract_attempts?: number
          first_seen_at?: string
          hands_on?: number | null
          rated_at?: string | null
          closes_at?: string | null
          id?: never
          is_online?: boolean
          listing_text?: string | null
          location_text?: string
          max_age?: number | null
          min_age?: number | null
          organiser?: string | null
          origin?: string
          participation?: string | null
          payoff?: number | null
          perks?: string | null
          prizes?: string | null
          register_steps?: string | null
          register_url?: string | null
          registration?: string | null
          results_date?: string | null
          scouted_city_id?: string | null
          selectivity?: string | null
          skill_level?: string | null
          source: string
          source_id: string
          starts_at?: string | null
          status?: string
          summary?: string | null
          tags?: string[]
          timezone: string
          title: string
          travel_support?: string | null
          type: string
          unverified_fields?: string[]
          updated_at?: string
        }
        Update: {
          access_type?: string | null
          added_by?: string | null
          apply_deadline?: string | null
          audience?: string[]
          canonical_url?: string
          city?: string | null
          cost?: string | null
          country?: string | null
          dedupe_hash?: string | null
          duplicate_of?: number | null
          eligibility?: string | null
          ends_at?: string | null
          expected_size?: number | null
          extract_attempts?: number
          first_seen_at?: string
          hands_on?: number | null
          rated_at?: string | null
          closes_at?: string | null
          id?: never
          is_online?: boolean
          listing_text?: string | null
          location_text?: string
          max_age?: number | null
          min_age?: number | null
          organiser?: string | null
          origin?: string
          participation?: string | null
          payoff?: number | null
          perks?: string | null
          prizes?: string | null
          register_steps?: string | null
          register_url?: string | null
          registration?: string | null
          results_date?: string | null
          scouted_city_id?: string | null
          selectivity?: string | null
          skill_level?: string | null
          source?: string
          source_id?: string
          starts_at?: string | null
          status?: string
          summary?: string | null
          tags?: string[]
          timezone?: string
          title?: string
          travel_support?: string | null
          type?: string
          unverified_fields?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_duplicate_of_fkey"
            columns: ["duplicate_of"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      extractions: {
        Row: {
          content_hash: string
          cost_usd: number
          created_at: string
          input_tokens: number
          model: string
          output_tokens: number
          raw_json: string
          url: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          cost_usd?: number
          created_at?: string
          input_tokens?: number
          model: string
          output_tokens?: number
          raw_json: string
          url: string
        }
        Update: {
          content_hash?: string
          cost_usd?: number
          created_at?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          raw_json?: string
          url?: string
        }
        Relationships: []
      }
      llm_calls: {
        Row: {
          at: string
          cost_usd: number
          id: number
          input_tokens: number
          model: string
          outcome: string
          output_tokens: number
          purpose: string
          run_id: number | null
          url: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          cost_usd?: number
          id?: never
          input_tokens?: number
          model: string
          outcome: string
          output_tokens?: number
          purpose: string
          run_id?: number | null
          url: string
          user_id?: string | null
        }
        Update: {
          at?: string
          cost_usd?: number
          id?: never
          input_tokens?: number
          model?: string
          outcome?: string
          output_tokens?: number
          purpose?: string
          run_id?: number | null
          url?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "llm_calls_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "runs"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          age: number | null
          city_id: string | null
          created_at: string
          digest_frequency: string
          display_name: string | null
          formats: string[]
          goals: string | null
          id: string
          interests: string[]
          last_digest_at: string | null
          onboarded_at: string | null
          opportunity_types: string[]
          profile_hash: string | null
          show_going: boolean
          social_url: string | null
          stage: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          city_id?: string | null
          created_at?: string
          digest_frequency?: string
          display_name?: string | null
          formats?: string[]
          goals?: string | null
          id: string
          interests?: string[]
          last_digest_at?: string | null
          onboarded_at?: string | null
          opportunity_types?: string[]
          profile_hash?: string | null
          show_going?: boolean
          social_url?: string | null
          stage?: string | null
          updated_at?: string
        }
        Update: {
          age?: number | null
          city_id?: string | null
          created_at?: string
          digest_frequency?: string
          display_name?: string | null
          formats?: string[]
          goals?: string | null
          id?: string
          interests?: string[]
          last_digest_at?: string | null
          onboarded_at?: string | null
          opportunity_types?: string[]
          profile_hash?: string | null
          show_going?: boolean
          social_url?: string | null
          stage?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      recommendation_views: {
        Row: {
          event_id: number
          opened: boolean
          seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          event_id: number
          opened?: boolean
          seen_at?: string
          user_id: string
        }
        Update: {
          event_id?: number
          opened?: boolean
          seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recommendation_views_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      runs: {
        Row: {
          cost_usd: number | null
          errors: NonNullable<Json>
          finished_at: string | null
          id: number
          items_fetched: number | null
          items_llm: number | null
          items_new: number | null
          started_at: string
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number | null
          errors?: NonNullable<Json>
          finished_at?: string | null
          id?: never
          items_fetched?: number | null
          items_llm?: number | null
          items_new?: number | null
          started_at: string
        }
        Update: {
          cost_usd?: number | null
          errors?: NonNullable<Json>
          finished_at?: string | null
          id?: never
          items_fetched?: number | null
          items_llm?: number | null
          items_new?: number | null
          started_at?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      source_health: {
        Row: {
          consecutive_failures: number
          failing_since: string | null
          last_error: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consecutive_failures?: number
          failing_since?: string | null
          last_error?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          consecutive_failures?: number
          failing_since?: string | null
          last_error?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_activity: {
        Row: {
          day: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          user_id: string
        }
        Update: {
          day?: string
          user_id?: string
        }
        Relationships: []
      }
      user_event_scores: {
        Row: {
          event_hash: string | null
          event_id: number
          first_scored_at: string
          model: string
          parts: Json | null
          profile_hash: string
          reason: string | null
          score: number
          scored_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          event_hash?: string | null
          event_id: number
          first_scored_at?: string
          model: string
          parts?: Json | null
          profile_hash: string
          reason?: string | null
          score: number
          scored_at?: string
          user_id: string
        }
        Update: {
          event_hash?: string | null
          event_id?: number
          first_scored_at?: string
          model?: string
          parts?: Json | null
          profile_hash?: string
          reason?: string | null
          score?: number
          scored_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_event_scores_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      user_event_status: {
        Row: {
          event_id: number
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          event_id: number
          status: string
          updated_at?: string
          user_id: string
        }
        Update: {
          event_id?: number
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_event_status_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      user_links: {
        Row: {
          added_at: string
          event_id: number
          user_id: string
          via_source: boolean
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          event_id: number
          user_id: string
          via_source?: boolean
        }
        Update: {
          added_at?: string
          event_id?: number
          user_id?: string
          via_source?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "user_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      user_sources: {
        Row: {
          added_at: string
          source_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          source_id: number
          user_id: string
        }
        Update: {
          added_at?: string
          source_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "custom_sources"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      active_city_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      can_see_event: {
        Args: { p_event_id: number; p_origin: string }
        Returns: boolean
      }
      event_goers: {
        Args: { p_event_id: number }
        Returns: {
          display_name: string
          social_url: string
        }[]
      }
      event_going_counts: {
        Args: { p_event_ids: number[] }
        Returns: {
          event_id: number
          going: number
        }[]
      }
      fail_extraction: {
        Args: { p_event_id: number; p_max_attempts: number; p_now: string }
        Returns: undefined
      }
      insert_event_if_new: { Args: { p_event: Json }; Returns: number }
      llm_spend_since: { Args: { p_since: string }; Returns: number }
      merge_duplicate_event: {
        Args: { p_drop_id: number; p_keep_id: number; p_now: string }
        Returns: boolean
      }
      prune_user_scores: {
        Args: { p_keep?: number; p_user_id: string }
        Returns: undefined
      }
      recommendation_stats: {
        Args: { p_since: string }
        Returns: {
          going: number
          opened: number
          saved: number
          seen: number
        }[]
      }
      record_recommendations: {
        Args: { p_opened: number[]; p_seen: number[] }
        Returns: undefined
      }
      record_source_run: {
        Args: { p_error?: string; p_name: string; p_now: string }
        Returns: {
          consecutive_failures: number
          failing_since: string
        }[]
      }
      score_quality_since: {
        Args: { p_since: string }
        Returns: {
          user_id: string
          event_id: number
          score: number
          scored_at: string
          status: string | null
        }[]
      }
      refresh_registrations: { Args: { p_updates: Json }; Returns: undefined }
      reserve_llm_call: {
        Args: {
          p_run_id: number | null
          p_user_id: string | null
          p_purpose: string
          p_url: string
          p_model: string
          p_cost_usd: number
          p_at: string
          p_daily_since: string | null
          p_daily_limit: number | null
          p_interactive_only: boolean
          p_month_since: string | null
          p_month_budget: number | null
        }
        Returns: {
          id: number | null
          blocked: string | null
        }[]
      }
      take_firecrawl_quota: {
        Args: {
          p_month_key: string
          p_month_limit: number
          p_now: string
          p_user_key?: string
          p_user_limit?: number
        }
        Returns: {
          allowed: boolean
          cap: string | null
          month_count: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
