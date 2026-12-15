/**
 * Types de la base Supabase.
 * Ce fichier sera remplacé par les types générés après les migrations (phase 3) :
 *   supabase gen types typescript --project-id <ref> > src/types/database.ts
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: Record<never, never>;
    Views: Record<never, never>;
    Functions: Record<never, never>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
