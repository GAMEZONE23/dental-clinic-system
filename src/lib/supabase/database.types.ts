type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      clinic_profiles: Table<
        {
          id: string
          email: string
          name: string
          affiliation: string
          identifier: string
          phone: string
          consent: boolean
          role: 'patient' | 'staff' | 'admin'
          reminders: boolean
          created_at: string
          updated_at: string
        },
        {
          id: string
          email: string
          name: string
          affiliation: string
          identifier: string
          phone?: string
          consent: boolean
          role?: 'patient' | 'staff' | 'admin'
          reminders?: boolean
        },
        { name?: string; phone?: string; reminders?: boolean }
      >
      clinic_services: Table<
        { id: string; name: string; duration: number; active: boolean; created_at: string },
        { id?: string; name: string; duration?: number; active?: boolean }
      >
      clinic_providers: Table<
        { id: string; name: string; active: boolean; created_at: string },
        { id?: string; name: string; active?: boolean }
      >
      clinic_slots: Table<
        {
          id: string
          service_id: string
          provider_id: string
          starts_at: string
          booked: boolean
          active: boolean
          created_at: string
        },
        {
          id?: string
          service_id: string
          provider_id: string
          starts_at: string
          booked?: boolean
          active?: boolean
        }
      >
      clinic_intakes: Table<
        {
          id: string
          patient_id: string
          concern: string
          pain: number
          symptoms: string
          review_flag: boolean
          created_at: string
        },
        {
          id?: string
          patient_id: string
          concern: string
          pain: number
          symptoms?: string
          review_flag?: boolean
        }
      >
      clinic_appointments: Table<
        {
          id: string
          patient_id: string
          slot_id: string
          intake_id: string | null
          ticket: string
          status: string
          priority: string
          reason: string
          cancel_requested: boolean
          arrived_at: string | null
          created_at: string
          updated_at: string
        },
        {
          id?: string
          patient_id: string
          slot_id: string
          intake_id?: string | null
          ticket: string
          status?: string
          priority?: string
          reason?: string
          cancel_requested?: boolean
          arrived_at?: string | null
        }
      >
      clinic_queue_tickets: Table<
        {
          id: string
          appointment_id: string
          ticket: string
          status: string
          rank: number
          arrived_at: string
        },
        {
          id?: string
          appointment_id: string
          ticket: string
          status: string
          rank: number
          arrived_at: string
        }
      >
      clinic_audit_log: Table<
        {
          id: string
          event: string
          actor_id: string | null
          appointment_id: string | null
          reason: string
          created_at: string
        },
        {
          id?: string
          event: string
          actor_id?: string | null
          appointment_id?: string | null
          reason?: string
        }
      >
      clinic_visit_records: Table<
        {
          id: string
          patient_id: string
          appointment_id: string | null
          title: string
          summary: string
          instructions: string
          visited_at: string
          created_at: string
        },
        {
          id?: string
          patient_id: string
          appointment_id?: string | null
          title: string
          summary: string
          instructions?: string
          visited_at: string
        }
      >
      clinic_assistant_conversations: Table<
        {
          id: string
          patient_id: string
          consent_version: string
          consented_at: string
          created_at: string
          last_message_at: string
          expires_at: string
        },
        {
          id?: string
          patient_id: string
          consent_version: string
          consented_at?: string
          created_at?: string
          last_message_at?: string
          expires_at?: string
        }
      >
      clinic_assistant_messages: Table<
        {
          id: string
          conversation_id: string
          patient_id: string
          role: 'user' | 'assistant'
          content: string
          created_at: string
        },
        {
          id?: string
          conversation_id: string
          patient_id: string
          role: 'user' | 'assistant'
          content: string
          created_at?: string
        }
      >
    }
    Views: {
      clinic_public_queue: {
        Row: { id: string; ticket: string; status: string; arrived_at: string }
        Relationships: []
      }
    }
    Functions: {
      clinic_submit_intake: {
        Args: { p_concern: string; p_pain: number; p_symptoms: string }
        Returns: string
      }
      clinic_book_appointment: {
        Args: { p_slot_id: string; p_intake_id?: string | null }
        Returns: string
      }
      clinic_extraction_daily_booking_counts: {
        Args: { p_dates: string[] }
        Returns: { booking_date: string; booking_count: number }[]
      }
      clinic_cancel_appointment: { Args: { p_appointment_id: string }; Returns: undefined }
      clinic_review_appointment: {
        Args: { p_appointment_id: string; p_status: string; p_priority: string; p_reason: string }
        Returns: undefined
      }
      clinic_advance_queue: {
        Args: { p_completed_appointment_id?: string | null }
        Returns: { completed_ticket: string | null; called_ticket: string | null }[]
      }
      clinic_slot_is_allowed: {
        Args: { p_service_id: string; p_starts_at: string }
        Returns: boolean
      }
      clinic_create_slot: {
        Args: { p_service_id: string; p_starts_at: string; p_provider_id: string }
        Returns: string
      }
      clinic_staff_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          ticket: string
          appointment_id: string
          status: string
          rank: number
          arrived_at: string
        }[]
      }
      clinic_is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      clinic_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      clinic_is_patient: { Args: Record<PropertyKey, never>; Returns: boolean }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
