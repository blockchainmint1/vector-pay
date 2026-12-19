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
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      ach_access_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          detail: NonNullable<Json>
          id: string
          reference: string | null
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          reference?: string | null
          transaction_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          reference?: string | null
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ach_access_log_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "crypto_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      ach_batches: {
        Row: {
          batch_number: number
          created_at: string
          created_by: string | null
          effective_date: string
          entry_count: number
          file_name: string
          id: string
          total_cents: number
          transaction_ids: string[]
        }
        ComputedFields: never
        Insert: {
          batch_number: number
          created_at?: string
          created_by?: string | null
          effective_date: string
          entry_count?: number
          file_name: string
          id?: string
          total_cents?: number
          transaction_ids?: string[]
        }
        Update: {
          batch_number?: number
          created_at?: string
          created_by?: string | null
          effective_date?: string
          entry_count?: number
          file_name?: string
          id?: string
          total_cents?: number
          transaction_ids?: string[]
        }
        Relationships: []
      }
      api_clients: {
        Row: {
          active: boolean
          callback_secret: string | null
          callback_url: string | null
          created_at: string
          id: string
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          callback_secret?: string | null
          callback_url?: string | null
          created_at?: string
          id?: string
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
        }
        Update: {
          active?: boolean
          callback_secret?: string | null
          callback_url?: string | null
          created_at?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
        }
        Relationships: []
      }
      cashout_transfers: {
        Row: {
          asset: string
          chain: string
          checks: NonNullable<Json>
          claimed_amount: number | null
          claimed_usd: number | null
          created_at: string
          credited_amount: number
          from_address: string | null
          id: string
          proof_message: string | null
          proof_signature: string | null
          status: string
          to_address: string | null
          transaction_id: string
          txid: string | null
          updated_at: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          asset: string
          chain: string
          checks?: NonNullable<Json>
          claimed_amount?: number | null
          claimed_usd?: number | null
          created_at?: string
          credited_amount?: number
          from_address?: string | null
          id?: string
          proof_message?: string | null
          proof_signature?: string | null
          status?: string
          to_address?: string | null
          transaction_id: string
          txid?: string | null
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          asset?: string
          chain?: string
          checks?: NonNullable<Json>
          claimed_amount?: number | null
          claimed_usd?: number | null
          created_at?: string
          credited_amount?: number
          from_address?: string | null
          id?: string
          proof_message?: string | null
          proof_signature?: string | null
          status?: string
          to_address?: string | null
          transaction_id?: string
          txid?: string | null
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cashout_transfers_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "crypto_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      checkout_email_codes: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          email: string
          expires_at: string
          id: string
          pending_profile: Json | null
          transaction_id: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          email: string
          expires_at: string
          id?: string
          pending_profile?: Json | null
          transaction_id: string
          used_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          pending_profile?: Json | null
          transaction_id?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checkout_email_codes_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "crypto_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_submissions: {
        Row: {
          business_name: string | null
          created_at: string
          email: string | null
          form_type: string
          id: string
          message: string | null
          name: string | null
          payload: Json | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          business_name?: string | null
          created_at?: string
          email?: string | null
          form_type: string
          id?: string
          message?: string | null
          name?: string | null
          payload?: Json | null
          phone?: string | null
        }
        Update: {
          business_name?: string | null
          created_at?: string
          email?: string | null
          form_type?: string
          id?: string
          message?: string | null
          name?: string | null
          payload?: Json | null
          phone?: string | null
        }
        Relationships: []
      }
      crypto_transactions: {
        Row: {
          accepted_disclaimers: Json | null
          account_ref: string | null
          ach_batch_id: string | null
          ach_exported_at: string | null
          api_client_id: string | null
          asset: string
          asset_amount: number
          authorized_at: string | null
          bank_summary: Json | null
          bank_verified_at: string | null
          chain: string | null
          created_at: string
          created_by: string | null
          customer_user_id: string | null
          customer_verified_at: string | null
          deposit_address: string | null
          destination_address: string | null
          direction: Database["public"]["Enums"]["crypto_tx_direction"]
          discount_bps: number
          external_reference: string | null
          fee_bps: number
          fee_usd: number
          gate_checks: Json | null
          id: string
          merchant_email: string | null
          merchant_name: string
          notes: string | null
          occurred_at: string
          onchain_txid: string | null
          payload: Json | null
          rate: number | null
          risk_decision: string | null
          sealed_bank: string | null
          source: string
          status: Database["public"]["Enums"]["crypto_tx_status"]
          status_history: NonNullable<Json>
          updated_at: string
          usd_amount: number
          wallet_customer_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_disclaimers?: Json | null
          account_ref?: string | null
          ach_batch_id?: string | null
          ach_exported_at?: string | null
          api_client_id?: string | null
          asset?: string
          asset_amount?: number
          authorized_at?: string | null
          bank_summary?: Json | null
          bank_verified_at?: string | null
          chain?: string | null
          created_at?: string
          created_by?: string | null
          customer_user_id?: string | null
          customer_verified_at?: string | null
          deposit_address?: string | null
          destination_address?: string | null
          direction: Database["public"]["Enums"]["crypto_tx_direction"]
          discount_bps?: number
          external_reference?: string | null
          fee_bps?: number
          fee_usd?: number
          gate_checks?: Json | null
          id?: string
          merchant_email?: string | null
          merchant_name: string
          notes?: string | null
          occurred_at?: string
          onchain_txid?: string | null
          payload?: Json | null
          rate?: number | null
          risk_decision?: string | null
          sealed_bank?: string | null
          source?: string
          status?: Database["public"]["Enums"]["crypto_tx_status"]
          status_history?: NonNullable<Json>
          updated_at?: string
          usd_amount?: number
          wallet_customer_id?: string | null
        }
        Update: {
          accepted_disclaimers?: Json | null
          account_ref?: string | null
          ach_batch_id?: string | null
          ach_exported_at?: string | null
          api_client_id?: string | null
          asset?: string
          asset_amount?: number
          authorized_at?: string | null
          bank_summary?: Json | null
          bank_verified_at?: string | null
          chain?: string | null
          created_at?: string
          created_by?: string | null
          customer_user_id?: string | null
          customer_verified_at?: string | null
          deposit_address?: string | null
          destination_address?: string | null
          direction?: Database["public"]["Enums"]["crypto_tx_direction"]
          discount_bps?: number
          external_reference?: string | null
          fee_bps?: number
          fee_usd?: number
          gate_checks?: Json | null
          id?: string
          merchant_email?: string | null
          merchant_name?: string
          notes?: string | null
          occurred_at?: string
          onchain_txid?: string | null
          payload?: Json | null
          rate?: number | null
          risk_decision?: string | null
          sealed_bank?: string | null
          source?: string
          status?: Database["public"]["Enums"]["crypto_tx_status"]
          status_history?: NonNullable<Json>
          updated_at?: string
          usd_amount?: number
          wallet_customer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crypto_transactions_ach_batch_id_fkey"
            columns: ["ach_batch_id"]
            isOneToOne: false
            referencedRelation: "ach_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crypto_transactions_api_client_id_fkey"
            columns: ["api_client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crypto_transactions_wallet_customer_id_fkey"
            columns: ["wallet_customer_id"]
            isOneToOne: false
            referencedRelation: "wallet_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_banks: {
        Row: {
          created_at: string
          holder_names: string[]
          id: string
          institution: string | null
          is_default: boolean
          last_used_at: string | null
          mask: string
          revoked_at: string | null
          routing_last4: string | null
          sealed_bank: string
          subtype: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          holder_names?: string[]
          id?: string
          institution?: string | null
          is_default?: boolean
          last_used_at?: string | null
          mask: string
          revoked_at?: string | null
          routing_last4?: string | null
          sealed_bank: string
          subtype?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          holder_names?: string[]
          id?: string
          institution?: string | null
          is_default?: boolean
          last_used_at?: string | null
          mask?: string
          revoked_at?: string | null
          routing_last4?: string | null
          sealed_bank?: string
          subtype?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      customer_profiles: {
        Row: {
          address_line1: string
          address_line2: string | null
          city: string
          country: string
          created_at: string
          email: string
          full_name: string
          postal_code: string
          state: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address_line1: string
          address_line2?: string | null
          city: string
          country?: string
          created_at?: string
          email: string
          full_name: string
          postal_code: string
          state: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address_line1?: string
          address_line2?: string | null
          city?: string
          country?: string
          created_at?: string
          email?: string
          full_name?: string
          postal_code?: string
          state?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      embed_setup_code_events: {
        Row: {
          created_at: string
          email_hash: string
          event_type: string
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_hash: string
          event_type: string
          id?: never
        }
        Update: {
          created_at?: string
          email_hash?: string
          event_type?: string
          id?: never
        }
        Relationships: []
      }
      embed_setup_sessions: {
        Row: {
          account_ref: string
          address_details: number
          address_suggests: number
          api_client_id: string
          code_attempts: number
          code_expires_at: string | null
          code_hash: string | null
          codes_sent: number
          completed_at: string | null
          created_at: string
          email: string | null
          expires_at: string
          id: string
          pending_profile: Json | null
          proof_hash: string | null
          revoked_at: string | null
          token_hash: string
          user_id: string | null
          verified_at: string | null
          wallet_address: string
        }
        ComputedFields: never
        Insert: {
          account_ref: string
          address_details?: number
          address_suggests?: number
          api_client_id: string
          code_attempts?: number
          code_expires_at?: string | null
          code_hash?: string | null
          codes_sent?: number
          completed_at?: string | null
          created_at?: string
          email?: string | null
          expires_at: string
          id?: string
          pending_profile?: Json | null
          proof_hash?: string | null
          revoked_at?: string | null
          token_hash: string
          user_id?: string | null
          verified_at?: string | null
          wallet_address: string
        }
        Update: {
          account_ref?: string
          address_details?: number
          address_suggests?: number
          api_client_id?: string
          code_attempts?: number
          code_expires_at?: string | null
          code_hash?: string | null
          codes_sent?: number
          completed_at?: string | null
          created_at?: string
          email?: string | null
          expires_at?: string
          id?: string
          pending_profile?: Json | null
          proof_hash?: string | null
          revoked_at?: string | null
          token_hash?: string
          user_id?: string | null
          verified_at?: string | null
          wallet_address?: string
        }
        Relationships: [
          {
            foreignKeyName: "embed_setup_sessions_api_client_id_fkey"
            columns: ["api_client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_tiers: {
        Row: {
          account_ref: string
          created_at: string
          discount_bps: number
          fee_bps: number
          id: string
          label: string | null
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_ref: string
          created_at?: string
          discount_bps?: number
          fee_bps?: number
          id?: string
          label?: string | null
          notes?: string | null
          updated_at?: string
        }
        Update: {
          account_ref?: string
          created_at?: string
          discount_bps?: number
          fee_bps?: number
          id?: string
          label?: string | null
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      saved_payout_banks: {
        Row: {
          account_ref: string
          api_client_id: string
          created_at: string
          customer_email: string | null
          holder_names: string[]
          id: string
          institution: string | null
          last_used_at: string | null
          mask: string
          revoked_at: string | null
          routing_last4: string | null
          sealed_bank: string
          subtype: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_ref: string
          api_client_id: string
          created_at?: string
          customer_email?: string | null
          holder_names?: string[]
          id?: string
          institution?: string | null
          last_used_at?: string | null
          mask: string
          revoked_at?: string | null
          routing_last4?: string | null
          sealed_bank: string
          subtype?: string | null
          updated_at?: string
        }
        Update: {
          account_ref?: string
          api_client_id?: string
          created_at?: string
          customer_email?: string | null
          holder_names?: string[]
          id?: string
          institution?: string | null
          last_used_at?: string | null
          mask?: string
          revoked_at?: string | null
          routing_last4?: string | null
          sealed_bank?: string
          subtype?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_payout_banks_api_client_id_fkey"
            columns: ["api_client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      sso_nonces: {
        Row: {
          member_id: string | null
          nonce: string
          used_at: string
        }
        ComputedFields: never
        Insert: {
          member_id?: string | null
          nonce: string
          used_at?: string
        }
        Update: {
          member_id?: string | null
          nonce?: string
          used_at?: string
        }
        Relationships: []
      }
      treasury_xpubs: {
        Row: {
          added_by: string | null
          address: string
          chain: string
          fingerprint: string | null
          path: string
          updated_at: string
          xpub: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          address: string
          chain: string
          fingerprint?: string | null
          path: string
          updated_at?: string
          xpub: string
        }
        Update: {
          added_by?: string | null
          address?: string
          chain?: string
          fingerprint?: string | null
          path?: string
          updated_at?: string
          xpub?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      wallet_customers: {
        Row: {
          account_ref: string
          address_line1: string
          address_line2: string | null
          api_client_id: string
          city: string
          country: string
          created_at: string
          email: string
          email_verified_at: string | null
          full_name: string
          id: string
          postal_code: string
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_ref: string
          address_line1: string
          address_line2?: string | null
          api_client_id: string
          city: string
          country?: string
          created_at?: string
          email: string
          email_verified_at?: string | null
          full_name: string
          id?: string
          postal_code: string
          state: string
          updated_at?: string
        }
        Update: {
          account_ref?: string
          address_line1?: string
          address_line2?: string | null
          api_client_id?: string
          city?: string
          country?: string
          created_at?: string
          email?: string
          email_verified_at?: string | null
          full_name?: string
          id?: string
          postal_code?: string
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_customers_api_client_id_fkey"
            columns: ["api_client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_link_codes: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          link_id: string | null
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          link_id?: string | null
          used_at?: string | null
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          link_id?: string | null
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_link_codes_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "wallet_links"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_links: {
        Row: {
          account_ref: string
          api_client_id: string
          id: string
          linked_at: string
          revoked_at: string | null
          setup_wallet: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_ref: string
          api_client_id: string
          id?: string
          linked_at?: string
          revoked_at?: string | null
          setup_wallet?: string | null
          user_id: string
        }
        Update: {
          account_ref?: string
          api_client_id?: string
          id?: string
          linked_at?: string
          revoked_at?: string | null
          setup_wallet?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_links_api_client_id_fkey"
            columns: ["api_client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      embed_setup_address_lookup: {
        Args: { _kind: string; _max: number; _session_id: string }
        Returns: boolean
      }
      embed_setup_code_attempt: {
        Args: {
          _email_hash: string
          _expected_code_hash: string
          _max_email: number
          _max_session: number
          _session_id: string
        }
        Returns: string
      }
      embed_setup_create_session: {
        Args: {
          _account_ref: string
          _api_client_id: string
          _expires_at: string
          _max_daily: number
          _token_hash: string
          _user_id: string
          _wallet_address: string
        }
        Returns: string
      }
      embed_setup_send_code: {
        Args: {
          _code_expires_at: string
          _code_hash: string
          _email: string
          _email_hash: string
          _max_email: number
          _max_session: number
          _pending_profile: Json
          _session_id: string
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
      user_id_by_email: { Args: { _email: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "staff"
      crypto_tx_direction: "topup" | "cashout"
      crypto_tx_status:
        | "pending"
        | "completed"
        | "failed"
        | "cancelled"
        | "verifying"
        | "debit_submitted"
        | "returned"
        | "settled"
        | "awaiting_deposit"
        | "confirming"
        | "paying"
        | "paid"
        | "review"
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
      app_role: ["admin", "staff"],
      crypto_tx_direction: ["topup", "cashout"],
      crypto_tx_status: [
        "pending",
        "completed",
        "failed",
        "cancelled",
        "verifying",
        "debit_submitted",
        "returned",
        "settled",
        "awaiting_deposit",
        "confirming",
        "paying",
        "paid",
        "review",
      ],
    },
  },
} as const
