import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && anonKey)
export const supabase = isSupabaseConfigured
  ? createClient(url!, anonKey!)
  : null

export type Role = 'admin' | 'client' | 'subcontractor'
export type Profile = {
  id: string
  email: string
  full_name: string
  role: Role
}

export const PROJECT_STAGES = [
  'Lead received',
  'Consultation scheduled',
  'Estimate sent',
  'Contract signed',
  'Materials ordered',
  'Construction started',
  'Inspection stage',
  'Final walkthrough',
  'Completed',
] as const

export const PROJECT_STATUS = [
  'lead_received',
  'consultation_scheduled',
  'estimate_sent',
  'contract_signed',
  'materials_ordered',
  'construction_started',
  'inspection_stage',
  'final_walkthrough',
  'completed',
] as const

export function torontoDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function torontoMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  const year = Number(parts.find(item => item.type === 'year')?.value)
  const month = Number(parts.find(item => item.type === 'month')?.value)
  return new Date(year, month - 1, 15, 12)
}

export function formatCAD(value: number | null | undefined) {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
    maximumFractionDigits: 0,
  }).format(value ?? 0)
}

export function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-CA', {
    dateStyle: 'medium',
    timeZone: 'America/Toronto',
  }).format(new Date(`${value.slice(0, 10)}T12:00:00-05:00`))
}

export function stageLabel(status: string) {
  const index = PROJECT_STATUS.indexOf(status as (typeof PROJECT_STATUS)[number])
  return index < 0 ? status.replaceAll('_', ' ') : PROJECT_STAGES[index]
}
