export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15";
  };
  public: {
    Tables: {
      messages: {
        Row: {
          author_id: string;
          author_name: string;
          created_at: string;
          data_url: string | null;
          file_name: string | null;
          file_size: number | null;
          forwarded: boolean;
          id: string;
          kind: string;
          mime_type: string | null;
          read_at: string | null;
          reply_to: string | null;
          space_id: string;
          text: string | null;
          thread_parent_id: string | null;
          view_once: boolean;
          viewed_by: string[] | null;
        };
        Insert: {
          author_id: string;
          author_name?: string;
          created_at?: string;
          data_url?: string | null;
          file_name?: string | null;
          file_size?: number | null;
          forwarded?: boolean;
          id?: string;
          kind?: string;
          mime_type?: string | null;
          read_at?: string | null;
          reply_to?: string | null;
          space_id: string;
          text?: string | null;
          thread_parent_id?: string | null;
          view_once?: boolean;
          viewed_by?: string[] | null;
        };
        Update: {
          author_id?: string;
          author_name?: string;
          created_at?: string;
          data_url?: string | null;
          file_name?: string | null;
          file_size?: number | null;
          forwarded?: boolean;
          id?: string;
          kind?: string;
          mime_type?: string | null;
          read_at?: string | null;
          reply_to?: string | null;
          space_id?: string;
          text?: string | null;
          thread_parent_id?: string | null;
          view_once?: boolean;
          viewed_by?: string[] | null;
        };
        Relationships: [
          {
            foreignKeyName: "messages_space_id_fkey";
            columns: ["space_id"];
            isOneToOne: false;
            referencedRelation: "spaces";
            referencedColumns: ["id"];
          },
        ];
      };
      spaces: {
        Row: {
          code: string;
          created_at: string;
          expires_at: string | null;
          has_password?: boolean;
          id: string;
          last_activity_at: string;
          name: string;
          owner_id: string | null;
          password_hash?: string | null;
          retention: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          last_activity_at?: string;
          name: string;
          owner_id?: string | null;
          password_hash?: string | null;
          retention?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          last_activity_at?: string;
          name?: string;
          owner_id?: string | null;
          password_hash?: string | null;
          retention?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      consume_view_once: {
        Args: {
          p_code: string;
          p_message_id: string;
          p_password_hash?: string;
          p_reader_id: string;
        };
        /** Media URL = open it now; '' = refused (already opened / sender); null = payload already erased. */
        Returns: string | null;
      };
      get_user_spaces: {
        Args: { p_user_id: string };
        Returns: {
          code: string;
          created_at: string;
          expires_at: string | null;
          has_password: boolean;
          id: string;
          is_locked: boolean;
          is_readonly: boolean;
          last_activity_at: string;
          name: string;
          owner_id: string | null;
          require_approval: boolean;
        }[];
      };
      get_space_messages_since: {
        Args: { p_after: string; p_code: string; p_password_hash?: string; p_user_id?: string };
        Returns: {
          author_id: string;
          author_name: string;
          created_at: string;
          data_url: string | null;
          file_name: string | null;
          file_size: number | null;
          forwarded: boolean;
          id: string;
          kind: string;
          mime_type: string | null;
          read_at: string | null;
          reply_to: string | null;
          space_id: string;
          text: string | null;
          thread_parent_id: string | null;
        }[];
      };
      get_space_messages_before: {
        Args: { p_before: string; p_code: string; p_password_hash?: string; p_user_id?: string };
        Returns: {
          author_id: string;
          author_name: string;
          created_at: string;
          data_url: string | null;
          file_name: string | null;
          file_size: number | null;
          forwarded: boolean;
          id: string;
          kind: string;
          mime_type: string | null;
          read_at: string | null;
          reply_to: string | null;
          space_id: string;
          text: string | null;
          thread_parent_id: string | null;
        }[];
      };
      get_space_reactions: {
        Args: { p_code: string; p_password_hash?: string; p_user_id?: string };
        Returns: {
          emoji: string;
          message_id: string;
          user_id: string;
        }[];
      };
      toggle_space_message_reaction: {
        Args: {
          p_code: string;
          p_emoji: string;
          p_message_id: string;
          p_password_hash?: string;
          p_user_id?: string;
        };
        Returns: boolean;
      };
      pin_space_message: {
        Args: {
          p_code: string;
          p_message_id?: string | null;
          p_password_hash?: string;
          p_user_id?: string;
        };
        Returns: boolean;
      };
      delete_space_message: {
        Args: {
          p_author_id: string;
          p_code: string;
          p_message_id: string;
          p_password_hash?: string;
        };
        Returns: boolean;
      };
      edit_space_message: {
        Args: {
          p_author_id: string;
          p_code: string;
          p_message_id: string;
          p_text: string;
          p_password_hash?: string;
          p_sig?: string;
        };
        Returns: {
          author_id: string;
          author_name: string;
          created_at: string;
          data_url: string | null;
          file_name: string | null;
          file_size: number | null;
          forwarded: boolean;
          id: string;
          kind: string;
          mime_type: string | null;
          read_at: string | null;
          space_id: string;
          text: string | null;
        };
      };
      create_space: {
        Args: { p_name: string; p_owner_id: string; p_password_hash?: string; p_mode?: string };
        Returns: {
          code: string;
          created_at: string;
          id: string;
          name: string;
          owner_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "spaces";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      get_space_by_code: {
        Args: {
          p_check_join?: boolean;
          p_code: string;
          p_password_hash?: string;
          p_user_id?: string;
        };
        Returns: {
          code: string;
          created_at: string;
          expires_at: string | null;
          has_password: boolean;
          id: string;
          is_locked: boolean;
          is_readonly: boolean;
          last_activity_at: string;
          name: string;
          owner_id: string | null;
          pinned_message_id: string | null;
          require_approval: boolean;
          retention: string;
          slow_mode_seconds: number;
        };
        SetofOptions: {
          from: "*";
          to: "spaces";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      delete_space_for_everyone: {
        Args: { p_code: string; p_owner_id: string; p_ticket?: string };
        Returns: boolean;
      };
      delete_my_account: {
        Args: { p_reg_hash: string; p_user_id: string };
        Returns: boolean;
      };
      mark_space_messages_read: {
        Args: { p_code: string; p_reader_id: string; p_password_hash?: string };
        Returns: number;
      };
      mark_space_messages_delivered: {
        Args: { p_code: string; p_deliverer_id: string; p_password_hash?: string };
        Returns: number;
      };
      get_message_read_by: {
        Args: { p_code: string; p_message_id: string; p_password_hash?: string };
        Returns: { reader_id: string; read_at: string }[];
      };
      register_push_token: {
        Args: { p_platform?: string; p_token: string; p_user_id: string };
        Returns: boolean;
      };
      set_push_mutes: {
        Args: {
          p_muted_until: Record<string, number>;
          p_quiet_hours: { enabled: boolean; end: string; offsetMin: number; start: string } | null;
          p_token: string;
          p_user_id: string;
        };
        Returns: boolean;
      };
      set_push_blocklist: {
        Args: {
          p_blocked: Record<string, { at: number; name: string }>;
          p_token: string;
          p_user_id: string;
        };
        Returns: boolean;
      };
      set_push_mention_only: {
        Args: {
          p_codes: string[];
          p_name?: string;
          p_token: string;
          p_user_id: string;
        };
        Returns: boolean;
      };
      set_push_archived: {
        Args: { p_codes: string[]; p_token: string; p_user_id: string };
        Returns: boolean;
      };
      register_space_member: {
        Args: { p_code: string; p_user_id: string };
        Returns: boolean;
      };
      get_member_space_codes: {
        Args: { p_user_id: string };
        Returns: {
          code: string;
          owner_id: string | null;
          is_direct: boolean;
        }[];
      };
      get_or_create_direct_space: {
        Args: { p_from_name?: string; p_me: string; p_name?: string; p_other: string };
        /** Envelope: {status:'open', space:{…}} | {status:'requested'} — see dm_requests migration. */
        Returns: Json;
      };
      record_dm_approval: {
        Args: { p_me: string; p_other: string };
        Returns: boolean;
      };
      list_dm_requests: {
        Args: { p_me: string };
        Returns: {
          created_at: string;
          from_name: string;
          pair_key: string;
          request_name: string;
          requester: string;
        }[];
      };
      respond_dm_request: {
        Args: { p_accept: boolean; p_me: string; p_other: string };
        /** Same envelope as get_or_create_direct_space, or {status:'declined'|'none'}. */
        Returns: Json;
      };
      meet_join: {
        Args: { p_avoid?: string; p_lang?: string; p_me: string; p_topic?: string };
        /** {status:'matched', other, space, mine, theirs} | {status:'waiting', waiting} | {status:'busy'}. mine/theirs are the interest lists behind the match badge (meet v2 migration). */
        Returns: Json;
      };
      meet_pool_counts: {
        Args: Record<string, never>;
        /** {interestTag: waitingCount, …} — aggregate counts only, never identities. */
        Returns: Json;
      };
      meet_leave: {
        Args: { p_me: string };
        Returns: boolean;
      };
      meet_skip: {
        Args: { p_me: string; p_other: string };
        Returns: boolean;
      };
      unregister_space_member: {
        Args: { p_code: string; p_user_id: string };
        Returns: boolean;
      };
      get_space_messages: {
        Args: { p_code: string; p_password_hash?: string; p_user_id?: string };
        Returns: {
          author_id: string;
          author_name: string;
          created_at: string;
          data_url: string | null;
          file_name: string | null;
          file_size: number | null;
          forwarded: boolean;
          id: string;
          kind: string;
          mime_type: string | null;
          read_at: string | null;
          reply_to: string | null;
          space_id: string;
          text: string | null;
          thread_parent_id: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "messages";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      search_messages: {
        Args: { p_query: string; p_space_id?: string; p_user_id: string; p_limit?: number };
        Returns: {
          author_id: string;
          author_name: string;
          created_at: string;
          data_url: string | null;
          file_name: string | null;
          file_size: number | null;
          forwarded: boolean;
          id: string;
          kind: string;
          mime_type: string | null;
          read_at: string | null;
          reply_to: string | null;
          space_id: string;
          text: string | null;
          thread_parent_id: string | null;
        }[];
      };
      send_space_message: {
        Args: {
          p_author_id: string;
          p_author_name: string;
          p_code: string;
          p_data_url?: string;
          p_file_name?: string;
          p_file_size?: number;
          p_forwarded?: boolean;
          p_kind: string;
          p_mime_type?: string;
          p_password_hash?: string;
          p_reply_to?: string;
          p_sig?: string;
          p_text?: string;
          p_thread_parent_id?: string;
          p_view_once?: boolean;
        };
        Returns: {
          author_id: string;
          author_name: string;
          created_at: string;
          data_url: string | null;
          file_name: string | null;
          file_size: number | null;
          forwarded: boolean;
          id: string;
          kind: string;
          mime_type: string | null;
          read_at: string | null;
          reply_to: string | null;
          space_id: string;
          text: string | null;
          thread_parent_id: string | null;
          view_once: boolean;
          viewed_by: string[] | null;
        };
        SetofOptions: {
          from: "*";
          to: "messages";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      set_space_password: {
        Args: { p_code: string; p_owner_id: string; p_password_hash?: string; p_ticket?: string };
        Returns: boolean;
      };
      set_space_lock: {
        Args: { p_code: string; p_locked?: boolean; p_owner_id: string; p_ticket?: string };
        Returns: boolean;
      };
      set_space_readonly: {
        Args: { p_code: string; p_owner_id: string; p_readonly?: boolean; p_ticket?: string };
        Returns: boolean;
      };
      set_space_join_approval: {
        Args: { p_code: string; p_owner_id: string; p_require?: boolean; p_ticket?: string };
        Returns: boolean;
      };
      set_space_slow_mode: {
        Args: { p_code: string; p_owner_id: string; p_seconds?: number; p_ticket?: string };
        Returns: boolean;
      };
      request_join: {
        Args: {
          p_code: string;
          p_user_id: string;
          p_display_name?: string;
          p_password_hash?: string;
        };
        Returns: { join_status: string; space_name: string }[];
      };
      get_join_status: {
        Args: { p_code: string; p_user_id: string };
        Returns: string;
      };
      list_join_requests: {
        Args: { p_code: string; p_owner_id: string };
        Returns: { user_id: string; display_name: string; requested_at: string }[];
      };
      respond_join_request: {
        Args: {
          p_code: string;
          p_owner_id: string;
          p_target_user_id: string;
          p_accept?: boolean;
          p_ticket?: string;
        };
        Returns: boolean;
      };
      set_space_retention: {
        Args: { p_code: string; p_password_hash?: string; p_retention: string; p_user_id?: string };
        Returns: boolean;
      };
      kick_space_user: {
        Args: { p_code: string; p_owner_id: string; p_target_user_id: string; p_ticket?: string };
        Returns: boolean;
      };
      unban_space_user: {
        Args: { p_code: string; p_owner_id: string; p_target_user_id: string; p_ticket?: string };
        Returns: boolean;
      };
      register_identity: {
        Args: { p_public_jwk: string; p_reg_hash: string; p_user_id: string };
        Returns: boolean;
      };
      rotate_identity: {
        Args: { p_public_jwk: string; p_reg_hash: string; p_user_id: string };
        Returns: boolean;
      };
      get_identity_keys: {
        Args: { p_user_ids: string[] };
        Returns: {
          public_jwk: string;
          user_id: string;
        }[];
      };
      get_user_profile_photos: {
        Args: { p_user_ids: string[] };
        Returns: {
          photo: string;
          user_id: string;
        }[];
      };
      get_user_profile_abouts: {
        Args: { p_user_ids: string[] };
        Returns: {
          about: string;
          user_id: string;
        }[];
      };
      set_user_profile_about: {
        Args: { p_about: string | null; p_user_id: string };
        Returns: boolean;
      };
      set_user_profile_photo: {
        Args: { p_photo: string | null; p_user_id: string };
        Returns: boolean;
      };
      touch_last_seen: {
        Args: { p_user_id: string };
        Returns: boolean;
      };
      get_last_seen: {
        Args: { p_user_ids: string[] };
        Returns: {
          last_seen_at: string;
          user_id: string;
        }[];
      };
      get_space_bans: {
        Args: { p_code: string; p_owner_id: string };
        Returns: {
          banned_at: string;
          banned_user_id: string;
        }[];
      };
      cleanup_expired_chats: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      generate_secure_space_code: {
        Args: Record<string, never>;
        Returns: string;
      };
      create_device_link: {
        Args: { p_desktop_pub: string; p_link_id: string; p_owner_secret: string };
        Returns: boolean;
      };
      poll_device_link: {
        Args: { p_link_id: string; p_owner_secret: string };
        Returns: Json;
      };
      push_device_link_payload: {
        Args: { p_link_id: string; p_payload: string };
        Returns: string;
      };
      register_linked_device: {
        Args: {
          p_device_id: string;
          p_device_name: string;
          p_owner_hash: string;
          p_user_id: string;
        };
        Returns: boolean;
      };
      list_linked_devices: {
        Args: { p_owner_hash: string; p_user_id: string };
        Returns: {
          created_at: string;
          device_id: string;
          device_name: string;
          last_seen_at: string;
        }[];
      };
      revoke_linked_device: {
        Args: { p_device_id: string; p_owner_hash: string; p_user_id: string };
        Returns: boolean;
      };
      check_linked_device: {
        Args: { p_device_id: string };
        Returns: string;
      };
      bump_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      consume_admin_ticket: {
        Args: { p_action: string; p_code: string; p_ticket: string; p_user_id: string };
        Returns: boolean;
      };
      get_space_push_tokens: {
        Args: { p_exclude_user_id: string; p_space_id: string };
        Returns: {
          archived_codes: Json;
          blocked_authors: Json;
          display_name: string;
          mention_only: Json;
          muted_until: Json;
          platform: string;
          quiet_hours: Json;
          token: string;
          user_id: string;
        }[];
      };
      prune_expired_chat_data: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      prune_meet_queue: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      // Trigger functions: `supabase gen types` skips `RETURNS trigger`, so these
      // three are typed by hand from their migrations.
      on_message_push: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      on_object_scan: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      touch_space_activity: {
        Args: Record<string, never>;
        Returns: unknown;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
