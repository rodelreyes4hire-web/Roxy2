export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2";
  };
  public: {
    Tables: {
      cafe_settings: {
        Row: {
          cafe_name: string;
          currency: string;
          examples: boolean;
          gcash_name: string | null;
          gcash_number: string | null;
          id: boolean;
          shop_open: boolean;
          target_food_cost: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cafe_name?: string;
          currency?: string;
          examples?: boolean;
          gcash_name?: string | null;
          gcash_number?: string | null;
          id?: boolean;
          shop_open?: boolean;
          target_food_cost?: number;
          updated_at?: string;
        };
        Update: {
          cafe_name?: string;
          currency?: string;
          examples?: boolean;
          gcash_name?: string | null;
          gcash_number?: string | null;
          id?: boolean;
          shop_open?: boolean;
          target_food_cost?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      ingredients: {
        Row: {
          created_at: string;
          id: string;
          low_at: number;
          name: string;
          pack_cost: number;
          pack_size: number;
          stock: number;
          unit: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
          low_at?: number;
          name: string;
          pack_cost?: number;
          pack_size?: number;
          stock?: number;
          unit?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          low_at?: number;
          name?: string;
          pack_cost?: number;
          pack_size?: number;
          stock?: number;
          unit?: string;
        };
        Relationships: [];
      };
      menu_items: {
        Row: {
          category: string;
          created_at: string;
          id: string;
          image: string | null;
          name: string;
          online: boolean;
          price: number;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          category?: string;
          created_at?: string;
          id: string;
          image?: string | null;
          name: string;
          online?: boolean;
          price?: number;
          sort?: number;
        };
        Update: {
          category?: string;
          created_at?: string;
          id?: string;
          image?: string | null;
          name?: string;
          online?: boolean;
          price?: number;
          sort?: number;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          customer_name: string | null;
          customer_phone: string | null;
          id: string;
          lines: NonNullable<Json>;
          number: number;
          payment: string;
          placed_at: string;
          source: string;
          status: string;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          customer_name?: string | null;
          customer_phone?: string | null;
          id?: string;
          lines?: NonNullable<Json>;
          number?: number;
          payment?: string;
          placed_at?: string;
          source?: string;
          status?: string;
          total?: number;
        };
        Update: {
          customer_name?: string | null;
          customer_phone?: string | null;
          id?: string;
          lines?: NonNullable<Json>;
          number?: number;
          payment?: string;
          placed_at?: string;
          source?: string;
          status?: string;
          total?: number;
        };
        Relationships: [];
      };
      recipe_lines: {
        Row: {
          ingredient_id: string;
          menu_item_id: string;
          qty: number;
        };
        ComputedFields: never;
        Insert: {
          ingredient_id: string;
          menu_item_id: string;
          qty?: number;
        };
        Update: {
          ingredient_id?: string;
          menu_item_id?: string;
          qty?: number;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_lines_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_lines_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_items";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      use_stock: { Args: { order_lines: Json }; Returns: undefined };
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
