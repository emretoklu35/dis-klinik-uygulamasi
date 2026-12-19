
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "appointment_clinical": {
                  Row: {
                    "appointment_id": string,"clinic_id": string,"clinical_note": string | null,"procedure": string | null,"tooth": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id": string,"clinic_id": string,"clinical_note"?: string | null,"procedure"?: string | null,"tooth"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string,"clinic_id"?: string,"clinical_note"?: string | null,"procedure"?: string | null,"tooth"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_clinical_clinic_id_appointment_id_fkey"
      columns: ["clinic_id","appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"appointment_requests": {
                  Row: {
                    "appointment_id": string | null,"clinic_id": string,"created_at": string,"full_name": string,"handled_at": string | null,"handled_by": string | null,"id": string,"phone": string,"preferred_start": string | null,"procedure": string | null,"source": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"clinic_id": string,"created_at"?: string,"full_name": string,"handled_at"?: string | null,"handled_by"?: string | null,"id"?: string,"phone": string,"preferred_start"?: string | null,"procedure"?: string | null,"source"?: string,"status"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"clinic_id"?: string,"created_at"?: string,"full_name"?: string,"handled_at"?: string | null,"handled_by"?: string | null,"id"?: string,"phone"?: string,"preferred_start"?: string | null,"procedure"?: string | null,"source"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_requests_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "arrived_at": string | null,"called_at": string | null,"chair_id": string,"checked_out_at": string | null,"clinic_id": string,"created_at": string,"created_by": string | null,"desk_note": string | null,"doctor_member_id": string,"ends_at": string,"finished_at": string | null,"id": string,"patient_id": string | null,"seated_at": string | null,"starts_at": string,"status": Database["public"]['Enums']["appointment_status"],"status_changed_at": string | null,"status_changed_by": string | null,"visit_type": Database["public"]['Enums']["visit_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "arrived_at"?: string | null,"called_at"?: string | null,"chair_id": string,"checked_out_at"?: string | null,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"desk_note"?: string | null,"doctor_member_id": string,"ends_at": string,"finished_at"?: string | null,"id"?: string,"patient_id"?: string | null,"seated_at"?: string | null,"starts_at": string,"status"?: Database["public"]['Enums']["appointment_status"],"status_changed_at"?: string | null,"status_changed_by"?: string | null,"visit_type": Database["public"]['Enums']["visit_type"]
                  }
                  Update: {
                    "arrived_at"?: string | null,"called_at"?: string | null,"chair_id"?: string,"checked_out_at"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"desk_note"?: string | null,"doctor_member_id"?: string,"ends_at"?: string,"finished_at"?: string | null,"id"?: string,"patient_id"?: string | null,"seated_at"?: string | null,"starts_at"?: string,"status"?: Database["public"]['Enums']["appointment_status"],"status_changed_at"?: string | null,"status_changed_by"?: string | null,"visit_type"?: Database["public"]['Enums']["visit_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_clinic_id_chair_id_fkey"
      columns: ["clinic_id","chair_id"]
isOneToOne: false
      referencedRelation: "chairs"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "appointments_clinic_id_doctor_member_id_fkey"
      columns: ["clinic_id","doctor_member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "appointments_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "appointments_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"attendance": {
                  Row: {
                    "check_in": string,"check_out": string | null,"clinic_id": string,"created_at": string,"id": string,"in_source": string,"member_id": string,"out_source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "check_in": string,"check_out"?: string | null,"clinic_id": string,"created_at"?: string,"id"?: string,"in_source": string,"member_id": string,"out_source"?: string | null
                  }
                  Update: {
                    "check_in"?: string,"check_out"?: string | null,"clinic_id"?: string,"created_at"?: string,"id"?: string,"in_source"?: string,"member_id"?: string,"out_source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"attendance_changes": {
                  Row: {
                    "attendance_id": string,"changed_at": string,"changed_by": string | null,"clinic_id": string,"id": number,"new_in": string,"new_out": string | null,"old_in": string | null,"old_out": string | null,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attendance_id": string,"changed_at"?: string,"changed_by"?: string | null,"clinic_id": string,"id"?: never,"new_in": string,"new_out"?: string | null,"old_in"?: string | null,"old_out"?: string | null,"reason": string
                  }
                  Update: {
                    "attendance_id"?: string,"changed_at"?: string,"changed_by"?: string | null,"clinic_id"?: string,"id"?: never,"new_in"?: string,"new_out"?: string | null,"old_in"?: string | null,"old_out"?: string | null,"reason"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_changes_clinic_id_attendance_id_fkey"
      columns: ["clinic_id","attendance_id"]
isOneToOne: false
      referencedRelation: "attendance"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_user_id": string | null,"at": string,"changed_fields": (string)[],"clinic_id": string | null,"id": number,"record_id": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_user_id"?: string | null,"at"?: string,"changed_fields"?: (string)[],"clinic_id"?: string | null,"id"?: never,"record_id"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_user_id"?: string | null,"at"?: string,"changed_fields"?: (string)[],"clinic_id"?: string | null,"id"?: never,"record_id"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"birthday_wishes": {
                  Row: {
                    "clinic_id": string,"created_at": string,"from_member": string,"member_id": string,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"from_member": string,"member_id": string,"year": number
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"from_member"?: string,"member_id"?: string,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "birthday_wishes_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "birthday_wishes_clinic_id_from_member_fkey"
      columns: ["clinic_id","from_member"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "birthday_wishes_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"call_logs": {
                  Row: {
                    "callback_on": string | null,"clinic_id": string,"created_at": string,"created_by": string,"id": string,"note": string | null,"outcome": string,"patient_id": string,"reason": string,"ref_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "callback_on"?: string | null,"clinic_id": string,"created_at"?: string,"created_by": string,"id"?: string,"note"?: string | null,"outcome": string,"patient_id": string,"reason": string,"ref_id"?: string | null
                  }
                  Update: {
                    "callback_on"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"note"?: string | null,"outcome"?: string,"patient_id"?: string,"reason"?: string,"ref_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "call_logs_clinic_id_created_by_fkey"
      columns: ["clinic_id","created_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "call_logs_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "call_logs_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "call_logs_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"cash_closings": {
                  Row: {
                    "clinic_id": string,"closed_by": string | null,"closed_by_name": string | null,"counted_cash": number,"created_at": string,"day": string,"expected_cash": number,"id": string,"note": string | null,"reopen_reason": string | null,"reopened_at": string | null,"reopened_by": string | null,"reopened_by_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"closed_by"?: string | null,"closed_by_name"?: string | null,"counted_cash": number,"created_at"?: string,"day": string,"expected_cash": number,"id"?: string,"note"?: string | null,"reopen_reason"?: string | null,"reopened_at"?: string | null,"reopened_by"?: string | null,"reopened_by_name"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"closed_by"?: string | null,"closed_by_name"?: string | null,"counted_cash"?: number,"created_at"?: string,"day"?: string,"expected_cash"?: number,"id"?: string,"note"?: string | null,"reopen_reason"?: string | null,"reopened_at"?: string | null,"reopened_by"?: string | null,"reopened_by_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_closings_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"chairs": {
                  Row: {
                    "active": boolean,"clinic_id": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"clinic_id": string,"id"?: string,"name": string
                  }
                  Update: {
                    "active"?: boolean,"clinic_id"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chairs_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"charge_changes": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"charge_id": string,"clinic_id": string,"id": number,"new_amount": number,"note": string,"old_amount": number
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"charge_id": string,"clinic_id": string,"id"?: never,"new_amount": number,"note": string,"old_amount": number
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"charge_id"?: string,"clinic_id"?: string,"id"?: never,"new_amount"?: number,"note"?: string,"old_amount"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "charge_changes_clinic_id_charge_id_fkey"
      columns: ["clinic_id","charge_id"]
isOneToOne: false
      referencedRelation: "patient_charges"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"check_logs": {
                  Row: {
                    "clinic_id": string,"day": string,"done_at": string,"done_by": string,"id": string,"lot": string | null,"note": string | null,"result": string,"routine_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"day": string,"done_at"?: string,"done_by": string,"id"?: string,"lot"?: string | null,"note"?: string | null,"result": string,"routine_id": string
                  }
                  Update: {
                    "clinic_id"?: string,"day"?: string,"done_at"?: string,"done_by"?: string,"id"?: string,"lot"?: string | null,"note"?: string | null,"result"?: string,"routine_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "check_logs_clinic_id_done_by_fkey"
      columns: ["clinic_id","done_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "check_logs_clinic_id_routine_id_fkey"
      columns: ["clinic_id","routine_id"]
isOneToOne: false
      referencedRelation: "check_routines"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"check_routines": {
                  Row: {
                    "active": boolean,"clinic_id": string,"created_at": string,"freq": string,"grp": string,"id": string,"monthday": number | null,"needs_result": boolean,"role": Database["public"]['Enums']["clinic_role"],"sort": number,"title": string,"weekday": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"clinic_id": string,"created_at"?: string,"freq": string,"grp": string,"id"?: string,"monthday"?: number | null,"needs_result"?: boolean,"role"?: Database["public"]['Enums']["clinic_role"],"sort"?: number,"title": string,"weekday"?: number | null
                  }
                  Update: {
                    "active"?: boolean,"clinic_id"?: string,"created_at"?: string,"freq"?: string,"grp"?: string,"id"?: string,"monthday"?: number | null,"needs_result"?: boolean,"role"?: Database["public"]['Enums']["clinic_role"],"sort"?: number,"title"?: string,"weekday"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "check_routines_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"clinic_members": {
                  Row: {
                    "calendar_color": number | null,"clinic_id": string,"created_at": string,"display_name": string,"id": string,"photo_path": string | null,"status": Database["public"]['Enums']["member_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_color"?: number | null,"clinic_id": string,"created_at"?: string,"display_name": string,"id"?: string,"photo_path"?: string | null,"status"?: Database["public"]['Enums']["member_status"],"user_id": string
                  }
                  Update: {
                    "calendar_color"?: number | null,"clinic_id"?: string,"created_at"?: string,"display_name"?: string,"id"?: string,"photo_path"?: string | null,"status"?: Database["public"]['Enums']["member_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinic_members_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"clinic_subscriptions": {
                  Row: {
                    "agreed_extra_doctor": number | null,"agreed_price": number | null,"cancelled_at": string | null,"clinic_id": string,"discount_note": string | null,"discount_pct": number | null,"discount_until": string | null,"doctor_limit_override": number | null,"doctor_seats": number,"note": string | null,"override_until": string | null,"paid_until": string | null,"period": Database["public"]['Enums']["billing_period"],"plan_code": string,"reprice_on": string | null,"staff_limit_override": number | null,"status": Database["public"]['Enums']["subscription_status"],"trial_ends_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreed_extra_doctor"?: number | null,"agreed_price"?: number | null,"cancelled_at"?: string | null,"clinic_id": string,"discount_note"?: string | null,"discount_pct"?: number | null,"discount_until"?: string | null,"doctor_limit_override"?: number | null,"doctor_seats"?: number,"note"?: string | null,"override_until"?: string | null,"paid_until"?: string | null,"period"?: Database["public"]['Enums']["billing_period"],"plan_code": string,"reprice_on"?: string | null,"staff_limit_override"?: number | null,"status"?: Database["public"]['Enums']["subscription_status"],"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "agreed_extra_doctor"?: number | null,"agreed_price"?: number | null,"cancelled_at"?: string | null,"clinic_id"?: string,"discount_note"?: string | null,"discount_pct"?: number | null,"discount_until"?: string | null,"doctor_limit_override"?: number | null,"doctor_seats"?: number,"note"?: string | null,"override_until"?: string | null,"paid_until"?: string | null,"period"?: Database["public"]['Enums']["billing_period"],"plan_code"?: string,"reprice_on"?: string | null,"staff_limit_override"?: number | null,"status"?: Database["public"]['Enums']["subscription_status"],"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinic_subscriptions_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: true
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinic_subscriptions_plan_code_fkey"
      columns: ["plan_code"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["code"]
    }
                  ]
                },"clinics": {
                  Row: {
                    "address": string | null,"anamnez_ask_each": boolean,"anamnez_block": boolean,"anamnez_major_check": boolean,"anamnez_major_kinds": (Database["public"]['Enums']["treatment_kind"])[],"anamnez_valid_months": number,"close_time": string,"consent_check": boolean,"consent_kinds": (Database["public"]['Enums']["treatment_kind"])[],"created_at": string,"discount_limit_pct": number,"email": string | null,"id": string,"name": string,"open_time": string,"phone": string | null,"procedure_durations": NonNullable<Json>,"proforma_options": NonNullable<Json>,"slot_minutes": number,"suspended_at": string | null,"suspended_note": string | null,"timezone": string,"visit_durations": NonNullable<Json>,"working_days": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"anamnez_ask_each"?: boolean,"anamnez_block"?: boolean,"anamnez_major_check"?: boolean,"anamnez_major_kinds"?: (Database["public"]['Enums']["treatment_kind"])[],"anamnez_valid_months"?: number,"close_time"?: string,"consent_check"?: boolean,"consent_kinds"?: (Database["public"]['Enums']["treatment_kind"])[],"created_at"?: string,"discount_limit_pct"?: number,"email"?: string | null,"id"?: string,"name": string,"open_time"?: string,"phone"?: string | null,"procedure_durations"?: NonNullable<Json>,"proforma_options"?: NonNullable<Json>,"slot_minutes"?: number,"suspended_at"?: string | null,"suspended_note"?: string | null,"timezone"?: string,"visit_durations"?: NonNullable<Json>,"working_days"?: (number)[]
                  }
                  Update: {
                    "address"?: string | null,"anamnez_ask_each"?: boolean,"anamnez_block"?: boolean,"anamnez_major_check"?: boolean,"anamnez_major_kinds"?: (Database["public"]['Enums']["treatment_kind"])[],"anamnez_valid_months"?: number,"close_time"?: string,"consent_check"?: boolean,"consent_kinds"?: (Database["public"]['Enums']["treatment_kind"])[],"created_at"?: string,"discount_limit_pct"?: number,"email"?: string | null,"id"?: string,"name"?: string,"open_time"?: string,"phone"?: string | null,"procedure_durations"?: NonNullable<Json>,"proforma_options"?: NonNullable<Json>,"slot_minutes"?: number,"suspended_at"?: string | null,"suspended_note"?: string | null,"timezone"?: string,"visit_durations"?: NonNullable<Json>,"working_days"?: (number)[]
                  }
                  Relationships: [
                    
                  ]
                },"consent_links": {
                  Row: {
                    "clinic_id": string,"created_at": string,"document_id": string,"treatment_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"document_id": string,"treatment_id": string
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"document_id"?: string,"treatment_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_links_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consent_links_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "patient_documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consent_links_treatment_id_fkey"
      columns: ["treatment_id"]
isOneToOne: false
      referencedRelation: "treatments"
      referencedColumns: ["id"]
    }
                  ]
                },"consent_overrides": {
                  Row: {
                    "appointment_id": string,"clinic_id": string,"created_at": string,"created_by": string,"id": string,"patient_id": string,"reason": string,"treatment_ids": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id": string,"clinic_id": string,"created_at"?: string,"created_by": string,"id"?: string,"patient_id": string,"reason": string,"treatment_ids": (string)[]
                  }
                  Update: {
                    "appointment_id"?: string,"clinic_id"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"patient_id"?: string,"reason"?: string,"treatment_ids"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_overrides_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consent_overrides_clinic_id_created_by_fkey"
      columns: ["clinic_id","created_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "consent_overrides_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "consent_overrides_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"doctor_commissions": {
                  Row: {
                    "clinic_id": string,"member_id": string,"rate": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"member_id": string,"rate"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"member_id"?: string,"rate"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "doctor_commissions_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"doctor_hours": {
                  Row: {
                    "clinic_id": string,"ends": string,"member_id": string,"starts": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"ends": string,"member_id": string,"starts": string,"weekday": number
                  }
                  Update: {
                    "clinic_id"?: string,"ends"?: string,"member_id"?: string,"starts"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "doctor_hours_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doctor_hours_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "doctor_plans"
      referencedColumns: ["member_id"]
    }
                  ]
                },"doctor_plans": {
                  Row: {
                    "break_end": string | null,"break_start": string | null,"clinic_id": string,"default_chair_id": string | null,"member_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "break_end"?: string | null,"break_start"?: string | null,"clinic_id": string,"default_chair_id"?: string | null,"member_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "break_end"?: string | null,"break_start"?: string | null,"clinic_id"?: string,"default_chair_id"?: string | null,"member_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "doctor_plans_clinic_id_default_chair_id_fkey"
      columns: ["clinic_id","default_chair_id"]
isOneToOne: false
      referencedRelation: "chairs"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "doctor_plans_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doctor_plans_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "doctor_plans_clinic_id_updated_by_fkey"
      columns: ["clinic_id","updated_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"health_checks": {
                  Row: {
                    "appointment_id": string | null,"changed": boolean,"clinic_id": string,"created_at": string,"created_by": string,"id": string,"note": string | null,"patient_id": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"changed": boolean,"clinic_id": string,"created_at"?: string,"created_by": string,"id"?: string,"note"?: string | null,"patient_id": string,"source": string
                  }
                  Update: {
                    "appointment_id"?: string | null,"changed"?: boolean,"clinic_id"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"note"?: string | null,"patient_id"?: string,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "health_checks_clinic_id_created_by_fkey"
      columns: ["clinic_id","created_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "health_checks_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "health_checks_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"institutions": {
                  Row: {
                    "active": boolean,"base": string,"clinic_id": string,"created_at": string,"created_by": string | null,"discount_pct": number,"ends_on": string | null,"id": string,"name": string,"note": string | null,"round_to": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"base": string,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"discount_pct"?: number,"ends_on"?: string | null,"id"?: string,"name": string,"note"?: string | null,"round_to"?: number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"base"?: string,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"discount_pct"?: number,"ends_on"?: string | null,"id"?: string,"name"?: string,"note"?: string | null,"round_to"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "institutions_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"kiosk_devices": {
                  Row: {
                    "clinic_id": string,"created_at": string,"last_seen_at": string | null,"member_id": string,"name": string,"paired_by": string | null,"revoked_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"last_seen_at"?: string | null,"member_id": string,"name": string,"paired_by"?: string | null,"revoked_at"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"last_seen_at"?: string | null,"member_id"?: string,"name"?: string,"paired_by"?: string | null,"revoked_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "kiosk_devices_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"lab_job_events": {
                  Row: {
                    "at": string,"by_member": string,"clinic_id": string,"due_on": string | null,"id": string,"job_id": string,"note": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"by_member": string,"clinic_id": string,"due_on"?: string | null,"id"?: string,"job_id": string,"note"?: string | null,"status": string
                  }
                  Update: {
                    "at"?: string,"by_member"?: string,"clinic_id"?: string,"due_on"?: string | null,"id"?: string,"job_id"?: string,"note"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lab_job_events_clinic_id_by_member_fkey"
      columns: ["clinic_id","by_member"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "lab_job_events_clinic_id_job_id_fkey"
      columns: ["clinic_id","job_id"]
isOneToOne: false
      referencedRelation: "lab_jobs"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"lab_jobs": {
                  Row: {
                    "clinic_id": string,"created_at": string,"created_by": string,"doctor_member_id": string | null,"due_on": string | null,"id": string,"lab_id": string,"note": string | null,"patient_id": string,"sent_on": string,"shade": string | null,"status": string,"tooth": string | null,"treatment_id": string | null,"updated_at": string,"work": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"created_by": string,"doctor_member_id"?: string | null,"due_on"?: string | null,"id"?: string,"lab_id": string,"note"?: string | null,"patient_id": string,"sent_on": string,"shade"?: string | null,"status"?: string,"tooth"?: string | null,"treatment_id"?: string | null,"updated_at"?: string,"work": string
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"created_by"?: string,"doctor_member_id"?: string | null,"due_on"?: string | null,"id"?: string,"lab_id"?: string,"note"?: string | null,"patient_id"?: string,"sent_on"?: string,"shade"?: string | null,"status"?: string,"tooth"?: string | null,"treatment_id"?: string | null,"updated_at"?: string,"work"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lab_jobs_clinic_id_created_by_fkey"
      columns: ["clinic_id","created_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "lab_jobs_clinic_id_doctor_member_id_fkey"
      columns: ["clinic_id","doctor_member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "lab_jobs_clinic_id_lab_id_fkey"
      columns: ["clinic_id","lab_id"]
isOneToOne: false
      referencedRelation: "labs"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "lab_jobs_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "lab_jobs_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "lab_jobs_clinic_id_treatment_id_fkey"
      columns: ["clinic_id","treatment_id"]
isOneToOne: false
      referencedRelation: "treatments"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"lab_statements": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"clinic_id": string,"created_at": string,"created_by": string | null,"created_by_name": string | null,"currency": string,"id": string,"invoice_date": string,"invoice_no": string | null,"lab_id": string,"note": string | null,"period_end": string,"period_start": string,"rate": number,"total_original": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string | null,"currency"?: string,"id"?: string,"invoice_date"?: string,"invoice_no"?: string | null,"lab_id": string,"note"?: string | null,"period_end": string,"period_start": string,"rate"?: number,"total_original": number
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string | null,"currency"?: string,"id"?: string,"invoice_date"?: string,"invoice_no"?: string | null,"lab_id"?: string,"note"?: string | null,"period_end"?: string,"period_start"?: string,"rate"?: number,"total_original"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "lab_statements_clinic_id_lab_id_fkey"
      columns: ["clinic_id","lab_id"]
isOneToOne: false
      referencedRelation: "labs"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"labs": {
                  Row: {
                    "active": boolean,"clinic_id": string,"created_at": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"clinic_id": string,"created_at"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "active"?: boolean,"clinic_id"?: string,"created_at"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "labs_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"media_requests": {
                  Row: {
                    "clinic_id": string,"fulfilled_at": string | null,"fulfilled_radiograph_id": string | null,"id": string,"kind": Database["public"]['Enums']["radiograph_kind"],"patient_id": string,"purpose": Database["public"]['Enums']["radiograph_purpose"],"reason": string,"requested_at": string,"requested_by": string | null,"source_radiograph_id": string | null,"tooth": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"fulfilled_at"?: string | null,"fulfilled_radiograph_id"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["radiograph_kind"],"patient_id": string,"purpose": Database["public"]['Enums']["radiograph_purpose"],"reason": string,"requested_at"?: string,"requested_by"?: string | null,"source_radiograph_id"?: string | null,"tooth"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"fulfilled_at"?: string | null,"fulfilled_radiograph_id"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["radiograph_kind"],"patient_id"?: string,"purpose"?: Database["public"]['Enums']["radiograph_purpose"],"reason"?: string,"requested_at"?: string,"requested_by"?: string | null,"source_radiograph_id"?: string | null,"tooth"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "media_requests_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "media_requests_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "media_requests_fulfilled_radiograph_id_fkey"
      columns: ["fulfilled_radiograph_id"]
isOneToOne: false
      referencedRelation: "radiographs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "media_requests_source_radiograph_id_fkey"
      columns: ["source_radiograph_id"]
isOneToOne: false
      referencedRelation: "radiographs"
      referencedColumns: ["id"]
    }
                  ]
                },"member_profiles": {
                  Row: {
                    "birth_date": string | null,"birthday_day": number | null,"birthday_month": number | null,"birthday_shared": boolean,"clinic_id": string,"emergency_contact": string | null,"leave_annual_override": number | null,"leave_opening_used": number,"leave_tracked": boolean,"member_id": string,"mobile_phone": string | null,"mobile_shared": boolean,"started_on": string | null,"title": string | null,"updated_at": string,"work_phone": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_date"?: string | null,"birthday_day"?: number | null,"birthday_month"?: number | null,"birthday_shared"?: boolean,"clinic_id": string,"emergency_contact"?: string | null,"leave_annual_override"?: number | null,"leave_opening_used"?: number,"leave_tracked"?: boolean,"member_id": string,"mobile_phone"?: string | null,"mobile_shared"?: boolean,"started_on"?: string | null,"title"?: string | null,"updated_at"?: string,"work_phone"?: string | null
                  }
                  Update: {
                    "birth_date"?: string | null,"birthday_day"?: number | null,"birthday_month"?: number | null,"birthday_shared"?: boolean,"clinic_id"?: string,"emergency_contact"?: string | null,"leave_annual_override"?: number | null,"leave_opening_used"?: number,"leave_tracked"?: boolean,"member_id"?: string,"mobile_phone"?: string | null,"mobile_shared"?: boolean,"started_on"?: string | null,"title"?: string | null,"updated_at"?: string,"work_phone"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_profiles_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "member_profiles_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"member_roles": {
                  Row: {
                    "clinic_id": string,"granted_at": string,"granted_by": string | null,"member_id": string,"role": Database["public"]['Enums']["clinic_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"granted_at"?: string,"granted_by"?: string | null,"member_id": string,"role": Database["public"]['Enums']["clinic_role"]
                  }
                  Update: {
                    "clinic_id"?: string,"granted_at"?: string,"granted_by"?: string | null,"member_id"?: string,"role"?: Database["public"]['Enums']["clinic_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_roles_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"message_automations": {
                  Row: {
                    "clinic_id": string,"enabled": boolean,"kind": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"enabled"?: boolean,"kind": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"enabled"?: boolean,"kind"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_automations_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"message_outbox": {
                  Row: {
                    "body": string,"channel": string,"clinic_id": string,"created_at": string,"created_by": string | null,"id": string,"kind": string,"patient_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"channel": string,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": string,"patient_id": string,"status"?: string
                  }
                  Update: {
                    "body"?: string,"channel"?: string,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"patient_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_outbox_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "message_outbox_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"next_visits": {
                  Row: {
                    "after_days": number,"booked_appointment_id": string | null,"booked_at": string | null,"cancel_reason": string | null,"cancelled_at": string | null,"clinic_id": string,"created_at": string,"created_by": string | null,"doctor_member_id": string,"duration_min": number,"from_appointment": string | null,"id": string,"note": string | null,"patient_id": string,"procedure": string
                  }
                  ComputedFields: never
                  Insert: {
                    "after_days": number,"booked_appointment_id"?: string | null,"booked_at"?: string | null,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"doctor_member_id": string,"duration_min": number,"from_appointment"?: string | null,"id"?: string,"note"?: string | null,"patient_id": string,"procedure": string
                  }
                  Update: {
                    "after_days"?: number,"booked_appointment_id"?: string | null,"booked_at"?: string | null,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"doctor_member_id"?: string,"duration_min"?: number,"from_appointment"?: string | null,"id"?: string,"note"?: string | null,"patient_id"?: string,"procedure"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "next_visits_clinic_id_created_by_fkey"
      columns: ["clinic_id","created_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "next_visits_clinic_id_doctor_member_id_fkey"
      columns: ["clinic_id","doctor_member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "next_visits_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "next_visits_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"note_phrases": {
                  Row: {
                    "clinic_id": string,"created_at": string,"id": string,"member_id": string,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"id"?: string,"member_id": string,"text": string
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"id"?: string,"member_id"?: string,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_phrases_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"note_revisions": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"clinic_id": string,"id": number,"note_id": string,"old_body": string,"old_teeth": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"clinic_id": string,"id"?: never,"note_id": string,"old_body": string,"old_teeth": (number)[]
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"clinic_id"?: string,"id"?: never,"note_id"?: string,"old_body"?: string,"old_teeth"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_revisions_clinic_id_note_id_fkey"
      columns: ["clinic_id","note_id"]
isOneToOne: false
      referencedRelation: "patient_notes"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"notification_mutes": {
                  Row: {
                    "clinic_id": string,"kinds": (string)[],"member_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"kinds"?: (string)[],"member_id": string,"updated_at"?: string
                  }
                  Update: {
                    "clinic_id"?: string,"kinds"?: (string)[],"member_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_mutes_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "notification_mutes_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "clinic_members"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "appointment_id": string | null,"body": string,"clinic_id": string,"created_at": string,"id": string,"kind": string,"leave_id": string | null,"member_id": string,"patient_id": string | null,"read_at": string | null,"task_id": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"body": string,"clinic_id": string,"created_at"?: string,"id"?: string,"kind": string,"leave_id"?: string | null,"member_id": string,"patient_id"?: string | null,"read_at"?: string | null,"task_id"?: string | null,"title": string
                  }
                  Update: {
                    "appointment_id"?: string | null,"body"?: string,"clinic_id"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"leave_id"?: string | null,"member_id"?: string,"patient_id"?: string | null,"read_at"?: string | null,"task_id"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"patient_charges": {
                  Row: {
                    "adjust_note": string | null,"amount": number,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"change_note": string | null,"clinic_id": string,"created_at": string,"created_by": string | null,"description": string,"id": string,"list_amount": number | null,"patient_id": string,"price_item_id": string | null,"tooth": string | null,"treatment_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "adjust_note"?: string | null,"amount": number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"change_note"?: string | null,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"description": string,"id"?: string,"list_amount"?: number | null,"patient_id": string,"price_item_id"?: string | null,"tooth"?: string | null,"treatment_id"?: string | null
                  }
                  Update: {
                    "adjust_note"?: string | null,"amount"?: number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"change_note"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string,"id"?: string,"list_amount"?: number | null,"patient_id"?: string,"price_item_id"?: string | null,"tooth"?: string | null,"treatment_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_charges_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "patient_charges_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_charges_clinic_id_price_item_id_fkey"
      columns: ["clinic_id","price_item_id"]
isOneToOne: false
      referencedRelation: "price_list_items"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_charges_clinic_id_treatment_id_fkey"
      columns: ["clinic_id","treatment_id"]
isOneToOne: false
      referencedRelation: "treatments"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"patient_documents": {
                  Row: {
                    "clinic_id": string,"id": string,"kind": string,"note": string | null,"paths": (string)[],"patient_id": string,"signed_on": string,"title": string | null,"uploaded_at": string,"uploaded_by": string,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"id": string,"kind": string,"note"?: string | null,"paths": (string)[],"patient_id": string,"signed_on": string,"title"?: string | null,"uploaded_at"?: string,"uploaded_by": string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"id"?: string,"kind"?: string,"note"?: string | null,"paths"?: (string)[],"patient_id"?: string,"signed_on"?: string,"title"?: string | null,"uploaded_at"?: string,"uploaded_by"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_documents_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "patient_documents_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_documents_clinic_id_uploaded_by_fkey"
      columns: ["clinic_id","uploaded_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_documents_clinic_id_voided_by_fkey"
      columns: ["clinic_id","voided_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"patient_medical": {
                  Row: {
                    "allergies": (string)[],"anamnesis": NonNullable<Json>,"approved_at": string | null,"approved_by": string | null,"clinic_id": string,"conditions": (string)[],"entered_at": string | null,"entered_by": string | null,"last_form_at": string | null,"patient_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allergies"?: (string)[],"anamnesis"?: NonNullable<Json>,"approved_at"?: string | null,"approved_by"?: string | null,"clinic_id": string,"conditions"?: (string)[],"entered_at"?: string | null,"entered_by"?: string | null,"last_form_at"?: string | null,"patient_id": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "allergies"?: (string)[],"anamnesis"?: NonNullable<Json>,"approved_at"?: string | null,"approved_by"?: string | null,"clinic_id"?: string,"conditions"?: (string)[],"entered_at"?: string | null,"entered_by"?: string | null,"last_form_at"?: string | null,"patient_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_medical_clinic_id_approved_by_fkey"
      columns: ["clinic_id","approved_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_medical_clinic_id_entered_by_fkey"
      columns: ["clinic_id","entered_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_medical_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "patient_medical_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"patient_medical_notes": {
                  Row: {
                    "clinic_id": string,"note": string,"patient_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"note": string,"patient_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"note"?: string,"patient_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_medical_notes_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "patient_medical_notes_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"patient_notes": {
                  Row: {
                    "appointment_id": string | null,"author_member_id": string,"body": string,"clinic_id": string,"created_at": string,"data": Json | null,"edit_count": number,"edited_at": string | null,"hidden": boolean,"id": string,"important": boolean,"kind": Database["public"]['Enums']["note_kind"],"parent_id": string | null,"patient_id": string,"teeth": (number)[],"template": string | null,"treatment_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"author_member_id": string,"body": string,"clinic_id": string,"created_at"?: string,"data"?: Json | null,"edit_count"?: number,"edited_at"?: string | null,"hidden"?: boolean,"id"?: string,"important"?: boolean,"kind": Database["public"]['Enums']["note_kind"],"parent_id"?: string | null,"patient_id": string,"teeth"?: (number)[],"template"?: string | null,"treatment_id"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string | null,"author_member_id"?: string,"body"?: string,"clinic_id"?: string,"created_at"?: string,"data"?: Json | null,"edit_count"?: number,"edited_at"?: string | null,"hidden"?: boolean,"id"?: string,"important"?: boolean,"kind"?: Database["public"]['Enums']["note_kind"],"parent_id"?: string | null,"patient_id"?: string,"teeth"?: (number)[],"template"?: string | null,"treatment_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_notes_clinic_id_appointment_id_fkey"
      columns: ["clinic_id","appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_notes_clinic_id_author_member_id_fkey"
      columns: ["clinic_id","author_member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_notes_clinic_id_parent_id_fkey"
      columns: ["clinic_id","parent_id"]
isOneToOne: false
      referencedRelation: "patient_notes"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_notes_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "patient_notes_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "patient_notes_clinic_id_treatment_id_fkey"
      columns: ["clinic_id","treatment_id"]
isOneToOne: false
      referencedRelation: "treatments"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"patient_payments": {
                  Row: {
                    "amount": number,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"clinic_id": string,"created_at": string,"id": string,"invoice_no": string | null,"invoiced_at": string | null,"method": Database["public"]['Enums']["payment_method"],"note": string | null,"paid_on": string,"patient_id": string,"received_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"clinic_id": string,"created_at"?: string,"id"?: string,"invoice_no"?: string | null,"invoiced_at"?: string | null,"method": Database["public"]['Enums']["payment_method"],"note"?: string | null,"paid_on"?: string,"patient_id": string,"received_by"?: string | null
                  }
                  Update: {
                    "amount"?: number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"clinic_id"?: string,"created_at"?: string,"id"?: string,"invoice_no"?: string | null,"invoiced_at"?: string | null,"method"?: Database["public"]['Enums']["payment_method"],"note"?: string | null,"paid_on"?: string,"patient_id"?: string,"received_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_payments_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "patient_payments_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"patients": {
                  Row: {
                    "admin_note": string | null,"archived_at": string | null,"birth_date": string | null,"call_ok": boolean,"clinic_id": string,"created_at": string,"created_by": string | null,"email": string | null,"first_name": string,"gender": Database["public"]['Enums']["gender"],"has_allergy_alert": boolean,"id": string,"institution_id": string | null,"kvkk_signed_at": string | null,"last_name": string,"phone": string,"policy_ends_on": string | null,"policy_no": string | null,"recall_months": number,"referral_source": string | null,"sms_ok": boolean,"whatsapp_ok": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_note"?: string | null,"archived_at"?: string | null,"birth_date"?: string | null,"call_ok"?: boolean,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"first_name": string,"gender"?: Database["public"]['Enums']["gender"],"has_allergy_alert"?: boolean,"id"?: string,"institution_id"?: string | null,"kvkk_signed_at"?: string | null,"last_name": string,"phone": string,"policy_ends_on"?: string | null,"policy_no"?: string | null,"recall_months"?: number,"referral_source"?: string | null,"sms_ok"?: boolean,"whatsapp_ok"?: boolean
                  }
                  Update: {
                    "admin_note"?: string | null,"archived_at"?: string | null,"birth_date"?: string | null,"call_ok"?: boolean,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"first_name"?: string,"gender"?: Database["public"]['Enums']["gender"],"has_allergy_alert"?: boolean,"id"?: string,"institution_id"?: string | null,"kvkk_signed_at"?: string | null,"last_name"?: string,"phone"?: string,"policy_ends_on"?: string | null,"policy_no"?: string | null,"recall_months"?: number,"referral_source"?: string | null,"sms_ok"?: boolean,"whatsapp_ok"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "patients_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patients_clinic_id_institution_id_fkey"
      columns: ["clinic_id","institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"payment_installments": {
                  Row: {
                    "amount": number,"clinic_id": string,"due_date": string,"id": string,"plan_id": string,"seq": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"clinic_id": string,"due_date": string,"id"?: string,"plan_id": string,"seq": number
                  }
                  Update: {
                    "amount"?: number,"clinic_id"?: string,"due_date"?: string,"id"?: string,"plan_id"?: string,"seq"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_installments_clinic_id_plan_id_fkey"
      columns: ["clinic_id","plan_id"]
isOneToOne: false
      referencedRelation: "payment_plans"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"payment_plans": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"clinic_id": string,"created_at": string,"created_by": string | null,"created_by_name": string | null,"id": string,"note": string | null,"patient_id": string,"title": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string | null,"id"?: string,"note"?: string | null,"patient_id": string,"title"?: string,"total": number
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string | null,"id"?: string,"note"?: string | null,"patient_id"?: string,"title"?: string,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_plans_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "payment_plans_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "code": string,"extra_doctor_monthly": number | null,"extra_doctor_yearly": number | null,"included_doctors": number,"max_doctors": number | null,"monthly_price": number | null,"name": string,"on_sale": boolean,"sort": number,"staff_per_doctor": number,"storage_gb": number,"tagline": string | null,"updated_at": string,"updated_by": string | null,"yearly_price": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"extra_doctor_monthly"?: number | null,"extra_doctor_yearly"?: number | null,"included_doctors": number,"max_doctors"?: number | null,"monthly_price"?: number | null,"name": string,"on_sale"?: boolean,"sort"?: number,"staff_per_doctor": number,"storage_gb": number,"tagline"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"yearly_price"?: number | null
                  }
                  Update: {
                    "code"?: string,"extra_doctor_monthly"?: number | null,"extra_doctor_yearly"?: number | null,"included_doctors"?: number,"max_doctors"?: number | null,"monthly_price"?: number | null,"name"?: string,"on_sale"?: boolean,"sort"?: number,"staff_per_doctor"?: number,"storage_gb"?: number,"tagline"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"yearly_price"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"price_changes": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"clinic_id": string,"id": number,"item_id": string,"new_amount": number,"note": string | null,"old_amount": number
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"clinic_id": string,"id"?: never,"item_id": string,"new_amount": number,"note"?: string | null,"old_amount": number
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"clinic_id"?: string,"id"?: never,"item_id"?: string,"new_amount"?: number,"note"?: string | null,"old_amount"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "price_changes_clinic_id_item_id_fkey"
      columns: ["clinic_id","item_id"]
isOneToOne: false
      referencedRelation: "price_list_items"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"price_list_items": {
                  Row: {
                    "active": boolean,"amount": number,"change_note": string | null,"clinic_id": string,"created_at": string,"id": string,"name": string,"name_en": string | null,"tdb_code": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"amount": number,"change_note"?: string | null,"clinic_id": string,"created_at"?: string,"id"?: string,"name": string,"name_en"?: string | null,"tdb_code"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"amount"?: number,"change_note"?: string | null,"clinic_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"name_en"?: string | null,"tdb_code"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "price_list_items_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"public_holidays": {
                  Row: {
                    "day": string,"half": boolean,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"half"?: boolean,"name": string
                  }
                  Update: {
                    "day"?: string,"half"?: boolean,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"radiographs": {
                  Row: {
                    "clinic_id": string,"content_type": string,"created_at": string,"id": string,"invalidated_at": string | null,"kind": Database["public"]['Enums']["radiograph_kind"],"note": string | null,"patient_id": string,"purpose": Database["public"]['Enums']["radiograph_purpose"],"request_id": string | null,"review_note": string | null,"review_status": Database["public"]['Enums']["media_review_status"],"reviewed_at": string | null,"reviewed_by": string | null,"storage_path": string,"taken_on": string,"tooth": string | null,"treatment_id": string | null,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"content_type": string,"created_at"?: string,"id"?: string,"invalidated_at"?: string | null,"kind"?: Database["public"]['Enums']["radiograph_kind"],"note"?: string | null,"patient_id": string,"purpose": Database["public"]['Enums']["radiograph_purpose"],"request_id"?: string | null,"review_note"?: string | null,"review_status"?: Database["public"]['Enums']["media_review_status"],"reviewed_at"?: string | null,"reviewed_by"?: string | null,"storage_path": string,"taken_on"?: string,"tooth"?: string | null,"treatment_id"?: string | null,"uploaded_by"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"content_type"?: string,"created_at"?: string,"id"?: string,"invalidated_at"?: string | null,"kind"?: Database["public"]['Enums']["radiograph_kind"],"note"?: string | null,"patient_id"?: string,"purpose"?: Database["public"]['Enums']["radiograph_purpose"],"request_id"?: string | null,"review_note"?: string | null,"review_status"?: Database["public"]['Enums']["media_review_status"],"reviewed_at"?: string | null,"reviewed_by"?: string | null,"storage_path"?: string,"taken_on"?: string,"tooth"?: string | null,"treatment_id"?: string | null,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "radiographs_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "radiographs_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "radiographs_clinic_id_treatment_id_fkey"
      columns: ["clinic_id","treatment_id"]
isOneToOne: false
      referencedRelation: "treatments"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "radiographs_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "media_requests"
      referencedColumns: ["id"]
    }
                  ]
                },"role_permissions": {
                  Row: {
                    "permission": string,"role": Database["public"]['Enums']["clinic_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "permission": string,"role": Database["public"]['Enums']["clinic_role"]
                  }
                  Update: {
                    "permission"?: string,"role"?: Database["public"]['Enums']["clinic_role"]
                  }
                  Relationships: [
                    
                  ]
                },"staff_leaves": {
                  Row: {
                    "clinic_id": string,"created_at": string,"day_count": number,"decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"ends": string | null,"first_day": string,"half": string | null,"id": string,"last_day": string,"member_id": string,"note": string | null,"reason": string,"requested_by": string,"seen_at": string | null,"starts": string | null,"status": Database["public"]['Enums']["leave_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"day_count"?: number,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"ends"?: string | null,"first_day": string,"half"?: string | null,"id"?: string,"last_day": string,"member_id": string,"note"?: string | null,"reason": string,"requested_by": string,"seen_at"?: string | null,"starts"?: string | null,"status"?: Database["public"]['Enums']["leave_status"]
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"day_count"?: number,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"ends"?: string | null,"first_day"?: string,"half"?: string | null,"id"?: string,"last_day"?: string,"member_id"?: string,"note"?: string | null,"reason"?: string,"requested_by"?: string,"seen_at"?: string | null,"starts"?: string | null,"status"?: Database["public"]['Enums']["leave_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "doctor_leaves_clinic_id_decided_by_fkey"
      columns: ["clinic_id","decided_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "doctor_leaves_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doctor_leaves_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "doctor_leaves_clinic_id_requested_by_fkey"
      columns: ["clinic_id","requested_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"stock_costs": {
                  Row: {
                    "clinic_id": string,"movement_id": string,"unit_cost": number
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"movement_id": string,"unit_cost": number
                  }
                  Update: {
                    "clinic_id"?: string,"movement_id"?: string,"unit_cost"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_costs_clinic_id_movement_id_fkey"
      columns: ["clinic_id","movement_id"]
isOneToOne: false
      referencedRelation: "stock_movements"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"stock_items": {
                  Row: {
                    "active": boolean,"barcode": string | null,"category": Database["public"]['Enums']["stock_category"],"clinic_id": string,"created_at": string,"id": string,"min_level": number,"name": string,"pack_name": string | null,"pack_size": number,"supplier": string | null,"track_lots": boolean,"unit": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"barcode"?: string | null,"category"?: Database["public"]['Enums']["stock_category"],"clinic_id": string,"created_at"?: string,"id"?: string,"min_level"?: number,"name": string,"pack_name"?: string | null,"pack_size"?: number,"supplier"?: string | null,"track_lots"?: boolean,"unit"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"barcode"?: string | null,"category"?: Database["public"]['Enums']["stock_category"],"clinic_id"?: string,"created_at"?: string,"id"?: string,"min_level"?: number,"name"?: string,"pack_name"?: string | null,"pack_size"?: number,"supplier"?: string | null,"track_lots"?: boolean,"unit"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_items_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_movements": {
                  Row: {
                    "appointment_id": string | null,"clinic_id": string,"counted_quantity": number | null,"created_at": string,"created_by": string | null,"expiry_date": string | null,"id": string,"item_id": string,"kind": Database["public"]['Enums']["stock_movement_kind"],"lot_no": string | null,"note": string | null,"patient_id": string | null,"quantity": number,"treatment_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"clinic_id": string,"counted_quantity"?: number | null,"created_at"?: string,"created_by"?: string | null,"expiry_date"?: string | null,"id"?: string,"item_id": string,"kind": Database["public"]['Enums']["stock_movement_kind"],"lot_no"?: string | null,"note"?: string | null,"patient_id"?: string | null,"quantity": number,"treatment_id"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string | null,"clinic_id"?: string,"counted_quantity"?: number | null,"created_at"?: string,"created_by"?: string | null,"expiry_date"?: string | null,"id"?: string,"item_id"?: string,"kind"?: Database["public"]['Enums']["stock_movement_kind"],"lot_no"?: string | null,"note"?: string | null,"patient_id"?: string | null,"quantity"?: number,"treatment_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_clinic_id_appointment_id_fkey"
      columns: ["clinic_id","appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "stock_movements_clinic_id_item_id_fkey"
      columns: ["clinic_id","item_id"]
isOneToOne: false
      referencedRelation: "stock_items"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "stock_movements_clinic_id_item_id_fkey"
      columns: ["clinic_id","item_id"]
isOneToOne: false
      referencedRelation: "stock_levels"
      referencedColumns: ["clinic_id","item_id"]
    },{
      foreignKeyName: "stock_movements_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "stock_movements_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "stock_movements_clinic_id_treatment_id_fkey"
      columns: ["clinic_id","treatment_id"]
isOneToOne: false
      referencedRelation: "treatments"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"tariff_items": {
                  Row: {
                    "amount": number,"amount_ex": number,"code": string,"name": string,"note": string | null,"section": number,"sort": number,"tariff_id": string,"unit": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"amount_ex": number,"code": string,"name": string,"note"?: string | null,"section": number,"sort": number,"tariff_id": string,"unit": string
                  }
                  Update: {
                    "amount"?: number,"amount_ex"?: number,"code"?: string,"name"?: string,"note"?: string | null,"section"?: number,"sort"?: number,"tariff_id"?: string,"unit"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tariff_items_tariff_id_fkey"
      columns: ["tariff_id"]
isOneToOne: false
      referencedRelation: "tariffs"
      referencedColumns: ["id"]
    }
                  ]
                },"tariffs": {
                  Row: {
                    "code": string,"id": string,"title": string,"valid_from": string,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"id"?: string,"title": string,"valid_from": string,"year": number
                  }
                  Update: {
                    "code"?: string,"id"?: string,"title"?: string,"valid_from"?: string,"year"?: number
                  }
                  Relationships: [
                    
                  ]
                },"tasks": {
                  Row: {
                    "assigned_by": string | null,"assignee_member_id": string | null,"clinic_id": string,"created_at": string,"created_by": string | null,"done_at": string | null,"done_by": string | null,"done_by_member": string | null,"due_date": string | null,"id": string,"note": string | null,"patient_id": string | null,"priority": Database["public"]['Enums']["task_priority"],"source": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_by"?: string | null,"assignee_member_id"?: string | null,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"done_by_member"?: string | null,"due_date"?: string | null,"id"?: string,"note"?: string | null,"patient_id"?: string | null,"priority"?: Database["public"]['Enums']["task_priority"],"source"?: string,"title": string
                  }
                  Update: {
                    "assigned_by"?: string | null,"assignee_member_id"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"done_by_member"?: string | null,"due_date"?: string | null,"id"?: string,"note"?: string | null,"patient_id"?: string | null,"priority"?: Database["public"]['Enums']["task_priority"],"source"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_clinic_id_assigned_by_fkey"
      columns: ["clinic_id","assigned_by"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "tasks_clinic_id_assignee_member_id_fkey"
      columns: ["clinic_id","assignee_member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "tasks_clinic_id_done_by_member_fkey"
      columns: ["clinic_id","done_by_member"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "tasks_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "tasks_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"treatment_discounts": {
                  Row: {
                    "clinic_id": string,"created_at": string,"created_by": string | null,"created_by_name": string | null,"id": string,"mode": string,"patient_id": string,"plan_id": string,"total_after": number,"total_before": number,"treatment_ids": (string)[],"value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string | null,"id"?: string,"mode": string,"patient_id": string,"plan_id": string,"total_after": number,"total_before": number,"treatment_ids": (string)[],"value": number
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string | null,"id"?: string,"mode"?: string,"patient_id"?: string,"plan_id"?: string,"total_after"?: number,"total_before"?: number,"treatment_ids"?: (string)[],"value"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "treatment_discounts_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "treatment_discounts_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatment_discounts_clinic_id_plan_id_fkey"
      columns: ["clinic_id","plan_id"]
isOneToOne: false
      referencedRelation: "treatment_plans"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"treatment_expenses": {
                  Row: {
                    "amount": number,"amount_original": number,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"clinic_id": string,"created_at": string,"created_by": string | null,"created_by_name": string | null,"currency": string,"description": string | null,"id": string,"lab_id": string | null,"rate": number,"statement_id": string | null,"treatment_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"amount_original": number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string | null,"currency"?: string,"description"?: string | null,"id"?: string,"lab_id"?: string | null,"rate": number,"statement_id"?: string | null,"treatment_id": string
                  }
                  Update: {
                    "amount"?: number,"amount_original"?: number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string | null,"currency"?: string,"description"?: string | null,"id"?: string,"lab_id"?: string | null,"rate"?: number,"statement_id"?: string | null,"treatment_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "treatment_expenses_clinic_id_lab_id_fkey"
      columns: ["clinic_id","lab_id"]
isOneToOne: false
      referencedRelation: "labs"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatment_expenses_clinic_id_statement_id_fkey"
      columns: ["clinic_id","statement_id"]
isOneToOne: false
      referencedRelation: "lab_statements"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatment_expenses_clinic_id_treatment_id_fkey"
      columns: ["clinic_id","treatment_id"]
isOneToOne: false
      referencedRelation: "treatments"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"treatment_plan_approvals": {
                  Row: {
                    "clinic_id": string,"id": string,"items": NonNullable<Json>,"patient_id": string,"patient_name": string,"plan_id": string,"plan_title": string,"recorded_by": string | null,"recorded_by_name": string | null,"signature": NonNullable<Json>,"signed_at": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"id"?: string,"items": NonNullable<Json>,"patient_id": string,"patient_name": string,"plan_id": string,"plan_title": string,"recorded_by"?: string | null,"recorded_by_name"?: string | null,"signature": NonNullable<Json>,"signed_at"?: string,"total": number
                  }
                  Update: {
                    "clinic_id"?: string,"id"?: string,"items"?: NonNullable<Json>,"patient_id"?: string,"patient_name"?: string,"plan_id"?: string,"plan_title"?: string,"recorded_by"?: string | null,"recorded_by_name"?: string | null,"signature"?: NonNullable<Json>,"signed_at"?: string,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "treatment_plan_approvals_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "treatment_plan_approvals_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatment_plan_approvals_clinic_id_plan_id_fkey"
      columns: ["clinic_id","plan_id"]
isOneToOne: false
      referencedRelation: "treatment_plans"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"treatment_plans": {
                  Row: {
                    "clinic_id": string,"created_at": string,"created_by": string | null,"doctor_member_id": string,"id": string,"is_active": boolean,"locked_at": string | null,"locked_by": string | null,"locked_by_name": string | null,"patient_id": string,"title": string,"unlocked_at": string | null,"unlocked_by": string | null,"unlocked_by_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"created_by"?: string | null,"doctor_member_id": string,"id"?: string,"is_active"?: boolean,"locked_at"?: string | null,"locked_by"?: string | null,"locked_by_name"?: string | null,"patient_id": string,"title": string,"unlocked_at"?: string | null,"unlocked_by"?: string | null,"unlocked_by_name"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"doctor_member_id"?: string,"id"?: string,"is_active"?: boolean,"locked_at"?: string | null,"locked_by"?: string | null,"locked_by_name"?: string | null,"patient_id"?: string,"title"?: string,"unlocked_at"?: string | null,"unlocked_by"?: string | null,"unlocked_by_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "treatment_plans_clinic_id_doctor_member_id_fkey"
      columns: ["clinic_id","doctor_member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatment_plans_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "treatment_plans_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"treatments": {
                  Row: {
                    "amount": number | null,"clinic_id": string,"completed_at": string | null,"completed_by": string | null,"created_at": string,"created_by": string | null,"doctor_member_id": string,"id": string,"institution_id": string | null,"kind": Database["public"]['Enums']["treatment_kind"],"list_amount": number | null,"note": string | null,"patient_id": string,"performed_on": string,"plan_id": string,"price_item_id": string | null,"procedure": string,"status": Database["public"]['Enums']["treatment_status"],"tdb_code": string | null,"tooth": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"clinic_id": string,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"doctor_member_id": string,"id"?: string,"institution_id"?: string | null,"kind": Database["public"]['Enums']["treatment_kind"],"list_amount"?: number | null,"note"?: string | null,"patient_id": string,"performed_on": string,"plan_id": string,"price_item_id"?: string | null,"procedure": string,"status"?: Database["public"]['Enums']["treatment_status"],"tdb_code"?: string | null,"tooth"?: string | null
                  }
                  Update: {
                    "amount"?: number | null,"clinic_id"?: string,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"doctor_member_id"?: string,"id"?: string,"institution_id"?: string | null,"kind"?: Database["public"]['Enums']["treatment_kind"],"list_amount"?: number | null,"note"?: string | null,"patient_id"?: string,"performed_on"?: string,"plan_id"?: string,"price_item_id"?: string | null,"procedure"?: string,"status"?: Database["public"]['Enums']["treatment_status"],"tdb_code"?: string | null,"tooth"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "treatments_clinic_id_doctor_member_id_fkey"
      columns: ["clinic_id","doctor_member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatments_clinic_id_institution_id_fkey"
      columns: ["clinic_id","institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatments_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "treatments_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatments_clinic_id_plan_id_fkey"
      columns: ["clinic_id","plan_id"]
isOneToOne: false
      referencedRelation: "treatment_plans"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "treatments_clinic_id_price_item_id_fkey"
      columns: ["clinic_id","price_item_id"]
isOneToOne: false
      referencedRelation: "price_list_items"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"upgrade_requests": {
                  Row: {
                    "clinic_id": string,"created_at": string,"id": string,"kind": Database["public"]['Enums']["upgrade_kind"],"member_id": string | null,"message": string | null,"resolved_at": string | null,"resolved_note": string | null,"status": Database["public"]['Enums']["upgrade_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["upgrade_kind"],"member_id"?: string | null,"message"?: string | null,"resolved_at"?: string | null,"resolved_note"?: string | null,"status"?: Database["public"]['Enums']["upgrade_status"]
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["upgrade_kind"],"member_id"?: string | null,"message"?: string | null,"resolved_at"?: string | null,"resolved_note"?: string | null,"status"?: Database["public"]['Enums']["upgrade_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "upgrade_requests_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "upgrade_requests_clinic_id_member_id_fkey"
      columns: ["clinic_id","member_id"]
isOneToOne: false
      referencedRelation: "clinic_members"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"waitlist_entries": {
                  Row: {
                    "clinic_id": string,"created_at": string,"created_by": string | null,"doctor_member_id": string | null,"id": string,"patient_id": string,"preference": string | null,"procedure": string,"resolved_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"created_by"?: string | null,"doctor_member_id"?: string | null,"id"?: string,"patient_id": string,"preference"?: string | null,"procedure": string,"resolved_at"?: string | null
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"doctor_member_id"?: string | null,"id"?: string,"patient_id"?: string,"preference"?: string | null,"procedure"?: string,"resolved_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "waitlist_entries_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient_balances"
      referencedColumns: ["clinic_id","patient_id"]
    },{
      foreignKeyName: "waitlist_entries_clinic_id_patient_id_fkey"
      columns: ["clinic_id","patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                }
          }
          Views: {
            "activity_feed": {
                  Row: {
                    "actor_user_id": string | null,"amount": number | null,"category": string | null,"clinic_id": string | null,"detail": string | null,"event": string | null,"id": string | null,"occurred_at": string | null,"patient_id": string | null,"patient_name": string | null,"title": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"installment_status": {
                  Row: {
                    "amount": number,"clinic_id": string,"count": number | null,"due_date": string,"id": string,"paid": number | null,"patient_id": string,"plan_id": string,"plan_title": string,"seq": number,"status": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "payment_installments_clinic_id_plan_id_fkey"
      columns: ["clinic_id","plan_id"]
isOneToOne: false
      referencedRelation: "payment_plans"
      referencedColumns: ["clinic_id","id"]
    }
                  ]
                },"patient_balances": {
                  Row: {
                    "clinic_id": string,"patient_id": string,"total_charged": number | null,"total_paid": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "clinic_id"?: string | null,"patient_id"?: string | null,"total_charged"?: never,"total_paid"?: never
                         }
                        Update: {
                           "clinic_id"?: string | null,"patient_id"?: string | null,"total_charged"?: never,"total_paid"?: never
                         }
                        Relationships: [
                    {
      foreignKeyName: "patients_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_levels": {
                  Row: {
                    "clinic_id": string,"item_id": string,"quantity": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "clinic_id"?: string | null,"item_id"?: string | null,"quantity"?: never
                         }
                        Update: {
                           "clinic_id"?: string | null,"item_id"?: string | null,"quantity"?: never
                         }
                        Relationships: [
                    {
      foreignKeyName: "stock_items_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_lots": {
                  Row: {
                    "clinic_id": string,"expiry_date": string | null,"item_id": string,"lot_no": string | null,"quantity": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_clinic_id_item_id_fkey"
      columns: ["clinic_id","item_id"]
isOneToOne: false
      referencedRelation: "stock_items"
      referencedColumns: ["clinic_id","id"]
    },{
      foreignKeyName: "stock_movements_clinic_id_item_id_fkey"
      columns: ["clinic_id","item_id"]
isOneToOne: false
      referencedRelation: "stock_levels"
      referencedColumns: ["clinic_id","item_id"]
    }
                  ]
                }
          }
          Functions: {
            "account_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"add_attendance":
{ Args: { "p_in": string,"p_member": string,"p_out": string,"p_reason": string }; Returns: string
                           },
"add_member":
{ Args: { "p_clinic": string,"p_name": string,"p_roles": (Database["public"]['Enums']["clinic_role"])[],"p_user": string }; Returns: string
                           },
"add_patient_document":
{ Args: { "p_clinic": string,"p_document": string,"p_kind": string,"p_note": string,"p_paths": (string)[],"p_patient": string,"p_signed_on": string,"p_title": string,"p_treatments"?: (string)[] }; Returns: string
                           },
"add_treatment_expense":
{ Args: { "p_amount_original": number,"p_currency": string,"p_description": string,"p_lab": string,"p_lab_name": string,"p_rate": number,"p_treatment": string }; Returns: string
                           },
"apply_plan_discount":
{ Args: { "p_mode": string,"p_plan": string,"p_treatments": (string)[],"p_value": number }; Returns: undefined
                           },
"appointment_consent_missing":
{ Args: { "p_appointment": string }; Returns: {
              "procedure": string,"tooth": string,"treatment_id": string
            }[]
                           },
"approve_medical":
{ Args: { "p_patient": string }; Returns: undefined
                           },
"call_list":
{ Args: { "p_clinic": string }; Returns: {
              "amount": number,"attempts": number,"full_name": string,"label": string,"last_outcome": string,"n1": number,"n2": number,"patient_id": string,"phone": string,"reason": string,"ref_at": string,"ref_id": string
            }[]
                           },
"call_patient":
{ Args: { "p_appointment": string,"p_cancel"?: boolean }; Returns: undefined
                           },
"can_see_patient_finance":
{ Args: { "p_patient": string }; Returns: boolean
                           },
"cancel_lab_statement":
{ Args: { "p_reason": string,"p_statement": string }; Returns: undefined
                           },
"cancel_next_visit":
{ Args: { "p_next": string,"p_reason": string }; Returns: undefined
                           },
"cancel_payment_plan":
{ Args: { "p_plan": string,"p_reason": string }; Returns: undefined
                           },
"cancel_treatment_expense":
{ Args: { "p_expense": string,"p_reason": string }; Returns: undefined
                           },
"check_calendar":
{ Args: { "p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "day": string,"done_by_name": string,"due": boolean,"freq": string,"result": string,"routine_id": string,"title": string
            }[]
                           },
"check_in":
{ Args: { "p_code": string }; Returns: {
              "action": string,"at": string,"worked_minutes": number
            }[]
                           },
"claim_device_pairing":
{ Args: { "p_code": string,"p_user": string }; Returns: string
                           },
"clear_sample_data":
{ Args: { "p_clinic": string }; Returns: number
                           },
"clinic_activity":
{ Args: { "p_clinic": string,"p_since": string,"p_until": string }; Returns: {
              "actor_user_id": string | null,
"amount": number | null,
"category": string | null,
"clinic_id": string | null,
"detail": string | null,
"event": string | null,
"id": string | null,
"occurred_at": string | null,
"patient_id": string | null,
"patient_name": string | null,
"title": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "activity_feed"
        isOneToOne: false
        isSetofReturn: true
      } },
"clinic_plan":
{ Args: { "p_clinic": string }; Returns: Json
                           },
"close_cash_day":
{ Args: { "p_clinic": string,"p_counted": number,"p_day": string,"p_note": string }; Returns: string
                           },
"close_visit":
{ Args: { "p": Json,"p_appointment": string }; Returns: string
                           },
"consent_candidates":
{ Args: { "p_patient": string }; Returns: {
              "covered": boolean,"kind": Database["public"]['Enums']["treatment_kind"],"next_start": string,"procedure": string,"tooth": string,"treatment_id": string
            }[]
                           },
"consent_inbox":
{ Args: { "p_clinic": string }; Returns: {
              "items": string,"next_start": string,"patient_id": string,"patient_name": string,"proceeded": boolean,"waiting": boolean
            }[]
                           },
"copy_treatment_plan":
{ Args: { "p_plan": string,"p_title": string }; Returns: string
                           },
"correct_attendance":
{ Args: { "p_id": string,"p_in": string,"p_out": string,"p_reason": string }; Returns: undefined
                           },
"create_device_pairing":
{ Args: { "p_clinic": string,"p_name": string }; Returns: {
              "code": string,"expires_at": string
            }[]
                           },
"create_lab_job":
{ Args: { "p_clinic": string,"p_doctor": string,"p_due_on": string,"p_lab": string,"p_lab_name": string,"p_note": string,"p_patient": string,"p_sent_on": string,"p_shade": string,"p_tooth": string,"p_treatment": string,"p_work": string }; Returns: string
                           },
"create_lab_statement":
{ Args: { "p_clinic": string,"p_currency": string,"p_from": string,"p_invoice_date": string,"p_invoice_no": string,"p_items": Json,"p_lab": string,"p_lab_name": string,"p_note": string,"p_rate": number,"p_to": string,"p_total": number }; Returns: string
                           },
"create_payment_plan":
{ Args: { "p_installments": Json,"p_note": string,"p_patient": string,"p_title": string }; Returns: string
                           },
"current_tariff":
{ Args: { "p_code"?: string,"p_on"?: string }; Returns: string
                           },
"day_checks":
{ Args: { "p_clinic": string,"p_day": string }; Returns: {
              "done_at": string,"done_by_name": string,"freq": string,"grp": string,"is_mine": boolean,"lot": string,"needs_result": boolean,"note": string,"result": string,"role": Database["public"]['Enums']["clinic_role"],"routine_id": string,"title": string
            }[]
                           },
"decide_leave":
{ Args: { "p_approve": boolean,"p_leave": string,"p_note": string }; Returns: undefined
                           },
"delete_leave":
{ Args: { "p_leave": string }; Returns: undefined
                           },
"delete_treatment_plan":
{ Args: { "p_plan": string }; Returns: undefined
                           },
"device_pairing_valid":
{ Args: { "p_code": string }; Returns: boolean
                           },
"handle_appointment_request":
{ Args: { "p_appointment": string,"p_approve": boolean,"p_request": string }; Returns: undefined
                           },
"institution_rule":
{ Args: { "p_amount": number,"p_discount": number,"p_round": number }; Returns: number
                           },
"invite_precheck":
{ Args: { "p_clinic": string,"p_roles": (Database["public"]['Enums']["clinic_role"])[] }; Returns: undefined
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"kiosk_current_code":
{ Args: Record<PropertyKey, never>; Returns: {
              "clinic_name": string,"code": string,"expires_at": string,"qr": string
            }[]
                           },
"lab_candidates":
{ Args: { "p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "doctor_member_id": string,"doctor_name": string,"expensed": number,"kind": Database["public"]['Enums']["treatment_kind"],"patient_name": string,"performed_on": string,"procedure": string,"status": Database["public"]['Enums']["treatment_status"],"tooth": string,"treatment_id": string
            }[]
                           },
"lab_job_list":
{ Args: { "p_clinic": string,"p_patient"?: string }; Returns: {
              "created_at": string,"doctor_member_id": string,"doctor_name": string,"due_on": string,"id": string,"lab_id": string,"lab_name": string,"next_start": string,"note": string,"patient_id": string,"patient_name": string,"sent_on": string,"shade": string,"status": string,"tooth": string,"treatment_id": string,"updated_at": string,"work": string
            }[]
                           },
"leave_balances":
{ Args: { "p_clinic": string }; Returns: {
              "age": number,"annual_override": number,"birth_date": string,"display_name": string,"entitled": number,"member_id": string,"next_days": number,"next_on": string,"opening": number,"pending": number,"remaining": number,"started_on": string,"status": Database["public"]['Enums']["member_status"],"tracked": boolean,"unused_old": number,"used": number,"years": Json
            }[]
                           },
"leave_day_count":
{ Args: { "p_clinic": string,"p_first": string,"p_half": boolean,"p_last": string }; Returns: number
                           },
"link_visit_materials":
{ Args: { "p_appointment": string,"p_links": Json }; Returns: undefined
                           },
"lock_treatment_plan":
{ Args: { "p_plan": string }; Returns: undefined
                           },
"log_call":
{ Args: { "p_clinic": string,"p_note": string,"p_outcome": string,"p_patient": string,"p_reason": string,"p_ref": string }; Returns: string
                           },
"log_check":
{ Args: { "p_day": string,"p_lot": string,"p_note": string,"p_result": string,"p_routine": string }; Returns: string
                           },
"mark_leaves_seen":
{ Args: { "p_ids": (string)[] }; Returns: undefined
                           },
"mark_notifications_read":
{ Args: { "p_ids": (string)[] }; Returns: undefined
                           },
"mark_payment_invoiced":
{ Args: { "p_invoice_no": string,"p_payment": string }; Returns: undefined
                           },
"patient_debts":
{ Args: { "p_clinic": string }; Returns: {
              "patient_id": string,"remaining": number
            }[]
                           },
"patient_visit_dates":
{ Args: { "p_clinic": string }; Returns: {
              "last_at": string,"next_at": string,"patient_id": string
            }[]
                           },
"plan_profitability":
{ Args: { "p_plan": string }; Returns: {
              "commission": number,"commission_rate": number,"lab": number,"material": number,"material_unpriced": boolean,"procedure": string,"profit": number,"revenue": number,"status": Database["public"]['Enums']["treatment_status"],"tooth": string,"treatment_id": string
            }[]
                           },
"platform_add_sample_data":
{ Args: { "p_clinic": string }; Returns: undefined
                           },
"platform_clinic_files":
{ Args: { "p_clinic": string }; Returns: {
              "bucket": string,"path": string
            }[]
                           },
"platform_clinics":
{ Args: Record<PropertyKey, never>; Returns: {
              "appointments_30d": number,"created_at": string,"id": string,"last_activity": string,"members": number,"name": string,"note": string,"owner_email": string,"owner_name": string,"patients": number,"subscription": Json,"suspended_at": string,"suspended_note": string
            }[]
                           },
"platform_create_clinic":
{ Args: { "p_chairs": number,"p_name": string,"p_owner_is_doctor": boolean,"p_owner_name": string,"p_owner_user": string,"p_plan": string,"p_trial_days": number }; Returns: string
                           },
"platform_delete_clinic":
{ Args: { "p_clinic": string,"p_confirm_name": string }; Returns: (string)[]
                           },
"platform_payments":
{ Args: { "p_clinic": string }; Returns: {
              "amount": number,"covers_from": string,"covers_to": string,"id": number,"note": string,"period": Database["public"]['Enums']["billing_period"],"recorded_at": string
            }[]
                           },
"platform_plan_history":
{ Args: Record<PropertyKey, never>; Returns: {
              "changed_at": string,"changed_by": string,"id": number,"new_values": Json,"old_values": Json,"plan_code": string
            }[]
                           },
"platform_record_payment":
{ Args: { "p_clinic": string,"p_note": string }; Returns: string
                           },
"platform_resolve_upgrade":
{ Args: { "p_id": string,"p_note": string,"p_status": Database["public"]['Enums']["upgrade_status"] }; Returns: undefined
                           },
"platform_save_plan":
{ Args: { "p_code": string,"p_extra_monthly": number,"p_extra_yearly": number,"p_included": number,"p_max": number,"p_monthly": number,"p_name": string,"p_on_sale": boolean,"p_staff_per_doctor": number,"p_storage_gb": number,"p_tagline": string,"p_yearly": number }; Returns: undefined
                           },
"platform_save_subscription":
{ Args: { "p_agreed_extra": number,"p_agreed_price": number,"p_clinic": string,"p_discount_note": string,"p_discount_pct": number,"p_discount_until": string,"p_doctor_override": number,"p_doctor_seats": number,"p_note": string,"p_override_until": string,"p_period": Database["public"]['Enums']["billing_period"],"p_plan": string,"p_staff_override": number }; Returns: undefined
                           },
"platform_schedule_reprice":
{ Args: { "p_clinic": string,"p_enable": boolean }; Returns: string
                           },
"platform_set_clinic_suspended":
{ Args: { "p_clinic": string,"p_note": string,"p_suspend": boolean }; Returns: undefined
                           },
"platform_set_subscription_status":
{ Args: { "p_clinic": string,"p_status": Database["public"]['Enums']["subscription_status"],"p_trial_days": number }; Returns: undefined
                           },
"platform_upgrade_requests":
{ Args: Record<PropertyKey, never>; Returns: {
              "clinic_id": string,"clinic_name": string,"created_at": string,"id": string,"kind": Database["public"]['Enums']["upgrade_kind"],"member_name": string,"message": string,"resolved_at": string,"resolved_note": string,"status": Database["public"]['Enums']["upgrade_status"]
            }[]
                           },
"platform_user_id_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"procedure_translations":
{ Args: { "p_clinic": string }; Returns: {
              "id": string,"name": string,"name_en": string
            }[]
                           },
"queue_messages":
{ Args: { "p_body": string,"p_channel": string,"p_clinic": string,"p_kind": string,"p_patients": (string)[] }; Returns: {
              "queued": number,"skipped": number
            }[]
                           },
"recall_due":
{ Args: { "p_clinic": string }; Returns: {
              "due_date": string,"full_name": string,"last_visit": string,"patient_id": string,"phone": string,"sms_ok": boolean,"whatsapp_ok": boolean
            }[]
                           },
"record_consent_override":
{ Args: { "p_appointment": string,"p_reason": string,"p_treatments": (string)[] }; Returns: string
                           },
"record_health_check":
{ Args: { "p_appointment": string,"p_changed": boolean,"p_note": string,"p_patient": string,"p_source": string }; Returns: string
                           },
"remove_planned_treatment":
{ Args: { "p_treatment": string }; Returns: undefined
                           },
"reopen_cash_day":
{ Args: { "p_clinic": string,"p_day": string,"p_reason": string }; Returns: undefined
                           },
"report_commission_items":
{ Args: { "p_basis": string,"p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "amount": number,"doctor_member_id": string,"doctor_name": string,"item_date": string,"label": string,"paid_amount": number,"patient_id": string,"patient_name": string,"prim": number,"prim_pending": number,"rate": number,"tooth": string
            }[]
                           },
"report_completed_treatments":
{ Args: { "p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "amount": number,"completed_at": string,"doctor_member_id": string,"doctor_name": string,"done_on": string,"patient_id": string,"patient_name": string,"procedure": string,"tooth": string,"treatment_id": string
            }[]
                           },
"report_doctor_performance":
{ Args: { "p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "avg_wait_min": number,"booked": number,"cancelled": number,"chair_minutes": number,"collected": number,"doctor_member_id": string,"doctor_name": string,"done_amount": number,"done_count": number,"new_patients": number,"no_show": number,"patients": number,"plans_accepted": number,"plans_created": number,"visits": number
            }[]
                           },
"report_expenses":
{ Args: { "p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "amount": number,"day": string,"detail": string,"doctor_name": string,"kind": string,"label": string,"ref": string
            }[]
                           },
"report_payments":
{ Args: { "p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "amount": number,"created_at": string,"id": string,"method": Database["public"]['Enums']["payment_method"],"paid_on": string,"patient_id": string,"patient_name": string,"received_by_name": string
            }[]
                           },
"report_unfinished_plans":
{ Args: { "p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "doctor_member_id": string,"doctor_name": string,"done_amount": number,"done_items": number,"kinds": (Database["public"]['Enums']["treatment_kind"])[],"last_done_at": string,"locked": boolean,"next_appointment": string,"patient_id": string,"patient_name": string,"patient_phone": string,"plan_created_at": string,"plan_id": string,"plan_title": string,"started_items": number,"total_amount": number,"total_items": number
            }[]
                           },
"reprice_open_treatments":
{ Args: { "p_patient": string }; Returns: number
                           },
"request_leave":
{ Args: { "p_clinic": string,"p_ends": string,"p_first": string,"p_half": string,"p_last": string,"p_member": string,"p_note": string,"p_reason": string,"p_starts": string }; Returns: string
                           },
"request_upgrade":
{ Args: { "p_clinic": string,"p_kind": Database["public"]['Enums']["upgrade_kind"],"p_message": string }; Returns: undefined
                           },
"revoke_device":
{ Args: { "p_member": string }; Returns: undefined
                           },
"sample_data_count":
{ Args: { "p_clinic": string }; Returns: number
                           },
"save_doctor_plan":
{ Args: { "p_break_end": string,"p_break_start": string,"p_clinic": string,"p_default_chair": string,"p_hours": Json,"p_member": string }; Returns: undefined
                           },
"save_member_profile":
{ Args: { "p_birth_date": string,"p_clinic": string,"p_emergency": string,"p_member": string,"p_mobile": string,"p_started_on": string,"p_title": string,"p_work_phone": string }; Returns: undefined
                           },
"save_my_profile":
{ Args: { "p_bday_shared": boolean,"p_birth_date": string,"p_clinic": string,"p_emergency": string,"p_mobile": string,"p_mobile_shared": boolean,"p_work_phone": string }; Returns: undefined
                           },
"set_active_treatment_plan":
{ Args: { "p_plan": string }; Returns: undefined
                           },
"set_anamnez_settings":
{ Args: { "p_ask_each": boolean,"p_block": boolean,"p_clinic": string,"p_kinds": (Database["public"]['Enums']["treatment_kind"])[],"p_major_check": boolean,"p_months": number }; Returns: undefined
                           },
"set_appointment_durations":
{ Args: { "p_clinic": string,"p_procedures": Json,"p_types": Json }; Returns: undefined
                           },
"set_appointment_flow":
{ Args: { "p_appointment": string,"p_stage": string }; Returns: undefined
                           },
"set_commission_rate":
{ Args: { "p_member": string,"p_rate": number }; Returns: undefined
                           },
"set_consent_settings":
{ Args: { "p_check": boolean,"p_clinic": string,"p_kinds": (Database["public"]['Enums']["treatment_kind"])[] }; Returns: undefined
                           },
"set_discount_limit":
{ Args: { "p_clinic": string,"p_pct": number }; Returns: undefined
                           },
"set_lab_job_status":
{ Args: { "p_due_on": string,"p_job": string,"p_note": string,"p_status": string }; Returns: undefined
                           },
"set_leave_settings":
{ Args: { "p_clinic": string,"p_member": string,"p_opening": number,"p_override": number,"p_tracked": boolean }; Returns: undefined
                           },
"set_member_photo":
{ Args: { "p_member": string,"p_path": string }; Returns: string
                           },
"set_message_automation":
{ Args: { "p_clinic": string,"p_enabled": boolean,"p_kind": string }; Returns: undefined
                           },
"set_next_visit":
{ Args: { "p_after_days": number,"p_appointment": string,"p_duration": number,"p_note": string,"p_procedure": string }; Returns: string
                           },
"set_notification_mutes":
{ Args: { "p_clinic": string,"p_kinds": (string)[] }; Returns: undefined
                           },
"set_proforma_options":
{ Args: { "p_clinic": string,"p_options": Json }; Returns: undefined
                           },
"set_routine_active":
{ Args: { "p_active": boolean,"p_routine": string }; Returns: undefined
                           },
"sign_treatment_plan":
{ Args: { "p_plan": string,"p_signature": Json }; Returns: string
                           },
"task_assignees":
{ Args: { "p_clinic": string }; Returns: {
              "display_name": string,"is_me": boolean,"level": number,"member_id": string,"roles": (string)[]
            }[]
                           },
"team_directory":
{ Args: { "p_clinic": string }; Returns: {
              "birthday_day": number,"birthday_month": number,"display_name": string,"is_me": boolean,"member_id": string,"mobile_phone": string,"roles": (string)[],"status": Database["public"]['Enums']["member_status"],"title": string,"work_phone": string
            }[]
                           },
"team_leaves":
{ Args: { "p_clinic": string,"p_from": string,"p_to": string }; Returns: {
              "day_count": number,"ends": string,"first_day": string,"half": string,"id": string,"last_day": string,"member_id": string,"reason": string,"starts": string,"status": Database["public"]['Enums']["leave_status"]
            }[]
                           },
"treatment_summaries":
{ Args: { "p_patient": string }; Returns: {
              "amount": number,"doctor_name": string,"id": string,"kind": Database["public"]['Enums']["treatment_kind"],"list_amount": number,"performed_on": string,"plan_id": string,"procedure": string,"status": Database["public"]['Enums']["treatment_status"],"tooth": string
            }[]
                           },
"undo_check":
{ Args: { "p_day": string,"p_routine": string }; Returns: undefined
                           },
"unlock_treatment_plan":
{ Args: { "p_plan": string }; Returns: undefined
                           },
"void_patient_document":
{ Args: { "p_document": string,"p_reason": string }; Returns: undefined
                           },
"wish_birthday":
{ Args: { "p_clinic": string,"p_member": string }; Returns: undefined
                           },
"work_inbox":
{ Args: { "p_clinic": string }; Returns: {
              "late_amount": number,"late_installments": number,"low_stock": number,"missing_kvkk": number,"recall": number,"requests": number,"unconfirmed": number,"waitlist": number
            }[]
                           }
          }
          Enums: {
            "appointment_status": "bekliyor"|"onaylandi"|"tamamlandi"|"gelmedi"|"iptal","billing_period": "aylik"|"yillik","clinic_role": "sahip"|"yonetici"|"hekim"|"resepsiyonist"|"asistan"|"ekran"|"muhasebe","gender": "kadin"|"erkek"|"belirtilmedi","leave_status": "bekliyor"|"onaylandi"|"reddedildi","media_review_status": "inceleme_bekliyor"|"onaylandi"|"tekrar_istendi","member_status": "aktif"|"pasif","note_kind": "klinik"|"randevu"|"odeme","payment_method": "nakit"|"kredi_karti"|"havale"|"diger","radiograph_kind": "panoramik"|"periapikal"|"bitewing"|"sefalometrik"|"diger"|"agiz_ici_fotograf","radiograph_purpose": "tedavi_oncesi"|"tedavi_sonrasi"|"kontrol"|"teshis","stock_category": "sarf"|"anestezik"|"dolgu"|"implant"|"frez_alet"|"sterilizasyon"|"ortodonti"|"diger","stock_movement_kind": "giris"|"kullanim"|"sayim"|"fire","subscription_status": "deneme"|"aktif"|"salt_okunur"|"iptal","task_priority": "yuksek"|"normal","treatment_kind": "muayene"|"rontgen"|"temizlik"|"dolgu"|"kanal"|"cekim"|"implant"|"kron_kopru"|"protez"|"dis_eti"|"ortodonti"|"beyazlatma"|"cerrahi"|"diger","treatment_status": "planlandi"|"devam"|"tamamlandi","upgrade_kind": "hekim"|"personel"|"paket"|"diger","upgrade_status": "bekliyor"|"tamamlandi"|"reddedildi","visit_type": "muayene"|"tedavi"|"kontrol"|"cerrahi"|"diger"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "appointment_status": ["bekliyor", "onaylandi", "tamamlandi", "gelmedi", "iptal"],"billing_period": ["aylik", "yillik"],"clinic_role": ["sahip", "yonetici", "hekim", "resepsiyonist", "asistan", "ekran", "muhasebe"],"gender": ["kadin", "erkek", "belirtilmedi"],"leave_status": ["bekliyor", "onaylandi", "reddedildi"],"media_review_status": ["inceleme_bekliyor", "onaylandi", "tekrar_istendi"],"member_status": ["aktif", "pasif"],"note_kind": ["klinik", "randevu", "odeme"],"payment_method": ["nakit", "kredi_karti", "havale", "diger"],"radiograph_kind": ["panoramik", "periapikal", "bitewing", "sefalometrik", "diger", "agiz_ici_fotograf"],"radiograph_purpose": ["tedavi_oncesi", "tedavi_sonrasi", "kontrol", "teshis"],"stock_category": ["sarf", "anestezik", "dolgu", "implant", "frez_alet", "sterilizasyon", "ortodonti", "diger"],"stock_movement_kind": ["giris", "kullanim", "sayim", "fire"],"subscription_status": ["deneme", "aktif", "salt_okunur", "iptal"],"task_priority": ["yuksek", "normal"],"treatment_kind": ["muayene", "rontgen", "temizlik", "dolgu", "kanal", "cekim", "implant", "kron_kopru", "protez", "dis_eti", "ortodonti", "beyazlatma", "cerrahi", "diger"],"treatment_status": ["planlandi", "devam", "tamamlandi"],"upgrade_kind": ["hekim", "personel", "paket", "diger"],"upgrade_status": ["bekliyor", "tamamlandi", "reddedildi"],"visit_type": ["muayene", "tedavi", "kontrol", "cerrahi", "diger"]
          }
        }
} as const
