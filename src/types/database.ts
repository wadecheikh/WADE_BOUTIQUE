/**
 * Types de la base Supabase, générés depuis le projet de développement (schéma public).
 * À régénérer après chaque migration : outil MCP Supabase generate_typescript_types
 * ou « supabase gen types typescript --project-id <ref> ». Ne pas modifier à la main.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      appointment_events: {
        Row: {
          actor_id: string | null;
          appointment_id: string;
          changed_fields: string[] | null;
          event: string;
          facility_id: string;
          id: number;
          new_start_at: string | null;
          new_status: Database["public"]["Enums"]["appointment_status"] | null;
          occurred_at: string;
          old_start_at: string | null;
          old_status: Database["public"]["Enums"]["appointment_status"] | null;
          patient_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          appointment_id: string;
          changed_fields?: string[] | null;
          event: string;
          facility_id: string;
          id?: never;
          new_start_at?: string | null;
          new_status?: Database["public"]["Enums"]["appointment_status"] | null;
          occurred_at?: string;
          old_start_at?: string | null;
          old_status?: Database["public"]["Enums"]["appointment_status"] | null;
          patient_id: string;
        };
        Update: {
          actor_id?: string | null;
          appointment_id?: string;
          changed_fields?: string[] | null;
          event?: string;
          facility_id?: string;
          id?: never;
          new_start_at?: string | null;
          new_status?: Database["public"]["Enums"]["appointment_status"] | null;
          occurred_at?: string;
          old_start_at?: string | null;
          old_status?: Database["public"]["Enums"]["appointment_status"] | null;
          patient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointment_events_appointment_id_fkey";
            columns: ["appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointment_events_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointment_events_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      appointments: {
        Row: {
          backdated_reason: string | null;
          cancel_reason: string | null;
          category: string;
          created_at: string;
          created_by: string | null;
          end_at: string;
          facility_id: string;
          id: string;
          internal_notes: string | null;
          patient_id: string;
          professional_id: string | null;
          reason: string | null;
          reminder_channel: Database["public"]["Enums"]["reminder_channel"];
          reminder_guardian_id: string | null;
          rescheduled_from: string | null;
          service_id: string | null;
          start_at: string;
          status: Database["public"]["Enums"]["appointment_status"];
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          backdated_reason?: string | null;
          cancel_reason?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          end_at: string;
          facility_id: string;
          id?: string;
          internal_notes?: string | null;
          patient_id: string;
          professional_id?: string | null;
          reason?: string | null;
          reminder_channel?: Database["public"]["Enums"]["reminder_channel"];
          reminder_guardian_id?: string | null;
          rescheduled_from?: string | null;
          service_id?: string | null;
          start_at: string;
          status?: Database["public"]["Enums"]["appointment_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          backdated_reason?: string | null;
          cancel_reason?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          end_at?: string;
          facility_id?: string;
          id?: string;
          internal_notes?: string | null;
          patient_id?: string;
          professional_id?: string | null;
          reason?: string | null;
          reminder_channel?: Database["public"]["Enums"]["reminder_channel"];
          reminder_guardian_id?: string | null;
          rescheduled_from?: string | null;
          service_id?: string | null;
          start_at?: string;
          status?: Database["public"]["Enums"]["appointment_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_professional_id_fkey";
            columns: ["professional_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_reminder_guardian_id_fkey";
            columns: ["reminder_guardian_id"];
            isOneToOne: false;
            referencedRelation: "guardians";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_rescheduled_from_fkey";
            columns: ["rescheduled_from"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: Database["public"]["Enums"]["audit_action"];
          actor_id: string | null;
          actor_roles: Database["public"]["Enums"]["app_role"][];
          changed_fields: string[] | null;
          context: Json | null;
          facility_id: string | null;
          id: number;
          occurred_at: string;
          outcome: Database["public"]["Enums"]["audit_outcome"];
          patient_id: string | null;
          prev_hash: string;
          reason: string | null;
          resource_id: string | null;
          resource_type: string;
          row_hash: string;
        };
        ComputedFields: never;
        Insert: {
          action: Database["public"]["Enums"]["audit_action"];
          actor_id?: string | null;
          actor_roles?: Database["public"]["Enums"]["app_role"][];
          changed_fields?: string[] | null;
          context?: Json | null;
          facility_id?: string | null;
          id?: never;
          occurred_at?: string;
          outcome?: Database["public"]["Enums"]["audit_outcome"];
          patient_id?: string | null;
          prev_hash: string;
          reason?: string | null;
          resource_id?: string | null;
          resource_type: string;
          row_hash: string;
        };
        Update: {
          action?: Database["public"]["Enums"]["audit_action"];
          actor_id?: string | null;
          actor_roles?: Database["public"]["Enums"]["app_role"][];
          changed_fields?: string[] | null;
          context?: Json | null;
          facility_id?: string | null;
          id?: never;
          occurred_at?: string;
          outcome?: Database["public"]["Enums"]["audit_outcome"];
          patient_id?: string | null;
          prev_hash?: string;
          reason?: string | null;
          resource_id?: string | null;
          resource_type?: string;
          row_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "audit_logs_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_logs_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      birth_measurements: {
        Row: {
          apgar_1: number | null;
          apgar_10: number | null;
          apgar_5: number | null;
          created_at: string;
          created_by: string | null;
          facility_id: string;
          id: string;
          patient_id: string;
          temperature_celsius: number | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          apgar_1?: number | null;
          apgar_10?: number | null;
          apgar_5?: number | null;
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          id?: string;
          patient_id: string;
          temperature_celsius?: number | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          apgar_1?: number | null;
          apgar_10?: number | null;
          apgar_5?: number | null;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          id?: string;
          patient_id?: string;
          temperature_celsius?: number | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "birth_measurements_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "birth_measurements_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: true;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      clinical_documents: {
        Row: {
          archived_at: string | null;
          consultation_id: string | null;
          created_at: string;
          created_by: string | null;
          facility_id: string;
          id: string;
          mime_type: string;
          patient_id: string;
          sha256: string;
          size_bytes: number;
          storage_path: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          consultation_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          id?: string;
          mime_type: string;
          patient_id: string;
          sha256: string;
          size_bytes: number;
          storage_path: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          archived_at?: string | null;
          consultation_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          id?: string;
          mime_type?: string;
          patient_id?: string;
          sha256?: string;
          size_bytes?: number;
          storage_path?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "clinical_documents_consultation_id_fkey";
            columns: ["consultation_id"];
            isOneToOne: false;
            referencedRelation: "consultations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clinical_documents_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clinical_documents_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      consultations: {
        Row: {
          archive_reason: string | null;
          archived_at: string | null;
          clinical_notes: string | null;
          consultation_type: string;
          consulted_at: string;
          created_at: string;
          created_by: string | null;
          diagnosis: string | null;
          facility_id: string;
          feeding_mode: Database["public"]["Enums"]["feeding_mode"] | null;
          feeding_notes: string | null;
          heart_rate: number | null;
          id: string;
          management_plan: string | null;
          next_appointment_on: string | null;
          oxygen_saturation: number | null;
          patient_id: string;
          practitioner_id: string | null;
          prescription: string | null;
          problems_observed: string | null;
          reason: string | null;
          respiratory_rate: number | null;
          service_id: string | null;
          temperature_celsius: number | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          archive_reason?: string | null;
          archived_at?: string | null;
          clinical_notes?: string | null;
          consultation_type: string;
          consulted_at: string;
          created_at?: string;
          created_by?: string | null;
          diagnosis?: string | null;
          facility_id: string;
          feeding_mode?: Database["public"]["Enums"]["feeding_mode"] | null;
          feeding_notes?: string | null;
          heart_rate?: number | null;
          id?: string;
          management_plan?: string | null;
          next_appointment_on?: string | null;
          oxygen_saturation?: number | null;
          patient_id: string;
          practitioner_id?: string | null;
          prescription?: string | null;
          problems_observed?: string | null;
          reason?: string | null;
          respiratory_rate?: number | null;
          service_id?: string | null;
          temperature_celsius?: number | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          archive_reason?: string | null;
          archived_at?: string | null;
          clinical_notes?: string | null;
          consultation_type?: string;
          consulted_at?: string;
          created_at?: string;
          created_by?: string | null;
          diagnosis?: string | null;
          facility_id?: string;
          feeding_mode?: Database["public"]["Enums"]["feeding_mode"] | null;
          feeding_notes?: string | null;
          heart_rate?: number | null;
          id?: string;
          management_plan?: string | null;
          next_appointment_on?: string | null;
          oxygen_saturation?: number | null;
          patient_id?: string;
          practitioner_id?: string | null;
          prescription?: string | null;
          problems_observed?: string | null;
          reason?: string | null;
          respiratory_rate?: number | null;
          service_id?: string | null;
          temperature_celsius?: number | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "consultations_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consultations_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consultations_practitioner_id_fkey";
            columns: ["practitioner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consultations_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id"];
          },
        ];
      };
      danger_signs: {
        Row: {
          code: string;
          created_at: string;
          created_by: string | null;
          facility_id: string | null;
          id: string;
          is_active: boolean;
          label: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string | null;
          id?: string;
          is_active?: boolean;
          label: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string | null;
          id?: string;
          is_active?: boolean;
          label?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "danger_signs_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
      data_quality_flags: {
        Row: {
          created_at: string;
          created_by: string | null;
          facility_id: string;
          id: string;
          measurement_id: string | null;
          patient_id: string;
          resolution_reason: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          rule_code: string;
          status: Database["public"]["Enums"]["quality_flag_status"];
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          id?: string;
          measurement_id?: string | null;
          patient_id: string;
          resolution_reason?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          rule_code: string;
          status?: Database["public"]["Enums"]["quality_flag_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          id?: string;
          measurement_id?: string | null;
          patient_id?: string;
          resolution_reason?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          rule_code?: string;
          status?: Database["public"]["Enums"]["quality_flag_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "data_quality_flags_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "data_quality_flags_measurement_id_fkey";
            columns: ["measurement_id"];
            isOneToOne: false;
            referencedRelation: "measurements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "data_quality_flags_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      data_subject_requests: {
        Row: {
          created_at: string;
          created_by: string | null;
          decision: string | null;
          due_on: string;
          facility_id: string;
          id: string;
          patient_id: string | null;
          received_on: string;
          request_type: Database["public"]["Enums"]["data_subject_request_type"];
          responded_on: string | null;
          status: Database["public"]["Enums"]["data_subject_request_status"];
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          decision?: string | null;
          due_on: string;
          facility_id: string;
          id?: string;
          patient_id?: string | null;
          received_on: string;
          request_type: Database["public"]["Enums"]["data_subject_request_type"];
          responded_on?: string | null;
          status?: Database["public"]["Enums"]["data_subject_request_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          decision?: string | null;
          due_on?: string;
          facility_id?: string;
          id?: string;
          patient_id?: string | null;
          received_on?: string;
          request_type?: Database["public"]["Enums"]["data_subject_request_type"];
          responded_on?: string | null;
          status?: Database["public"]["Enums"]["data_subject_request_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "data_subject_requests_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "data_subject_requests_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      deliveries: {
        Row: {
          birth_order: number | null;
          created_at: string;
          created_by: string | null;
          facility_id: string;
          gestational_age_days: number | null;
          gestational_age_method: string | null;
          gestational_age_total_days: number | null;
          gestational_age_weeks: number | null;
          hospitalized_after_birth: boolean | null;
          id: string;
          is_multiple_birth: boolean | null;
          mode: Database["public"]["Enums"]["delivery_mode"];
          notes: string | null;
          onset: Database["public"]["Enums"]["delivery_onset"] | null;
          patient_id: string;
          resuscitation_details: string | null;
          resuscitation_performed: boolean | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          birth_order?: number | null;
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          gestational_age_days?: number | null;
          gestational_age_method?: string | null;
          gestational_age_total_days?: never;
          gestational_age_weeks?: number | null;
          hospitalized_after_birth?: boolean | null;
          id?: string;
          is_multiple_birth?: boolean | null;
          mode?: Database["public"]["Enums"]["delivery_mode"];
          notes?: string | null;
          onset?: Database["public"]["Enums"]["delivery_onset"] | null;
          patient_id: string;
          resuscitation_details?: string | null;
          resuscitation_performed?: boolean | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          birth_order?: number | null;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          gestational_age_days?: number | null;
          gestational_age_method?: string | null;
          gestational_age_total_days?: never;
          gestational_age_weeks?: number | null;
          hospitalized_after_birth?: boolean | null;
          id?: string;
          is_multiple_birth?: boolean | null;
          mode?: Database["public"]["Enums"]["delivery_mode"];
          notes?: string | null;
          onset?: Database["public"]["Enums"]["delivery_onset"] | null;
          patient_id?: string;
          resuscitation_details?: string | null;
          resuscitation_performed?: boolean | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "deliveries_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deliveries_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: true;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      facilities: {
        Row: {
          archived_at: string | null;
          code: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          organization_id: string;
          sms_display_name: string | null;
          status: Database["public"]["Enums"]["facility_status"];
          timezone: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          code: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          organization_id: string;
          sms_display_name?: string | null;
          status?: Database["public"]["Enums"]["facility_status"];
          timezone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          archived_at?: string | null;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          organization_id?: string;
          sms_display_name?: string | null;
          status?: Database["public"]["Enums"]["facility_status"];
          timezone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "facilities_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      facility_settings: {
        Row: {
          corrected_age_ga_threshold_days: number;
          corrected_age_max_months: number;
          elbw_threshold_g: number;
          emergency_access_hours: number;
          facility_id: string;
          inactivity_timeout_minutes: number;
          lbw_threshold_g: number;
          require_go_live_approvals: boolean;
          updated_at: string;
          updated_by: string | null;
          vlbw_threshold_g: number;
        };
        ComputedFields: never;
        Insert: {
          corrected_age_ga_threshold_days?: number;
          corrected_age_max_months?: number;
          elbw_threshold_g?: number;
          emergency_access_hours?: number;
          facility_id: string;
          inactivity_timeout_minutes?: number;
          lbw_threshold_g?: number;
          require_go_live_approvals?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          vlbw_threshold_g?: number;
        };
        Update: {
          corrected_age_ga_threshold_days?: number;
          corrected_age_max_months?: number;
          elbw_threshold_g?: number;
          emergency_access_hours?: number;
          facility_id?: string;
          inactivity_timeout_minutes?: number;
          lbw_threshold_g?: number;
          require_go_live_approvals?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          vlbw_threshold_g?: number;
        };
        Relationships: [
          {
            foreignKeyName: "facility_settings_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: true;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
      feeding_history: {
        Row: {
          created_at: string;
          created_by: string | null;
          facility_id: string;
          id: string;
          mode: Database["public"]["Enums"]["feeding_mode"];
          notes: string | null;
          patient_id: string;
          updated_at: string;
          updated_by: string | null;
          valid_from: string;
          valid_to: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          id?: string;
          mode: Database["public"]["Enums"]["feeding_mode"];
          notes?: string | null;
          patient_id: string;
          updated_at?: string;
          updated_by?: string | null;
          valid_from: string;
          valid_to?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          id?: string;
          mode?: Database["public"]["Enums"]["feeding_mode"];
          notes?: string | null;
          patient_id?: string;
          updated_at?: string;
          updated_by?: string | null;
          valid_from?: string;
          valid_to?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "feeding_history_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feeding_history_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      go_live_approvals: {
        Row: {
          approver_function: string;
          approver_name: string;
          created_at: string;
          created_by: string | null;
          decided_on: string;
          decision: Database["public"]["Enums"]["approval_decision"];
          evidence_document_id: string | null;
          facility_id: string;
          id: string;
          kind: Database["public"]["Enums"]["go_live_kind"];
          next_review_on: string | null;
          reservations: string | null;
          reviewed_version: string;
          superseded_by: string | null;
          valid_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          approver_function: string;
          approver_name: string;
          created_at?: string;
          created_by?: string | null;
          decided_on: string;
          decision: Database["public"]["Enums"]["approval_decision"];
          evidence_document_id?: string | null;
          facility_id: string;
          id?: string;
          kind: Database["public"]["Enums"]["go_live_kind"];
          next_review_on?: string | null;
          reservations?: string | null;
          reviewed_version: string;
          superseded_by?: string | null;
          valid_until?: string | null;
        };
        Update: {
          approver_function?: string;
          approver_name?: string;
          created_at?: string;
          created_by?: string | null;
          decided_on?: string;
          decision?: Database["public"]["Enums"]["approval_decision"];
          evidence_document_id?: string | null;
          facility_id?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["go_live_kind"];
          next_review_on?: string | null;
          reservations?: string | null;
          reviewed_version?: string;
          superseded_by?: string | null;
          valid_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "go_live_approvals_evidence_document_id_fkey";
            columns: ["evidence_document_id"];
            isOneToOne: false;
            referencedRelation: "governance_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "go_live_approvals_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "go_live_approvals_superseded_by_fkey";
            columns: ["superseded_by"];
            isOneToOne: false;
            referencedRelation: "go_live_approvals";
            referencedColumns: ["id"];
          },
        ];
      };
      governance_documents: {
        Row: {
          approved_on: string | null;
          approver_function: string | null;
          approver_name: string | null;
          created_at: string;
          created_by: string | null;
          decision: Database["public"]["Enums"]["approval_decision"] | null;
          doc_type: Database["public"]["Enums"]["governance_doc_type"];
          facility_id: string;
          file_sha256: string | null;
          id: string;
          next_review_on: string | null;
          reservations: string | null;
          status: Database["public"]["Enums"]["governance_doc_status"];
          storage_path: string | null;
          supersedes: string | null;
          title: string;
          updated_at: string;
          updated_by: string | null;
          valid_until: string | null;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          approved_on?: string | null;
          approver_function?: string | null;
          approver_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          decision?: Database["public"]["Enums"]["approval_decision"] | null;
          doc_type: Database["public"]["Enums"]["governance_doc_type"];
          facility_id: string;
          file_sha256?: string | null;
          id?: string;
          next_review_on?: string | null;
          reservations?: string | null;
          status?: Database["public"]["Enums"]["governance_doc_status"];
          storage_path?: string | null;
          supersedes?: string | null;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          valid_until?: string | null;
          version: string;
        };
        Update: {
          approved_on?: string | null;
          approver_function?: string | null;
          approver_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          decision?: Database["public"]["Enums"]["approval_decision"] | null;
          doc_type?: Database["public"]["Enums"]["governance_doc_type"];
          facility_id?: string;
          file_sha256?: string | null;
          id?: string;
          next_review_on?: string | null;
          reservations?: string | null;
          status?: Database["public"]["Enums"]["governance_doc_status"];
          storage_path?: string | null;
          supersedes?: string | null;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          valid_until?: string | null;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "governance_documents_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "governance_documents_supersedes_fkey";
            columns: ["supersedes"];
            isOneToOne: false;
            referencedRelation: "governance_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      growth_reference_rules: {
        Row: {
          age_basis: string;
          age_max: number | null;
          age_min: number | null;
          age_unit: string | null;
          context: string;
          created_at: string;
          facility_id: string | null;
          ga_birth_max_days: number | null;
          ga_birth_min_days: number | null;
          id: string;
          preterm_only: boolean;
          reference_set_code: string;
          reference_version: string;
          rule_version: number;
          validated_at: string | null;
          validated_by: string | null;
          validation_status: string;
        };
        ComputedFields: never;
        Insert: {
          age_basis: string;
          age_max?: number | null;
          age_min?: number | null;
          age_unit?: string | null;
          context: string;
          created_at?: string;
          facility_id?: string | null;
          ga_birth_max_days?: number | null;
          ga_birth_min_days?: number | null;
          id?: string;
          preterm_only?: boolean;
          reference_set_code: string;
          reference_version: string;
          rule_version?: number;
          validated_at?: string | null;
          validated_by?: string | null;
          validation_status?: string;
        };
        Update: {
          age_basis?: string;
          age_max?: number | null;
          age_min?: number | null;
          age_unit?: string | null;
          context?: string;
          created_at?: string;
          facility_id?: string | null;
          ga_birth_max_days?: number | null;
          ga_birth_min_days?: number | null;
          id?: string;
          preterm_only?: boolean;
          reference_set_code?: string;
          reference_version?: string;
          rule_version?: number;
          validated_at?: string | null;
          validated_by?: string | null;
          validation_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "growth_reference_rules_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "growth_reference_rules_validated_by_fkey";
            columns: ["validated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      growth_reference_series: {
        Row: {
          age_basis: string;
          age_unit: string;
          id: string;
          indicator: string;
          max_age: number | null;
          measurement_unit: string;
          min_age: number | null;
          reference_set_id: string;
          sex: string;
        };
        ComputedFields: never;
        Insert: {
          age_basis: string;
          age_unit: string;
          id?: string;
          indicator: string;
          max_age?: number | null;
          measurement_unit: string;
          min_age?: number | null;
          reference_set_id: string;
          sex: string;
        };
        Update: {
          age_basis?: string;
          age_unit?: string;
          id?: string;
          indicator?: string;
          max_age?: number | null;
          measurement_unit?: string;
          min_age?: number | null;
          reference_set_id?: string;
          sex?: string;
        };
        Relationships: [
          {
            foreignKeyName: "growth_reference_series_reference_set_id_fkey";
            columns: ["reference_set_id"];
            isOneToOne: false;
            referencedRelation: "growth_reference_sets";
            referencedColumns: ["id"];
          },
        ];
      };
      growth_reference_sets: {
        Row: {
          code: string;
          file_sha256: string;
          id: string;
          imported_at: string;
          imported_by: string | null;
          is_active: boolean;
          license_name: string | null;
          license_url: string | null;
          name: string;
          population: string;
          publisher: string;
          reference_type: string;
          source_url: string;
          valid_from: string | null;
          validation_status: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          file_sha256: string;
          id?: string;
          imported_at?: string;
          imported_by?: string | null;
          is_active?: boolean;
          license_name?: string | null;
          license_url?: string | null;
          name: string;
          population: string;
          publisher: string;
          reference_type: string;
          source_url: string;
          valid_from?: string | null;
          validation_status?: string;
          version: string;
        };
        Update: {
          code?: string;
          file_sha256?: string;
          id?: string;
          imported_at?: string;
          imported_by?: string | null;
          is_active?: boolean;
          license_name?: string | null;
          license_url?: string | null;
          name?: string;
          population?: string;
          publisher?: string;
          reference_type?: string;
          source_url?: string;
          valid_from?: string | null;
          validation_status?: string;
          version?: string;
        };
        Relationships: [];
      };
      growth_reference_sources: {
        Row: {
          created_at: string;
          id: string;
          import_report_sha256: string;
          original_name: string;
          series_id: string;
          sha256: string;
          sheet_name: string | null;
          storage_path: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          import_report_sha256: string;
          original_name: string;
          series_id: string;
          sha256: string;
          sheet_name?: string | null;
          storage_path: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          import_report_sha256?: string;
          original_name?: string;
          series_id?: string;
          sha256?: string;
          sheet_name?: string | null;
          storage_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "growth_reference_sources_series_id_fkey";
            columns: ["series_id"];
            isOneToOne: true;
            referencedRelation: "growth_reference_series";
            referencedColumns: ["id"];
          },
        ];
      };
      growth_reference_validations: {
        Row: {
          approver_function: string | null;
          approver_name: string | null;
          decided_on: string;
          evidence: string;
          evidence_sha256: string | null;
          gate: Database["public"]["Enums"]["growth_reference_gate"];
          id: string;
          outcome: string;
          recorded_at: string;
          recorded_by: string;
          reference_set_id: string;
          seq: number;
        };
        ComputedFields: never;
        Insert: {
          approver_function?: string | null;
          approver_name?: string | null;
          decided_on: string;
          evidence: string;
          evidence_sha256?: string | null;
          gate: Database["public"]["Enums"]["growth_reference_gate"];
          id?: string;
          outcome: string;
          recorded_at?: string;
          recorded_by: string;
          reference_set_id: string;
          seq?: never;
        };
        Update: {
          approver_function?: string | null;
          approver_name?: string | null;
          decided_on?: string;
          evidence?: string;
          evidence_sha256?: string | null;
          gate?: Database["public"]["Enums"]["growth_reference_gate"];
          id?: string;
          outcome?: string;
          recorded_at?: string;
          recorded_by?: string;
          reference_set_id?: string;
          seq?: never;
        };
        Relationships: [
          {
            foreignKeyName: "growth_reference_validations_reference_set_id_fkey";
            columns: ["reference_set_id"];
            isOneToOne: false;
            referencedRelation: "growth_reference_sets";
            referencedColumns: ["id"];
          },
        ];
      };
      growth_reference_validators: {
        Row: {
          designated_at: string;
          designated_by_label: string;
          designation_evidence: string;
          id: string;
          revoked_at: string | null;
          revoked_reason: string | null;
          specialty: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          designated_at?: string;
          designated_by_label: string;
          designation_evidence: string;
          id?: string;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          specialty: string;
          user_id: string;
        };
        Update: {
          designated_at?: string;
          designated_by_label?: string;
          designation_evidence?: string;
          id?: string;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          specialty?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "growth_reference_validators_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      growth_reference_values: {
        Row: {
          gestational_days: number | null;
          id: number;
          l_value: number | null;
          m_value: number | null;
          p10: number | null;
          p3: number | null;
          p50: number | null;
          p90: number | null;
          p97: number | null;
          s_value: number | null;
          series_id: string;
          source_row: string | null;
          x_value: number;
          z_0: number | null;
          z_minus_1: number | null;
          z_minus_2: number | null;
          z_minus_3: number | null;
          z_plus_1: number | null;
          z_plus_2: number | null;
          z_plus_3: number | null;
        };
        ComputedFields: never;
        Insert: {
          gestational_days?: number | null;
          id?: never;
          l_value?: number | null;
          m_value?: number | null;
          p10?: number | null;
          p3?: number | null;
          p50?: number | null;
          p90?: number | null;
          p97?: number | null;
          s_value?: number | null;
          series_id: string;
          source_row?: string | null;
          x_value: number;
          z_0?: number | null;
          z_minus_1?: number | null;
          z_minus_2?: number | null;
          z_minus_3?: number | null;
          z_plus_1?: number | null;
          z_plus_2?: number | null;
          z_plus_3?: number | null;
        };
        Update: {
          gestational_days?: number | null;
          id?: never;
          l_value?: number | null;
          m_value?: number | null;
          p10?: number | null;
          p3?: number | null;
          p50?: number | null;
          p90?: number | null;
          p97?: number | null;
          s_value?: number | null;
          series_id?: string;
          source_row?: string | null;
          x_value?: number;
          z_0?: number | null;
          z_minus_1?: number | null;
          z_minus_2?: number | null;
          z_minus_3?: number | null;
          z_plus_1?: number | null;
          z_plus_2?: number | null;
          z_plus_3?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "growth_reference_values_series_id_fkey";
            columns: ["series_id"];
            isOneToOne: false;
            referencedRelation: "growth_reference_series";
            referencedColumns: ["id"];
          },
        ];
      };
      growth_results: {
        Row: {
          age_type: string;
          computed_at: string;
          computed_by: string | null;
          engine_version: string;
          facility_id: string;
          id: string;
          indicator: string;
          measurement_id: string;
          method: string | null;
          patient_id: string;
          percentile: number | null;
          reference_code: string | null;
          reference_set_id: string | null;
          reference_version: string | null;
          rule_id: string | null;
          series_id: string | null;
          status: string;
          superseded_by: string | null;
          x_unit: string | null;
          x_value: number | null;
          z_score: number | null;
        };
        ComputedFields: never;
        Insert: {
          age_type: string;
          computed_at?: string;
          computed_by?: string | null;
          engine_version: string;
          facility_id: string;
          id?: string;
          indicator: string;
          measurement_id: string;
          method?: string | null;
          patient_id: string;
          percentile?: number | null;
          reference_code?: string | null;
          reference_set_id?: string | null;
          reference_version?: string | null;
          rule_id?: string | null;
          series_id?: string | null;
          status: string;
          superseded_by?: string | null;
          x_unit?: string | null;
          x_value?: number | null;
          z_score?: number | null;
        };
        Update: {
          age_type?: string;
          computed_at?: string;
          computed_by?: string | null;
          engine_version?: string;
          facility_id?: string;
          id?: string;
          indicator?: string;
          measurement_id?: string;
          method?: string | null;
          patient_id?: string;
          percentile?: number | null;
          reference_code?: string | null;
          reference_set_id?: string | null;
          reference_version?: string | null;
          rule_id?: string | null;
          series_id?: string | null;
          status?: string;
          superseded_by?: string | null;
          x_unit?: string | null;
          x_value?: number | null;
          z_score?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "growth_results_computed_by_fkey";
            columns: ["computed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "growth_results_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "growth_results_measurement_id_fkey";
            columns: ["measurement_id"];
            isOneToOne: false;
            referencedRelation: "measurements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "growth_results_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "growth_results_reference_set_id_fkey";
            columns: ["reference_set_id"];
            isOneToOne: false;
            referencedRelation: "growth_reference_sets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "growth_results_rule_id_fkey";
            columns: ["rule_id"];
            isOneToOne: false;
            referencedRelation: "growth_reference_rules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "growth_results_series_id_fkey";
            columns: ["series_id"];
            isOneToOne: false;
            referencedRelation: "growth_reference_series";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "growth_results_superseded_by_fkey";
            columns: ["superseded_by"];
            isOneToOne: false;
            referencedRelation: "growth_results";
            referencedColumns: ["id"];
          },
        ];
      };
      guardians: {
        Row: {
          address: string | null;
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          facility_id: string;
          first_name: string | null;
          id: string;
          is_primary: boolean;
          last_name: string;
          patient_id: string;
          phone_e164: string | null;
          phone_secondary_e164: string | null;
          relationship: Database["public"]["Enums"]["guardian_relationship"];
          relationship_detail: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          facility_id: string;
          first_name?: string | null;
          id?: string;
          is_primary?: boolean;
          last_name: string;
          patient_id: string;
          phone_e164?: string | null;
          phone_secondary_e164?: string | null;
          relationship: Database["public"]["Enums"]["guardian_relationship"];
          relationship_detail?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          address?: string | null;
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          facility_id?: string;
          first_name?: string | null;
          id?: string;
          is_primary?: boolean;
          last_name?: string;
          patient_id?: string;
          phone_e164?: string | null;
          phone_secondary_e164?: string | null;
          relationship?: Database["public"]["Enums"]["guardian_relationship"];
          relationship_detail?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "guardians_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardians_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      hospitalizations: {
        Row: {
          admitted_at: string;
          clinical_diagnosis: string | null;
          created_at: string;
          created_by: string | null;
          discharge_mode: Database["public"]["Enums"]["discharge_mode"] | null;
          discharge_notes: string | null;
          discharged_at: string | null;
          facility_id: string;
          hospital_name: string | null;
          id: string;
          patient_id: string;
          reason: string | null;
          service_id: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          admitted_at: string;
          clinical_diagnosis?: string | null;
          created_at?: string;
          created_by?: string | null;
          discharge_mode?: Database["public"]["Enums"]["discharge_mode"] | null;
          discharge_notes?: string | null;
          discharged_at?: string | null;
          facility_id: string;
          hospital_name?: string | null;
          id?: string;
          patient_id: string;
          reason?: string | null;
          service_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          admitted_at?: string;
          clinical_diagnosis?: string | null;
          created_at?: string;
          created_by?: string | null;
          discharge_mode?: Database["public"]["Enums"]["discharge_mode"] | null;
          discharge_notes?: string | null;
          discharged_at?: string | null;
          facility_id?: string;
          hospital_name?: string | null;
          id?: string;
          patient_id?: string;
          reason?: string | null;
          service_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "hospitalizations_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hospitalizations_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hospitalizations_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id"];
          },
        ];
      };
      lbw_followup_events: {
        Row: {
          advice_given: string | null;
          category: Database["public"]["Enums"]["lbw_event_category"];
          created_at: string;
          created_by: string | null;
          difficulties: string | null;
          event_type: string;
          facility_id: string;
          followup_id: string;
          id: string;
          kmc_daily_minutes: number | null;
          kmc_practitioner: Database["public"]["Enums"]["kmc_practitioner"] | null;
          kmc_practitioner_details: string | null;
          kmc_status: Database["public"]["Enums"]["kmc_status"] | null;
          notes: string | null;
          occurred_at: string;
          patient_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          advice_given?: string | null;
          category?: Database["public"]["Enums"]["lbw_event_category"];
          created_at?: string;
          created_by?: string | null;
          difficulties?: string | null;
          event_type: string;
          facility_id: string;
          followup_id: string;
          id?: string;
          kmc_daily_minutes?: number | null;
          kmc_practitioner?: Database["public"]["Enums"]["kmc_practitioner"] | null;
          kmc_practitioner_details?: string | null;
          kmc_status?: Database["public"]["Enums"]["kmc_status"] | null;
          notes?: string | null;
          occurred_at: string;
          patient_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          advice_given?: string | null;
          category?: Database["public"]["Enums"]["lbw_event_category"];
          created_at?: string;
          created_by?: string | null;
          difficulties?: string | null;
          event_type?: string;
          facility_id?: string;
          followup_id?: string;
          id?: string;
          kmc_daily_minutes?: number | null;
          kmc_practitioner?: Database["public"]["Enums"]["kmc_practitioner"] | null;
          kmc_practitioner_details?: string | null;
          kmc_status?: Database["public"]["Enums"]["kmc_status"] | null;
          notes?: string | null;
          occurred_at?: string;
          patient_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "lbw_followup_events_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lbw_followup_events_followup_id_fkey";
            columns: ["followup_id"];
            isOneToOne: false;
            referencedRelation: "lbw_followups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lbw_followup_events_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      lbw_followups: {
        Row: {
          created_at: string;
          created_by: string | null;
          end_reason: Database["public"]["Enums"]["lbw_followup_end_reason"] | null;
          end_reason_details: string | null;
          ended_on: string | null;
          facility_id: string;
          id: string;
          initial_measurement_id: string | null;
          kind: Database["public"]["Enums"]["lbw_followup_kind"];
          notes: string | null;
          patient_id: string;
          started_on: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          end_reason?: Database["public"]["Enums"]["lbw_followup_end_reason"] | null;
          end_reason_details?: string | null;
          ended_on?: string | null;
          facility_id: string;
          id?: string;
          initial_measurement_id?: string | null;
          kind: Database["public"]["Enums"]["lbw_followup_kind"];
          notes?: string | null;
          patient_id: string;
          started_on: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          end_reason?: Database["public"]["Enums"]["lbw_followup_end_reason"] | null;
          end_reason_details?: string | null;
          ended_on?: string | null;
          facility_id?: string;
          id?: string;
          initial_measurement_id?: string | null;
          kind?: Database["public"]["Enums"]["lbw_followup_kind"];
          notes?: string | null;
          patient_id?: string;
          started_on?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "lbw_followups_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lbw_followups_initial_measurement_id_fkey";
            columns: ["initial_measurement_id"];
            isOneToOne: false;
            referencedRelation: "measurements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lbw_followups_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      measurements: {
        Row: {
          consultation_id: string | null;
          context: Database["public"]["Enums"]["measurement_context"];
          created_at: string;
          created_by: string | null;
          facility_id: string;
          hospitalization_id: string | null;
          id: string;
          kind: Database["public"]["Enums"]["measurement_kind"];
          measured_at: string;
          normalized_unit: string;
          notes: string | null;
          patient_id: string;
          position: Database["public"]["Enums"]["measurement_position"] | null;
          raw_unit: string;
          raw_value: number;
          updated_at: string;
          updated_by: string | null;
          value_normalized: number;
        };
        ComputedFields: never;
        Insert: {
          consultation_id?: string | null;
          context: Database["public"]["Enums"]["measurement_context"];
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          hospitalization_id?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["measurement_kind"];
          measured_at: string;
          normalized_unit: string;
          notes?: string | null;
          patient_id: string;
          position?: Database["public"]["Enums"]["measurement_position"] | null;
          raw_unit: string;
          raw_value: number;
          updated_at?: string;
          updated_by?: string | null;
          value_normalized: number;
        };
        Update: {
          consultation_id?: string | null;
          context?: Database["public"]["Enums"]["measurement_context"];
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          hospitalization_id?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["measurement_kind"];
          measured_at?: string;
          normalized_unit?: string;
          notes?: string | null;
          patient_id?: string;
          position?: Database["public"]["Enums"]["measurement_position"] | null;
          raw_unit?: string;
          raw_value?: number;
          updated_at?: string;
          updated_by?: string | null;
          value_normalized?: number;
        };
        Relationships: [
          {
            foreignKeyName: "measurements_consultation_id_fkey";
            columns: ["consultation_id"];
            isOneToOne: false;
            referencedRelation: "consultations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "measurements_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "measurements_hospitalization_id_fkey";
            columns: ["hospitalization_id"];
            isOneToOne: false;
            referencedRelation: "hospitalizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "measurements_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          country_code: string;
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          country_code?: string;
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          country_code?: string;
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      patient_access_grants: {
        Row: {
          expires_at: string;
          facility_id: string;
          granted_at: string;
          granted_by: string | null;
          grantee_id: string;
          id: string;
          kind: Database["public"]["Enums"]["access_grant_kind"];
          patient_id: string;
          reason: string;
          revoked_at: string | null;
          revoked_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          expires_at: string;
          facility_id: string;
          granted_at?: string;
          granted_by?: string | null;
          grantee_id: string;
          id?: string;
          kind: Database["public"]["Enums"]["access_grant_kind"];
          patient_id: string;
          reason: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
        };
        Update: {
          expires_at?: string;
          facility_id?: string;
          granted_at?: string;
          granted_by?: string | null;
          grantee_id?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["access_grant_kind"];
          patient_id?: string;
          reason?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "patient_access_grants_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_access_grants_grantee_id_fkey";
            columns: ["grantee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_access_grants_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      patient_danger_signs: {
        Row: {
          action_taken: string | null;
          created_at: string;
          created_by: string | null;
          danger_sign_id: string;
          facility_id: string;
          id: string;
          is_present: boolean;
          notes: string | null;
          observed_at: string;
          patient_id: string;
          severity: Database["public"]["Enums"]["danger_sign_severity"] | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          action_taken?: string | null;
          created_at?: string;
          created_by?: string | null;
          danger_sign_id: string;
          facility_id: string;
          id?: string;
          is_present?: boolean;
          notes?: string | null;
          observed_at: string;
          patient_id: string;
          severity?: Database["public"]["Enums"]["danger_sign_severity"] | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          action_taken?: string | null;
          created_at?: string;
          created_by?: string | null;
          danger_sign_id?: string;
          facility_id?: string;
          id?: string;
          is_present?: boolean;
          notes?: string | null;
          observed_at?: string;
          patient_id?: string;
          severity?: Database["public"]["Enums"]["danger_sign_severity"] | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "patient_danger_signs_danger_sign_id_fkey";
            columns: ["danger_sign_id"];
            isOneToOne: false;
            referencedRelation: "danger_signs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_danger_signs_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_danger_signs_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      patient_drafts: {
        Row: {
          created_at: string;
          expires_at: string;
          facility_id: string;
          id: string;
          owner_id: string;
          payload: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at?: string;
          facility_id: string;
          id?: string;
          owner_id?: string;
          payload?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          facility_id?: string;
          id?: string;
          owner_id?: string;
          payload?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "patient_drafts_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_drafts_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      patient_information_records: {
        Row: {
          created_at: string;
          delivered_by: string | null;
          delivered_on: string;
          document_id: string;
          facility_id: string;
          guardian_id: string | null;
          id: string;
          patient_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          delivered_by?: string | null;
          delivered_on: string;
          document_id: string;
          facility_id: string;
          guardian_id?: string | null;
          id?: string;
          patient_id: string;
        };
        Update: {
          created_at?: string;
          delivered_by?: string | null;
          delivered_on?: string;
          document_id?: string;
          facility_id?: string;
          guardian_id?: string | null;
          id?: string;
          patient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "patient_information_records_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "governance_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_information_records_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_information_records_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "guardians";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_information_records_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      patient_outcomes: {
        Row: {
          created_at: string;
          created_by: string | null;
          facility_id: string;
          id: string;
          new_status: Database["public"]["Enums"]["patient_status"] | null;
          notes: string | null;
          occurred_on: string;
          outcome: Database["public"]["Enums"]["patient_outcome_kind"];
          patient_id: string;
          previous_status: Database["public"]["Enums"]["patient_status"] | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          id?: string;
          new_status?: Database["public"]["Enums"]["patient_status"] | null;
          notes?: string | null;
          occurred_on: string;
          outcome: Database["public"]["Enums"]["patient_outcome_kind"];
          patient_id: string;
          previous_status?: Database["public"]["Enums"]["patient_status"] | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          id?: string;
          new_status?: Database["public"]["Enums"]["patient_status"] | null;
          notes?: string | null;
          occurred_on?: string;
          outcome?: Database["public"]["Enums"]["patient_outcome_kind"];
          patient_id?: string;
          previous_status?: Database["public"]["Enums"]["patient_status"] | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "patient_outcomes_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patient_outcomes_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      patients: {
        Row: {
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          birth_date: string;
          birth_place: string | null;
          birth_time: string | null;
          created_at: string;
          created_by: string | null;
          facility_id: string;
          first_name: string | null;
          id: string;
          last_name: string;
          patient_number: string;
          search_text: string | null;
          service_id: string | null;
          sex: Database["public"]["Enums"]["patient_sex"];
          status: Database["public"]["Enums"]["patient_status"];
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          archive_reason?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          birth_date: string;
          birth_place?: string | null;
          birth_time?: string | null;
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          first_name?: string | null;
          id?: string;
          last_name: string;
          patient_number: string;
          search_text?: never;
          service_id?: string | null;
          sex: Database["public"]["Enums"]["patient_sex"];
          status?: Database["public"]["Enums"]["patient_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          archive_reason?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          birth_date?: string;
          birth_place?: string | null;
          birth_time?: string | null;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          first_name?: string | null;
          id?: string;
          last_name?: string;
          patient_number?: string;
          search_text?: never;
          service_id?: string | null;
          sex?: Database["public"]["Enums"]["patient_sex"];
          status?: Database["public"]["Enums"]["patient_status"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "patients_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "patients_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id"];
          },
        ];
      };
      policy_acceptances: {
        Row: {
          accepted_at: string;
          document_id: string;
          facility_id: string;
          id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string;
          document_id: string;
          facility_id: string;
          id?: string;
          user_id?: string;
        };
        Update: {
          accepted_at?: string;
          document_id?: string;
          facility_id?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "policy_acceptances_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "governance_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "policy_acceptances_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "policy_acceptances_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      prenatal_treatments: {
        Row: {
          antenatal_corticosteroids: boolean | null;
          antenatal_visits_count: number | null;
          antibiotics: boolean | null;
          created_at: string;
          created_by: string | null;
          facility_id: string;
          id: string;
          magnesium_sulfate: boolean | null;
          notes: string | null;
          other_treatments: string | null;
          patient_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          antenatal_corticosteroids?: boolean | null;
          antenatal_visits_count?: number | null;
          antibiotics?: boolean | null;
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          id?: string;
          magnesium_sulfate?: boolean | null;
          notes?: string | null;
          other_treatments?: string | null;
          patient_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          antenatal_corticosteroids?: boolean | null;
          antenatal_visits_count?: number | null;
          antibiotics?: boolean | null;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          id?: string;
          magnesium_sulfate?: boolean | null;
          notes?: string | null;
          other_treatments?: string | null;
          patient_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "prenatal_treatments_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prenatal_treatments_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: true;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      processing_activities: {
        Row: {
          created_at: string;
          created_by: string | null;
          data_categories: string[];
          data_subjects: string[];
          facility_id: string;
          id: string;
          legal_basis: string | null;
          name: string;
          purpose: string;
          recipients: string[];
          retention: string | null;
          security_measures: string | null;
          transfers: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          data_categories?: string[];
          data_subjects?: string[];
          facility_id: string;
          id?: string;
          legal_basis?: string | null;
          name: string;
          purpose: string;
          recipients?: string[];
          retention?: string | null;
          security_measures?: string | null;
          transfers?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          data_categories?: string[];
          data_subjects?: string[];
          facility_id?: string;
          id?: string;
          legal_basis?: string | null;
          name?: string;
          purpose?: string;
          recipients?: string[];
          retention?: string | null;
          security_measures?: string | null;
          transfers?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "processing_activities_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
      processors: {
        Row: {
          contract_reference: string | null;
          created_at: string;
          created_by: string | null;
          data_categories: string[];
          dpa_signed_on: string | null;
          facility_id: string;
          hosting_location: string | null;
          id: string;
          is_active: boolean;
          name: string;
          service: string;
          transfer_safeguards: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          contract_reference?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_categories?: string[];
          dpa_signed_on?: string | null;
          facility_id: string;
          hosting_location?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          service: string;
          transfer_safeguards?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          contract_reference?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_categories?: string[];
          dpa_signed_on?: string | null;
          facility_id?: string;
          hosting_location?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          service?: string;
          transfer_safeguards?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "processors_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          deactivated_at: string | null;
          deactivated_by: string | null;
          display_name: string;
          id: string;
          is_active: boolean;
          job_title: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deactivated_at?: string | null;
          deactivated_by?: string | null;
          display_name: string;
          id: string;
          is_active?: boolean;
          job_title?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          deactivated_at?: string | null;
          deactivated_by?: string | null;
          display_name?: string;
          id?: string;
          is_active?: boolean;
          job_title?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      record_versions: {
        Row: {
          changed_at: string;
          changed_by: string | null;
          facility_id: string;
          id: number;
          patient_id: string;
          previous_data: NonNullable<Json>;
          record_id: string;
          sensitivity: string;
          source_table: string;
        };
        ComputedFields: never;
        Insert: {
          changed_at?: string;
          changed_by?: string | null;
          facility_id: string;
          id?: never;
          patient_id: string;
          previous_data: NonNullable<Json>;
          record_id: string;
          sensitivity: string;
          source_table: string;
        };
        Update: {
          changed_at?: string;
          changed_by?: string | null;
          facility_id?: string;
          id?: never;
          patient_id?: string;
          previous_data?: NonNullable<Json>;
          record_id?: string;
          sensitivity?: string;
          source_table?: string;
        };
        Relationships: [
          {
            foreignKeyName: "record_versions_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "record_versions_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      reminder_consents: {
        Row: {
          channel: Database["public"]["Enums"]["reminder_channel"];
          collection_method: string;
          created_at: string;
          created_by: string | null;
          facility_id: string;
          granted_at: string;
          guardian_id: string;
          id: string;
          patient_id: string;
          purpose: string;
          recorded_by: string | null;
          updated_at: string;
          updated_by: string | null;
          withdrawn_at: string | null;
          withdrawn_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          channel: Database["public"]["Enums"]["reminder_channel"];
          collection_method: string;
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          granted_at?: string;
          guardian_id: string;
          id?: string;
          patient_id: string;
          purpose?: string;
          recorded_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          withdrawn_at?: string | null;
          withdrawn_by?: string | null;
        };
        Update: {
          channel?: Database["public"]["Enums"]["reminder_channel"];
          collection_method?: string;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          granted_at?: string;
          guardian_id?: string;
          id?: string;
          patient_id?: string;
          purpose?: string;
          recorded_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          withdrawn_at?: string | null;
          withdrawn_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "reminder_consents_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reminder_consents_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "guardians";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reminder_consents_patient_id_fkey";
            columns: ["patient_id"];
            isOneToOne: false;
            referencedRelation: "patients";
            referencedColumns: ["id"];
          },
        ];
      };
      services: {
        Row: {
          created_at: string;
          created_by: string | null;
          facility_id: string;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "services_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          can_export: boolean;
          can_schedule: boolean;
          expires_at: string | null;
          facility_id: string;
          granted_at: string;
          granted_by: string | null;
          id: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role: Database["public"]["Enums"]["app_role"];
          updated_at: string;
          updated_by: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          can_export?: boolean;
          can_schedule?: boolean;
          expires_at?: string | null;
          facility_id: string;
          granted_at?: string;
          granted_by?: string | null;
          id?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role: Database["public"]["Enums"]["app_role"];
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
        };
        Update: {
          can_export?: boolean;
          can_schedule?: boolean;
          expires_at?: string | null;
          facility_id?: string;
          granted_at?: string;
          granted_by?: string | null;
          id?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      validation_rules: {
        Row: {
          block_max: number | null;
          block_min: number | null;
          context: Database["public"]["Enums"]["measurement_context"] | null;
          created_at: string;
          created_by: string | null;
          facility_id: string;
          id: string;
          is_active: boolean;
          kind: Database["public"]["Enums"]["measurement_kind"];
          source: string;
          unit: string;
          updated_at: string;
          updated_by: string | null;
          validated_at: string | null;
          validated_by: string | null;
          warn_max: number | null;
          warn_min: number | null;
        };
        ComputedFields: never;
        Insert: {
          block_max?: number | null;
          block_min?: number | null;
          context?: Database["public"]["Enums"]["measurement_context"] | null;
          created_at?: string;
          created_by?: string | null;
          facility_id: string;
          id?: string;
          is_active?: boolean;
          kind: Database["public"]["Enums"]["measurement_kind"];
          source: string;
          unit: string;
          updated_at?: string;
          updated_by?: string | null;
          validated_at?: string | null;
          validated_by?: string | null;
          warn_max?: number | null;
          warn_min?: number | null;
        };
        Update: {
          block_max?: number | null;
          block_min?: number | null;
          context?: Database["public"]["Enums"]["measurement_context"] | null;
          created_at?: string;
          created_by?: string | null;
          facility_id?: string;
          id?: string;
          is_active?: boolean;
          kind?: Database["public"]["Enums"]["measurement_kind"];
          source?: string;
          unit?: string;
          updated_at?: string;
          updated_by?: string | null;
          validated_at?: string | null;
          validated_by?: string | null;
          warn_max?: number | null;
          warn_min?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "validation_rules_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      change_patient_status: {
        Args: {
          p_confirm?: boolean;
          p_occurred_on: string;
          p_patient_id: string;
          p_reason: string;
          p_status: Database["public"]["Enums"]["patient_status"];
        };
        Returns: string;
      };
      create_patient_record: {
        Args: {
          p_birth_date: string;
          p_birth_place?: string;
          p_birth_time?: string;
          p_draft_id?: string;
          p_duplicates_acknowledged?: boolean;
          p_facility_id: string;
          p_first_name?: string;
          p_guardian_address?: string;
          p_guardian_email?: string;
          p_guardian_first_name?: string;
          p_guardian_last_name: string;
          p_guardian_phone?: string;
          p_guardian_phone_secondary?: string;
          p_guardian_relationship: Database["public"]["Enums"]["guardian_relationship"];
          p_guardian_relationship_detail?: string;
          p_last_name: string;
          p_notice_delivered_on?: string;
          p_notice_document_id?: string;
          p_sex: Database["public"]["Enums"]["patient_sex"];
        };
        Returns: {
          patient_id: string;
          patient_number: string;
        }[];
      };
      find_possible_duplicates: {
        Args: {
          p_birth_date: string;
          p_facility_id: string;
          p_first_name: string;
          p_last_name: string;
        };
        Returns: {
          archived_at: string;
          birth_date: string;
          first_name: string;
          id: string;
          last_name: string;
          patient_number: string;
          sex: Database["public"]["Enums"]["patient_sex"];
        }[];
      };
      is_mfa_required: { Args: Record<PropertyKey, never>; Returns: boolean };
      list_appointment_professionals: {
        Args: { p_facility_id: string };
        Returns: {
          display_name: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
        }[];
      };
      list_facility_clinicians: {
        Args: { p_facility_id: string };
        Returns: {
          display_name: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
        }[];
      };
      log_access: {
        Args: {
          p_action: Database["public"]["Enums"]["audit_action"];
          p_context?: Json;
          p_patient_id: string;
          p_reason?: string;
        };
        Returns: undefined;
      };
      record_clinical_validation: {
        Args: {
          p_decided_on: string;
          p_evidence: string;
          p_evidence_sha256: string;
          p_outcome: string;
          p_set: string;
        };
        Returns: string;
      };
      record_danger_signs: {
        Args: { p_items: Json; p_observed_at: string; p_patient_id: string };
        Returns: number;
      };
      record_growth_result: {
        Args: {
          p_age_type: string;
          p_engine_version: string;
          p_indicator: string;
          p_measurement_id: string;
          p_method?: string;
          p_percentile?: number;
          p_reference_set_id?: string;
          p_rule_id?: string;
          p_series_id?: string;
          p_status: string;
          p_x_unit?: string;
          p_x_value?: number;
          p_z_score?: number;
        };
        Returns: string;
      };
      reschedule_appointment: {
        Args: {
          p_appointment_id: string;
          p_confirm_patient_overlap?: boolean;
          p_end_at: string;
          p_keep_professional?: boolean;
          p_professional_id?: string;
          p_start_at: string;
        };
        Returns: string;
      };
      save_appointment: {
        Args: {
          p_appointment_id?: string;
          p_backdated_reason?: string;
          p_category?: string;
          p_confirm_patient_overlap?: boolean;
          p_end_at: string;
          p_internal_notes?: string;
          p_patient_id: string;
          p_professional_id?: string;
          p_reason?: string;
          p_reminder_channel?: Database["public"]["Enums"]["reminder_channel"];
          p_reminder_guardian_id?: string;
          p_service_id?: string;
          p_start_at: string;
          p_status?: Database["public"]["Enums"]["appointment_status"];
        };
        Returns: string;
      };
      save_birth_measurements: {
        Args: {
          p_apgar_1?: number;
          p_apgar_10?: number;
          p_apgar_5?: number;
          p_chest_circumference_cm?: number;
          p_confirm_unusual?: boolean;
          p_head_circumference_cm?: number;
          p_length_cm?: number;
          p_muac_cm?: number;
          p_patient_id: string;
          p_temperature_celsius?: number;
          p_weight_g?: number;
        };
        Returns: {
          flagged: boolean;
          kind: Database["public"]["Enums"]["measurement_kind"];
        }[];
      };
      save_consultation: {
        Args: {
          p_clinical_notes?: string;
          p_confirm_unusual?: boolean;
          p_consultation_id?: string;
          p_consultation_type: string;
          p_consulted_at: string;
          p_diagnosis?: string;
          p_feeding_mode?: Database["public"]["Enums"]["feeding_mode"];
          p_feeding_notes?: string;
          p_head_circumference_cm?: number;
          p_heart_rate?: number;
          p_length_cm?: number;
          p_length_position?: Database["public"]["Enums"]["measurement_position"];
          p_management_plan?: string;
          p_muac_cm?: number;
          p_next_appointment_on?: string;
          p_oxygen_saturation?: number;
          p_patient_id: string;
          p_practitioner_id?: string;
          p_prescription?: string;
          p_problems_observed?: string;
          p_reason?: string;
          p_respiratory_rate?: number;
          p_set_physician_fields?: boolean;
          p_temperature_celsius?: number;
          p_weight_g?: number;
        };
        Returns: string;
      };
      search_patients: {
        Args: {
          p_include_archived?: boolean;
          p_limit?: number;
          p_query: string;
          p_status?: Database["public"]["Enums"]["patient_status"];
        };
        Returns: {
          archived_at: string;
          birth_date: string;
          facility_id: string;
          first_name: string;
          id: string;
          last_name: string;
          patient_number: string;
          sex: Database["public"]["Enums"]["patient_sex"];
          status: Database["public"]["Enums"]["patient_status"];
        }[];
      };
      start_lbw_followup: {
        Args: {
          p_confirm_unusual?: boolean;
          p_initial_weight_g?: number;
          p_kind: Database["public"]["Enums"]["lbw_followup_kind"];
          p_notes?: string;
          p_patient_id: string;
          p_started_on: string;
          p_weighed_at?: string;
        };
        Returns: string;
      };
    };
    Enums: {
      access_grant_kind: "transfert" | "avis" | "urgence";
      app_role: "admin" | "medecin" | "sage_femme_infirmier" | "agent_saisie" | "lecture_seule";
      appointment_status: "planifie" | "confirme" | "realise" | "annule" | "absent" | "reporte";
      approval_decision: "approuve" | "approuve_avec_reserves" | "refuse";
      audit_action:
        | "insert"
        | "update"
        | "archive"
        | "unarchive"
        | "role_change"
        | "read_record"
        | "export"
        | "print"
        | "document_download"
        | "login"
        | "login_failed"
        | "logout"
        | "admin_access"
        | "emergency_access"
        | "facility_status_change"
        | "purge";
      audit_outcome: "success" | "denied" | "error";
      danger_sign_severity: "legere" | "moderee" | "severe";
      data_subject_request_status: "recue" | "en_cours" | "repondue" | "refusee" | "cloturee";
      data_subject_request_type: "acces" | "rectification" | "opposition" | "effacement" | "limitation" | "autre";
      delivery_mode: "voie_basse" | "voie_basse_instrumentale" | "cesarienne" | "inconnu";
      delivery_onset: "spontane" | "provoque";
      discharge_mode: "domicile" | "transfert" | "sortie_contre_avis" | "deces" | "autre";
      facility_status: "configuration" | "pilote" | "production" | "suspendu";
      feeding_mode: "allaitement_exclusif" | "allaitement_mixte" | "lait_artificiel" | "diversification" | "autre";
      go_live_kind:
        | "clinique"
        | "fonctionnelle"
        | "securite"
        | "protection_donnees"
        | "juridique"
        | "etablissement"
        | "test_restauration"
        | "plan_incidents"
        | "formation";
      governance_doc_status: "projet" | "approuve" | "expire" | "remplace";
      governance_doc_type:
        | "notice_information"
        | "formulaire_consentement"
        | "charte_personnel"
        | "politique_confidentialite"
        | "politique_conservation"
        | "procedure_incident"
        | "procedure_violation"
        | "aipd"
        | "registre_traitements"
        | "contrat_sous_traitance"
        | "autre";
      growth_reference_gate:
        | "import_report"
        | "sha256_check"
        | "automated_tests"
        | "official_tool_comparison"
        | "clinical_validation"
        | "license_check";
      guardian_relationship: "mere" | "pere" | "tuteur_legal" | "autre";
      kmc_practitioner: "mere" | "pere" | "autre_membre_famille" | "autre";
      kmc_status: "non_commencee" | "intermittente" | "continue";
      lbw_event_category: "observation_kangourou" | "probleme" | "conseil" | "autre";
      lbw_followup_end_reason:
        "fin_decidee_par_equipe" | "transfert" | "perdu_de_vue" | "refus_ou_abandon" | "deces" | "autre";
      lbw_followup_kind: "methode_kangourou" | "suivi_nutritionnel" | "autre";
      measurement_context: "birth" | "consultation" | "hospitalization" | "followup";
      measurement_kind:
        "weight" | "length" | "height" | "head_circumference" | "mid_upper_arm_circumference" | "chest_circumference";
      measurement_position: "recumbent" | "standing";
      patient_outcome_kind: "suivi_en_cours" | "sortie_du_programme" | "transfere" | "perdu_de_vue" | "decede";
      patient_sex: "feminin" | "masculin" | "indetermine";
      patient_status: "actif" | "transfere" | "perdu_de_vue" | "sorti" | "decede";
      quality_flag_status: "ouvert" | "confirme" | "corrige";
      reminder_channel: "aucun" | "email" | "sms";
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
    keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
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
    Enums: {
      access_grant_kind: ["transfert", "avis", "urgence"],
      app_role: ["admin", "medecin", "sage_femme_infirmier", "agent_saisie", "lecture_seule"],
      appointment_status: ["planifie", "confirme", "realise", "annule", "absent", "reporte"],
      approval_decision: ["approuve", "approuve_avec_reserves", "refuse"],
      audit_action: [
        "insert",
        "update",
        "archive",
        "unarchive",
        "role_change",
        "read_record",
        "export",
        "print",
        "document_download",
        "login",
        "login_failed",
        "logout",
        "admin_access",
        "emergency_access",
        "facility_status_change",
        "purge",
      ],
      audit_outcome: ["success", "denied", "error"],
      danger_sign_severity: ["legere", "moderee", "severe"],
      data_subject_request_status: ["recue", "en_cours", "repondue", "refusee", "cloturee"],
      data_subject_request_type: ["acces", "rectification", "opposition", "effacement", "limitation", "autre"],
      delivery_mode: ["voie_basse", "voie_basse_instrumentale", "cesarienne", "inconnu"],
      delivery_onset: ["spontane", "provoque"],
      discharge_mode: ["domicile", "transfert", "sortie_contre_avis", "deces", "autre"],
      facility_status: ["configuration", "pilote", "production", "suspendu"],
      feeding_mode: ["allaitement_exclusif", "allaitement_mixte", "lait_artificiel", "diversification", "autre"],
      go_live_kind: [
        "clinique",
        "fonctionnelle",
        "securite",
        "protection_donnees",
        "juridique",
        "etablissement",
        "test_restauration",
        "plan_incidents",
        "formation",
      ],
      governance_doc_status: ["projet", "approuve", "expire", "remplace"],
      governance_doc_type: [
        "notice_information",
        "formulaire_consentement",
        "charte_personnel",
        "politique_confidentialite",
        "politique_conservation",
        "procedure_incident",
        "procedure_violation",
        "aipd",
        "registre_traitements",
        "contrat_sous_traitance",
        "autre",
      ],
      growth_reference_gate: [
        "import_report",
        "sha256_check",
        "automated_tests",
        "official_tool_comparison",
        "clinical_validation",
        "license_check",
      ],
      guardian_relationship: ["mere", "pere", "tuteur_legal", "autre"],
      kmc_practitioner: ["mere", "pere", "autre_membre_famille", "autre"],
      kmc_status: ["non_commencee", "intermittente", "continue"],
      lbw_event_category: ["observation_kangourou", "probleme", "conseil", "autre"],
      lbw_followup_end_reason: [
        "fin_decidee_par_equipe",
        "transfert",
        "perdu_de_vue",
        "refus_ou_abandon",
        "deces",
        "autre",
      ],
      lbw_followup_kind: ["methode_kangourou", "suivi_nutritionnel", "autre"],
      measurement_context: ["birth", "consultation", "hospitalization", "followup"],
      measurement_kind: [
        "weight",
        "length",
        "height",
        "head_circumference",
        "mid_upper_arm_circumference",
        "chest_circumference",
      ],
      measurement_position: ["recumbent", "standing"],
      patient_outcome_kind: ["suivi_en_cours", "sortie_du_programme", "transfere", "perdu_de_vue", "decede"],
      patient_sex: ["feminin", "masculin", "indetermine"],
      patient_status: ["actif", "transfere", "perdu_de_vue", "sorti", "decede"],
      quality_flag_status: ["ouvert", "confirme", "corrige"],
      reminder_channel: ["aucun", "email", "sms"],
    },
  },
} as const;
