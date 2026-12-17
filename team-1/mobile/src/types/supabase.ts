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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      household_inventory_versions: {
        Row: { household_id: string; version: number }
        Insert: { household_id: string; version?: number }
        Update: { household_id?: string; version?: number }
        Relationships: []
      }
      smart_reminder_preferences: {
        Row: { user_id: string; enabled: boolean; hour: number; minute: number; time_zone: string }
        Insert: { user_id?: string; enabled?: boolean; hour?: number; minute?: number; time_zone?: string }
        Update: { user_id?: string; enabled?: boolean; hour?: number; minute?: number; time_zone?: string }
        Relationships: [{
          foreignKeyName: "smart_reminder_preferences_user_id_fkey"
          columns: ["user_id"]
          isOneToOne: true
          referencedRelation: "profiles"
          referencedColumns: ["id"]
        }]
      }
      smart_reminder_devices: {
        Row: { session_id: string; user_id: string; expo_push_token: string; updated_at: string }
        Insert: { session_id: string; user_id: string; expo_push_token: string; updated_at?: string }
        Update: { session_id?: string; user_id?: string; expo_push_token?: string; updated_at?: string }
        Relationships: [{
          foreignKeyName: "smart_reminder_devices_user_id_fkey"
          columns: ["user_id"]
          isOneToOne: false
          referencedRelation: "profiles"
          referencedColumns: ["id"]
        }]
      }
      household_members: {
        Row: {
          household_id: string
          joined_at: string
          role: string
          user_id: string
        }
        Insert: {
          household_id: string
          joined_at?: string
          role?: string
          user_id: string
        }
        Update: {
          household_id?: string
          joined_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      communities: {
        Row: { id: string; code: string; name: string; created_at: string }
        Insert: { id?: string; code: string; name: string; created_at?: string }
        Update: { id?: string; code?: string; name?: string; created_at?: string }
        Relationships: []
      }
      community_members: {
        Row: { community_id: string; user_id: string; joined_at: string }
        Insert: { community_id: string; user_id?: string; joined_at?: string }
        Update: { community_id?: string; user_id?: string; joined_at?: string }
        Relationships: []
      }
      household_preferences: {
        Row: {
          active_household_id: string
          user_id: string
        }
        Insert: {
          active_household_id: string
          user_id: string
        }
        Update: {
          active_household_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_preferences_active_household_id_user_id_fkey"
            columns: ["active_household_id", "user_id"]
            isOneToOne: false
            referencedRelation: "household_members"
            referencedColumns: ["household_id", "user_id"]
          },
          {
            foreignKeyName: "household_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          invite_code: string
          name: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          invite_code?: string
          name?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          invite_code?: string
          name?: string
        }
        Relationships: []
      }
      item_events: {
        Row: {
          created_at: string
          days_left: number | null
          household_id: string
          id: string
          item_id: string
          kind: Database["public"]["Enums"]["event_kind"]
          toss_reason: Database["public"]["Enums"]["toss_reason"] | null
          user_id: string
          xp: number
        }
        Insert: {
          created_at?: string
          days_left?: number | null
          household_id: string
          id?: string
          item_id: string
          kind: Database["public"]["Enums"]["event_kind"]
          toss_reason?: Database["public"]["Enums"]["toss_reason"] | null
          user_id?: string
          xp?: number
        }
        Update: {
          created_at?: string
          days_left?: number | null
          household_id?: string
          id?: string
          item_id?: string
          kind?: Database["public"]["Enums"]["event_kind"]
          toss_reason?: Database["public"]["Enums"]["toss_reason"] | null
          user_id?: string
          xp?: number
        }
        Relationships: [
          {
            foreignKeyName: "item_events_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_events_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      items: {
        Row: {
          added_by: string | null
          amount_left: number
          best_by: string
          category: Database["public"]["Enums"]["food_category"]
          claimed_by: string | null
          created_at: string
          expiry_changed_at: string
          household_id: string
          id: string
          name: string
          quantity: string | null
          resolved_at: string | null
          source: Database["public"]["Enums"]["item_source"]
          status: Database["public"]["Enums"]["item_status"]
        }
        Insert: {
          added_by?: string | null
          amount_left?: number
          best_by: string
          category?: Database["public"]["Enums"]["food_category"]
          claimed_by?: string | null
          created_at?: string
          expiry_changed_at?: string
          household_id: string
          id?: string
          name: string
          quantity?: string | null
          resolved_at?: string | null
          source?: Database["public"]["Enums"]["item_source"]
          status?: Database["public"]["Enums"]["item_status"]
        }
        Update: {
          added_by?: string | null
          amount_left?: number
          best_by?: string
          category?: Database["public"]["Enums"]["food_category"]
          claimed_by?: string | null
          created_at?: string
          expiry_changed_at?: string
          household_id?: string
          id?: string
          name?: string
          quantity?: string | null
          resolved_at?: string | null
          source?: Database["public"]["Enums"]["item_source"]
          status?: Database["public"]["Enums"]["item_status"]
        }
        Relationships: [
          {
            foreignKeyName: "items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      plus_waitlist: {
        Row: {
          created_at: string
          email: string
          plan: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email: string
          plan: string
          user_id?: string
        }
        Update: {
          created_at?: string
          email?: string
          plan?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email_recap: boolean
          email_reminders: boolean
          email_tips: boolean
          email_tips_consent_at: string | null
          id: string
          last_active_at: string
          onboarded_at: string | null
          referral_code: string
          referred_by: string | null
          welcome_sent_at: string | null
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          email_recap?: boolean
          email_reminders?: boolean
          email_tips?: boolean
          email_tips_consent_at?: string | null
          id: string
          last_active_at?: string
          onboarded_at?: string | null
          referral_code?: string
          referred_by?: string | null
          welcome_sent_at?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email_recap?: boolean
          email_reminders?: boolean
          email_tips?: boolean
          email_tips_consent_at?: string | null
          id?: string
          last_active_at?: string
          onboarded_at?: string | null
          referral_code?: string
          referred_by?: string | null
          welcome_sent_at?: string | null
        }
        Relationships: []
      }
      quest_completions: {
        Row: {
          completed_on: string
          created_at: string
          id: string
          quest_id: string
          user_id: string
          xp: number
        }
        Insert: {
          completed_on?: string
          created_at?: string
          id?: string
          quest_id: string
          user_id?: string
          xp?: number
        }
        Update: {
          completed_on?: string
          created_at?: string
          id?: string
          quest_id?: string
          user_id?: string
          xp?: number
        }
        Relationships: []
      }
      shopping_items: {
        Row: {
          added_by: string | null
          checked: boolean
          created_at: string
          household_id: string
          id: string
          name: string
        }
        Insert: {
          added_by?: string | null
          checked?: boolean
          created_at?: string
          household_id: string
          id?: string
          name: string
        }
        Update: {
          added_by?: string | null
          checked?: boolean
          created_at?: string
          household_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopping_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      user_progress: {
        Row: {
          last_rescue_date: string | null
          level: number
          streak_days: number
          streak_freezes: number
          updated_at: string
          user_id: string
          xp: number
        }
        Insert: {
          last_rescue_date?: string | null
          level?: number
          streak_days?: number
          streak_freezes?: number
          updated_at?: string
          user_id: string
          xp?: number
        }
        Update: {
          last_rescue_date?: string | null
          level?: number
          streak_days?: number
          streak_freezes?: number
          updated_at?: string
          user_id?: string
          xp?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      register_smart_reminder_device: { Args: { expo_push_token: string }; Returns: undefined }
      unregister_smart_reminder_device: { Args: Record<PropertyKey, never>; Returns: undefined }
      get_active_household: { Args: { target_user_id?: string }; Returns: string | null }
      set_active_household: { Args: { target_household_id: string }; Returns: string }
      touch_activity: { Args: Record<PropertyKey, never>; Returns: undefined }
      join_household: { Args: { code: string }; Returns: string }
      join_community: { Args: { code: string }; Returns: string }
      global_impact: {
        Args: Record<PropertyKey, never>
        Returns: { total: number; this_month: number; mine: number; mine_this_month: number; people: number }[]
      }
      community_impact: {
        Args: Record<PropertyKey, never>
        Returns: { scope: string; community_id: string | null; name: string; code: string | null; items_this_month: number; members: number }[]
      }
      label_scan: {
        Args: { p_scan_id: string; p_label: Json }
        Returns: undefined
      }
    }
    Enums: {
      event_kind: "used" | "tossed" | "half"
      food_category:
        | "dairy"
        | "cheese"
        | "produce"
        | "meat"
        | "bread"
        | "egg"
        | "beverage"
        | "condiment"
        | "leftovers"
        | "other"
      item_source: "manual" | "quick" | "photo" | "receipt" | "barcode"
      item_status: "active" | "used" | "tossed" | "removed"
      toss_reason: "forgot" | "too_much" | "went_off" | "didnt_like"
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
  public: {
    Enums: {
      event_kind: ["used", "tossed", "half"],
      food_category: [
        "dairy",
        "cheese",
        "produce",
        "meat",
        "bread",
        "egg",
        "beverage",
        "condiment",
        "leftovers",
        "other",
      ],
      item_source: ["manual", "quick", "photo", "receipt", "barcode"],
      item_status: ["active", "used", "tossed", "removed"],
      toss_reason: ["forgot", "too_much", "went_off", "didnt_like"],
    },
  },
} as const
