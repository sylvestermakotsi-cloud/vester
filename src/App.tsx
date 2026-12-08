import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity, ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Award, BookOpen, Bookmark, Brain, Building2,
  Bell, CalendarDays, Camera, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Home,
  Briefcase, ClipboardCheck, Clock3, Coffee, CreditCard, Download, FileText, FlaskConical, GraduationCap, Headphones, ImagePlus, LayoutDashboard, LogOut, Menu, Microscope, RotateCcw,
  MessageCircle, Mic, Moon, MoreHorizontal, Pause, Play, Plus, Save, ScanLine, Search, Send, Settings2, ShieldCheck,
  ShieldAlert, Sun, Target, Trash2, TrendingUp, Upload, Users, UserPlus, Volume2, X, Zap,
} from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { readOfflineRecord, writeOfflineRecord } from './offline-store'
import { VisualResourceBrowser, type VisualResource } from './VisualResourceBrowser'
import { DailyMotivation } from './DailyMotivation'
import ExperimentDesigner from './laboratory/ExperimentDesigner'
import ApparatusInspector from './laboratory/ApparatusInspector'
import { buildInstructorContext } from './laboratory/instructor-context'
import { calculateMicroscopeFieldOfView, type MicroscopeMagnification } from './laboratory/biology/biology-model'
import {
  circuitConnectionStatus,
  createCircuitConnection,
  createPresetCircuitConnections,
  isCircuitConnectionList,
  labelCircuitTerminal,
  type CircuitConnection,
  type CircuitTerminalId,
} from './laboratory/circuit-connections'
import {
  calculateCircuit,
  calculateProjectile,
  calculateQuadratic,
  calculateVoltageDivider,
  calculateStatistics,
  calculatePunnett,
  measureCircuit,
  type CircuitTopology,
} from './laboratory/simulation-model'
import type { ApparatusLayout } from './laboratory/SharedApparatus3D'

const MIN_PASSWORD_LENGTH = 12

function isApparatusLayout(value: unknown): value is ApparatusLayout {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const allowed = new Set(['battery', 'resistor', 'resistor2', 'switch', 'bulb', 'ammeter', 'voltmeter', 'launcher', 'projectile', 'block', 'weight', 'lens', 'mirror', 'stand'])
  const entries = Object.entries(value)
  return entries.length > 0 && entries.every(([id, item]) => {
    if (!item || typeof item !== 'object') return false
    const position = item as Record<string, unknown>
    return allowed.has(id) && typeof position.x === 'number' && Number.isFinite(position.x) && Math.abs(position.x) <= 3.1 &&
      typeof position.z === 'number' && Number.isFinite(position.z) && Math.abs(position.z) <= 1.25 &&
      typeof position.rotation === 'number' && Number.isFinite(position.rotation) && Math.abs(position.rotation) <= 1000
  })
}

const ChatPage = lazy(async () => {
  const module = await import('./ChatPage')
  return { default: module.ChatPage }
})
const AiClassroomPage = lazy(async () => {
  const module = await import('./AiClassroomPage')
  return { default: module.AiClassroomPage }
})
const Chemistry3DLab = lazy(() => import('./laboratory/chemistry/Chemistry3DLab'))
const SharedApparatus3D = lazy(() => import('./laboratory/SharedApparatus3D'))
const BiologyMicroscope3D = lazy(() => import('./laboratory/biology/BiologyMicroscope3D'))
const VirtualWhiteboard = lazy(async () => {
  const module = await import('./VirtualWhiteboard')
  return { default: module.VirtualWhiteboard }
})

type User = {
  id: string; email: string; displayName: string; university: string; programme: string
  yearOfStudy: string; tutorName: string; personality: string; teachingMode: string
  educationSector: string; institutionType: string; academicLevel: string; accountStatus?: 'active' | 'suspended'; emailVerified?: boolean; profileImageData?: string
}
type ToastKind = 'success' | 'error' | 'info'
type ToastNotice = { id: number; message: string; kind: ToastKind }
type LearningAccess = {
  teacherLinkRequired: boolean
  teacherLinked: boolean
  classes: Array<{ class_id: string; class_name: string; institution_id: string; institution_name: string; teacher_name: string }>
}
type InstitutionMembership = { institution_id: string; institution_name: string; country_code: string; timezone: string; role: string; institution_education_sector?: string; student_chat_enabled?: number }
type EducationExperience = {
  pathway: string
  institutionId: string | null
  framework: string
  dashboard: string
  showCompetencies: boolean
  showStrands: boolean
  showInstitutionalUnits: boolean
}
type ClassRosterStudent = { student_user_id: string; display_name: string; email: string; academic_level: string }
type InstitutionClass = { id: string; name: string; academic_level: string; teacher_user_id: string; teacher_name: string; teacher_email: string; institution_id?: string; institution_name?: string; student_count: number; students?: ClassRosterStudent[]; is_class_teacher?: boolean; subjects?: string[]; subject_teachers?: Array<{ id: string; subject_name: string; teacher_user_id: string; teacher_name: string; teacher_email: string }> }
type AttendanceSessionRecord = { id: string; class_id: string; class_name?: string; session_date: string; title: string; created_at: string }
type AttendanceRecord = { student_user_id: string; status: 'present' | 'absent' | 'late' | 'excused'; evidence_note?: string }
type AttendanceDraft = { status: '' | AttendanceRecord['status']; note: string }
type TeacherCommandCentreData = {
  summary: { assignedClasses: number; learners: number; submissionsToMark: number; upcomingClasses: number; attendanceSessionsThisWeek: number; draftLessonPlans: number; supportPromptCount: number }
  classes: Array<{ id: string; name: string; academic_level: string; student_count: number }>
  pendingMarking: Array<{ id: string; title: string; due_at?: string; class_id: string; class_name: string; pending_count: number }>
  upcomingClasses: Array<{ id: string; title: string; starts_at: string; duration_minutes: number; started_at?: string; class_name: string; institution_name: string }>
  supportPrompts: Array<{ class_id: string; class_name: string; student_user_id: string; student_name: string; topic: string; subject_name: string; mastery_score: number; attempts: number; last_assessed_at: string | null; source: string; recommended_follow_up: string }>
}
type TeacherLessonPlanContent = {
  title: string
  objectives: string[]
  materials: string[]
  sequence: Array<{ title: string; minutes: number; teacherActions: string; studentActions: string; checkForUnderstanding: string }>
  differentiation: { support: string; extension: string; inclusion: string }
  formativeAssessment: string[]
  followUp: string
  teacherNotes: string
}
type TeacherLessonPlan = {
  id: string; class_id: string; class_name: string; curriculum_name: string
  outcome_code: string; outcome_title: string; title: string; duration_minutes: number
  status: 'draft' | 'approved' | 'archived'; creator_name: string; plan: TeacherLessonPlanContent
}
type TeacherCurriculum = { id: string; name: string; code: string; country_code: string; learning_area_count: number }
type TeacherCurriculaResult = { curricula: TeacherCurriculum[]; assignedCurriculumId: string | null }
type TeacherCurriculumDetail = {
  curriculum: TeacherCurriculum
  learningAreas: Array<{
    id: string; name: string; strand_name?: string; sub_strand_name?: string
    outcome_id?: string; outcome_code?: string; outcome_title?: string; outcome_description?: string; grade_band?: string
  }>
}
type LearnerProgress = {
  learner: { id: string; displayName: string; email: string; educationSector: string; academicLevel: string }
  metrics: { completedAssessments: number; averageScore: number; practiceLast7Days: number; learningEventsLast7Days: number }
  recentResults: Array<{ id: string; score: number; total: number; submitted_at: string; title: string; topic: string; subject_name?: string }>
  mastery: Array<{ id: string; subject_id: string; subject_name: string; topic: string; mastery_score: number; attempts: number; last_assessed_at?: string }>
  activities?: ActivityOverview[]
}
type BillingAccount = { id: string; fee_category_id: string; category_name: string; description: string; assessed_minor: number; paid_minor: number; currency: string; due_at?: string; minimum_payment_minor: number; maximum_payment_minor: number }
type MonthlyBill = { id: string; institution_id: string; institution_name: string; billing_month: string; title: string; description: string; amount_minor: number; currency: string; due_at: string; status: 'draft' | 'posted' | 'cancelled'; audience_type: 'school' | 'individual'; target_student_user_id?: string | null; target_student_name?: string | null; target_student_email?: string | null; student_count: number; paid_count: number; outstanding_minor: number; created_at: string; posted_at?: string }
type BillingPayment = { id: string; fee_account_id: string; fee_category_id: string; category_name: string; payment_reference: string; provider: string; phone_number: string; amount_minor: number; currency: string; status: 'pending' | 'processing' | 'successful' | 'failed' | 'cancelled' | 'expired' | 'reversed'; failure_reason?: string; created_at: string; completed_at?: string; receipt_number?: string }
type BillingOverview = { institution: { institution_id: string; institution_name: string }; accounts: BillingAccount[]; payments: BillingPayment[]; totalOutstandingMinor: number }
type SubscriptionLifecycle = { id: string; plan_id: string; plan_name: string; amount_minor: number; currency: string; state: string; trial_started_at?: string; trial_ends_at?: string; grace_ends_at?: string; period_started_at?: string; period_ends_at?: string; auto_renew: number }
type SubscriptionData = { entitlement: SubscriptionLifecycle | null; institutionCoverage?: Array<{ institution_id: string; institution_name: string; plan_id: string; plan_name: string; starts_at: string; ends_at: string }>; plans: SubscriptionPlan[]; payments: Array<{ id: string; plan_name?: string; amount_minor: number; currency: string; status: string; created_at: string }> }
type Role = 'student' | 'parent' | 'teacher' | 'lecturer' | 'tutor' | 'content_manager' | 'administrator' | 'registrar' | 'admissions_officer' | 'finance_officer' | 'safeguarding_officer' | 'super_admin'
type Subject = { id: string; name: string; code: string; color: string }
type LabId = 'electronics' | 'programming' | 'statistics' | 'chemistry' | 'biology' | 'physics' | 'mathematics' | 'engineering'
type LabNotebookEntry = { id: string; measurement: string; observation: string; conclusion: string; recordedAt: string; sessionId?: string }
type LaboratorySession = {
  id: string
  status: 'in_progress' | 'paused' | 'submitted' | 'verified' | 'archived'
  teacher_lab_assignment_id?: string | null
  practical_revision_id?: string | null
  assistance_mode?: 'guided' | 'free' | 'controlled_exam'
  exam_restricted?: number
  parameters_json?: string
  notebookEntries?: LabNotebookEntry[]
}
type LabGuideStep = { title: string; explanation: string; action: string; question: string; expectedObservation: string; calculation: string; controls: Record<string, string | number> }
type LabGuidePlan = { title: string; objective: string; steps: LabGuideStep[] }
type Conversation = { id: string; title: string; updated_at: string; subject_name?: string; preview?: string }
type Message = { id: string; role: 'user' | 'assistant'; content: string; created_at?: string; imageUrl?: string }
type ActivityOverview = {
  id: string; activity_type: string; title: string; score: number | null; max_score: number | null
  duration_seconds: number | null; verification_status: 'recorded' | 'verified' | 'rejected'
  created_at: string; overview_status: 'pending' | 'processing' | 'ready' | 'failed'; overview_text?: string
  strengths: string[]; focusAreas: string[]; nextSteps: string[]; failure_reason?: string | null
}
type LearnerMemoryRecord = { id: string; memory_type: string; content: string; confidence: number; source_type?: string | null; expires_at?: string | null; created_at: string }
type LearnerEvidenceRecord = { id: string; evidence_type: string; title: string; summary: string; confidence?: number | null; created_at: string; outcome_title?: string | null; competency_name?: string | null }
type LearningGapPattern = { id: string; subject_name?: string | null; topic?: string | null; question_text: string; wrong_count: number; first_seen_at: string; last_seen_at: string }
type Note = { id: string; title: string; content: string; subject_id?: string; subject_name?: string; updated_at: string }
type AcademicDocument = { id: string; title: string; original_name: string; media_type: string; byte_size: number; status: 'queued' | 'processing' | 'ready' | 'failed'; subject_name?: string; created_at: string }
type GeneratedStudyQuestion = { type: string; question: string; options?: string[]; answer: string; explanation?: string; source?: string }
type GeneratedStudyMaterial = {
  title?: string
  cards?: Array<{ question: string; answer: string; source?: string }>
  keyPoints?: string[]
  sections?: Array<{ heading: string; text: string; source?: string }>
  takeaways?: string[]
  questions?: GeneratedStudyQuestion[]
  nodes?: Array<{ id: string; label: string; group?: string }>
  links?: Array<{ from: string; to: string; label: string }>
}
type StudyMaterialResult = { document: { title: string }; tool: string; material: GeneratedStudyMaterial }
type Task = { id: string; title: string; task_type: string; due_date?: string; completed: number; revision: number; subject_id?: string; subject_name?: string }
type TaskSyncConflict = { message: string; current?: Task }
type TaskSyncOperation = {
  syncId: string
  deviceId: string
  operation: 'set_completed'
  entityType: 'task'
  entityId: string
  taskTitle?: string
  baseRevision: number
  payload: { completed: boolean }
  status: 'queued' | 'syncing' | 'conflict' | 'rejected'
  conflict?: TaskSyncConflict | null
  error?: string
  attemptCount?: number
  nextAttemptAt?: string
}
type TaskSyncReceipt = {
  syncId: string
  deviceId: string
  operation: string
  entityType: string
  entityId: string | null
  status: 'pending' | 'applied' | 'conflict' | 'rejected'
  serverRevision: number | null
  conflict: TaskSyncConflict | null
  createdAt: string
}
type TimetableEntry = { id: string; title: string; entry_type: 'class' | 'rest'; weekday: number; start_time: string; end_time: string; reminder_minutes: number; subject_id?: string; subject_name?: string }
type Assessment = { id: string; title: string; topic: string; difficulty: string; duration_minutes: number; subject_name?: string; created_at: string; has_active_attempt?: boolean }
type Attempt = { id: string; score: number; total: number; submitted_at: string; title: string; topic: string; subject_name?: string }
type Mastery = { id: string; subject_id: string; subject_name: string; topic_id: string; topic: string; objective: string; mastery_score: number; attempts: number; last_assessed_at?: string; prerequisiteBlocked?: boolean; nextAction?: string; reason?: string; estimatedMinutes?: number }
type LearningRecommendation = Mastery & {
  prerequisiteBlocked: boolean
  prerequisite: { topic: string; masteryScore: number; ready: boolean } | null
  nextAction: string
  reason: string
  estimatedMinutes: number
}
type LearningPlan = {
  recommendations: LearningRecommendation[]
  summary: { topics: number; strong: number; developing: number; needsSupport: number }
}
type Dashboard = {
  subjects: Subject[]
  metrics: { subjects: number; completedAssessments: number; averageScore: number; activeTasks: number }
  upcoming: Task[]; recent: Attempt[]; conversations: Conversation[]; lessonsCompleted: number
}
type SuperAdminData = {
  metrics: { institutions: number; users: number; activeUsers: number; suspendedUsers: number; unverifiedUsers: number; students: number; educators: number; administrators: number; activities: number; activeSubscriptions: number; trialUsers: number; graceUsers: number; expiredSubscriptions: number; monthlyRecurringRevenueMinor: number; revenueMinor: number; aiInputTokens: number; aiOutputTokens: number; aiEstimatedCostMicros: number | null; aiUnpricedCalls: number; aiFailedCalls: number; aiMeanLatencyMs: number }
  institutions: Array<{ id: string; name: string; country_code: string; timezone: string; education_sector?: string; created_at: string; member_count: number; student_count: number; educator_count: number; administrator_count: number; class_count: number; student_chat_enabled: number }>
  users: Array<{ id: string; email: string; display_name: string; account_status: string; created_at: string; roles: string[]; institutions: string[] }>
  academic: Array<{ id: string; name: string; students: number; assessments: number; average_score: number }>
  activity: Array<{ day: string; events: number }>
  operations: { nodeVersion: string; uptimeSeconds: number; memoryBytes: number; databaseFile: string; databaseSizeBytes: number; databaseWalSizeBytes: number; journalMode: string; schemaVersion: string; activeSessions: number; queuedDocuments: number; processingDocuments: number; failedDocuments: number; failedPayments: number; eventsLast24Hours: number }
  audit: Array<{ id: string; action: string; resource_type: string; resource_id?: string; metadata_json: string; created_at: string; actor: string }>
  settings: Array<{ setting_key: string; setting_value: string }>
}
type SpeechRecognitionResult = { transcript: string }
type SpeechRecognitionEvent = { results: ArrayLike<ArrayLike<SpeechRecognitionResult>> }
type SpeechRecognitionInstance = {
  continuous: boolean; interimResults: boolean; lang: string; onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void
}
type WindowWithSpeech = Window & {
  SpeechRecognition?: new () => SpeechRecognitionInstance
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance
}
class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}
declare global {
  interface Window {
    desktopTutor?: {
      setIdentity: (displayName: string, tutorName: string, authenticated: boolean) => void
      saveOpenAiApiKey?: (apiKey: string) => Promise<{ configured: boolean }>
      disconnectOpenAiApiKey?: () => Promise<{ configured: boolean }>
      onOpenTutor: (callback: () => void) => () => void
    }
  }
}

const API = async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
  const headers = new Headers(init.headers)
  if (!headers.has('Content-Type') && !(init.body instanceof Blob)) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(`/api${path}`, { ...init, credentials: 'same-origin', headers })
  } catch {
    throw new Error('Network error. Check your connection and try again.')
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(payload.error || 'Something went wrong. Please try again.', response.status)
  return payload as T
}
const request = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})
type LearningAsset = { id: string; original_name: string; media_type: string; byte_size: number; url?: string }
const uploadLearningAsset = async (file: File): Promise<LearningAsset> => {
  const response = await fetch('/api/learning-assets', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': file.type, 'X-File-Name': file.name },
    body: file,
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || 'Could not upload this file.')
  return payload.asset as LearningAsset
}
const prepareImageDataUrl = async (file: File, maxBytes: number) => {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > 12 * 1024 * 1024) throw new Error('Choose an image smaller than 12 MB.')
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(file) }
  catch { throw new Error('This image format cannot be opened here. Please use JPEG, PNG, or WebP.') }
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser cannot prepare the image for upload.')
    for (const longestEdge of [1600, 1200, 900, 640]) {
      const scale = Math.min(1, longestEdge / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.82, 0.7, 0.58, 0.46]) {
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => {
          if (result) resolve(result)
          else reject(new Error('The image could not be compressed.'))
        }, 'image/jpeg', quality))
        if (blob.size <= maxBytes) {
          return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The image could not be prepared.'))
            reader.onerror = () => reject(new Error('The image could not be prepared.'))
            reader.readAsDataURL(blob)
          })
        }
      }
    }
  } finally { bitmap.close() }
  throw new Error(`This image is too large to upload. Choose a smaller image (under ${Math.floor(maxBytes / 1024)} KB after compression).`)
}
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'S'
const EAST_AFRICA_TIME_ZONE = 'Africa/Nairobi'
const EAST_AFRICA_OFFSET_MS = 3 * 60 * 60 * 1000
const eastAfricaClock = (date = new Date()) => new Date(date.getTime() + EAST_AFRICA_OFFSET_MS)
const eastAfricaHour = (date = new Date()) => Number(new Intl.DateTimeFormat('en-GB', {
  timeZone: EAST_AFRICA_TIME_ZONE,
  hour: '2-digit',
  hourCycle: 'h23',
}).format(date))
const formatEastAfricaDate = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(undefined, { ...options, timeZone: EAST_AFRICA_TIME_ZONE })
const formattedDate = (date: string) => formatEastAfricaDate(new Date(date), { month: 'short', day: 'numeric' })
const friendlyDate = (date: string) => {
  const value = new Date(`${date}T12:00:00+03:00`)
  return formatEastAfricaDate(value, { weekday: 'short', month: 'short', day: 'numeric' })
}
const dateTimeInputValue = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const shortWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const educationLevelOptions = [
  { value: 'early_childhood', label: 'Early childhood / lower classes' },
  { value: 'primary', label: 'Primary school' },
  { value: 'secondary', label: 'Secondary / high school' },
  { value: 'technical_vocational', label: 'Technical and vocational training' },
  { value: 'college', label: 'College' },
  { value: 'polytechnic', label: 'Polytechnic' },
  { value: 'university', label: 'University' },
  { value: 'postgraduate', label: 'Postgraduate studies' },
  { value: 'professional', label: 'Professional training' },
  { value: 'adult_continuing', label: 'Adult and continuing education' },
  { value: 'independent', label: 'Independent learning' },
]
const institutionTypeOptions = [
  { value: 'early_learning_centre', label: 'Early learning centre' },
  { value: 'primary_school', label: 'Primary school' },
  { value: 'secondary_school', label: 'Secondary / high school' },
  { value: 'technical_vocational_institute', label: 'Technical / vocational institute' },
  { value: 'college', label: 'College' },
  { value: 'polytechnic', label: 'Polytechnic' },
  { value: 'university', label: 'University' },
  { value: 'professional_institute', label: 'Professional institute' },
  { value: 'adult_learning_centre', label: 'Adult learning centre' },
  { value: 'independent', label: 'Independent learning' },
]
const portalRoles: Array<{ value: Role; label: string; description: string }> = [
  { value: 'student', label: 'Student learner', description: 'Lessons, notes, practice, exams and mastery.' },
  { value: 'parent', label: 'Parent / guardian', description: 'Learner wellbeing, progress and communication.' },
  { value: 'teacher', label: 'Teacher / lecturer', description: 'Classes, resources, assessments and feedback.' },
  { value: 'tutor', label: 'Tutor / mentor', description: 'One-to-one teaching plans and interventions.' },
  { value: 'content_manager', label: 'Content manager', description: 'Curriculum resources, documents and quality review.' },
  { value: 'administrator', label: 'Institution administrator', description: 'Users, programmes, reports and institution settings.' },
  { value: 'registrar', label: 'Registrar', description: 'Enrolment records, academic programmes and learner records.' },
  { value: 'admissions_officer', label: 'Admissions officer', description: 'Applications, onboarding and applicant communications.' },
  { value: 'finance_officer', label: 'Finance officer', description: 'Fees, subscriptions, invoices and institution revenue.' },
  { value: 'safeguarding_officer', label: 'Safeguarding officer', description: 'Learner wellbeing, incidents and confidential follow-up.' },
  { value: 'super_admin', label: 'Platform super admin', description: 'Multi-institution oversight and platform operations.' },
]

const navGroups = [
  { heading: 'OVERVIEW', items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }, { id: 'tutor', label: 'AI tutor', icon: MessageCircle, badge: 'AI' }, { id: 'chats', label: 'Class chats', icon: MessageCircle }] },
  { heading: 'YOUR LEARNING', items: [{ id: 'subjects', label: 'My subjects', icon: BookOpen }, { id: 'ai-classroom', label: 'Vester AI classroom', icon: Brain, badge: 'NEW' }, { id: 'laboratories', label: 'Laboratories', icon: FlaskConical, badge: 'NEW' }, { id: 'student-lab-assignments', label: 'Assigned practicals', icon: ClipboardCheck }, { id: 'classroom-pulses', label: 'Class check-ins', icon: Activity }, { id: 'academic-rewards', label: 'My Academic Rewards', icon: CreditCard, badge: 'NEW' }, { id: 'career', label: 'Career & internships', icon: Briefcase, badge: 'NEW' }, { id: 'library', label: 'Library', icon: BookOpen }, { id: 'videos', label: 'Study videos', icon: Play }, { id: 'exams', label: 'Exams & CATs', icon: Target }, { id: 'class-cats', label: 'Class CATs', icon: ClipboardCheck }, { id: 'online-classes', label: 'Virtual classes & whiteboard', icon: CalendarDays, badge: 'NEW' }, { id: 'notes', label: 'My notes', icon: FileText }, { id: 'planner', label: 'Study planner', icon: CalendarDays }, { id: 'timetable', label: 'My timetable', icon: Clock3 }, { id: 'progress', label: 'Progress', icon: TrendingUp }] },
  { heading: 'BILLING & PAYMENTS', items: [{ id: 'billing', label: 'Billing', icon: CreditCard }, { id: 'payments', label: 'Payments', icon: Plus }] },
  { heading: 'PREFERENCES', items: [{ id: 'settings', label: 'Settings', icon: Settings2 }] },
]
const higherEducationNavGroups = [
  { heading: 'OVERVIEW', items: [{ id: 'dashboard', label: 'Academic dashboard', icon: LayoutDashboard }, { id: 'tutor', label: 'AI tutor', icon: MessageCircle, badge: 'AI' }, { id: 'chats', label: 'Class chats', icon: MessageCircle }] },
  { heading: 'ACADEMIC LIFE', items: [{ id: 'subjects', label: 'Registered units', icon: BookOpen }, { id: 'ai-classroom', label: 'Vester AI classroom', icon: Brain, badge: 'NEW' }, { id: 'laboratories', label: 'Laboratories', icon: FlaskConical }, { id: 'student-lab-assignments', label: 'Assigned practicals', icon: ClipboardCheck }, { id: 'classroom-pulses', label: 'Class check-ins', icon: Activity }, { id: 'career', label: 'Career & internships', icon: Briefcase, badge: 'NEW' }, { id: 'exams', label: 'CATs & examinations', icon: Target }, { id: 'class-cats', label: 'Class assessments', icon: ClipboardCheck }, { id: 'online-classes', label: 'Virtual classes & whiteboard', icon: CalendarDays, badge: 'NEW' }, { id: 'assignments', label: 'Assignments', icon: FileText }, { id: 'projects', label: 'Projects & research', icon: Brain }, { id: 'notes', label: 'Study notes', icon: FileText }, { id: 'library', label: 'Library', icon: BookOpen }, { id: 'videos', label: 'Study videos', icon: Play }, { id: 'progress', label: 'Academic progression', icon: TrendingUp }] },
  { heading: 'BILLING & PAYMENTS', items: [{ id: 'billing', label: 'Fees & billing', icon: CreditCard }, { id: 'payments', label: 'Payments', icon: Plus }] },
  { heading: 'PREFERENCES', items: [{ id: 'settings', label: 'Settings', icon: Settings2 }] },
]
const teacherNavGroups = [
  { heading: 'OVERVIEW', items: [{ id: 'dashboard', label: 'Overview', icon: LayoutDashboard }, { id: 'teacher-command', label: 'AI Command Centre', icon: Zap }, { id: 'teacher-lessons', label: 'AI Lesson Studio', icon: BookOpen }, { id: 'teacher-productivity', label: 'Teacher productivity', icon: ClipboardCheck }] },
  { heading: 'CLASSROOM', items: [{ id: 'ai-classroom', label: 'Vester AI classroom', icon: Brain, badge: 'NEW' }, { id: 'chats', label: 'Class chats', icon: MessageCircle }, { id: 'teacher-parent-messages', label: 'Parent messages', icon: Users }, { id: 'classroom-pulses', label: 'Classroom check-ins', icon: Activity }, { id: 'assignments', label: 'Assignments', icon: FileText }, { id: 'teacher-lab-assignments', label: 'Virtual lab assignments', icon: FlaskConical }, { id: 'practical-catalogue', label: 'Practical catalogue', icon: ClipboardCheck }, { id: 'class-cats', label: 'Timed class CATs', icon: ClipboardCheck }, { id: 'attendance', label: 'Attendance & records', icon: ClipboardCheck }, { id: 'academic-rewards', label: 'Academic rewards', icon: CreditCard }, { id: 'online-classes', label: 'Virtual classes & whiteboard', icon: CalendarDays, badge: 'NEW' }] },
  { heading: 'TEACHER RESOURCES', items: [{ id: 'teacher-shared-resources', label: 'Shared resources', icon: BookOpen }, { id: 'teacher-growth', label: 'Professional growth', icon: TrendingUp }] },
  { heading: 'PREFERENCES', items: [{ id: 'settings', label: 'Settings', icon: Settings2 }] },
]
const classTeacherOnlyPages = new Set([
  'teacher-command', 'teacher-lessons', 'teacher-productivity', 'teacher-parent-messages',
  'classroom-pulses', 'teacher-lab-assignments', 'practical-catalogue', 'attendance', 'academic-rewards', 'online-classes',
])
const parentNavGroups = [
  { heading: 'OVERVIEW', items: [{ id: 'dashboard', label: 'Parent dashboard', icon: LayoutDashboard }, { id: 'parent-messages', label: 'Teacher messages', icon: MessageCircle }] },
  { heading: 'PREFERENCES', items: [{ id: 'settings', label: 'Settings', icon: Settings2 }] },
]
const contentManagerNavGroups = [
  { heading: 'OVERVIEW', items: [{ id: 'dashboard', label: 'Content workspace', icon: LayoutDashboard }, { id: 'practical-catalogue', label: 'Practical catalogue', icon: FlaskConical }] },
  { heading: 'PREFERENCES', items: [{ id: 'settings', label: 'Settings', icon: Settings2 }] },
]
const institutionAdminRoles: Role[] = ['administrator', 'registrar', 'admissions_officer', 'finance_officer', 'safeguarding_officer']
const aiGeneratedServicePages = new Set(['tutor', 'ai-classroom', 'laboratories', 'exams', 'class-cats', 'chats'])
const adminNavGroups = [
  { heading: 'OVERVIEW', items: [{ id: 'dashboard', label: 'Admin overview', icon: LayoutDashboard }] },
  { heading: 'INSTITUTION', items: [{ id: 'institutions', label: 'Institution & collaborations', icon: Building2, badge: 'NEW' }, { id: 'practical-catalogue', label: 'Practical catalogue', icon: FlaskConical }] },
  { heading: 'FINANCE', items: [{ id: 'finance', label: 'Finance dashboard', icon: CreditCard }] },
]
const financeNavGroups = [
  { heading: 'FINANCE', items: [{ id: 'finance', label: 'Finance dashboard', icon: LayoutDashboard }, { id: 'settings', label: 'Billing settings', icon: CreditCard }] },
]
const safeguardingNavGroups = [
  { heading: 'SAFEGUARDING', items: [{ id: 'dashboard', label: 'Wellbeing overview', icon: LayoutDashboard }, { id: 'notes', label: 'Confidential resources', icon: ShieldAlert }] },
]
const superAdminNavGroups = [
  { heading: 'PLATFORM', items: [{ id: 'dashboard', label: 'Global overview', icon: ShieldCheck }, { id: 'super-operations', label: 'Server & database', icon: Activity }] },
  { heading: 'GOVERNANCE', items: [{ id: 'super-schools', label: 'Schools & school admins', icon: Building2 }, { id: 'super-institutions', label: 'Institution directory', icon: Users }, { id: 'super-users', label: 'Users & permissions', icon: Users }, { id: 'practical-catalogue', label: 'Practical catalogue', icon: FlaskConical }] },
  { heading: 'OVERSIGHT', items: [{ id: 'super-academic', label: 'Academic performance', icon: TrendingUp }, { id: 'super-finance', label: 'Finance', icon: CreditCard }, { id: 'super-monthly-bills', label: 'Monthly bills', icon: CalendarDays }, { id: 'super-rewards', label: 'Academic rewards', icon: Award }] },
  { heading: 'SECURITY & CONFIGURATION', items: [{ id: 'super-audit', label: 'Audit trails', icon: FileText }, { id: 'super-config', label: 'Platform configuration', icon: Settings2 }] },
]
const pageTitles: Record<string, string> = {
  dashboard: 'Your learning space', tutor: 'AI tutor', 'ai-classroom': 'Vester AI classroom', chats: 'Class chats', subjects: 'My subjects', exams: 'Exams & CATs',
  notes: 'My notes', planner: 'Study planner', timetable: 'My timetable', progress: 'Your progress',
  billing: 'Billing', payments: 'Payments', laboratories: 'Laboratories', library: 'Library', career: 'Career & internships', videos: 'Study videos', finance: 'Finance dashboard', settings: 'Settings', institutions: 'Classes & rosters',
  'class-cats': 'Timed class CATs', 'online-classes': 'Virtual classes & whiteboard',
  attendance: 'Attendance & records',
  'teacher-parent-messages': 'Parent messages',
  'parent-messages': 'Teacher messages',
  'classroom-pulses': 'Classroom check-ins',
  'teacher-growth': 'Professional growth',
  'teacher-shared-resources': 'Shared teaching resources',
  'teacher-lab-assignments': 'Virtual lab assignments',
  'practical-catalogue': 'Practical syllabus catalogue',
  'student-lab-assignments': 'Assigned practicals',
  'teacher-command': 'AI Command Centre', 'teacher-lessons': 'AI Lesson Studio',
  'teacher-productivity': 'Teacher productivity',
  'super-operations': 'Server & database', 'super-institutions': 'Institution oversight',
  'super-schools': 'Schools & school administrators',
  'super-users': 'User management', 'super-academic': 'Academic oversight',
  'super-finance': 'Finance oversight', 'super-monthly-bills': 'Monthly bills', 'super-rewards': 'Reward administration', 'super-audit': 'Audit trails', 'academic-rewards': 'My Academic Rewards',
  assignments: 'Assignments', projects: 'Projects & research',
  'super-config': 'Platform configuration',
  'admin-reports': 'Institution reports',
}
const rolePageOptions: Array<{ label: string; roles: Role[]; icon: typeof BookOpen }> = [
  { label: 'Student page', roles: ['student'], icon: BookOpen },
  { label: 'Teacher page', roles: ['teacher', 'lecturer', 'tutor'], icon: Users },
  { label: 'Parent page', roles: ['parent'], icon: UserPlus },
]
const subjectColors = ['#5b59d6', '#1d9973', '#35155d', '#c45174', '#3f79c7', '#8661b3']

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [authScreen, setAuthScreen] = useState<'welcome' | 'login' | 'register'>('login')
  const [authError, setAuthError] = useState('')
  const [page, setPage] = useState(() => {
    const requestedPage = new URLSearchParams(window.location.search).get('page')
    return requestedPage === 'chats' || requestedPage === 'timetable' ? requestedPage : 'dashboard'
  })
  const pageScrollRef = useRef<HTMLDivElement>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('vester-sidebar-collapsed') === 'true')
  const [darkMode, setDarkMode] = useState(localStorage.getItem('tutor-theme') === 'dark')
  const [toast, setToast] = useState<ToastNotice | null>(null)
  const [sessionAnimation, setSessionAnimation] = useState<{ kind: 'welcome' | 'exit'; name: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [premiumAccessRestricted, setPremiumAccessRestricted] = useState(false)
  const premiumAccessAvailable = useRef<boolean | null>(null)
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [unreadChats, setUnreadChats] = useState(0)
  const [notes, setNotes] = useState<Note[]>([])
  const [documents, setDocuments] = useState<AcademicDocument[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [taskSyncQueue, setTaskSyncQueue] = useState<TaskSyncOperation[]>([])
  const [taskSyncReceipts, setTaskSyncReceipts] = useState<TaskSyncReceipt[]>([])
  const [taskSyncOnline, setTaskSyncOnline] = useState(navigator.onLine)
  const [taskSyncError, setTaskSyncError] = useState('')
  const [timetable, setTimetable] = useState<TimetableEntry[]>([])
  const [remindersEnabled, setRemindersEnabled] = useState(false)
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [mastery, setMastery] = useState<Mastery[]>([])
  const [activityOverviews, setActivityOverviews] = useState<ActivityOverview[]>([])
  const [learningAccess, setLearningAccess] = useState<LearningAccess>({ teacherLinkRequired: false, teacherLinked: false, classes: [] })
  const [memberships, setMemberships] = useState<InstitutionMembership[]>([])
  const [educationExperience, setEducationExperience] = useState<EducationExperience | null>(null)
  const [videoTopic, setVideoTopic] = useState('')
  const [activeRole, setActiveRole] = useState<Role>('student')
  const [hasClassTeacherAssignment, setHasClassTeacherAssignment] = useState(false)
  const studentChatDisabled = activeRole === 'student' && memberships.some((membership) => membership.student_chat_enabled === 0)
  const [superAdminContext, setSuperAdminContext] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState<'subject' | 'note' | 'task' | 'exam' | 'timetable' | null>(null)
  const firedReminders = useRef(new Set<string>())
  const sessionAnimationTimer = useRef<number | null>(null)
  const toastTimer = useRef<number | null>(null)
  const toastSequence = useRef(0)
  const taskSyncQueueRef = useRef<TaskSyncOperation[]>([])
  const taskSyncLock = useRef(false)
  const taskSyncDeviceId = useRef('')
  const taskSyncUserId = useRef<string | null>(null)
  const taskSyncQueueReadable = useRef(true)
  const flushTaskSyncQueueRef = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    pageScrollRef.current?.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }, [page, activeRole])
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const handleNotificationNavigation = (event: MessageEvent<{ type?: string; page?: string }>) => {
      if (event.data?.type === 'NAVIGATE' && ['chats', 'timetable'].includes(event.data.page || '')) {
        setPage(event.data.page as string)
        setMobileNav(false)
      }
    }
    navigator.serviceWorker.addEventListener('message', handleNotificationNavigation)
    return () => navigator.serviceWorker.removeEventListener('message', handleNotificationNavigation)
  }, [])

  useEffect(() => {
    if (!user || !['student', 'teacher', 'lecturer', 'tutor'].includes(activeRole)
      || (activeRole === 'student' && studentChatDisabled)
      || (activeRole === 'student' && learningAccess.teacherLinkRequired && !learningAccess.teacherLinked)) {
      setUnreadChats(0)
      return
    }
    let active = true
    const refreshUnread = () => API<{ unread: number }>('/chat/unread')
      .then(({ unread }) => { if (active) setUnreadChats(unread) })
      .catch((error) => { if (active) console.error('Could not refresh chat notifications:', error) })
    void refreshUnread()
    const timer = window.setInterval(refreshUnread, 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [user, activeRole, learningAccess, studentChatDisabled])

  useEffect(() => {
    window.desktopTutor?.setIdentity(user?.displayName || '', user?.tutorName || 'Alex', Boolean(user))
  }, [user])
  useEffect(() => window.desktopTutor?.onOpenTutor(() => {
    setPage('tutor')
    setSearch('')
  }), [])
  const notify = useCallback((message: string, kind: ToastKind = 'info') => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    const id = ++toastSequence.current
    setToast({ id, message, kind })
    toastTimer.current = window.setTimeout(() => {
      setToast((current) => current?.id === id ? null : current)
      toastTimer.current = null
    }, 4200)
  }, [])
  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
  }, [])
  const signOut = useCallback((animate = false, name = 'friend') => {
    if (sessionAnimationTimer.current !== null) {
      window.clearTimeout(sessionAnimationTimer.current)
      sessionAnimationTimer.current = null
    }
    const finish = () => {
      void fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch((error) => {
        console.error('Could not complete the sign-out request:', error)
      })
      setSessionAnimation(null)
      setUser(null)
      setDashboard(null)
      setPremiumAccessRestricted(false)
      premiumAccessAvailable.current = null
      setActiveRole('student')
      setSuperAdminContext(false)
      setAuthScreen('login')
    }
    if (animate) {
      setSessionAnimation({ kind: 'exit', name })
      sessionAnimationTimer.current = window.setTimeout(finish, 1250)
      return
    }
    finish()
  }, [])
  const showSystemNotification = useCallback(async (title: string, options: NotificationOptions) => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration()
        if (registration) {
          await registration.showNotification(title, options)
          return
        }
      } catch {
        // Fall back to the page notification API where service-worker notifications are unavailable.
      }
    }
    const notification = new Notification(title, options)
    notification.onclick = () => {
      window.focus()
      if (options.data?.page && ['chats', 'timetable'].includes(options.data.page)) {
        window.location.search = `?page=${encodeURIComponent(options.data.page)}`
      }
      notification.close()
    }
  }, [])
  useEffect(() => () => {
    if (sessionAnimationTimer.current !== null) window.clearTimeout(sessionAnimationTimer.current)
  }, [])
  const refreshData = useCallback(async (allowPremiumRequests = premiumAccessAvailable.current !== false) => {
    try {
      const loadPremiumResource = async <T,>(path: string, fallback: T): Promise<T> => {
        if (!allowPremiumRequests) {
          setPremiumAccessRestricted(true)
          return fallback
        }
        try {
          return await API<T>(path)
        } catch (error) {
          if (error instanceof ApiError && error.status === 402) {
            setPremiumAccessRestricted(true)
            return fallback
          }
          throw error
        }
      }
      const [dashboardData, subjectData, conversationData, noteData, documentData, taskData, timetableData, examData, progressData, health] = await Promise.all([
        API<Dashboard>('/dashboard'), API<{ subjects: Subject[] }>('/subjects'), API<{ conversations: Conversation[] }>('/conversations'),
        API<{ notes: Note[] }>('/notes'), loadPremiumResource('/documents', { documents: [] as AcademicDocument[] }), API<{ tasks: Task[] }>('/tasks'), API<{ entries: TimetableEntry[] }>('/timetable'), loadPremiumResource('/assessments', { assessments: [] as Assessment[] }),
        loadPremiumResource('/progress', { attempts: [] as Attempt[], mastery: [] as Mastery[], activities: [] as ActivityOverview[] }), fetch('/api/health').then((r) => r.json()),
      ])
      setDashboard(dashboardData)
      setSubjects(subjectData.subjects)
      setConversations(conversationData.conversations)
      setNotes(noteData.notes)
      setDocuments(documentData.documents)
      setTasks(taskData.tasks.map((task) => {
        const queuedChange = taskSyncQueueRef.current.find((operation) =>
          operation.entityId === task.id && (operation.status === 'queued' || operation.status === 'syncing'))
        return queuedChange ? { ...task, completed: Number(queuedChange.payload.completed) } : task
      }))
      setTimetable(timetableData.entries)
      setAssessments(examData.assessments)
      setAttempts(progressData.attempts)
      setMastery(progressData.mastery)
      setActivityOverviews(progressData.activities)
      setAiConfigured(Boolean(health.aiConfigured))
      if (allowPremiumRequests) setPremiumAccessRestricted(false)
    } catch (error) {
      if (error instanceof Error && error.message.toLowerCase().includes('session')) signOut()
      else notify(error instanceof Error ? error.message : 'Could not load your learning data.', 'error')
    }
  }, [notify, signOut])
  const persistTaskSyncQueue = useCallback((queue: TaskSyncOperation[]) => {
    if (!user?.id || taskSyncUserId.current !== user.id) throw new Error('Sign in before saving offline study-task changes.')
    localStorage.setItem(`vester-task-sync-${user.id}`, JSON.stringify(queue))
    void writeOfflineRecord(`vester-task-sync-${user.id}`, queue).catch(() => {
      // localStorage is the synchronous fallback and IndexedDB is best-effort durable storage.
    })
    taskSyncQueueRef.current = queue
    setTaskSyncQueue(queue)
  }, [user?.id])
  const refreshTasks = useCallback(async () => {
    const result = await API<{ tasks: Task[] }>('/tasks')
    setTasks(result.tasks)
  }, [])
  const flushTaskSyncQueue = useCallback(async () => {
    if (!user?.id || !navigator.onLine || taskSyncLock.current) return
    const ownerId = user.id
    taskSyncLock.current = true
    setTaskSyncError('')
    try {
      for (const queuedOperation of [...taskSyncQueueRef.current]) {
        if (taskSyncUserId.current !== ownerId) return
        if (queuedOperation.status !== 'queued') continue
        if (queuedOperation.nextAttemptAt && Date.now() < Date.parse(queuedOperation.nextAttemptAt)) continue
        persistTaskSyncQueue(taskSyncQueueRef.current.map((operation) => operation.syncId === queuedOperation.syncId
          ? { ...operation, status: 'syncing', error: undefined }
          : operation))
        try {
          const result = await API<{ operation: { syncId: string; status: string; serverRevision: number | null; conflict: TaskSyncConflict | null } }>(
            '/intelligence/sync',
            request('POST', {
              syncId: queuedOperation.syncId,
              deviceId: queuedOperation.deviceId,
              operation: queuedOperation.operation,
              entityType: queuedOperation.entityType,
              entityId: queuedOperation.entityId,
              baseRevision: queuedOperation.baseRevision,
              payload: queuedOperation.payload,
            }),
          )
          if (taskSyncUserId.current !== ownerId) return
          const serverOperation = result.operation
          if (serverOperation.status === 'applied') {
            const serverRevision = serverOperation.serverRevision
            if (serverRevision !== null) {
              setTasks((current) => current.map((task) => task.id === queuedOperation.entityId
                ? { ...task, completed: Number(queuedOperation.payload.completed), revision: serverRevision }
                : task))
            }
            persistTaskSyncQueue(taskSyncQueueRef.current.filter((operation) => operation.syncId !== queuedOperation.syncId))
          } else if (serverOperation.status === 'conflict' || serverOperation.status === 'rejected') {
            persistTaskSyncQueue(taskSyncQueueRef.current.map((operation) => operation.syncId === queuedOperation.syncId
              ? { ...operation, status: serverOperation.status as 'conflict' | 'rejected', conflict: serverOperation.conflict }
              : operation))
            if (serverOperation.conflict?.current) {
              const currentTask = serverOperation.conflict.current
              setTasks((current) => current.map((task) => task.id === currentTask.id ? { ...task, ...currentTask } : task))
            }
          } else {
            persistTaskSyncQueue(taskSyncQueueRef.current.map((operation) => operation.syncId === queuedOperation.syncId
              ? { ...operation, status: 'queued', error: 'The server has not finished applying this change yet.' }
              : operation))
            break
          }
        } catch (error) {
          const attemptCount = (queuedOperation.attemptCount || 0) + 1
          const delayMs = Math.min(30_000, 1_000 * (2 ** Math.min(attemptCount - 1, 5)))
          persistTaskSyncQueue(taskSyncQueueRef.current.map((operation) => operation.syncId === queuedOperation.syncId
            ? {
              ...operation,
              status: 'queued',
              attemptCount,
              nextAttemptAt: new Date(Date.now() + delayMs).toISOString(),
              error: error instanceof Error ? error.message : 'Could not sync this study task.',
            }
            : operation))
          setTaskSyncError(error instanceof Error ? error.message : 'Could not sync study tasks.')
          break
        }
      }
      await refreshTasks()
      const { operations } = await API<{ operations: TaskSyncReceipt[] }>('/intelligence/sync')
      setTaskSyncReceipts(operations)
      setTaskSyncError('')
    } catch (error) {
      if (taskSyncUserId.current === ownerId) {
        setTaskSyncError(error instanceof Error ? error.message : 'Could not refresh study-task sync status.')
      }
    } finally {
      taskSyncLock.current = false
      if (taskSyncUserId.current !== ownerId && taskSyncUserId.current && navigator.onLine) {
        void flushTaskSyncQueueRef.current()
      }
    }
  }, [persistTaskSyncQueue, refreshTasks, user?.id])
  useEffect(() => {
    flushTaskSyncQueueRef.current = flushTaskSyncQueue
  }, [flushTaskSyncQueue])
  useEffect(() => {
    taskSyncUserId.current = user?.id || null
    if (!user?.id) {
      taskSyncQueueRef.current = []
      taskSyncDeviceId.current = ''
      taskSyncQueueReadable.current = true
      setTaskSyncQueue([])
      setTaskSyncReceipts([])
      setTaskSyncError('')
      return
    }
    taskSyncQueueRef.current = []
    taskSyncQueueReadable.current = false
    setTaskSyncQueue([])
    try {
      const deviceKey = `vester-task-sync-device-${user.id}`
      let deviceId = localStorage.getItem(deviceKey)
      if (!deviceId) {
        deviceId = crypto.randomUUID()
        localStorage.setItem(deviceKey, deviceId)
      }
      taskSyncDeviceId.current = deviceId
      const serializedQueue = localStorage.getItem(`vester-task-sync-${user.id}`)
      const restoredQueue: TaskSyncOperation[] = serializedQueue ? JSON.parse(serializedQueue) : []
      if (!Array.isArray(restoredQueue) || restoredQueue.some((operation) =>
        !operation || typeof operation.syncId !== 'string' || typeof operation.entityId !== 'string' ||
        typeof operation.baseRevision !== 'number' || typeof operation.payload?.completed !== 'boolean')) {
        throw new Error('The saved study-task sync queue is unreadable. It has not been removed.')
      }
      const recoveredQueue = restoredQueue.map((operation) => operation.status === 'syncing'
        ? { ...operation, status: 'queued' as const }
        : operation)
      taskSyncQueueRef.current = recoveredQueue
      taskSyncQueueReadable.current = true
      setTaskSyncQueue(recoveredQueue)
      setTaskSyncError('')
    } catch (error) {
      setTaskSyncError(error instanceof Error ? error.message : 'Could not read the saved study-task sync queue.')
    }
    if (!localStorage.getItem(`vester-task-sync-${user.id}`)) {
      void readOfflineRecord(`vester-task-sync-${user.id}`).then((storedQueue) => {
        if (!Array.isArray(storedQueue) || taskSyncUserId.current !== user.id) return
        if (storedQueue.some((operation) =>
          !operation || typeof operation.syncId !== 'string' || typeof operation.entityId !== 'string' ||
          typeof operation.baseRevision !== 'number' || typeof operation.payload?.completed !== 'boolean')) return
        const recoveredQueue = storedQueue.map((operation) => operation.status === 'syncing'
          ? { ...operation, status: 'queued' as const }
          : operation)
        localStorage.setItem(`vester-task-sync-${user.id}`, JSON.stringify(recoveredQueue))
        taskSyncQueueRef.current = recoveredQueue
        taskSyncQueueReadable.current = true
        setTaskSyncQueue(recoveredQueue)
        setTaskSyncError('')
      }).catch(() => {})
    }
    setTaskSyncOnline(navigator.onLine)
    const updateReceipts = () => {
      void API<{ operations: TaskSyncReceipt[] }>('/intelligence/sync')
        .then(({ operations }) => setTaskSyncReceipts(operations))
        .catch((error) => setTaskSyncError(error instanceof Error ? error.message : 'Could not load sync history.'))
    }
    const handleOnline = () => {
      setTaskSyncOnline(true)
      void flushTaskSyncQueueRef.current()
    }
    const handleOffline = () => setTaskSyncOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    if (navigator.onLine) {
      updateReceipts()
      void flushTaskSyncQueueRef.current()
    }
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [user?.id])
  const toggleStudyTask = useCallback(async (task: Task) => {
    if (!user?.id || taskSyncUserId.current !== user.id || !taskSyncDeviceId.current) {
      notify('Sign in before changing study-task completion.', 'error')
      return
    }
    if (!taskSyncQueueReadable.current) {
      notify('The saved study-task sync queue could not be read, so this change was not saved.', 'error')
      return
    }
    if (taskSyncQueueRef.current.some((operation) => operation.entityId === task.id)) {
      notify('This study task already has a change waiting to sync or resolve.', 'info')
      return
    }
    const operation: TaskSyncOperation = {
      syncId: crypto.randomUUID(),
      deviceId: taskSyncDeviceId.current,
      operation: 'set_completed',
      entityType: 'task',
      entityId: task.id,
      taskTitle: task.title,
      baseRevision: task.revision,
      payload: { completed: !task.completed },
      status: 'queued',
    }
    try {
      persistTaskSyncQueue([...taskSyncQueueRef.current, operation])
      setTasks((current) => current.map((item) => item.id === task.id
        ? { ...item, completed: Number(operation.payload.completed) }
        : item))
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save this study-task change on this device.', 'error')
      return
    }
    if (navigator.onLine) {
      await flushTaskSyncQueue()
      const waiting = taskSyncQueueRef.current.find((item) => item.syncId === operation.syncId)
      if (!waiting) notify(operation.payload.completed ? 'Study task completed.' : 'Study task reopened.', 'success')
      else if (waiting.status === 'conflict' || waiting.status === 'rejected') notify('This study-task change needs your attention in the planner.', 'info')
      else notify('Study-task change saved on this device and waiting to sync.', 'info')
    } else {
      notify('Study-task change saved on this device. It will sync when you are online.', 'info')
    }
  }, [flushTaskSyncQueue, notify, persistTaskSyncQueue, user?.id])
  const resolveTaskSync = useCallback(async (syncId: string, resolution: 'keep_local' | 'use_server') => {
    const operation = taskSyncQueueRef.current.find((item) => item.syncId === syncId)
    if (!operation) return
    if (resolution === 'keep_local') {
      const currentTask = operation.conflict?.current
      if (!currentTask) {
        notify('The current server version is unavailable, so this change cannot be retried safely.', 'error')
        return
      }
      const retry: TaskSyncOperation = {
        ...operation,
        syncId: crypto.randomUUID(),
        baseRevision: currentTask.revision,
        status: 'queued',
        conflict: undefined,
        error: undefined,
      }
      try {
        persistTaskSyncQueue(taskSyncQueueRef.current.map((item) => item.syncId === syncId ? retry : item))
        setTasks((current) => current.map((task) => task.id === retry.entityId
          ? { ...task, completed: Number(retry.payload.completed) }
          : task))
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not save the conflict resolution.', 'error')
        return
      }
      if (navigator.onLine) await flushTaskSyncQueue()
      return
    }
    try {
      persistTaskSyncQueue(taskSyncQueueRef.current.filter((item) => item.syncId !== syncId))
      await refreshTasks()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not use the current server version.', 'error')
    }
  }, [flushTaskSyncQueue, notify, persistTaskSyncQueue, refreshTasks])
  useEffect(() => {
    if (!user || activeRole !== 'student' || page !== 'progress' || premiumAccessRestricted) return
    let active = true
    const refreshActivities = () => API<{ activities: ActivityOverview[] }>('/progress')
      .then((result) => { if (active) setActivityOverviews(result.activities) })
      .catch((error) => { if (active) console.error('Could not refresh learner activity overviews:', error) })
    void refreshActivities()
    const timer = window.setInterval(refreshActivities, 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [user?.id, activeRole, page, premiumAccessRestricted])
  const refreshAccess = useCallback(async (preferredRole?: Role) => {
    const result = await API<{
      memberships?: InstitutionMembership[]
      learningAccess?: LearningAccess
      user?: Pick<User, 'educationSector'>
      subscription?: { state?: string }
      aiAccess?: { mode?: string; unrestricted?: boolean; trialDays?: number }
      experience?: EducationExperience
    }>('/access')
    if (!result || typeof result !== 'object') {
      throw new Error('The server returned an invalid account access response. Please try again.')
    }
    const currentMemberships = Array.isArray(result.memberships) ? result.memberships : []
    let currentLearningAccess = result.learningAccess
    if (currentLearningAccess) {
      if (
        typeof currentLearningAccess.teacherLinkRequired !== 'boolean'
        || typeof currentLearningAccess.teacherLinked !== 'boolean'
        || !Array.isArray(currentLearningAccess.classes)
      ) {
        throw new Error('The server returned invalid school access settings. Please try again.')
      }
    } else {
      const schoolSectors = new Set(['early_childhood', 'primary', 'secondary'])
      const requiresTeacherLink = schoolSectors.has(result.user?.educationSector || '')
        || currentMemberships.some((membership) => schoolSectors.has(membership.institution_education_sector || ''))
      currentLearningAccess = { teacherLinkRequired: requiresTeacherLink, teacherLinked: false, classes: [] }
      if (requiresTeacherLink) {
        try {
          const legacyAccess = await API<LearningAccess>('/school/link-status')
          if (
            typeof legacyAccess.teacherLinkRequired === 'boolean'
            && typeof legacyAccess.teacherLinked === 'boolean'
            && Array.isArray(legacyAccess.classes)
          ) {
            currentLearningAccess = legacyAccess
          }
        } catch (error) {
          if (!(error instanceof Error) || !/does not exist|not found/i.test(error.message)) throw error
        }
      }
    }
    setMemberships(currentMemberships)
    setEducationExperience(result.experience || null)
    setLearningAccess(currentLearningAccess)
    const subscriptionState = result.subscription?.state
    const premiumAccess = result.aiAccess?.unrestricted === true
      ? true
      : typeof subscriptionState === 'string'
        ? ['TRIAL_ACTIVE', 'ACTIVE'].includes(subscriptionState)
        : null
    premiumAccessAvailable.current = premiumAccess
    setPremiumAccessRestricted(premiumAccess === false)
    const availableRoles = [...new Set(currentMemberships.map((membership) => membership.role as Role))]
    const rolePriority: Role[] = ['super_admin', 'administrator', 'registrar', 'admissions_officer', 'finance_officer', 'safeguarding_officer', 'content_manager', 'teacher', 'lecturer', 'tutor', 'parent', 'student']
    const highestAssignedRole = rolePriority.find((role) => availableRoles.includes(role))
    setSuperAdminContext(availableRoles.includes('super_admin'))
    setActiveRole((current) => availableRoles.includes('super_admin')
      ? 'super_admin'
      : preferredRole && availableRoles.includes(preferredRole)
        ? preferredRole
        : current !== 'student' && availableRoles.includes(current)
          ? current
          : highestAssignedRole || 'student')
    return { learningAccess: currentLearningAccess, premiumAccess }
  }, [])
  const refreshLearningAccess = useCallback(async () => {
    const access = await refreshAccess()
    if (!access.learningAccess.teacherLinkRequired || access.learningAccess.teacherLinked) await refreshData(access.premiumAccess !== false)
  }, [refreshAccess, refreshData])

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
    localStorage.setItem('tutor-theme', darkMode ? 'dark' : 'light')
  }, [darkMode])
  useEffect(() => {
    localStorage.setItem('vester-sidebar-collapsed', String(sidebarCollapsed))
  }, [sidebarCollapsed])
  useEffect(() => {
    if (['/verify-email', '/reset-password', '/forgot-password'].includes(window.location.pathname)) {
      setChecking(false)
      return
    }
    API<{ user: User }>('/me').then(async ({ user: current }) => {
      const access = await refreshAccess()
      setUser(current)
      if (!access.learningAccess.teacherLinkRequired || access.learningAccess.teacherLinked) await refreshData(access.premiumAccess !== false)
    }).catch((error) => {
      signOut()
      if (error instanceof Error && !/sign in|session/i.test(error.message)) {
        setAuthScreen('login')
        setAuthError(error.message)
      }
    }).finally(() => setChecking(false))
  }, [refreshData, signOut])
  useEffect(() => {
    if (!user) {
      setRemindersEnabled(false)
      return
    }
    setRemindersEnabled(localStorage.getItem(`tutor-reminders-${user.id}`) === 'on')
  }, [user])
  useEffect(() => {
    if (!user || !['teacher', 'lecturer', 'tutor'].includes(activeRole)) {
      setHasClassTeacherAssignment(false)
      return
    }
    let active = true
    API<{ classes: InstitutionClass[] }>('/teacher/classes')
      .then(({ classes: assignedClasses }) => {
        if (active) setHasClassTeacherAssignment(assignedClasses.length > 0)
      })
      .catch((error) => {
        console.error('Could not check class-teacher access:', error)
        if (active) setHasClassTeacherAssignment(false)
      })
    return () => { active = false }
  }, [user?.id, activeRole])
  useEffect(() => {
      if (!hasClassTeacherAssignment && ['teacher', 'lecturer', 'tutor'].includes(activeRole)
        && classTeacherOnlyPages.has(page)) setPage('dashboard')
  }, [hasClassTeacherAssignment, activeRole, page])
  useEffect(() => {
    if (!user || !remindersEnabled || !timetable.length) return
    const checkReminders = () => {
      const now = eastAfricaClock()
      for (const entry of timetable) {
        const daysUntil = (entry.weekday - now.getUTCDay() + 7) % 7
        const [hour, minute] = entry.start_time.split(':').map(Number)
        const startsAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntil, hour, minute))
        if (startsAt <= now) startsAt.setUTCDate(startsAt.getUTCDate() + 7)
        const reminderAt = new Date(startsAt.getTime() - entry.reminder_minutes * 60_000)
        if (now < reminderAt || now.getTime() > startsAt.getTime() + 60_000) continue
        const key = `${entry.id}:${startsAt.toDateString()}`
        if (firedReminders.current.has(key)) continue
        firedReminders.current.add(key)
        const minutes = Math.ceil((startsAt.getTime() - now.getTime()) / 60_000)
        const detail = entry.entry_type === 'rest'
          ? `${entry.title} starts ${minutes <= 1 ? 'now' : `in ${minutes} minutes`}. Take a moment to recharge.`
          : `${entry.title}${entry.subject_name ? ` · ${entry.subject_name}` : ''} starts ${minutes <= 1 ? 'now' : `in ${minutes} minutes`}.`
        notify(detail)
        if ('Notification' in window && Notification.permission === 'granted') {
          void showSystemNotification(entry.entry_type === 'rest' ? 'Time for a break' : 'Your class is coming up', {
            body: detail,
            tag: key,
            icon: '/robot.svg',
            data: { page: 'timetable' },
          })
        }
      }
      if (firedReminders.current.size > 200) firedReminders.current.clear()
    }
    checkReminders()
    const timer = window.setInterval(checkReminders, 15_000)
    return () => window.clearInterval(timer)
  }, [user, timetable, remindersEnabled, notify, showSystemNotification])

  const handleAuth = async (email: string, password: string, mode: 'login' | 'register', displayName = '', role = 'student') => {
    setLoading(true)
    setAuthError('')
    try {
      const result = await API<{ user: User; role?: Role; emailVerificationMessage?: string }>(`/auth/${mode}`, request('POST', { email, password, displayName, role }))
      const access = await refreshAccess(mode === 'register' ? result.role : undefined)
      setUser(result.user)
      setAuthScreen('welcome')
      if (mode === 'login') {
        if (sessionAnimationTimer.current !== null) window.clearTimeout(sessionAnimationTimer.current)
        setSessionAnimation({ kind: 'welcome', name: result.user.displayName || 'learner' })
        sessionAnimationTimer.current = window.setTimeout(() => {
          setSessionAnimation(null)
          sessionAnimationTimer.current = null
        }, 2300)
      }
      if (!access.learningAccess.teacherLinkRequired || access.learningAccess.teacherLinked) {
        await refreshData(access.premiumAccess !== false)
      }
      notify(mode === 'register'
        ? result.emailVerificationMessage || 'Your account was created.'
        : `Welcome back${result.user.displayName ? `, ${result.user.displayName}` : ''}.`, 'success')
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not sign in.')
    } finally { setLoading(false) }
  }
  const navigate = (next: string) => { setPage(next); setMobileNav(false); setSearch('') }
  const educatorNavigation = hasClassTeacherAssignment ? teacherNavGroups : teacherNavGroups
    .map((group) => ({ ...group, items: group.items.filter((item) => !classTeacherOnlyPages.has(item.id)) }))
    .filter((group) => group.items.length > 0)
  const visibleNavGroups = ['teacher', 'lecturer', 'tutor'].includes(activeRole)
    ? educatorNavigation
    : activeRole === 'parent'
      ? parentNavGroups
      : activeRole === 'content_manager'
        ? contentManagerNavGroups
      : activeRole === 'super_admin'
        ? superAdminNavGroups
        : activeRole === 'finance_officer'
          ? financeNavGroups
          : activeRole === 'safeguarding_officer'
            ? safeguardingNavGroups
            : institutionAdminRoles.includes(activeRole)
              ? adminNavGroups
              : activeRole === 'student' && educationExperience?.showInstitutionalUnits
                ? higherEducationNavGroups
                : navGroups
  const assignedRoles = new Set(memberships.map((membership) => membership.role as Role))
  const assignedPortalPages = rolePageOptions.flatMap((option) => {
    const role = option.roles.find((candidate) => assignedRoles.has(candidate))
    return role ? [{ ...option, role }] : []
  })

  const authLinkMode = window.location.pathname === '/verify-email'
    ? 'verify'
    : window.location.pathname === '/reset-password'
      ? 'reset'
      : window.location.pathname === '/forgot-password'
        ? 'forgot'
        : null
  if (authLinkMode) return <AuthLinkPage mode={authLinkMode} />
  if (checking) return <div className="boot-screen"><div className="brand-mark"><GraduationCap size={24} /></div><div className="loader-ring" /><span>Getting your learning space ready</span></div>
  if (!user) return <><AuthScreen screen={authScreen} setScreen={(screen) => { setAuthError(''); setAuthScreen(screen) }} error={authError} onSubmit={handleAuth} loading={loading} />{sessionAnimation && <SessionAnimation kind={sessionAnimation.kind} name={sessionAnimation.name} />}</>
  const restrictedAiPage = activeRole !== 'super_admin' && premiumAccessRestricted && aiGeneratedServicePages.has(page)

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`} onKeyDown={(event) => {
      if (event.key === 'Escape' && mobileNav) setMobileNav(false)
    }}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      {sessionAnimation && <SessionAnimation kind={sessionAnimation.kind} name={sessionAnimation.name} />}
      {mobileNav && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`} id="primary-sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark"><GraduationCap size={21} strokeWidth={2.2} /></div>
          <div className="brand-copy"><strong>Vester<span> Tutor AI</span></strong><small>YOUR LEARNING, ELEVATED</small></div>
          <button
            className="icon-btn sidebar-collapse-toggle"
            type="button"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarCollapsed}
            aria-controls="primary-sidebar"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          ><ChevronLeft size={18} /></button>
          <button className="icon-btn sidebar-close" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <button className="workspace-picker" onClick={() => navigate('settings')} title="Edit your education and programme">
          <span className="university-mark"><GraduationCap size={16} /></span>
          <span className="workspace-label"><strong>{user.university || 'My university'}</strong><small>{user.programme || `${portalRoles.find((item) => item.value === activeRole)?.label || 'Student'} workspace`}</small></span>
          <ChevronDown size={15} />
        </button>
        {assignedPortalPages.length > 0 && <div className="workspace-role-switcher" aria-label="Assigned role pages">
          {assignedPortalPages.map(({ label, role, roles: assignedTo, icon: Icon }) => (
            <button
              type="button"
              key={label}
              className={assignedTo.includes(activeRole) ? 'workspace-role-active' : ''}
              aria-current={assignedTo.includes(activeRole) ? 'page' : undefined}
              aria-label={label}
              title={label}
              onClick={() => { setActiveRole(role); setPage('dashboard'); setMobileNav(false) }}
            >
              <Icon size={15} /><span>{label}</span>
            </button>
          ))}
        </div>}
        <nav className="primary-nav" aria-label="Primary">
          {visibleNavGroups.map((group) => (
            <section key={group.heading} className="nav-group">
              <p className="nav-heading">{group.heading}</p>
              {group.items.map(({ id, label, icon: Icon, ...rest }) => (
                id === 'chats' && activeRole === 'student' && (studentChatDisabled || (learningAccess.teacherLinkRequired && !learningAccess.teacherLinked))
                  ? null
                  :
                <button key={id} onClick={() => navigate(id)} className={`nav-link ${page === id ? 'nav-active' : ''}`} aria-current={page === id ? 'page' : undefined} aria-label={label} title={label}>
                  <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
                  {'badge' in rest && typeof rest.badge === 'string' && <span className="nav-badge">{rest.badge}</span>}
                  {id === 'chats' && unreadChats > 0 && <span className="nav-badge chat-nav-badge">{unreadChats > 99 ? '99+' : unreadChats}</span>}
                </button>
              ))}
            </section>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {!institutionAdminRoles.includes(activeRole) && activeRole !== 'super_admin' && <div className="study-tip"><div className="tip-icon"><BookOpen size={16} /></div><strong>A little progress adds up.</strong><p>Every focused session brings your goals closer.</p><button onClick={() => navigate('planner')}>Plan a study session <ArrowRight size={13} /></button></div>}
          <div className="profile-menu">
            <div className={`avatar ${user.profileImageData ? 'avatar-photo' : ''}`}>{user.profileImageData ? <img src={user.profileImageData} alt="" /> : initials(user.displayName || user.email)}</div>
            <div className="profile-identity"><strong>{user.displayName || 'Your profile'}</strong><span>{portalRoles.find((item) => item.value === activeRole)?.label || 'Personal account'}</span></div>
            <button className="icon-btn logout-btn" onClick={() => signOut(true, user.displayName || 'friend')} title="Sign out" aria-label="Sign out"><LogOut size={16} /><span className="logout-label">Sign out</span></button>
          </div>
        </div>
      </aside>
      <main className="main-panel" id="main-content" tabIndex={-1}>
        <header className="topbar">
          <div className="topbar-title"><button className="icon-btn mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open menu" aria-expanded={mobileNav} aria-controls="primary-sidebar"><Menu size={20} /></button>          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{page === 'dashboard' && activeRole !== 'student' ? `${portalRoles.find((item) => item.value === activeRole)?.label || 'Workspace'} dashboard` : pageTitles[page]}</strong></div></div>
          <div className="topbar-actions">{activeRole === 'student' && <div className="searchbox"><Search size={16} /><input aria-label="Search notes" placeholder="Search your notes..." value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') navigate('notes') }} /><kbd>↵</kbd></div>}<span className="topbar-divider" /><button className="icon-btn theme-toggle" onClick={() => setDarkMode((value) => !value)} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>{darkMode ? <Sun size={18} /> : <Moon size={18} />}</button><button className="help-button" onClick={() => notify('Visit your role dashboard or Settings to review your available tools.')}><CircleHelp size={17} /><span>Help</span></button><button className={`avatar avatar-small ${user.profileImageData ? 'avatar-photo' : ''}`} onClick={() => navigate('settings')} aria-label="Your profile" title="Your profile">{user.profileImageData ? <img src={user.profileImageData} alt="" /> : initials(user.displayName || user.email)}</button></div>
        </header>
        <div className={`page-scroll ${page === 'dashboard' ? 'dashboard-scroll' : ''}`} ref={pageScrollRef}>
          {page === 'dashboard' && <div className="dashboard-backdrop" aria-hidden="true">
            <span className="dashboard-backdrop-scene dashboard-backdrop-scene-one" />
            <span className="dashboard-backdrop-scene dashboard-backdrop-scene-two" />
            <span className="dashboard-backdrop-scene dashboard-backdrop-scene-three" />
            <img className="dashboard-backdrop-robot" src="/robot.svg" alt="" />
          </div>}
          <div className="page-content" key={page}>
          {restrictedAiPage && <AIServiceAccessGate onNavigate={navigate} />}
          {premiumAccessRestricted && activeRole === 'student' && !restrictedAiPage && !['billing', 'payments'].includes(page) && <section className="premium-access-banner panel" role="status"><ShieldAlert size={20} /><div><strong>Your AI trial has ended</strong><p>AI tutor, AI classrooms, virtual labs, generated exams, class CATs and chat are paused. Your notes, planner, library, study videos, billing and academic rewards remain available.</p></div><Button variant="secondary" onClick={() => navigate('payments')}>Choose a plan <ArrowRight size={14} /></Button></section>}
          {activeRole === 'student' && (!taskSyncOnline || taskSyncQueue.length > 0 || Boolean(taskSyncError)) && <section className="task-sync-banner panel" role="status">
            <Activity size={19} />
            <div><strong>{!taskSyncOnline ? 'You’re offline' : taskSyncQueue.some((operation) => operation.status === 'conflict' || operation.status === 'rejected') ? 'Study-task changes need attention' : taskSyncQueue.length ? 'Study-task changes are waiting to sync' : 'Study-task sync needs attention'}</strong>
              <p>{!taskSyncOnline
                ? 'Only study-task completion can be saved on this device for later sync. Exams, payments and other changes still need a connection.'
                : taskSyncQueue.length
                  ? `${taskSyncQueue.length} study-task ${taskSyncQueue.length === 1 ? 'change is' : 'changes are'} on this device. Review sync status in your planner.`
                  : taskSyncError}</p>
            </div>
            <Button variant="secondary" onClick={() => navigate('planner')}>Review sync</Button>
          </section>}
          {page === 'dashboard' && (activeRole === 'super_admin' ? <SuperAdminPage section="overview" /> : activeRole === 'student' ? <>{superAdminContext && <div className="super-admin-return"><Button variant="secondary" onClick={() => { setActiveRole('super_admin'); setPage('dashboard') }}>Return to super admin</Button></div>}<details className="dashboard-disclosure daily-motivation-disclosure"><summary><span>DAILY MOTIVATION</span><strong>Open your daily learning note</strong></summary><DailyMotivation user={user} tasks={tasks} attempts={attempts} ready={Boolean(dashboard) || (learningAccess.teacherLinkRequired && !learningAccess.teacherLinked)} canAutoPlay={!sessionAnimation} /></details>{learningAccess.teacherLinkRequired && !learningAccess.teacherLinked ? <><StudentConnectionsPanel learningAccess={learningAccess} memberships={memberships} onRefreshAccess={refreshLearningAccess} /><RewardsDashboardCard audience="student" onNavigate={navigate} /></> : <><DashboardPage user={user} data={dashboard} tasks={tasks} attempts={attempts} mastery={mastery} pendingTaskIds={taskSyncQueue.map((operation) => operation.entityId)} onNavigate={navigate} onCreateSubject={() => setModal('subject')} onOpenVideos={(topic) => { setVideoTopic(topic); navigate('videos') }} onToggleTask={toggleStudyTask} />{learningAccess.teacherLinkRequired && <StudentConnectionsPanel learningAccess={learningAccess} memberships={memberships} onRefreshAccess={refreshLearningAccess} />}</>}</> : ['administrator', 'registrar', 'admissions_officer', 'finance_officer', 'safeguarding_officer'].includes(activeRole) ? <AdminDashboardPage role={activeRole} requesterId={user.id} onNavigate={navigate} /> : <RoleDashboardPage role={activeRole} onNavigate={navigate} onRoleChange={superAdminContext ? setActiveRole : undefined} />)}
          {page === 'dashboard' && <DashboardExperienceLinks
            role={activeRole}
            memberships={memberships}
            onNavigate={navigate}
            premiumAccessRestricted={premiumAccessRestricted}
            studentChatDisabled={studentChatDisabled}
          />}
          {page === 'teacher-command' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherCommandCentre onNavigate={navigate} />}
          {page === 'teacher-productivity' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherProductivityPage onNotify={notify} />}
          {page === 'teacher-lessons' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherLessonStudio onNotify={notify} />}
          {page === 'ai-classroom' && ['student', 'teacher', 'lecturer', 'tutor'].includes(activeRole) && !restrictedAiPage && <Suspense fallback={<LazyPageFallback label="Opening the Vester AI classroom…" />}><AiClassroomPage api={API} userId={user.id} role={activeRole as 'student' | 'teacher' | 'lecturer' | 'tutor'} onNotify={notify} /></Suspense>}
          {page === 'teacher-parent-messages' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherParentMessagesPage onNotify={notify} />}
          {page === 'parent-messages' && activeRole === 'parent' && <GuardianMessagesPage />}
          {page === 'classroom-pulses' && ['student', 'teacher', 'lecturer', 'tutor'].includes(activeRole) && <ClassroomPulsePage isTeacher={activeRole !== 'student'} onNotify={notify} />}
          {page === 'teacher-growth' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherGrowthPage onNotify={notify} />}
          {page === 'teacher-shared-resources' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherSharedResourcesPage onNotify={notify} />}
          {page === 'teacher-lab-assignments' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherLabAssignmentsPage onNotify={notify} />}
          {page === 'practical-catalogue' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherPracticalCataloguePage onNotify={notify} />}
          {page === 'practical-catalogue' && ['administrator', 'registrar', 'content_manager', 'super_admin'].includes(activeRole) && <PracticalCatalogueManagementPage role={activeRole} memberships={memberships} onNotify={notify} />}
          {page === 'student-lab-assignments' && activeRole === 'student' && <StudentLabAssignmentsPage onNotify={notify} onNavigate={navigate} />}
          {activeRole === 'super_admin' && page.startsWith('super-') && <SuperAdminPage section={page.slice('super-'.length)} />}
          {page === 'admin-reports' && institutionAdminRoles.includes(activeRole) && <AdminDashboardPage role={activeRole} requesterId={user.id} onNavigate={navigate} />}
          {page === 'institutions' && (activeRole === 'super_admin' ? <SuperAdminPage section="institutions" /> : <InstitutionPage onError={notify} />)}
          {page === 'tutor' && !institutionAdminRoles.includes(activeRole) && activeRole !== 'super_admin' && !restrictedAiPage && <TutorPage user={user} conversations={conversations} subjects={subjects} onRefresh={refreshData} onError={notify} />}
          {page === 'chats' && ['student', 'teacher', 'lecturer', 'tutor'].includes(activeRole) && !restrictedAiPage && (studentChatDisabled ? <section className="panel chat-restriction-notice"><ShieldAlert size={20} /><div><span className="eyebrow">STUDENT CHAT RESTRICTED</span><h2>Chat is disabled by your institution</h2><p>Your institution administrator has temporarily turned off student chat. Contact your school if you need access restored.</p></div></section> : <Suspense fallback={<LazyPageFallback label="Loading class chats…" />}><ChatPage api={API} userId={user.id} onError={notify} showNotification={showSystemNotification} /></Suspense>)}
          {page === 'subjects' && (activeRole === 'super_admin' ? <SuperAdminPage section="academic" /> : institutionAdminRoles.includes(activeRole) ? <InstitutionPage onError={notify} /> : activeRole === 'student' && <SubjectsPage subjects={subjects} onAdd={() => setModal('subject')} onDelete={async (id) => { try { await API(`/subjects/${id}`, request('DELETE')); await refreshData(); notify('Subject removed.', 'success') } catch (e) { notify((e as Error).message, 'error') } }} />)}
          {page === 'exams' && !restrictedAiPage && (activeRole === 'super_admin' ? <SuperAdminPage section="academic" /> : institutionAdminRoles.includes(activeRole) ? <AdminDashboardPage role={activeRole} requesterId={user.id} onNavigate={navigate} /> : activeRole === 'student' && <ExamsPage subjects={subjects} assessments={assessments} onGenerate={() => setModal('exam')} onRefresh={refreshData} onError={notify} />)}
          {page === 'notes' && (activeRole === 'super_admin' ? <SuperAdminPage section="audit" /> : institutionAdminRoles.includes(activeRole) ? <InstitutionPage onError={notify} /> : activeRole === 'student' && <NotesPage notes={notes} documents={documents} search={search} onCreate={() => setModal('note')} onRefresh={refreshData} onError={notify} />)}
          {page === 'planner' && activeRole === 'student' && <PlannerPage
            tasks={tasks}
            subjects={subjects}
            onCreate={() => setModal('task')}
            onRefresh={refreshData}
            onError={notify}
            onToggleTask={toggleStudyTask}
            pendingTaskIds={taskSyncQueue.map((operation) => operation.entityId)}
            syncOnline={taskSyncOnline}
            syncQueue={taskSyncQueue}
            syncReceipts={taskSyncReceipts}
            syncError={taskSyncError}
            onRetrySync={() => void flushTaskSyncQueue()}
            onResolveSync={(syncId, resolution) => void resolveTaskSync(syncId, resolution)}
          />}
          {page === 'timetable' && activeRole === 'student' && <TimetablePage entries={timetable} remindersEnabled={remindersEnabled} onRemindersChange={async () => {
            if (remindersEnabled) {
              setRemindersEnabled(false)
              localStorage.setItem(`tutor-reminders-${user.id}`, 'off')
              notify('Class and rest reminders paused.', 'success')
              return
            }
            if (!('Notification' in window)) {
              notify('This browser does not support desktop notifications. In-app reminders still work while the app is open.')
              setRemindersEnabled(true)
              localStorage.setItem(`tutor-reminders-${user.id}`, 'on')
              return
            }
            let permission = Notification.permission
            if (permission === 'default') permission = await Notification.requestPermission()
            if (permission === 'denied') {
              notify('Notifications are blocked for this site. Allow them in browser settings, then try again.', 'error')
              return
            }
            setRemindersEnabled(true)
            localStorage.setItem(`tutor-reminders-${user.id}`, 'on')
            notify('Class and rest reminders are on while this app is open.', 'success')
          }} onAdd={() => setModal('timetable')} onDelete={async (id) => {
            try { await API(`/timetable/${id}`, request('DELETE')); await refreshData(); notify('Timetable entry removed.', 'success') }
            catch (error) { notify((error as Error).message, 'error') }
          }} />}
          {page === 'progress' && (activeRole === 'super_admin' ? <SuperAdminPage section="academic" /> : institutionAdminRoles.includes(activeRole) ? <AdminDashboardPage role={activeRole} requesterId={user.id} onNavigate={navigate} /> : activeRole === 'student' && <ProgressPage attempts={attempts} mastery={mastery} subjects={subjects} metrics={dashboard?.metrics} activities={activityOverviews} />)}
          {page === 'academic-rewards' && !restrictedAiPage && (activeRole === 'teacher' || activeRole === 'lecturer' || activeRole === 'tutor' ? <AcademicRewardsTeacher /> : activeRole === 'student' ? <AcademicRewardsStudent /> : activeRole === 'super_admin' ? <SuperAdminPage section="rewards" /> : null)}
          {page === 'billing' && ['student', 'parent'].includes(activeRole) && <BillingPage initialTab="statement" memberships={memberships} onError={notify} />}
          {page === 'payments' && ['student', 'parent'].includes(activeRole) && <BillingPage initialTab="payment" memberships={memberships} onError={notify} />}
          {page === 'laboratories' && activeRole === 'student' && !restrictedAiPage && <LaboratoriesPage userId={user.id} onNavigate={navigate} />}
          {page === 'library' && activeRole === 'student' && <LibraryPage subjects={subjects} />}
          {page === 'videos' && activeRole === 'student' && <StudyVideosPage subjects={subjects} initialTopic={videoTopic} />}
          {page === 'online-classes' && <OnlineClassesPage isTeacher={['teacher', 'lecturer', 'tutor'].includes(activeRole)} onNotify={notify} />}
          {page === 'assignments' && ['student', 'teacher', 'lecturer', 'tutor'].includes(activeRole) && <AssignmentsPage role={activeRole} onNotify={notify} />}
          {page === 'attendance' && ['teacher', 'lecturer', 'tutor'].includes(activeRole) && <TeacherAttendancePage onNotify={notify} />}
          {page === 'projects' && activeRole === 'student' && <ProjectsResearchPage memberships={memberships} onError={notify} />}
          {page === 'career' && activeRole === 'student' && <CareerIntelligencePage onError={notify} />}
          {page === 'class-cats' && !restrictedAiPage && <ClassCatsPage isTeacher={['teacher', 'lecturer', 'tutor'].includes(activeRole)} />}
          {page === 'finance' && (activeRole === 'super_admin' ? <SuperAdminPage section="finance" /> : <FinancePage role={activeRole} memberships={memberships} onError={notify} />)}
          {page === 'settings' && (activeRole === 'super_admin' ? <SuperAdminPage section="config" /> : institutionAdminRoles.includes(activeRole) ? <InstitutionPage onError={notify} /> : <SettingsPage user={user} role={activeRole} aiConfigured={aiConfigured} onAiConfiguredChange={setAiConfigured} onError={notify} onSave={async (updates) => { const result = await API<{ user: User }>('/profile', request('PATCH', updates)); setUser(result.user); const access = await refreshAccess(); if (!access.learningAccess.teacherLinkRequired || access.learningAccess.teacherLinked) await refreshData(access.premiumAccess !== false); else { setDashboard(null); setSubjects([]); setAttempts([]); setMastery([]) } notify('Your preferences have been saved.', 'success') }} />)}
        </div><footer className="page-footer"><span>Built for curious minds.</span><span>Vester Tutor AI <i>·</i> Learn a little more every day</span></footer></div>
      </main>
      {modal && <Modal onClose={() => setModal(null)}><CreateForm kind={modal} subjects={subjects} onCancel={() => setModal(null)} onSave={async (data) => {
        try {
          if (modal === 'exam') {
            const result = await API<{ assessment: Assessment }>('/assessments/generate', request('POST', data))
            await refreshData()
            setModal(null)
            navigate('exams')
            notify(`Practice assessment created: ${result.assessment.title}`, 'success')
          } else {
            const endpoint = modal === 'subject' ? '/subjects' : modal === 'note' ? '/notes' : modal === 'task' ? '/tasks' : '/timetable'
            await API(endpoint, request('POST', data))
            await refreshData()
            setModal(null)
            notify(modal === 'subject' ? 'Subject added to your workspace.' : modal === 'note' ? 'Note saved.' : modal === 'task' ? 'Study activity added.' : 'Weekly timetable entry saved.', 'success')
          }
        } catch (error) { notify(error instanceof Error ? error.message : 'Could not save your changes.', 'error') }
      }} /></Modal>}
      {page !== 'tutor' && <FloatingTutor user={user} onOpenTutor={() => navigate('tutor')} />}
      {toast && <div key={toast.id} className={`toast toast-${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}>
        {toast.kind === 'success' ? <CheckCircle2 className="toast-status-icon" size={18} aria-hidden="true" /> : <CircleHelp className="toast-status-icon" size={18} aria-hidden="true" />}
        <span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss"><X size={14} /></button>
      </div>}
    </div>
  )
}

const authStories = [
  {
    image: '/auth-students-01.jpg',
    alt: 'A group of university students smiling together outdoors.',
    label: 'LEARN BETTER, TOGETHER',
    heading: 'Big ideas feel brighter when you share them.',
    description: 'Bring your questions. Leave with a little more confidence.',
  },
  {
    image: '/auth-students-02.jpg',
    alt: 'Students enjoying a study session together in a library.',
    label: 'YOUR OWN LEARNING SPACE',
    heading: 'Make every study session count.',
    description: 'Clear explanations and practice, shaped around you.',
  },
  {
    image: '/auth-students-03.jpg',
    alt: 'Students taking part in a classroom lesson.',
    label: 'GROW AT YOUR OWN PACE',
    heading: 'There is always room for an aha moment.',
    description: 'Explore new ideas and keep your learning moving forward.',
  },
]

function AuthScreen({ screen, setScreen, error, onSubmit, loading }: { screen: 'welcome' | 'login' | 'register'; setScreen: (value: 'welcome' | 'login' | 'register') => void; error: string; onSubmit: (email: string, password: string, mode: 'login' | 'register', displayName?: string, role?: string) => Promise<void>; loading: boolean }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('student')
  const [localError, setLocalError] = useState('')
  const [activeStory, setActiveStory] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => setActiveStory((current) => (current + 1) % authStories.length), 6000)
    return () => window.clearInterval(timer)
  }, [])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setLocalError('')
    if (screen === 'register' && password.length < MIN_PASSWORD_LENGTH) { setLocalError(`Your password needs at least ${MIN_PASSWORD_LENGTH} characters.`); return }
    await onSubmit(email, password, screen === 'register' ? 'register' : 'login', name, role)
  }
  return <div className="auth-page auth-main-page">
    <header className="auth-header"><div className="sidebar-brand"><div className="brand-mark"><GraduationCap size={21} /></div><div className="brand-copy"><strong>Vester<span> Tutor AI</span></strong><small>YOUR LEARNING, ELEVATED</small></div></div><button className="auth-header-link" onClick={() => setScreen(screen === 'login' ? 'register' : 'login')}>{screen === 'login' ? 'New here? Create an account' : 'Already learning with us? Sign in'} <ArrowRight size={15} /></button></header>
    <div className="auth-layout">
      <section className="auth-story" aria-label="A look at learning with Vester">
        <div className="auth-story-slides">
          {authStories.map((story, index) => <div className={`auth-story-slide${activeStory === index ? ' is-active' : ''}`} key={story.image} aria-hidden={activeStory !== index}>
            <img src={story.image} alt={story.alt} />
          </div>)}
        </div>
        <div className="auth-story-shade" />
        <div className="auth-story-topline"><span className="auth-story-live-dot" /> YOUR PERSONAL LEARNING GUIDE</div>
        <div className="auth-story-copy" aria-live="polite">
          <span className="auth-story-label">{authStories[activeStory].label}</span>
          <h1>{authStories[activeStory].heading}</h1>
          <p>{authStories[activeStory].description}</p>
        </div>
        <div className="auth-story-bottom">
          <div className="auth-story-note"><span><BookOpen size={17} /></span><div><strong>Learn in your own way</strong><small>Thoughtful support, whenever you need it</small></div></div>
          <div className="auth-story-dots" aria-label="Choose a student photo">
            {authStories.map((story, index) => <button key={story.image} type="button" className={activeStory === index ? 'is-active' : ''} aria-label={`Show photo ${index + 1}: ${story.label.toLowerCase()}`} aria-pressed={activeStory === index} onClick={() => setActiveStory(index)} />)}
          </div>
        </div>
      </section>
      <section className="auth-card-wrap">
        {screen === 'welcome' ? <div className="welcome-card"><div className="welcome-icon"><BookOpen size={22} /></div><span className="eyebrow">A BETTER WAY TO LEARN</span><h2>Make room for<br />that “aha” moment.</h2><p>Set up your personal learning space and meet a tutor who gets how you learn.</p><div className="feature-preview"><div><FileText size={15} /><span><strong>Notes library</strong><small>Upload and search your study materials</small></span></div><div><Target size={15} /><span><strong>Exams & CATs</strong><small>Practise with timed assessments</small></span></div><div><TrendingUp size={15} /><span><strong>Adaptive progress</strong><small>See mastery and your next focus</small></span></div></div><button className="button-primary button-full" onClick={() => setScreen('register')}>Create your free account <ArrowRight size={17} /></button><button className="button-quiet button-full" onClick={() => setScreen('login')}>I already have an account <ArrowUpRight size={15} /></button><div className="welcome-divider"><span />No credit card needed<span /></div><div className="security-note"><ShieldCheck size={14} /> Your account and learning data stay private</div></div> :
          <form className="welcome-card auth-form" onSubmit={submit}><button type="button" className="back-link" onClick={() => setScreen('welcome')}><ArrowLeft size={14} /> Back</button><div className="welcome-icon"><GraduationCap size={22} /></div><span className="eyebrow">{screen === 'register' ? 'YOUR NEXT CHAPTER STARTS HERE' : 'GOOD TO HAVE YOU BACK'}</span><h2>{screen === 'register' ? <>Your learning space<br />starts right here.</> : <>Pick up where<br />you left off.</>}</h2><p>{screen === 'register' ? 'Create an account to make your own personal tutor experience.' : 'Sign in to continue your learning journey.'}</p>{(localError || error) && <div className="form-alert" role="alert">{localError || error}</div>}{screen === 'register' && <><label>Your name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="How should we call you?" autoComplete="name" /></label><label>What is your role?<select value={role} onChange={(e) => setRole(e.target.value)}><option value="student">Student</option><option value="teacher">Teacher / lecturer</option><option value="parent">Parent / guardian</option></select></label></>}<label>Email address<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@university.edu" autoComplete="email" /></label><label>Password<input type="password" required minLength={screen === 'register' ? MIN_PASSWORD_LENGTH : 1} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={screen === 'register' ? 'At least 12 characters' : 'Your password'} autoComplete={screen === 'register' ? 'new-password' : 'current-password'} /></label><button className="button-primary button-full" type="submit" disabled={loading}>{loading ? <span className="button-spinner" /> : <>{screen === 'register' ? 'Create your account' : 'Sign in'} <ArrowRight size={17} /></>}</button><p className="switch-auth">{screen === 'register' ? 'Already have an account?' : 'New to Tutor AI?'} <button type="button" onClick={() => setScreen(screen === 'register' ? 'login' : 'register')}>{screen === 'register' ? 'Sign in' : 'Create one'}</button></p><span className="security-note"><ShieldCheck size={14} /> Your details stay private and secure</span></form>}
        {screen === 'login' && <a className="switch-auth" href="/forgot-password">Forgot your password?</a>}
      </section>
    </div><div className="auth-footer"><span>© 2026 Vester Tutor AI</span><span>Thoughtful learning, designed around you</span></div>
  </div>
}

function AuthLinkPage({ mode }: { mode: 'verify' | 'reset' | 'forgot' }) {
  const token = new URLSearchParams(window.location.search).get('token') || ''
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const title = mode === 'verify' ? 'Verify your email' : mode === 'reset' ? 'Choose a new password' : 'Reset your password'
  const verifyEmail = useCallback(async () => {
    setError('')
    setMessage('')
    setLoading(true)
    try {
      await API('/auth/verify-email', request('POST', { token }))
      setMessage('Your email is verified. Full learning access is now active.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be completed.')
    } finally {
      setLoading(false)
    }
  }, [token])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setMessage('')
    if (mode === 'verify' && !token) {
      setError('This verification link is missing its token. Request a new email and try again.')
      return
    }
    if (mode === 'verify') {
      await verifyEmail()
      return
    }
    if (mode === 'reset' && password !== confirmation) {
      setError('The passwords do not match.')
      return
    }
    setLoading(true)
    try {
      if (mode === 'reset') {
        await API('/auth/password-reset/confirm', request('POST', { token, password }))
        setMessage('Your password has been updated. Sign in with your new password.')
      } else {
        const result = await API<{ message: string }>('/auth/password-reset/request', request('POST', { email }))
        setMessage(result.message)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be completed.')
    } finally {
      setLoading(false)
    }
  }
  return <div className="auth-page">
    <header className="auth-header">
      <a className="sidebar-brand" href="/" aria-label="Vester Tutor AI home">
        <div className="brand-mark"><GraduationCap size={21} /></div>
        <div className="brand-copy"><strong>Vester<span> Tutor AI</span></strong><small>YOUR LEARNING, ELEVATED</small></div>
      </a>
    </header>
    <main className="auth-token-layout">
      <form className="welcome-card auth-form" onSubmit={submit}>
        <div className="welcome-icon"><ShieldCheck size={22} /></div>
        <span className="eyebrow">ACCOUNT SECURITY</span>
        <h2>{title}</h2>
        <p>{mode === 'verify' ? 'Select Verify email to confirm your address. This extra step helps prevent email scanners from using your one-time link.' : mode === 'reset' ? `Choose a secure password with at least ${MIN_PASSWORD_LENGTH} characters.` : 'Enter your email address and we will send reset instructions if an account exists.'}</p>
        {error && <div className="form-alert" role="alert">{error}</div>}
        {message && <div className="form-alert auth-success" role="status">{message}</div>}
        {mode === 'forgot' && <label>Email address<input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>}
        {mode === 'reset' && <>
          <label>New password<input type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <label>Confirm new password<input type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
        </>}
        {!message && <button className="button-primary button-full" type="submit" disabled={loading}>
          {loading ? <span className="button-spinner" /> : mode === 'verify' ? 'Verify email' : mode === 'reset' ? 'Update password' : 'Send reset instructions'}
        </button>}
        <a className="switch-auth" href="/">Return to sign in</a>
      </form>
    </main>
  </div>
}

function SessionAnimation({ kind, name }: { kind: 'welcome' | 'exit'; name: string }) {
  const isWelcome = kind === 'welcome'
  return <div className={`session-overlay ${isWelcome ? 'session-overlay-welcome' : 'session-overlay-exit'}`} role="status" aria-live="polite">
    <div className="session-orb session-orb-one" />
    <div className="session-orb session-orb-two" />
    <div className="session-card">
      <div className="session-illustration" aria-hidden="true">
        {isWelcome
          ? <div className="welcome-learning-art"><BookOpen className="learning-book" size={76} strokeWidth={1.5} /><GraduationCap className="learning-cap" size={42} strokeWidth={1.7} /><CheckCircle2 className="learning-spark learning-spark-one" size={20} /><Target className="learning-spark learning-spark-two" size={15} /></div>
          : <svg className="learner-walker" viewBox="0 0 64 64" fill="none"><circle className="walker-head" cx="30" cy="12" r="6" /><path className="walker-body" d="M30 20v19m0-14-12 9m12-9 12 8" /><path className="walker-leg walker-leg-back" d="m30 39-12 14" /><path className="walker-leg walker-leg-front" d="m30 39 13 13" /><path className="walker-bag" d="M39 25v13h9V27a2 2 0 0 0-2-2h-7Z" /></svg>}
      </div>
      <span className="session-eyebrow">{isWelcome ? 'YOUR NEXT CHAPTER' : 'SESSION COMPLETE'}</span>
      <h2>{isWelcome ? `Welcome back, ${name}.` : `See you soon, ${name}.`}</h2>
      <p>{isWelcome ? 'Your learning space is ready. Let’s make today count.' : 'You’re safely signed out. Keep your curiosity close.'}</p>
      <div className="session-progress" aria-hidden="true"><span /></div>
    </div>
  </div>
}

function RoleDashboardPage({ role: activeRole, onNavigate, onRoleChange }: { role: Role; onNavigate: (page: string) => void; onRoleChange?: (role: Role) => void }) {
  const role = portalRoles.find((item) => item.value === activeRole) || portalRoles[0]
  return <><PageHeading eyebrow="ROLE-BASED DASHBOARD" title={`${role.label} dashboard`} description={`Your workspace is tailored for ${role.description.toLowerCase()}`} action={onRoleChange ? <Button variant="secondary" onClick={() => onRoleChange('super_admin')}>Return to super admin</Button> : undefined} />
    {activeRole === 'parent' && <><GuardianInvitationsPanel /><section className="panel portal-note"><span className="eyebrow">TEACHER COMMUNICATION</span><h3>Messages about your learners</h3><p>Teachers can send updates to your secure parent inbox after accepting your learner’s invitation.</p><Button variant="secondary" onClick={() => onNavigate('parent-messages')}>Open teacher messages <ArrowRight size={14} /></Button></section></>}
    {['teacher', 'lecturer', 'tutor'].includes(activeRole) && <>
      <TeacherCommandCentre onNavigate={onNavigate} compact />
      <details className="dashboard-disclosure">
        <summary><span>TEACHING OVERVIEW</span><strong>Workload, classes and academic rewards</strong></summary>
        <TeacherWorkloadPanel />
        <TeacherClassesPanel />
        <RewardsDashboardCard audience="teacher" onNavigate={onNavigate} />
      </details>
    </>}
    {activeRole === 'content_manager' && <><DashboardWelcome eyebrow="CONTENT WORKSPACE" title="Your content workspace." description="Institution-wide curriculum, document, and question-bank review tools are not currently connected to this role. Your dashboard will show them once your institution enables those workflows." icon={<BookOpen size={23} />} />
      <section className="panel portal-note content-manager-notice"><span className="eyebrow">WORKSPACE STATUS</span><h3>No content review queues are assigned</h3><p>This role does not currently have a dedicated content-review API or queue. Contact your institution administrator to confirm the role assignment and enabled modules.</p></section>
    </>}
  </>
}

function GuardianMessagesPage() {
  type ParentMessage = {
    id: string; subject: string; message: string; sent_at: string; created_at: string
    student_name: string; class_name: string; teacher_name: string; institution_name: string
  }
  const [messages, setMessages] = useState<ParentMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    API<{ messages: ParentMessage[] }>('/guardian/messages')
      .then(({ messages: result }) => { if (active) setMessages(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load teacher messages.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  return <>
    <PageHeading eyebrow="FAMILY INBOX" title="Teacher messages" description="Private updates from teachers about learners who have linked and accepted your parent account." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    {loading ? <section className="panel teacher-command-state" role="status">Loading your inbox…</section>
      : messages.length ? <section className="workflow-list">{messages.map((item) => <article className="panel workflow-card" key={item.id}>
        <div className="workflow-card-heading"><div><span className="eyebrow">{item.student_name} · {item.class_name}</span><h2>{item.subject}</h2></div><time dateTime={item.sent_at}>{formattedDate(item.sent_at)}</time></div>
        <p className="workflow-message">{item.message}</p><small>{item.teacher_name} · {item.institution_name}</small>
      </article>)}</section>
        : <section className="panel connection-hint">No teacher messages yet. Updates will appear here after a teacher sends one to your linked parent account.</section>}
  </>
}

function TeacherParentMessagesPage({ onNotify }: { onNotify: (message: string, kind?: ToastKind) => void }) {
  type Recipient = { student_user_id: string; student_name: string; guardian_user_id: string; guardian_name: string; guardian_email: string }
  type MessageItem = { id: string; student_name: string; guardian_name: string; subject: string; message: string; status: 'draft' | 'sent'; created_at: string; sent_at?: string }
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [messages, setMessages] = useState<MessageItem[]>([])
  const [recipientKey, setRecipientKey] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const loadClassOptions = async () => {
    try {
      const { classes: result } = await API<{ classes: InstitutionClass[] }>('/teacher/classes')
      setClasses(result)
      setClassId((current) => result.some((item) => item.id === current) ? current : result[0]?.id || '')
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load assigned classes.') }
    finally { setLoading(false) }
  }
  const loadClassData = async (targetClassId: string) => {
    if (!targetClassId) { setRecipients([]); setMessages([]); return }
    try {
      const result = await API<{ recipients: Recipient[]; messages: MessageItem[] }>(`/teacher/parent-messages?classId=${encodeURIComponent(targetClassId)}`)
      setRecipients(result.recipients)
      setMessages(result.messages)
      setRecipientKey((current) => result.recipients.some((item) => `${item.student_user_id}:${item.guardian_user_id}` === current)
        ? current : result.recipients[0] ? `${result.recipients[0].student_user_id}:${result.recipients[0].guardian_user_id}` : '')
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load linked parents.') }
  }
  useEffect(() => { void loadClassOptions() }, [])
  useEffect(() => { void loadClassData(classId) }, [classId])
  const saveDraft = async (event: FormEvent) => {
    event.preventDefault()
    const [studentUserId, guardianUserId] = recipientKey.split(':')
    if (!classId || !studentUserId || !guardianUserId || !subject.trim() || !message.trim() || saving) return
    setSaving(true)
    try {
      await API('/teacher/parent-messages', request('POST', { classId, studentUserId, guardianUserId, subject, message }))
      setSubject('')
      setMessage('')
      await loadClassData(classId)
      onNotify('Parent message saved as a draft. Review it before sending.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this message.') }
    finally { setSaving(false) }
  }
  const sendMessage = async (item: MessageItem) => {
    if (!window.confirm(`Send “${item.subject}” to the linked parent inbox? This cannot be undone.`)) return
    try {
      await API(`/teacher/parent-messages/${item.id}`, request('PATCH', { send: true }))
      await loadClassData(classId)
      onNotify('Message sent to the linked parent inbox.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not send this message.') }
  }
  return <>
    <PageHeading eyebrow="FAMILY COMMUNICATION" title="Parent messages" description="Prepare a private update for a guardian with an accepted link to a learner in your assigned class. Sending is a separate, explicit action." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    {loading ? <section className="panel teacher-command-state" role="status">Loading your classes…</section> : <>
      <section className="panel workflow-panel">
        <div className="panel-heading"><div><span className="eyebrow">NEW MESSAGE</span><h3>Prepare a parent update</h3></div><MessageCircle size={18} /></div>
        {!classes.length ? <p className="connection-hint">You need an assigned class before you can message a parent.</p>
          : <form className="teacher-studio-form workflow-form" onSubmit={(event) => void saveDraft(event)}>
            <label>Class<select value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.institution_name}</option>)}</select></label>
            <label>Learner and linked parent<select value={recipientKey} onChange={(event) => setRecipientKey(event.target.value)} required disabled={!recipients.length}>
              {recipients.length ? recipients.map((item) => <option key={`${item.student_user_id}:${item.guardian_user_id}`} value={`${item.student_user_id}:${item.guardian_user_id}`}>{item.student_name} → {item.guardian_name} ({item.guardian_email})</option>) : <option value="">No accepted parent links in this class</option>}
            </select></label>
            <label className="teacher-studio-wide">Subject<input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={180} required /></label>
            <label className="teacher-studio-wide">Message<textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={5} maxLength={5000} required /></label>
            <div className="teacher-studio-wide"><Button type="submit" disabled={saving || !recipients.length}>{saving ? 'Saving…' : 'Save as draft'} <Check size={14} /></Button></div>
          </form>}
      </section>
      <section className="workflow-list">{messages.map((item) => <article className="panel workflow-card" key={item.id}>
        <div className="workflow-card-heading"><div><span className="eyebrow">{item.student_name} · {item.guardian_name}</span><h2>{item.subject}</h2></div><span className={`invitation-status ${item.status === 'sent' ? 'invitation-accepted' : ''}`}>{item.status}</span></div>
        <p className="workflow-message">{item.message}</p>
        {item.status === 'draft' && <Button onClick={() => void sendMessage(item)}>Review and send <Send size={14} /></Button>}
      </article>)}</section>
      {!messages.length && <section className="panel connection-hint">Saved drafts and sent updates for the selected class will appear here.</section>}
    </>}
  </>
}

function ClassroomPulsePage({ isTeacher, onNotify }: { isTeacher: boolean; onNotify: (message: string, kind?: ToastKind) => void }) {
  type Pulse = { id: string; class_id: string; class_name?: string; prompt: string; options: string[]; counts?: number[]; response_count?: number; learnerCount?: number; has_responded?: number; status: 'open' | 'closed'; created_at: string }
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [pulses, setPulses] = useState<Pulse[]>([])
  const [prompt, setPrompt] = useState('')
  const [optionsText, setOptionsText] = useState('I understand\nI need help')
  const [answer, setAnswer] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const load = async (targetClassId?: string) => {
    try {
      if (isTeacher) {
        const selected = targetClassId || classId
        if (!selected) { setPulses([]); return }
        const result = await API<{ pulses: Pulse[]; learnerCount: number }>(`/classroom-pulses?classId=${encodeURIComponent(selected)}`)
        setPulses(result.pulses.map((item) => ({ ...item, learnerCount: result.learnerCount })))
      } else {
        const result = await API<{ pulses: Pulse[] }>('/classroom-pulses/active')
        setPulses(result.pulses)
      }
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load classroom check-ins.') }
    finally { setLoading(false) }
  }
  useEffect(() => {
    if (!isTeacher) { void load(); return }
    API<{ classes: InstitutionClass[] }>('/teacher/classes')
      .then(({ classes: result }) => {
        setClasses(result)
        const first = result[0]?.id || ''
        setClassId(first)
        if (first) void load(first)
        else setLoading(false)
      })
      .catch((reason) => { setError(reason instanceof Error ? reason.message : 'Could not load assigned classes.'); setLoading(false) })
  }, [isTeacher])
  useEffect(() => { if (isTeacher && classId) void load(classId) }, [classId, isTeacher])
  const createPulse = async (event: FormEvent) => {
    event.preventDefault()
    const options = optionsText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
    if (!classId || !prompt.trim() || saving) return
    setSaving(true)
    try {
      await API('/classroom-pulses', request('POST', { classId, prompt, options }))
      setPrompt('')
      await load(classId)
      onNotify('Class check-in is open for learners.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not open this check-in.') }
    finally { setSaving(false) }
  }
  const submitAnswer = async (pulse: Pulse, optionIndex: number) => {
    try {
      await API(`/classroom-pulses/${pulse.id}/respond`, request('POST', { optionIndex }))
      setAnswer((current) => ({ ...current, [pulse.id]: optionIndex }))
      await load()
      onNotify('Your response was recorded.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not record your response.') }
  }
  const closePulse = async (pulse: Pulse) => {
    try {
      await API(`/classroom-pulses/${pulse.id}`, request('PATCH', {}))
      await load(classId)
      onNotify('Check-in closed.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not close this check-in.') }
  }
  return <>
    <PageHeading eyebrow={isTeacher ? 'CLASSROOM PULSE' : 'YOUR CLASSROOM'} title={isTeacher ? 'Quick class check-ins' : 'Class check-ins'} description={isTeacher ? 'Ask a quick question, see responses from your assigned class, and close the check-in when ready.' : 'Respond to open check-ins from teachers in your current classes.'} />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    {isTeacher && <section className="panel workflow-panel">
      <div className="panel-heading"><div><span className="eyebrow">OPEN A CHECK-IN</span><h3>Ask your class</h3></div><Activity size={18} /></div>
      <form className="teacher-studio-form workflow-form" onSubmit={(event) => void createPulse(event)}>
        <label>Class<select value={classId} onChange={(event) => setClassId(event.target.value)} required disabled={!classes.length}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.institution_name}</option>)}</select></label>
        <label className="teacher-studio-wide">Question<input value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={300} required placeholder="How confident do you feel about today’s topic?" /></label>
        <label className="teacher-studio-wide">Answer options (one per line)<textarea value={optionsText} onChange={(event) => setOptionsText(event.target.value)} rows={4} maxLength={700} required /></label>
        <div className="teacher-studio-wide"><Button type="submit" disabled={saving || !classId}>{saving ? 'Opening…' : 'Open check-in'} <ArrowRight size={14} /></Button></div>
      </form>
    </section>}
    {loading ? <section className="panel teacher-command-state" role="status">Loading check-ins…</section>
      : pulses.length ? <section className="workflow-list">{pulses.map((pulse) => <article className="panel workflow-card" key={pulse.id}>
        <div className="workflow-card-heading"><div><span className="eyebrow">{pulse.class_name || classes.find((item) => item.id === pulse.class_id)?.name || 'Class check-in'}</span><h2>{pulse.prompt}</h2></div><span className={`invitation-status ${pulse.status === 'open' ? 'invitation-pending' : 'invitation-accepted'}`}>{pulse.status}</span></div>
        {isTeacher ? <><div className="workflow-options">{pulse.options.map((option, index) => <div className="workflow-option-row" key={`${pulse.id}-${index}`}><span>{option}</span><strong>{pulse.counts?.[index] || 0}</strong></div>)}</div><small>{pulse.response_count || 0} of {pulse.learnerCount || 0} responses</small>{pulse.status === 'open' && <Button variant="secondary" onClick={() => void closePulse(pulse)}>Close check-in</Button>}</>
          : pulse.has_responded ? <p className="connection-hint">Your response has been recorded.</p>
            : <div className="workflow-options">{pulse.options.map((option, index) => <button key={`${pulse.id}-${index}`} className={`workflow-option-button ${answer[pulse.id] === index ? 'workflow-option-selected' : ''}`} onClick={() => void submitAnswer(pulse, index)} disabled={answer[pulse.id] !== undefined}>{option} <ArrowRight size={14} /></button>)}</div>}
      </article>)}</section>
        : <section className="panel connection-hint">{isTeacher ? 'No check-ins yet. Open one above to hear from your learners.' : 'There are no open check-ins right now.'}</section>}
  </>
}

function TeacherGrowthPage({ onNotify }: { onNotify: (message: string, kind?: ToastKind) => void }) {
  type GrowthEntry = { id: string; institution_id: string; entry_type: 'goal' | 'reflection' | 'evidence'; title: string; content: string; target_date?: string | null; status: 'active' | 'completed' | 'archived'; revision: number; updated_at: string }
  const [institutions, setInstitutions] = useState<InstitutionMembership[]>([])
  const [institutionId, setInstitutionId] = useState('')
  const [entries, setEntries] = useState<GrowthEntry[]>([])
  const [entryType, setEntryType] = useState<GrowthEntry['entry_type']>('goal')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    try {
      const [access, result] = await Promise.all([
        API<{ memberships: InstitutionMembership[] }>('/access'),
        API<{ entries: GrowthEntry[] }>('/teacher/professional-growth'),
      ])
      const eligible = access.memberships.filter((item) => ['teacher', 'lecturer', 'tutor'].includes(item.role))
      setInstitutions(eligible)
      setInstitutionId((current) => eligible.some((item) => item.institution_id === current) ? current : eligible[0]?.institution_id || '')
      setEntries(result.entries)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load professional-growth entries.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId || !title.trim() || !content.trim() || saving) return
    setSaving(true)
    try {
      await API('/teacher/professional-growth', request('POST', { institutionId, entryType, title, content, targetDate: targetDate || null }))
      setTitle('')
      setContent('')
      setTargetDate('')
      await load()
      onNotify('Professional-growth entry saved.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this entry.') }
    finally { setSaving(false) }
  }
  const updateStatus = async (entry: GrowthEntry, status: GrowthEntry['status']) => {
    try {
      await API(`/teacher/professional-growth/${entry.id}`, request('PATCH', { baseRevision: entry.revision, status }))
      await load()
      onNotify(`Entry marked ${status}.`, 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update this entry.') }
  }
  return <>
    <PageHeading eyebrow="TEACHER PRACTICE" title="Professional growth" description="Keep private goals, reflections and evidence connected to your institution. Revisions are tracked so concurrent changes are visible." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    <section className="panel workflow-panel">
      <div className="panel-heading"><div><span className="eyebrow">YOUR PROFESSIONAL RECORD</span><h3>Add an entry</h3></div><TrendingUp size={18} /></div>
      <form className="teacher-studio-form workflow-form" onSubmit={(event) => void save(event)}>
        <label>Institution<select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)} required disabled={!institutions.length}>{institutions.map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}</select></label>
        <label>Entry type<select value={entryType} onChange={(event) => setEntryType(event.target.value as GrowthEntry['entry_type'])}><option value="goal">Goal</option><option value="reflection">Reflection</option><option value="evidence">Evidence</option></select></label>
        <label className="teacher-studio-wide">Title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required /></label>
        <label className="teacher-studio-wide">Details<textarea value={content} onChange={(event) => setContent(event.target.value)} rows={4} maxLength={10000} required /></label>
        <label>Target date (optional)<input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} /></label>
        <div className="workflow-form-action"><Button type="submit" disabled={saving || !institutionId}>{saving ? 'Saving…' : 'Save entry'} <Check size={14} /></Button></div>
      </form>
    </section>
    {loading ? <section className="panel teacher-command-state" role="status">Loading your record…</section> : entries.length ? <section className="workflow-list">{entries.map((entry) => <article className="panel workflow-card" key={entry.id}>
      <div className="workflow-card-heading"><div><span className="eyebrow">{entry.entry_type} · revision {entry.revision}</span><h2>{entry.title}</h2></div><span className={`invitation-status ${entry.status === 'completed' ? 'invitation-accepted' : ''}`}>{entry.status}</span></div>
      <p className="workflow-message">{entry.content}</p>
      <div className="workflow-card-footer"><small>{institutions.find((item) => item.institution_id === entry.institution_id)?.institution_name || 'Institution'}{entry.target_date ? ` · Target ${entry.target_date}` : ''}</small>
        {entry.status === 'active' && <Button variant="secondary" onClick={() => void updateStatus(entry, 'completed')}>Mark complete <Check size={14} /></Button>}
        {entry.status !== 'archived' && <Button variant="quiet" onClick={() => void updateStatus(entry, 'archived')}>Archive</Button>}
      </div>
    </article>)}</section> : <section className="panel connection-hint">No entries saved yet. Add a goal, reflection or evidence item above.</section>}
  </>
}

function TeacherSharedResourcesPage({ onNotify }: { onNotify: (message: string, kind?: ToastKind) => void }) {
  type SharedResource = { id: string; institution_id: string; title: string; resource_type: 'lesson' | 'worksheet' | 'assessment' | 'practical' | 'other'; description: string; content: string; status: 'draft' | 'published' | 'archived'; version: number; creator_name: string; updated_at: string }
  const [institutions, setInstitutions] = useState<InstitutionMembership[]>([])
  const [institutionId, setInstitutionId] = useState('')
  const [resources, setResources] = useState<SharedResource[]>([])
  const [resourceType, setResourceType] = useState<SharedResource['resource_type']>('lesson')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const load = async (targetInstitutionId?: string) => {
    try {
      const access = await API<{ memberships: InstitutionMembership[] }>('/access')
      const eligible = access.memberships.filter((item) => ['teacher', 'lecturer', 'tutor'].includes(item.role))
      setInstitutions(eligible)
      const selected = targetInstitutionId || institutionId || eligible[0]?.institution_id || ''
      setInstitutionId(eligible.some((item) => item.institution_id === selected) ? selected : eligible[0]?.institution_id || '')
      if (selected) {
        const result = await API<{ resources: SharedResource[] }>(`/teacher/shared-resources?institutionId=${encodeURIComponent(selected)}`)
        setResources(result.resources)
      } else setResources([])
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load teaching resources.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  useEffect(() => {
    if (institutionId) void API<{ resources: SharedResource[] }>(`/teacher/shared-resources?institutionId=${encodeURIComponent(institutionId)}`)
      .then(({ resources: result }) => { setResources(result); setError('') })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load this resource library.'))
  }, [institutionId])
  const saveDraft = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId || !title.trim() || !content.trim() || saving) return
    setSaving(true)
    try {
      await API('/teacher/shared-resources', request('POST', { institutionId, title, resourceType, description, content }))
      setTitle('')
      setDescription('')
      setContent('')
      await load(institutionId)
      onNotify('Resource saved as a draft.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this resource.') }
    finally { setSaving(false) }
  }
  const publish = async (resource: SharedResource) => {
    try {
      await API(`/teacher/shared-resources/${resource.id}/publish`, request('POST'))
      await load(institutionId)
      onNotify('Resource published to your institution library.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not publish this resource.') }
  }
  return <>
    <PageHeading eyebrow="TEACHER RESOURCE LIBRARY" title="Shared teaching resources" description="Build institution resources, save drafts and publish reviewed material for colleagues." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    <section className="panel workflow-panel">
      <div className="panel-heading"><div><span className="eyebrow">RESOURCE LIBRARY</span><h3>Create a resource</h3></div><BookOpen size={18} /></div>
      <form className="teacher-studio-form workflow-form" onSubmit={(event) => void saveDraft(event)}>
        <label>Institution<select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)} required disabled={!institutions.length}>{institutions.map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}</select></label>
        <label>Type<select value={resourceType} onChange={(event) => setResourceType(event.target.value as SharedResource['resource_type'])}><option value="lesson">Lesson</option><option value="worksheet">Worksheet</option><option value="assessment">Assessment</option><option value="practical">Practical</option><option value="other">Other</option></select></label>
        <label className="teacher-studio-wide">Title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required /></label>
        <label className="teacher-studio-wide">Description<input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} /></label>
        <label className="teacher-studio-wide">Resource content<textarea value={content} onChange={(event) => setContent(event.target.value)} rows={6} maxLength={20000} required /></label>
        <div className="teacher-studio-wide"><Button type="submit" disabled={saving || !institutionId}>{saving ? 'Saving…' : 'Save draft'} <Check size={14} /></Button></div>
      </form>
    </section>
    {loading ? <section className="panel teacher-command-state" role="status">Loading resources…</section> : resources.length ? <section className="workflow-list">{resources.map((resource) => <article className="panel workflow-card" key={resource.id}>
      <div className="workflow-card-heading"><div><span className="eyebrow">{resource.resource_type} · version {resource.version}</span><h2>{resource.title}</h2></div><span className={`invitation-status ${resource.status === 'published' ? 'invitation-accepted' : ''}`}>{resource.status}</span></div>
      {resource.description && <p className="workflow-resource-description">{resource.description}</p>}
      <div className="workflow-resource-content">{resource.content}</div>
      <div className="workflow-card-footer"><small>{resource.creator_name} · {institutions.find((item) => item.institution_id === resource.institution_id)?.institution_name}</small>{resource.status === 'draft' && <Button onClick={() => void publish(resource)}>Publish resource <ArrowRight size={14} /></Button>}</div>
    </article>)}</section> : <section className="panel connection-hint">No resources are available for this institution yet.</section>}
  </>
}

function TeacherLabAssignmentsPage({ onNotify }: { onNotify: (message: string, kind?: ToastKind) => void }) {
  type LabDefinition = { id: string; discipline: string; code: string; title: string; description: string }
  type LabAssignment = {
    id: string; class_id: string; title: string; instructions: string; due_at?: string | null;
    practical_revision_id?: string | null; practical_title?: string | null;
    status: 'draft' | 'published' | 'archived'; laboratory_code: string; laboratory_title: string;
    discipline: string; procedure: string[]; rubric: string[];
    assistance_mode: 'guided' | 'free' | 'controlled_exam'; exam_restricted: number;
    max_attempts?: number | null; allow_reset: number; exam_duration_minutes?: number | null
  }
  type PracticalOption = { revision_id: string; status: string; title: string; laboratory_definition_id?: string | null }
  type LabSubmission = { session_id: string; student_user_id: string; student_name: string; student_email: string; submitted_at: string; evidence_id: string; title: string; observation: string; conclusion: string; evidence_status: string; latest_review_decision?: string | null; latest_review_feedback?: string | null }
  type LabReport = { id: string; student_user_id: string; student_name: string; student_email: string; status: string; version: number; content: { aim: string; method: string; observations: string[]; results: string[]; discussion: string; conclusion: string; references: string[] }; latest_review_feedback?: string | null }
  type PortfolioSubmission = { id: string; user_id: string; title: string; description: string; reflection: string; status: string; student_name: string; student_email: string; latest_review_feedback?: string | null; assets?: LearningAsset[] }
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [definitions, setDefinitions] = useState<LabDefinition[]>([])
  const [practicals, setPracticals] = useState<PracticalOption[]>([])
  const [assignments, setAssignments] = useState<LabAssignment[]>([])
  const [labSubmissions, setLabSubmissions] = useState<Record<string, LabSubmission[]>>({})
  const [labReports, setLabReports] = useState<Record<string, LabReport[]>>({})
  const [portfolioSubmissions, setPortfolioSubmissions] = useState<PortfolioSubmission[]>([])
  const [openReviewAssignmentId, setOpenReviewAssignmentId] = useState('')
  const [reviewFeedback, setReviewFeedback] = useState<Record<string, string>>({})
  const [loadingReviewId, setLoadingReviewId] = useState('')
  const [definitionId, setDefinitionId] = useState('')
  const [practicalRevisionId, setPracticalRevisionId] = useState('')
  const [title, setTitle] = useState('')
  const [instructions, setInstructions] = useState('')
  const [procedure, setProcedure] = useState('')
  const [rubric, setRubric] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [assistanceMode, setAssistanceMode] = useState<'guided' | 'free' | 'controlled_exam'>('guided')
  const [maxAttempts, setMaxAttempts] = useState('')
  const [examDurationMinutes, setExamDurationMinutes] = useState('60')
  const [allowReset, setAllowReset] = useState(true)
  const [labCoverage, setLabCoverage] = useState<{
    summary: { published_assignments: number; sessions_started: number; sessions_submitted: number; evidence_verified: number; reports_assessed: number }
    assignments: Array<{ id: string; title: string; discipline: string; assigned_students: number; submitted: number; verified: number; assessed_reports: number }>
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    API<{ classes: InstitutionClass[] }>('/teacher/classes')
      .then(({ classes: result }) => { setClasses(result); setClassId(result[0]?.id || '') })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load assigned classes.'))
      .finally(() => setLoading(false))
  }, [])
  const loadClass = async (targetClassId: string) => {
    const selected = classes.find((item) => item.id === targetClassId)
    if (!selected?.institution_id) { setDefinitions([]); setPracticals([]); setAssignments([]); return }
    try {
      const [catalog, assignmentResult, practicalResult, coverageResult] = await Promise.all([
        API<{ definitions: LabDefinition[] }>(`/teacher/lab-catalog?institutionId=${encodeURIComponent(selected.institution_id)}`),
        API<{ assignments: LabAssignment[] }>(`/teacher/lab-assignments?classId=${encodeURIComponent(targetClassId)}`),
        API<{ practicals: PracticalOption[] }>(`/teacher/practicals?classId=${encodeURIComponent(targetClassId)}`),
        API<{
          summary: { published_assignments: number; sessions_started: number; sessions_submitted: number; evidence_verified: number; reports_assessed: number }
          assignments: Array<{ id: string; title: string; discipline: string; assigned_students: number; submitted: number; verified: number; assessed_reports: number }>
        }>(`/teacher/lab-coverage?classId=${encodeURIComponent(targetClassId)}`),
      ])
      setDefinitions(catalog.definitions)
      setDefinitionId((current) => catalog.definitions.some((item) => item.id === current) ? current : catalog.definitions[0]?.id || '')
      setPracticals(practicalResult.practicals)
      setPracticalRevisionId((current) => practicalResult.practicals.some((item) => item.revision_id === current && item.status === 'published')
        ? current : '')
      setAssignments(assignmentResult.assignments)
      setLabCoverage(coverageResult)
      const { portfolios } = await API<{ portfolios: PortfolioSubmission[] }>(`/teacher/portfolio-reviews?classId=${encodeURIComponent(targetClassId)}`)
      setPortfolioSubmissions(portfolios)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load the lab catalogue or assignments.') }
  }
  useEffect(() => { if (classId) void loadClass(classId) }, [classId, classes])
  const createAssignment = async (event: FormEvent) => {
    event.preventDefault()
    if (!classId || !definitionId || !title.trim() || !procedure.trim() || saving) return
    setSaving(true)
    try {
      await API('/teacher/lab-assignments', request('POST', {
        classId, laboratoryDefinitionId: definitionId, practicalRevisionId: practicalRevisionId || undefined, title, instructions,
        procedure: procedure.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        rubric: rubric.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        assistanceMode, examRestricted: assistanceMode === 'controlled_exam', maxAttempts: maxAttempts ? Number(maxAttempts) : null,
        examDurationMinutes: assistanceMode === 'controlled_exam' ? Number(examDurationMinutes) : null,
        allowReset,
      }))
      setTitle('')
      setInstructions('')
      setProcedure('')
      setRubric('')
      setDueAt('')
      setAssistanceMode('guided')
      setMaxAttempts('')
      setExamDurationMinutes('60')
      setAllowReset(true)
      await loadClass(classId)
      onNotify('Virtual-lab assignment saved as a draft.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create this lab assignment.') }
    finally { setSaving(false) }
  }
  const setStatus = async (assignment: LabAssignment, status: LabAssignment['status']) => {
    try {
      await API(`/teacher/lab-assignments/${assignment.id}`, request('PATCH', { status }))
      await loadClass(classId)
      onNotify(status === 'published' ? 'Practical published to the class.' : `Practical ${status}.`, 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update this practical.') }
  }
  const loadLabSubmissions = async (assignment: LabAssignment) => {
    if (openReviewAssignmentId === assignment.id) {
      setOpenReviewAssignmentId('')
      return
    }
    setOpenReviewAssignmentId(assignment.id)
    setLoadingReviewId(assignment.id)
    try {
      const [result, reportResult] = await Promise.all([
        API<{ submissions: LabSubmission[] }>(`/teacher/lab-assignments/${assignment.id}/submissions`),
        API<{ reports: LabReport[] }>(`/teacher/lab-assignments/${assignment.id}/reports`),
      ])
      setLabSubmissions((current) => ({ ...current, [assignment.id]: result.submissions }))
      setLabReports((current) => ({ ...current, [assignment.id]: reportResult.reports }))
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load practical submissions.') }
    finally { setLoadingReviewId('') }
  }
  const reviewLabEvidence = async (assignment: LabAssignment, submission: LabSubmission, decision: 'verified' | 'needs_revision') => {
    const feedback = reviewFeedback[submission.evidence_id]?.trim() || ''
    if (decision === 'needs_revision' && !feedback) {
      setError('Add feedback before returning practical work for revision.')
      return
    }
    setLoadingReviewId(submission.evidence_id)
    try {
      await API(`/teacher/lab-evidence/${submission.evidence_id}/review`, request('POST', { decision, feedback }))
      const result = await API<{ submissions: LabSubmission[] }>(`/teacher/lab-assignments/${assignment.id}/submissions`)
      setLabSubmissions((current) => ({ ...current, [assignment.id]: result.submissions }))
      onNotify(decision === 'verified' ? 'Practical evidence verified and added to learner progress.' : 'Practical returned with revision feedback.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this practical review.') }
    finally { setLoadingReviewId('') }
  }
  const reviewLabReport = async (assignment: LabAssignment, report: LabReport, decision: 'verified' | 'needs_revision') => {
    const feedback = reviewFeedback[report.id]?.trim() || ''
    if (decision === 'needs_revision' && !feedback) {
      setError('Add feedback before returning the report for revision.')
      return
    }
    setLoadingReviewId(report.id)
    try {
      await API(`/teacher/lab-reports/${report.id}/review`, request('POST', { decision, feedback }))
      const result = await API<{ reports: LabReport[] }>(`/teacher/lab-assignments/${assignment.id}/reports`)
      setLabReports((current) => ({ ...current, [assignment.id]: result.reports }))
      onNotify(decision === 'verified' ? 'Practical report assessed.' : 'Practical report returned with feedback.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this report review.') }
    finally { setLoadingReviewId('') }
  }
  const reviewPortfolio = async (portfolio: PortfolioSubmission, decision: 'verified' | 'needs_revision') => {
    const feedback = reviewFeedback[portfolio.id]?.trim() || ''
    if (decision === 'needs_revision' && !feedback) {
      setError('Add feedback before returning portfolio work for revision.')
      return
    }
    setLoadingReviewId(portfolio.id)
    try {
      await API(`/teacher/portfolios/${portfolio.id}/review`, request('POST', { classId, decision, feedback }))
      const { portfolios } = await API<{ portfolios: PortfolioSubmission[] }>(`/teacher/portfolio-reviews?classId=${encodeURIComponent(classId)}`)
      setPortfolioSubmissions(portfolios)
      onNotify(decision === 'verified' ? 'Portfolio evidence verified and added to learner progress.' : 'Portfolio returned with revision feedback.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this portfolio review.') }
    finally { setLoadingReviewId('') }
  }
  return <>
    <PageHeading eyebrow="VIRTUAL PRACTICALS" title="Virtual lab assignments" description="Create a guided practical for an assigned class. Published steps and submission are saved to each learner’s lab record." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    {loading ? <section className="panel teacher-command-state" role="status">Loading your classes…</section> : <>
      <section className="panel workflow-panel">
        <div className="panel-heading"><div><span className="eyebrow">NEW PRACTICAL</span><h3>Assign a lab activity</h3></div><FlaskConical size={18} /></div>
        {!classes.length ? <p className="connection-hint">An assigned class is required to create a practical.</p>
          : <form className="teacher-studio-form workflow-form" onSubmit={(event) => void createAssignment(event)}>
            <label>Class<select value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.institution_name}</option>)}</select></label>
            <label>Laboratory<select value={definitionId} onChange={(event) => setDefinitionId(event.target.value)} disabled={!definitions.length} required>{definitions.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.discipline}</option>)}</select></label>
            <label className="teacher-studio-wide">Published catalogue practical (optional)<select value={practicalRevisionId} onChange={(event) => setPracticalRevisionId(event.target.value)}><option value="">Use a teacher-written procedure</option>{practicals.filter((item) => item.status === 'published').map((item) => <option key={item.revision_id} value={item.revision_id}>{item.title}</option>)}</select></label>
            <label className="teacher-studio-wide">Assignment title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required /></label>
            <label className="teacher-studio-wide">Instructions<textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} rows={3} maxLength={4000} /></label>
            <label className="teacher-studio-wide">Procedure (one step per line)<textarea value={procedure} onChange={(event) => setProcedure(event.target.value)} rows={5} maxLength={10000} required /></label>
            <label className="teacher-studio-wide">Rubric (one criterion per line, optional)<textarea value={rubric} onChange={(event) => setRubric(event.target.value)} rows={3} maxLength={3600} /></label>
            <label>Due date (optional)<input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} /></label>
            <label>Assistance mode<select value={assistanceMode} onChange={(event) => setAssistanceMode(event.target.value as typeof assistanceMode)}><option value="guided">Guided practice</option><option value="free">Free practice</option><option value="controlled_exam">Controlled examination</option></select></label>
            <label>Maximum attempts<input type="number" min="1" max="20" value={maxAttempts} onChange={(event) => setMaxAttempts(event.target.value)} placeholder="Unlimited" /></label>
            {assistanceMode === 'controlled_exam' && <label>Exam duration (minutes)<input type="number" min="1" max="720" value={examDurationMinutes} onChange={(event) => setExamDurationMinutes(event.target.value)} /></label>}
            <label className="lab-assignment-reset"><input type="checkbox" checked={allowReset} onChange={(event) => setAllowReset(event.target.checked)} /> Allow learners to reset a practical</label>
            <div className="workflow-form-action"><Button type="submit" disabled={saving || !definitionId}>{saving ? 'Saving…' : 'Save draft'} <Check size={14} /></Button></div>
          </form>}
      </section>
      {labCoverage && <section className="panel lab-coverage-panel">
        <div className="panel-heading"><div><span className="eyebrow">CURRICULUM & COMPETENCY COVERAGE</span><h3>Practical learning overview</h3></div><TrendingUp size={18} /></div>
        <div className="lab-metrics">
          <div><span>Published practicals</span><strong>{labCoverage.summary.published_assignments}</strong></div>
          <div><span>Sessions started</span><strong>{labCoverage.summary.sessions_started}</strong></div>
          <div><span>Submitted sessions</span><strong>{labCoverage.summary.sessions_submitted}</strong></div>
          <div><span>Verified evidence</span><strong>{labCoverage.summary.evidence_verified}</strong></div>
          <div><span>Assessed reports</span><strong>{labCoverage.summary.reports_assessed}</strong></div>
        </div>
        {labCoverage.assignments.length > 0 && <div className="lab-coverage-list">{labCoverage.assignments.map((item) => <div key={item.id}><span><strong>{item.title}</strong><small>{item.discipline}</small></span><span>{item.assigned_students} assigned · {item.submitted} submitted · {item.verified} verified · {item.assessed_reports} reports assessed</span></div>)}</div>}
      </section>}
      {assignments.length ? <section className="workflow-list">{assignments.map((assignment) => <article className="panel workflow-card" key={assignment.id}>
        <div className="workflow-card-heading"><div><span className="eyebrow">{assignment.laboratory_title} · {assignment.discipline}{assignment.practical_title ? ` · ${assignment.practical_title}` : ''} · {assignment.assistance_mode?.replaceAll('_', ' ') || 'guided'}{assignment.max_attempts ? ` · ${assignment.max_attempts} attempts` : ''}</span><h2>{assignment.title}</h2></div><span className={`invitation-status ${assignment.status === 'published' ? 'invitation-accepted' : ''}`}>{assignment.status}</span></div>
        {assignment.instructions && <p className="workflow-resource-description">{assignment.instructions}</p>}
        <ol className="workflow-procedure">{assignment.procedure.map((step, index) => <li key={`${assignment.id}-${index}`}>{step}</li>)}</ol>
        {assignment.due_at && <small>Due {formattedDate(assignment.due_at)}</small>}
        <p className="connection-hint">{assignment.assistance_mode === 'controlled_exam'
          ? 'Controlled examination · AI instructor assistance is disabled.'
          : assignment.assistance_mode === 'free'
            ? 'Free practice · you may explore the simulator.'
            : 'Guided practice · follow the procedure and use optional AI hints.'}
          {assignment.max_attempts ? ` Maximum attempts: ${assignment.max_attempts}.` : ''}</p>
        {assignment.status === 'draft' && <Button onClick={() => void setStatus(assignment, 'published')}>Publish to class <ArrowRight size={14} /></Button>}
        {assignment.status === 'published' && <div className="workflow-review-controls"><Button variant="secondary" onClick={() => void loadLabSubmissions(assignment)}>{loadingReviewId === assignment.id ? 'Loading…' : openReviewAssignmentId === assignment.id ? 'Hide submissions' : 'Review submissions'} <ClipboardCheck size={14} /></Button><Button variant="quiet" onClick={() => void setStatus(assignment, 'archived')}>Archive</Button></div>}
        {openReviewAssignmentId === assignment.id && <div className="workflow-review-list">{(labSubmissions[assignment.id] || []).map((submission) => <article className="workflow-review-item" key={submission.evidence_id}>
          <div className="workflow-card-heading"><div><strong>{submission.student_name || submission.student_email}</strong><small>{formattedDate(submission.submitted_at)} · {submission.evidence_status.replaceAll('_', ' ')}</small></div></div>
          <p><strong>Observation:</strong> {submission.observation || 'No observation recorded.'}</p>
          {submission.conclusion && <p><strong>Conclusion:</strong> {submission.conclusion}</p>}
          {submission.latest_review_feedback && <p className="connection-hint">Previous feedback: {submission.latest_review_feedback}</p>}
          {submission.evidence_status !== 'verified' && <><label>Feedback<textarea value={reviewFeedback[submission.evidence_id] || ''} onChange={(event) => setReviewFeedback((current) => ({ ...current, [submission.evidence_id]: event.target.value }))} maxLength={2000} rows={2} placeholder="Feedback for the learner" /></label><div className="workflow-review-controls"><Button variant="secondary" disabled={loadingReviewId === submission.evidence_id} onClick={() => void reviewLabEvidence(assignment, submission, 'needs_revision')}>Return for revision</Button><Button disabled={loadingReviewId === submission.evidence_id} onClick={() => void reviewLabEvidence(assignment, submission, 'verified')}>Verify evidence <Check size={14} /></Button></div></>}
        </article>)}
          {!(labSubmissions[assignment.id] || []).length && <p className="connection-hint">No practical submissions have been received yet.</p>}
          {(labReports[assignment.id] || []).map((report) => <article className="workflow-review-item" key={report.id}>
            <div className="workflow-card-heading"><div><strong>{report.student_name || report.student_email} · report v{report.version}</strong><small>{report.status.replaceAll('_', ' ')}</small></div></div>
            <p><strong>Aim:</strong> {report.content.aim || 'Not provided.'}</p>
            {report.content.method && <p><strong>Method:</strong> {report.content.method}</p>}
            {report.content.observations.length > 0 && <p><strong>Observations:</strong> {report.content.observations.join(' ')}</p>}
            {report.content.results.length > 0 && <p><strong>Results:</strong> {report.content.results.join(' ')}</p>}
            {report.content.discussion && <p><strong>Discussion:</strong> {report.content.discussion}</p>}
            <p><strong>Conclusion:</strong> {report.content.conclusion || 'Not provided.'}</p>
            {report.latest_review_feedback && <p className="connection-hint">Previous feedback: {report.latest_review_feedback}</p>}
            {report.status === 'submitted' && <>
              <label>Feedback<textarea value={reviewFeedback[report.id] || ''} onChange={(event) => setReviewFeedback((current) => ({ ...current, [report.id]: event.target.value }))} maxLength={2000} rows={2} placeholder="Feedback for the learner" /></label>
              <div className="workflow-review-controls">
                <Button variant="secondary" disabled={loadingReviewId === report.id} onClick={() => void reviewLabReport(assignment, report, 'needs_revision')}>Return for revision</Button>
                <Button disabled={loadingReviewId === report.id} onClick={() => void reviewLabReport(assignment, report, 'verified')}>Assess report <Check size={14} /></Button>
              </div>
            </>}
          </article>)}
        </div>}
      </article>)}</section> : <section className="panel connection-hint">No practicals for this class yet.</section>}
      {classes.length > 0 && <section className="panel workflow-panel">
        <div className="panel-heading"><div><span className="eyebrow">PROJECT & CAREER EVIDENCE</span><h3>Review learner portfolios</h3></div><Brain size={18} /></div>
        {portfolioSubmissions.length ? <div className="workflow-review-list">{portfolioSubmissions.map((portfolio) => <article className="workflow-review-item" key={portfolio.id}>
          <div className="workflow-card-heading"><div><strong>{portfolio.student_name || portfolio.student_email}</strong><small>{portfolio.status.replaceAll('_', ' ')}</small></div></div>
          <h4>{portfolio.title}</h4><p>{portfolio.description || 'No project description provided.'}</p>{portfolio.reflection && <blockquote>{portfolio.reflection}</blockquote>}
          {portfolio.assets?.length ? <div className="portfolio-asset-grid">{portfolio.assets.map((asset) => <div key={asset.id}><a href={`/api/learning-assets/${asset.id}`} target="_blank" rel="noreferrer">{asset.media_type.startsWith('image/') ? <img src={`/api/learning-assets/${asset.id}`} alt={asset.original_name} /> : asset.media_type.startsWith('video/') ? <video src={`/api/learning-assets/${asset.id}`} controls /> : <FileText size={22} />}</a><span>{asset.original_name}</span></div>)}</div> : null}
          {portfolio.latest_review_feedback && <p className="connection-hint">Previous feedback: {portfolio.latest_review_feedback}</p>}
          <label>Feedback<textarea value={reviewFeedback[portfolio.id] || ''} onChange={(event) => setReviewFeedback((current) => ({ ...current, [portfolio.id]: event.target.value }))} maxLength={2000} rows={2} placeholder="Feedback for the learner" /></label>
          <div className="workflow-review-controls"><Button variant="secondary" disabled={loadingReviewId === portfolio.id} onClick={() => void reviewPortfolio(portfolio, 'needs_revision')}>Return for revision</Button><Button disabled={loadingReviewId === portfolio.id} onClick={() => void reviewPortfolio(portfolio, 'verified')}>Verify portfolio <Check size={14} /></Button></div>
        </article>)}</div> : <p className="connection-hint">Submitted portfolios from learners in this class will appear here for review.</p>}
      </section>}
    </>}
  </>
}

function TeacherPracticalCataloguePage({ onNotify }: { onNotify: (message: string, kind?: ToastKind) => void }) {
  type Catalogue = { id: string; title: string; catalogue_code: string; status: string }
  type Practical = { revision_id: string; status: string; title: string; subject_name: string; grade_or_programme: string; topic: string; source_count: number }
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [catalogues, setCatalogues] = useState<Catalogue[]>([])
  const [catalogueId, setCatalogueId] = useState('')
  const [practicals, setPracticals] = useState<Practical[]>([])
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [subjectName, setSubjectName] = useState('')
  const [subjectCode, setSubjectCode] = useState('')
  const [gradeOrProgramme, setGradeOrProgramme] = useState('')
  const [topic, setTopic] = useState('')
  const [laboratoryDefinitionId, setLaboratoryDefinitionId] = useState('')
  const [definitions, setDefinitions] = useState<Array<{ id: string; title: string }>>([])
  const [objectives, setObjectives] = useState('')
  const [procedure, setProcedure] = useState('')
  const [safetyPrecautions, setSafetyPrecautions] = useState('')
  const [ppe, setPpe] = useState('')
  const [sourceKind, setSourceKind] = useState('academic_reference')
  const [sourceTitle, setSourceTitle] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const splitLines = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)

  useEffect(() => {
    API<{ classes: InstitutionClass[] }>('/teacher/classes')
      .then(({ classes: result }) => { setClasses(result); setClassId(result[0]?.id || '') })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load assigned classes.'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const selectedClass = classes.find((item) => item.id === classId)
    if (!selectedClass?.institution_id) {
      setCatalogues([])
      setPracticals([])
      return
    }
    let active = true
    Promise.all([
      API<{ catalogues: Catalogue[] }>(`/practicals/catalogues?institutionId=${encodeURIComponent(selectedClass.institution_id)}`),
      API<{ practicals: Practical[] }>(`/teacher/practicals?classId=${encodeURIComponent(classId)}`),
      API<{ definitions: Array<{ id: string; title: string }> }>(`/teacher/lab-catalog?institutionId=${encodeURIComponent(selectedClass.institution_id)}`),
    ]).then(([catalogueResult, practicalResult, labResult]) => {
      if (!active) return
      setCatalogues(catalogueResult.catalogues)
      setCatalogueId((current) => catalogueResult.catalogues.some((item) => item.id === current)
        ? current : catalogueResult.catalogues[0]?.id || '')
      setPracticals(practicalResult.practicals)
      setDefinitions(labResult.definitions)
      setLaboratoryDefinitionId((current) => labResult.definitions.some((item) => item.id === current)
        ? current : labResult.definitions[0]?.id || '')
      setError('')
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Could not load the practical catalogue.')
    })
    return () => { active = false }
  }, [classes, classId])

  const loadPracticals = async () => {
    if (!classId) return
    const result = await API<{ practicals: Practical[] }>(`/teacher/practicals?classId=${encodeURIComponent(classId)}`)
    setPracticals(result.practicals)
  }
  const createDraft = async (event: FormEvent) => {
    event.preventDefault()
    if (!classId || !catalogueId || !title.trim() || !procedure.trim() || saving) return
    setSaving(true)
    setError('')
    try {
      const { practical } = await API<{ practical: { id: string } }>('/teacher/practicals', request('POST', {
        classId, catalogueId, title, summary, subjectName, subjectCode, gradeOrProgramme, topic,
        laboratoryDefinitionId: laboratoryDefinitionId || undefined,
        objectives: splitLines(objectives),
        procedure: splitLines(procedure),
        safetyPrecautions: splitLines(safetyPrecautions),
        ppe: splitLines(ppe),
      }))
      await loadPracticals()
      if (sourceTitle.trim() && sourceUrl.trim()) {
        await API(`/teacher/practicals/${practical.id}/sources`, request('POST', {
          sourceKind, documentTitle: sourceTitle, sourceUrl,
        }))
      }
      await loadPracticals()
      setTitle('')
      setSummary('')
      setTopic('')
      setObjectives('')
      setProcedure('')
      setSafetyPrecautions('')
      setPpe('')
      setSourceTitle('')
      setSourceUrl('')
      onNotify(sourceTitle.trim() && sourceUrl.trim()
        ? 'Practical draft and source saved. Submit it for institutional review when ready.'
        : 'Practical draft saved. Add a verifiable source before submitting it for review.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this practical draft.') }
    finally { setSaving(false) }
  }
  const addSource = async (practicalId: string) => {
    if (!sourceTitle.trim() || !sourceUrl.trim()) {
      setError('Enter a source title and URL before adding provenance.')
      return
    }
    setSaving(true)
    try {
      await API(`/teacher/practicals/${practicalId}/sources`, request('POST', {
        sourceKind, documentTitle: sourceTitle, sourceUrl,
      }))
      await loadPracticals()
      setSourceTitle('')
      setSourceUrl('')
      setError('')
      onNotify('Source added. Its reuse status remains unverified until reviewed.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add this source.') }
    finally { setSaving(false) }
  }
  const submitForReview = async (practicalId: string) => {
    setSaving(true)
    try {
      await API(`/teacher/practicals/${practicalId}/submit`, request('POST', {}))
      await loadPracticals()
      onNotify('Practical submitted for institutional review.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not submit this practical.') }
    finally { setSaving(false) }
  }

  return <>
    <PageHeading eyebrow="PRACTICAL SYLLABUS CATALOGUE" title="Create a practical" description="Draft institution-scoped activities, cite their sources and submit them for review. Unverified content is never presented as official." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    {loading ? <section className="panel teacher-command-state" role="status">Loading your assigned classes…</section> : <>
      {!classes.length ? <EmptyState icon={<FlaskConical size={20} />} title="No assigned class" text="An institution administrator must assign a class before you can author practicals." />
        : <section className="panel workflow-panel">
          <div className="panel-heading"><div><span className="eyebrow">AUTHORING</span><h2>New practical draft</h2></div><FlaskConical size={18} /></div>
          <form className="teacher-studio-form workflow-form" onSubmit={(event) => void createDraft(event)}>
            <label>Class<select value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.institution_name}</option>)}</select></label>
            <label>Institution catalogue<select required value={catalogueId} onChange={(event) => setCatalogueId(event.target.value)} disabled={!catalogues.length}>{catalogues.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
            {!catalogues.length && <p className="connection-hint teacher-studio-wide">An institutional editor must create and publish a catalogue before teachers can add drafts.</p>}
            <label className="teacher-studio-wide">Practical title<input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label>Subject<input maxLength={120} value={subjectName} onChange={(event) => setSubjectName(event.target.value)} /></label>
            <label>Subject code<input maxLength={80} value={subjectCode} onChange={(event) => setSubjectCode(event.target.value)} /></label>
            <label>Grade or programme<input maxLength={120} value={gradeOrProgramme} onChange={(event) => setGradeOrProgramme(event.target.value)} /></label>
            <label>Topic<input maxLength={180} value={topic} onChange={(event) => setTopic(event.target.value)} /></label>
            <label className="teacher-studio-wide">Summary<textarea rows={2} maxLength={3000} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
            <label>Linked simulator<select value={laboratoryDefinitionId} onChange={(event) => setLaboratoryDefinitionId(event.target.value)}><option value="">No simulator link</option>{definitions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
            <label>Objectives (one per line)<textarea rows={3} value={objectives} onChange={(event) => setObjectives(event.target.value)} /></label>
            <label className="teacher-studio-wide">Procedure (one step per line)<textarea required rows={5} value={procedure} onChange={(event) => setProcedure(event.target.value)} /></label>
            <label>Safety precautions (one per line)<textarea required rows={3} value={safetyPrecautions} onChange={(event) => setSafetyPrecautions(event.target.value)} /></label>
            <label>Personal protective equipment (one per line)<textarea required rows={3} value={ppe} onChange={(event) => setPpe(event.target.value)} /></label>
            <label>Source type<select value={sourceKind} onChange={(event) => setSourceKind(event.target.value)}><option value="academic_reference">Academic reference</option><option value="official_curriculum">Official curriculum</option><option value="teacher_upload">Teacher upload</option></select></label>
            <label>Source title<input maxLength={240} value={sourceTitle} onChange={(event) => setSourceTitle(event.target.value)} /></label>
            <label className="teacher-studio-wide">Source URL<input type="url" maxLength={1000} value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} /></label>
            <p className="connection-hint teacher-studio-wide">Source permissions and official status remain unverified until an authorized reviewer confirms them.</p>
            <div className="workflow-form-action"><Button type="submit" disabled={saving || !catalogueId || !title.trim() || !procedure.trim()}>{saving ? 'Saving…' : 'Save draft'} <Check size={14} /></Button></div>
          </form>
        </section>}
      {practicals.length ? <section className="workflow-list">{practicals.map((practical) => <article className="panel workflow-card" key={practical.revision_id}>
        <div className="workflow-card-heading"><div><span className="eyebrow">{practical.subject_name || 'Practical'}{practical.grade_or_programme ? ` · ${practical.grade_or_programme}` : ''}</span><h2>{practical.title}</h2></div><span className="invitation-status">{practical.status.replaceAll('_', ' ')}</span></div>
        {practical.topic && <p className="workflow-resource-description">{practical.topic}</p>}
        <small>{practical.source_count} cited {practical.source_count === 1 ? 'source' : 'sources'} · Teacher-created content</small>
        {practical.status === 'draft' || practical.status === 'under_revision' ? <div className="workflow-review-controls">
          {practical.source_count === 0 && <Button variant="secondary" disabled={saving} onClick={() => void addSource(practical.revision_id)}>Add current source details</Button>}
          <Button disabled={saving || practical.source_count === 0} onClick={() => void submitForReview(practical.revision_id)}>Submit for review <ArrowRight size={14} /></Button>
        </div> : null}
      </article>)}</section> : <section className="panel connection-hint">No practical drafts or published activities are available for this class.</section>}
    </>}
  </>
}

function PracticalCatalogueManagementPage({ role, memberships, onNotify }: {
  role: Role
  memberships: InstitutionMembership[]
  onNotify: (message: string, kind?: ToastKind) => void
}) {
  type Catalogue = { id: string; institution_id: string | null; country_code: string; education_pathway: string; catalogue_code: string; title: string; status: string }
  type Revision = { revision_id: string; status: string; title: string; subject_name: string; grade_or_programme: string; classification: string; source_count: number; review_count: number }
  type PracticalDetail = {
    id: string; status: string; title: string; summary: string; topic: string; procedure: string[];
    safetyPrecautions: string[]; sources: Array<{ id?: string; source_kind: string; document_title: string; source_url?: string; permission_status: string; verification_status: string; page_reference: string; section_reference: string }>
  }
  const editorMemberships = memberships.filter((item) => ['administrator', 'registrar', 'content_manager', 'super_admin'].includes(item.role))
  const [scope, setScope] = useState(role === 'super_admin' ? 'global' : editorMemberships[0]?.institution_id || '')
  const [catalogues, setCatalogues] = useState<Catalogue[]>([])
  const [catalogueId, setCatalogueId] = useState('')
  const [revisions, setRevisions] = useState<Revision[]>([])
  const [selectedPractical, setSelectedPractical] = useState<PracticalDetail | null>(null)
  const [title, setTitle] = useState('')
  const [catalogueCode, setCatalogueCode] = useState('')
  const [countryCode, setCountryCode] = useState('KE')
  const [educationPathway, setEducationPathway] = useState('cbe')
  const [permissionChoices, setPermissionChoices] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const isGlobalScope = scope === 'global'

  const loadCatalogues = async () => {
    const path = isGlobalScope ? '/practicals/catalogues' : `/practicals/catalogues?institutionId=${encodeURIComponent(scope)}`
    const result = await API<{ catalogues: Catalogue[] }>(path)
    setCatalogues(result.catalogues)
    setCatalogueId((current) => result.catalogues.some((item) => item.id === current)
      ? current : result.catalogues[0]?.id || '')
  }
  useEffect(() => {
    if (!scope) { setLoading(false); return }
    let active = true
    const path = scope === 'global' ? '/practicals/catalogues' : `/practicals/catalogues?institutionId=${encodeURIComponent(scope)}`
    setLoading(true)
    API<{ catalogues: Catalogue[] }>(path).then(({ catalogues: result }) => {
      if (!active) return
      setCatalogues(result)
      setCatalogueId((current) => result.some((item) => item.id === current) ? current : result[0]?.id || '')
      setError('')
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Could not load practical catalogues.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [scope])
  useEffect(() => {
    if (!catalogueId) { setRevisions([]); setSelectedPractical(null); return }
    let active = true
    API<{ revisions: Revision[] }>(`/practical-catalogues/${catalogueId}/revisions`)
      .then(({ revisions: result }) => { if (active) setRevisions(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load practical revisions.') })
    return () => { active = false }
  }, [catalogueId])

  const createCatalogue = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim() || !catalogueCode.trim() || saving) return
    setSaving(true)
    try {
      const { catalogue } = await API<{ catalogue: Catalogue }>('/practical-catalogues', request('POST', {
        institutionId: isGlobalScope ? undefined : scope,
        countryCode: isGlobalScope ? countryCode : undefined,
        educationPathway, catalogueCode, title,
      }))
      setTitle('')
      setCatalogueCode('')
      await loadCatalogues()
      setCatalogueId(catalogue.id)
      onNotify('Practical catalogue created as a draft.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create this catalogue.') }
    finally { setSaving(false) }
  }
  const updateCatalogueStatus = async (catalogue: Catalogue, status: 'published' | 'archived') => {
    setSaving(true)
    try {
      await API(`/practical-catalogues/${catalogue.id}`, request('PATCH', { status }))
      await loadCatalogues()
      onNotify(status === 'published' ? 'Catalogue published.' : 'Catalogue archived.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update this catalogue.') }
    finally { setSaving(false) }
  }
  const openPractical = async (revisionId: string) => {
    setSaving(true)
    try {
      const { practical } = await API<{ practical: PracticalDetail }>(`/practicals/${revisionId}`)
      setSelectedPractical(practical)
      setFeedback('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not open this practical for review.') }
    finally { setSaving(false) }
  }
  const verifySource = async (source: PracticalDetail['sources'][number]) => {
    if (!source.id) return
    const permissionStatus = permissionChoices[source.id] || 'unknown'
    if (permissionStatus === 'unknown') {
      setError('Confirm the source reuse status before verification.')
      return
    }
    setSaving(true)
    try {
      await API(`/practical-sources/${source.id}/verification`, request('POST', {
        verificationStatus: 'verified', permissionStatus,
      }))
      await openPractical(selectedPractical!.id)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not verify this source.') }
    finally { setSaving(false) }
  }
  const reviewPractical = async (revisionId: string, decision: 'approve' | 'request_changes' | 'publish') => {
    setSaving(true)
    try {
      await API(`/practicals/revisions/${revisionId}/review`, request('POST', { decision, feedback }))
      const result = await API<{ revisions: Revision[] }>(`/practical-catalogues/${catalogueId}/revisions`)
      setRevisions(result.revisions)
      const { practical } = await API<{ practical: PracticalDetail }>(`/practicals/${revisionId}`)
      setSelectedPractical(practical)
      setFeedback('')
      onNotify(decision === 'publish' ? 'Practical published.' : decision === 'approve' ? 'Practical approved for publication.' : 'Practical returned with feedback.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the practical review.') }
    finally { setSaving(false) }
  }

  return <>
    <PageHeading eyebrow="CATALOGUE GOVERNANCE" title="Practical syllabus catalogue" description="Manage institution-scoped catalogues, verify provenance and review versioned practicals before publication." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    {role !== 'super_admin' && !editorMemberships.length ? <EmptyState icon={<ShieldAlert size={20} />} title="No catalogue permissions" text="An institution administrator or registrar role is required to manage practical catalogues." /> : <>
      <section className="panel workflow-panel">
        <div className="panel-heading"><div><span className="eyebrow">SCOPE</span><h2>Catalogue management</h2></div><FlaskConical size={18} /></div>
        <label>{role === 'super_admin' ? 'Catalogue scope' : 'Institution'}
          <select value={scope} onChange={(event) => setScope(event.target.value)}>
            {role === 'super_admin' && <option value="global">Global catalogue</option>}
            {editorMemberships.filter((membership) => membership.role !== 'super_admin').map((membership) => <option key={membership.institution_id} value={membership.institution_id}>{membership.institution_name}</option>)}
          </select>
        </label>
        <form className="teacher-studio-form workflow-form" onSubmit={(event) => void createCatalogue(event)}>
          {isGlobalScope && <label>Country code<input required maxLength={2} value={countryCode} onChange={(event) => setCountryCode(event.target.value.toUpperCase())} /></label>}
          <label>Education pathway<select value={educationPathway} onChange={(event) => setEducationPathway(event.target.value)}><option value="cbe">Kenya CBE</option><option value="legacy_8_4_4">Kenya 8-4-4</option><option value="tvet">TVET</option><option value="university">University</option><option value="other">Other</option></select></label>
          <label>Catalogue code<input required maxLength={100} value={catalogueCode} onChange={(event) => setCatalogueCode(event.target.value)} /></label>
          <label>Catalogue title<input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <div className="workflow-form-action"><Button type="submit" disabled={saving || !scope || !title.trim() || !catalogueCode.trim()}>{saving ? 'Saving…' : 'Create draft catalogue'} <Check size={14} /></Button></div>
        </form>
      </section>
      {loading ? <section className="panel teacher-command-state" role="status">Loading catalogues…</section> : catalogues.length ? <>
        <section className="panel workflow-panel">
          <label>Catalogue<select value={catalogueId} onChange={(event) => setCatalogueId(event.target.value)}>{catalogues.map((catalogue) => <option key={catalogue.id} value={catalogue.id}>{catalogue.title} · {catalogue.status}</option>)}</select></label>
          {catalogues.find((item) => item.id === catalogueId)?.status === 'draft' && <Button disabled={saving} onClick={() => {
            const catalogue = catalogues.find((item) => item.id === catalogueId)
            if (catalogue) void updateCatalogueStatus(catalogue, 'published')
          }}>Publish catalogue <ArrowRight size={14} /></Button>}
          {catalogues.find((item) => item.id === catalogueId)?.status === 'published' && <Button variant="quiet" disabled={saving} onClick={() => {
            const catalogue = catalogues.find((item) => item.id === catalogueId)
            if (catalogue) void updateCatalogueStatus(catalogue, 'archived')
          }}>Archive catalogue</Button>}
        </section>
        {revisions.length ? <section className="workflow-list">{revisions.map((revision) => <article className="panel workflow-card" key={revision.revision_id}>
          <div className="workflow-card-heading"><div><span className="eyebrow">{revision.classification.replaceAll('_', ' ')}{revision.subject_name ? ` · ${revision.subject_name}` : ''}</span><h2>{revision.title}</h2></div><span className="invitation-status">{revision.status.replaceAll('_', ' ')}</span></div>
          <p className="workflow-resource-description">{revision.grade_or_programme || 'Programme not specified'} · {revision.source_count} cited {revision.source_count === 1 ? 'source' : 'sources'} · {revision.review_count} review events</p>
          <Button variant="secondary" disabled={saving} onClick={() => void openPractical(revision.revision_id)}>Open for review</Button>
          {selectedPractical?.id === revision.revision_id && <div className="workflow-review-list">
            {selectedPractical.summary && <p>{selectedPractical.summary}</p>}
            {selectedPractical.procedure.length > 0 && <ol className="workflow-procedure">{selectedPractical.procedure.map((step, index) => <li key={`${selectedPractical.id}-${index}`}>{step}</li>)}</ol>}
            {selectedPractical.safetyPrecautions.length > 0 && <p><strong>Safety:</strong> {selectedPractical.safetyPrecautions.join(' ')}</p>}
            {selectedPractical.sources.map((source, index) => <div className="workflow-review-item" key={`${source.id || source.document_title}-${index}`}>
              <strong>{source.document_title}</strong><small>{source.source_kind.replaceAll('_', ' ')} · permission: {source.permission_status} · verification: {source.verification_status}</small>
              {source.source_url && <a href={source.source_url} target="_blank" rel="noreferrer">Open source</a>}
              {source.verification_status !== 'verified' && <div className="workflow-review-controls">
                <label>Reuse status<select value={source.id ? permissionChoices[source.id] || 'unknown' : 'unknown'} onChange={(event) => source.id && setPermissionChoices((current) => ({ ...current, [source.id!]: event.target.value }))}>
                  <option value="unknown">Not yet confirmed</option><option value="reference_only">Reference only</option><option value="open_license">Open licence</option><option value="permission_granted">Permission granted</option><option value="restricted">Restricted</option>
                </select></label>
                <Button variant="secondary" disabled={saving || !source.id} onClick={() => void verifySource(source)}>Verify source</Button>
              </div>}
            </div>)}
            <label>Review feedback<textarea rows={2} maxLength={2000} value={feedback} onChange={(event) => setFeedback(event.target.value)} /></label>
            <div className="workflow-review-controls">
              {selectedPractical.status === 'awaiting_review' && <>
                <Button variant="secondary" disabled={saving || !feedback.trim()} onClick={() => void reviewPractical(selectedPractical.id, 'request_changes')}>Request changes</Button>
                <Button disabled={saving} onClick={() => void reviewPractical(selectedPractical.id, 'approve')}>Approve for publishing <Check size={14} /></Button>
              </>}
              {selectedPractical.status === 'verified' && <Button disabled={saving} onClick={() => void reviewPractical(selectedPractical.id, 'publish')}>Publish practical <ArrowRight size={14} /></Button>}
            </div>
          </div>}
        </article>)}</section> : <section className="panel connection-hint">No practical revisions are in this catalogue yet.</section>}
      </> : <section className="panel connection-hint">No catalogues in this scope yet. Create a draft above, then publish it so teachers can author institution-scoped practicals.</section>}
    </>}
  </>
}

function StudentLabAssignmentsPage({ onNotify, onNavigate }: { onNotify: (message: string, kind?: ToastKind) => void; onNavigate: (page: string) => void }) {
  type LabAssignment = {
    id: string; class_id: string; class_name: string; title: string; instructions: string;
    due_at?: string | null; practical_revision_id?: string | null; practical_title?: string | null;
    laboratory_code: string; laboratory_title: string; discipline: string; procedure: string[]; rubric: string[];
    assistance_mode: 'guided' | 'free' | 'controlled_exam'; exam_restricted: number;
    max_attempts?: number | null; allow_reset: number; exam_duration_minutes?: number | null
  }
  type StudentSession = { id: string; status: 'in_progress' | 'paused' | 'submitted' | 'archived'; teacher_lab_assignment_id?: string | null; exam_ends_at?: string | null; exam_locked_at?: string | null; evidence?: Array<{ evidence_status: string; latest_review_feedback?: string | null }> }
  type ReportContent = { aim: string; method: string; observations: string[]; results: string[]; discussion: string; conclusion: string; references: string[]; measurementIds: string[] }
  const emptyReport = (): ReportContent => ({ aim: '', method: '', observations: [], results: [], discussion: '', conclusion: '', references: [], measurementIds: [] })
  const [assignments, setAssignments] = useState<LabAssignment[]>([])
  const [sessions, setSessions] = useState<StudentSession[]>([])
  const [reports, setReports] = useState<Record<string, ReportContent>>({})
  const [reportStatuses, setReportStatuses] = useState<Record<string, string>>({})
  const [reflections, setReflections] = useState<Record<string, string>>({})
  const [evidenceIds, setEvidenceIds] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = async () => {
    try {
      const [assignmentResult, sessionResult] = await Promise.all([
        API<{ assignments: LabAssignment[] }>('/laboratories/assignments'),
        API<{ sessions: StudentSession[] }>('/laboratories/sessions'),
      ])
      setAssignments(assignmentResult.assignments)
      setSessions(sessionResult.sessions)
      const reportResults = await Promise.all(sessionResult.sessions
        .filter((session) => session.teacher_lab_assignment_id)
        .map(async (session) => {
          const result = await API<{ report: { status: string; content: ReportContent } | null }>(`/laboratories/sessions/${session.id}/report`)
          return [session.id, result.report] as const
        }))
      setReports(Object.fromEntries(reportResults.map(([sessionId, report]) => [sessionId, report?.content || emptyReport()])))
      setReportStatuses(Object.fromEntries(reportResults.map(([sessionId, report]) => [sessionId, report?.status || 'not started'])))
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load your assigned practicals.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  const sessionFor = (assignmentId: string) => sessions.find((item) => item.teacher_lab_assignment_id === assignmentId && ['in_progress', 'paused'].includes(item.status))
  const completedSessionFor = (assignmentId: string) => sessions.find((item) => item.teacher_lab_assignment_id === assignmentId && item.status === 'submitted')
  const start = async (assignment: LabAssignment) => {
    setSavingId(assignment.id)
    try {
      const { session } = await API<{ session: StudentSession }>('/laboratories/sessions', request('POST', { teacherLabAssignmentId: assignment.id }))
      setSessions((current) => [session, ...current.filter((item) => item.id !== session.id)])
      onNotify('Practical started. Follow the steps and record your reflection before submitting.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not start this practical.') }
    finally { setSavingId('') }
  }
  const openSimulator = (assignment: LabAssignment, session: StudentSession) => {
    const supportedLabs: LabId[] = ['electronics', 'programming', 'statistics', 'chemistry', 'biology', 'physics', 'mathematics', 'engineering']
    if (!supportedLabs.includes(assignment.laboratory_code as LabId)) {
      setError('This practical has no supported in-app simulator yet. You can still record and submit your reflection.')
      return
    }
    try {
      sessionStorage.setItem('vester:assigned-laboratory-session', JSON.stringify({
        sessionId: session.id,
        lab: assignment.laboratory_code,
      }))
      onNavigate('laboratories')
    } catch {
      setError('Could not open the linked simulator on this device. Your practical and session are still saved.')
    }
  }
  const saveReflection = async (assignment: LabAssignment, session: StudentSession) => {
    const observation = reflections[assignment.id]?.trim()
    if (!observation || savingId) return
    const clientEntryId = evidenceIds[assignment.id] || crypto.randomUUID()
    setEvidenceIds((current) => ({ ...current, [assignment.id]: clientEntryId }))
    setSavingId(assignment.id)
    try {
      await API(`/laboratories/sessions/${session.id}/evidence`, request('POST', {
        clientEntryId, title: assignment.title, observation, conclusion: '',
      }))
      await API(`/laboratories/sessions/${session.id}`, request('PATCH', { status: 'submitted' }))
      setEvidenceIds((current) => { const next = { ...current }; delete next[assignment.id]; return next })
      await load()
      onNotify('Reflection saved and practical submitted.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not submit this practical.') }
    finally { setSavingId('') }
  }
  const updateReport = (sessionId: string, field: keyof ReportContent, value: string) => {
    setReports((current) => {
      const report = current[sessionId] || emptyReport()
      return {
        ...current,
        [sessionId]: {
          ...report,
          [field]: ['observations', 'results', 'references'].includes(field)
            ? value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
            : value,
        },
      }
    })
  }
  const saveReport = async (session: StudentSession, submit: boolean) => {
    const report = reports[session.id] || emptyReport()
    if (submit && (!report.aim.trim() || !report.conclusion.trim() || !(report.observations.length || report.results.length))) {
      setError('Add an aim, at least one observation or result, and a conclusion before submitting your report.')
      return
    }
    setSavingId(session.id)
    try {
      await API(`/laboratories/sessions/${session.id}/report`, request('PUT', { report }))
      if (submit) {
        await API(`/laboratories/sessions/${session.id}/report/submit`, request('POST', {}))
        await API(`/laboratories/sessions/${session.id}`, request('PATCH', { status: 'submitted' }))
        await load()
        onNotify('Structured practical report submitted for teacher review.', 'success')
      } else {
        setReportStatuses((current) => ({ ...current, [session.id]: 'draft' }))
        onNotify('Practical report draft saved.', 'success')
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save your practical report.') }
    finally { setSavingId('') }
  }
  return <>
    <PageHeading eyebrow="YOUR CLASSROOM PRACTICALS" title="Assigned practicals" description="Complete the teacher’s procedure, save a reflection to your lab record and submit it for review." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    {loading ? <section className="panel teacher-command-state" role="status">Loading assigned practicals…</section>
      : assignments.length ? <section className="workflow-list">{assignments.map((assignment) => {
        const session = sessionFor(assignment.id)
        const completedSession = completedSessionFor(assignment.id)
        const completed = Boolean(completedSession)
        return <article className="panel workflow-card" key={assignment.id}>
          <div className="workflow-card-heading"><div><span className="eyebrow">{assignment.class_name} · {assignment.laboratory_title}</span><h2>{assignment.title}</h2></div><span className={`invitation-status ${completed ? 'invitation-accepted' : ''}`}>{completed ? 'submitted' : session ? 'in progress' : 'assigned'}</span></div>
          {assignment.instructions && <p className="workflow-resource-description">{assignment.instructions}</p>}
          <ol className="workflow-procedure">{assignment.procedure.map((step, index) => <li key={`${assignment.id}-${index}`}>{step}</li>)}</ol>
          {assignment.rubric.length > 0 && <div><strong>Review criteria</strong><ul className="workflow-procedure">{assignment.rubric.map((item, index) => <li key={`${assignment.id}-rubric-${index}`}>{item}</li>)}</ul></div>}
          {assignment.due_at && <small>Due {formattedDate(assignment.due_at)}</small>}
          {assignment.assistance_mode === 'controlled_exam' && <p className="connection-hint">Controlled examination · AI assistance disabled{assignment.exam_duration_minutes ? ` · ${assignment.exam_duration_minutes} minutes from start` : ''}{assignment.max_attempts ? ` · maximum ${assignment.max_attempts} attempt${assignment.max_attempts === 1 ? '' : 's'}` : ''}</p>}
          {assignment.assistance_mode === 'controlled_exam' && session?.exam_ends_at && <p className="lab-exam-countdown" role="timer">Exam ends {formattedDate(session.exam_ends_at)}{session.exam_locked_at ? ' · locked' : ''}</p>}
          {!completed && !session && <Button onClick={() => void start(assignment)} disabled={savingId === assignment.id}>{savingId === assignment.id ? 'Starting…' : 'Start practical'} <Play size={14} /></Button>}
          {!completed && session && <div className="workflow-student-submit">
            {assignment.practical_revision_id && <p className="connection-hint">This assignment is linked to the published practical{assignment.practical_title ? ` “${assignment.practical_title}”` : ''}. Simulator readings will be saved to this assignment session.</p>}
            <Button variant="secondary" onClick={() => openSimulator(assignment, session)}>Open linked simulator <FlaskConical size={14} /></Button>
            <details className="workflow-report-disclosure">
              <summary><strong>Structured practical report</strong><span>{reportStatuses[session.id] || 'not started'}</span></summary>
              <label>Aim<input value={(reports[session.id] || emptyReport()).aim} onChange={(event) => updateReport(session.id, 'aim', event.target.value)} maxLength={2000} /></label>
              <label>Method<textarea value={(reports[session.id] || emptyReport()).method} onChange={(event) => updateReport(session.id, 'method', event.target.value)} rows={3} maxLength={6000} /></label>
              <label>Observations (one per line)<textarea value={(reports[session.id] || emptyReport()).observations.join('\n')} onChange={(event) => updateReport(session.id, 'observations', event.target.value)} rows={3} maxLength={6000} /></label>
              <label>Results (one per line)<textarea value={(reports[session.id] || emptyReport()).results.join('\n')} onChange={(event) => updateReport(session.id, 'results', event.target.value)} rows={3} maxLength={6000} /></label>
              <label>Discussion<textarea value={(reports[session.id] || emptyReport()).discussion} onChange={(event) => updateReport(session.id, 'discussion', event.target.value)} rows={3} maxLength={6000} /></label>
              <label>Conclusion<textarea value={(reports[session.id] || emptyReport()).conclusion} onChange={(event) => updateReport(session.id, 'conclusion', event.target.value)} rows={3} maxLength={4000} /></label>
              <label>References (one per line)<textarea value={(reports[session.id] || emptyReport()).references.join('\n')} onChange={(event) => updateReport(session.id, 'references', event.target.value)} rows={2} maxLength={4000} /></label>
              <div className="workflow-review-controls">
                <Button variant="secondary" disabled={savingId === session.id} onClick={() => void saveReport(session, false)}>Save report draft</Button>
                <Button disabled={savingId === session.id} onClick={() => void saveReport(session, true)}>Submit report <Send size={14} /></Button>
              </div>
            </details>
            <label>Reflection<textarea value={reflections[assignment.id] || ''} onChange={(event) => setReflections((current) => ({ ...current, [assignment.id]: event.target.value }))} rows={4} maxLength={10000} placeholder="Describe what you observed and what you learned from the procedure." required /></label>
            <Button onClick={() => void saveReflection(assignment, session)} disabled={!reflections[assignment.id]?.trim() || savingId === assignment.id}>{savingId === assignment.id ? 'Submitting…' : 'Save reflection and submit'} <Send size={14} /></Button>
          </div>}
          {completed && <div className="connection-hint"><p>Your practical and reflection have been submitted.</p>{completedSession?.evidence?.map((evidence, index) => <p key={`${completedSession.id}-${index}`}><strong>Review: {evidence.evidence_status.replaceAll('_', ' ')}</strong>{evidence.latest_review_feedback ? ` · ${evidence.latest_review_feedback}` : ''}</p>)}</div>}
        </article>
      })}</section> : <section className="panel connection-hint">Your teachers have not published a virtual practical for your class yet.</section>}
  </>
}

function DashboardExperienceLinks({ role, memberships, onNavigate, premiumAccessRestricted, studentChatDisabled }: {
  role: Role
  memberships: InstitutionMembership[]
  onNavigate: (page: string) => void
  premiumAccessRestricted: boolean
  studentChatDisabled: boolean
}) {
  const canOpenClassroom = ['student', 'teacher', 'lecturer', 'tutor'].includes(role)
  const canManageCollaboration = institutionAdminRoles.includes(role)
    || memberships.some((membership) => institutionAdminRoles.includes(membership.role as Role))
  const isInstitutionAdmin = institutionAdminRoles.includes(role)
  const shortcuts: Array<{ page: string; eyebrow: string; title: string; description: string; action: string; icon: ReactNode }> = role === 'student'
    ? [
      { page: 'tutor', eyebrow: 'PERSONAL TUTOR', title: 'AI tutor', description: 'Continue a subject conversation and get step-by-step help.', action: 'Open AI tutor', icon: <Brain size={18} /> },
      { page: 'ai-classroom', eyebrow: 'SCHEDULED VESTER AI', title: 'AI classroom', description: 'Schedule an interactive lesson with voice, camera snapshots, and a shared whiteboard.', action: 'Schedule an AI class', icon: <CalendarDays size={18} /> },
      { page: 'laboratories', eyebrow: 'PRACTICAL LEARNING', title: 'Virtual laboratories', description: 'Explore interactive simulations and save practical evidence.', action: 'Open laboratories', icon: <FlaskConical size={18} /> },
      { page: 'student-lab-assignments', eyebrow: 'ASSIGNED PRACTICALS', title: 'Teacher-assigned labs', description: 'Review practical instructions and submit your experiment evidence.', action: 'View assigned practicals', icon: <ClipboardCheck size={18} /> },
      { page: 'exams', eyebrow: 'ASSESSMENT', title: 'Exams and CATs', description: 'Practise with generated assessments and review your results.', action: 'Open assessments', icon: <Target size={18} /> },
      { page: 'class-cats', eyebrow: 'CLASS ASSESSMENT', title: 'Timed class CATs', description: 'Open assigned class assessments and review your submissions.', action: 'Open class CATs', icon: <ClipboardCheck size={18} /> },
      { page: 'library', eyebrow: 'VESTER KNOWLEDGE', title: 'Study library', description: 'Search public book catalogs and open available readers.', action: 'Search the library', icon: <BookOpen size={18} /> },
      { page: 'planner', eyebrow: 'STUDY ROUTINE', title: 'Study planner', description: 'Organize learning tasks and make time for focused practice.', action: 'Open planner', icon: <CalendarDays size={18} /> },
      { page: 'progress', eyebrow: 'LEARNING INSIGHTS', title: 'Progress and mastery', description: 'Review assessment results, activity, and topic mastery.', action: 'View progress', icon: <TrendingUp size={18} /> },
      { page: 'projects', eyebrow: 'CAREER & INNOVATION', title: 'Projects and portfolio', description: 'Record project work, reflections, and evidence of learning.', action: 'Open portfolio', icon: <FileText size={18} /> },
    ]
    : ['teacher', 'lecturer', 'tutor'].includes(role)
      ? [
        { page: 'teacher-command', eyebrow: 'TEACHING INTELLIGENCE', title: 'AI command centre', description: 'Review class insights and teaching recommendations.', action: 'Open command centre', icon: <Brain size={18} /> },
        { page: 'teacher-lessons', eyebrow: 'LESSON PLANNING', title: 'AI lesson studio', description: 'Prepare lesson drafts from your assigned curriculum and outcomes.', action: 'Open lesson studio', icon: <BookOpen size={18} /> },
        { page: 'ai-classroom', eyebrow: 'VESTER AI CLASSROOM', title: 'AI-led class sessions', description: 'Schedule Vester AI lessons for an assigned class and monitor who joins without viewing private tutoring conversations.', action: 'Manage AI classes', icon: <CalendarDays size={18} /> },
        { page: 'teacher-lab-assignments', eyebrow: 'PRACTICAL LEARNING', title: 'Virtual lab assignments', description: 'Create and review practical assignments for your classes.', action: 'Manage lab assignments', icon: <FlaskConical size={18} /> },
        { page: 'class-cats', eyebrow: 'ASSESSMENT', title: 'Timed class CATs', description: 'Set up class assessments and review learner submissions.', action: 'Open class CATs', icon: <ClipboardCheck size={18} /> },
        { page: 'classroom-pulses', eyebrow: 'LEARNER CHECK-INS', title: 'Classroom check-ins', description: 'Create quick check-ins and see how learners are doing.', action: 'Open check-ins', icon: <Activity size={18} /> },
        { page: 'teacher-parent-messages', eyebrow: 'FAMILY COMMUNICATION', title: 'Parent messages', description: 'Prepare and send updates to guardians linked to your class.', action: 'Open parent messages', icon: <MessageCircle size={18} /> },
        { page: 'attendance', eyebrow: 'CLASS RECORDS', title: 'Attendance and records', description: 'Review attendance and learner records for your classes.', action: 'Open attendance', icon: <Users size={18} /> },
        { page: 'teacher-shared-resources', eyebrow: 'TEACHER RESOURCES', title: 'Shared resources', description: 'Create and publish resources for colleagues at your institution.', action: 'Open resources', icon: <FileText size={18} /> },
      ]
      : isInstitutionAdmin
        ? [
          { page: 'institutions', eyebrow: 'CAMPUS OPERATIONS', title: 'Institution workspace', description: 'Manage institution members, classes, and learner rosters.', action: 'Open institution workspace', icon: <Building2 size={18} /> },
          { page: 'finance', eyebrow: 'FINANCE & BILLING', title: 'Finance dashboard', description: 'Review institution finance and payment workflows available to your role.', action: 'Open finance', icon: <CreditCard size={18} /> },
        ]
        : role === 'super_admin'
          ? [
            { page: 'super-schools', eyebrow: 'SCHOOL NETWORK', title: 'Schools and administrators', description: 'Provision schools and manage school administrator access.', action: 'Manage schools', icon: <Building2 size={18} /> },
            { page: 'super-institutions', eyebrow: 'INSTITUTION OVERSIGHT', title: 'Institution directory', description: 'Review institution membership, chat policy, and workspace details.', action: 'Open institutions', icon: <Users size={18} /> },
            { page: 'super-users', eyebrow: 'PLATFORM ACCOUNTS', title: 'Users and permissions', description: 'Manage platform accounts, roles, and account status.', action: 'Manage users', icon: <ShieldCheck size={18} /> },
            { page: 'super-academic', eyebrow: 'LEARNING INSIGHTS', title: 'Academic oversight', description: 'Review institution-level academic activity and outcomes.', action: 'Open academic oversight', icon: <TrendingUp size={18} /> },
            { page: 'super-finance', eyebrow: 'PLATFORM FINANCE', title: 'Finance oversight', description: 'Review subscription and payment activity across the platform.', action: 'Open finance oversight', icon: <CreditCard size={18} /> },
            { page: 'super-audit', eyebrow: 'GOVERNANCE', title: 'Audit trails', description: 'Review recorded platform and institutional actions.', action: 'Open audit trails', icon: <FileText size={18} /> },
            { page: 'super-operations', eyebrow: 'SERVICE HEALTH', title: 'Server and database', description: 'Inspect the active server process, database, and document queue.', action: 'Open operations', icon: <Activity size={18} /> },
            { page: 'super-config', eyebrow: 'PLATFORM SETTINGS', title: 'Platform configuration', description: 'Review platform-wide policy and service configuration.', action: 'Open configuration', icon: <Settings2 size={18} /> },
          ]
          : []
  if (!canOpenClassroom && !canManageCollaboration && shortcuts.length === 0) return null

  return <details className="dashboard-disclosure dashboard-experiences">
    <summary className="dashboard-experiences-heading"><div>
      <span className="eyebrow">{role === 'student' ? 'YOUR LEARNING TOOLS' : ['teacher', 'lecturer', 'tutor'].includes(role) ? 'TEACHING WORKSPACE' : role === 'super_admin' ? 'PLATFORM WORKSPACE' : isInstitutionAdmin ? 'INSTITUTION WORKSPACE' : 'LEARN TOGETHER'}</span>
      <h2>{role === 'student' ? 'Continue learning' : ['teacher', 'lecturer', 'tutor'].includes(role) ? 'Your teaching tools' : role === 'super_admin' ? 'Platform operations' : isInstitutionAdmin ? 'Institution services' : 'Classrooms & collaboration'}</h2>
    </div></summary>
    <div className="dashboard-experiences-grid">
      {shortcuts.map((shortcut) => {
        const requiresPlan = role === 'student' && premiumAccessRestricted && aiGeneratedServicePages.has(shortcut.page)
        return <article className="panel dashboard-experience-card" key={shortcut.page}>
          <span className="dashboard-experience-icon">{shortcut.icon}</span>
          <div>
            <span className="eyebrow">{shortcut.eyebrow}</span>
            <h3>{shortcut.title}</h3>
            <p>{shortcut.description}</p>
            {requiresPlan && <small className="config-footnote">AI access is paused until you choose a plan.</small>}
          </div>
          <Button
            variant="secondary"
            onClick={() => onNavigate(requiresPlan ? 'payments' : shortcut.page)}
          >
            {requiresPlan ? 'Choose a plan' : shortcut.action}
            <ArrowRight size={14} />
          </Button>
        </article>
      })}
      {canOpenClassroom && <DashboardClassroomCard onNavigate={onNavigate} />}
      {canOpenClassroom && <article className="panel dashboard-experience-card">
        <span className="dashboard-experience-icon"><CalendarDays size={18} /></span>
        <div><span className="eyebrow">LIVE CLASSROOM</span><h3>Virtual classes & whiteboard</h3><p>Open your class schedule. The digital whiteboard appears when a teacher starts a class.</p></div>
        <Button variant="secondary" onClick={() => onNavigate('online-classes')}>Open virtual classes <ArrowRight size={14} /></Button>
      </article>}
      {canOpenClassroom && <article className="panel dashboard-experience-card">
        <span className="dashboard-experience-icon"><MessageCircle size={18} /></span>
        <div><span className="eyebrow">CLASS COMMUNITY</span><h3>Class chats with Vester AI</h3><p>{role === 'student' && studentChatDisabled ? 'Student chat is disabled by your institution. Ask an administrator to restore access.' : 'Open your class chat to ask Vester directly or mention @Vester in a conversation.'}</p></div>
        <Button variant="secondary" disabled={role === 'student' && studentChatDisabled} onClick={() => onNavigate(role === 'student' && premiumAccessRestricted ? 'payments' : 'chats')}>
          {role === 'student' && studentChatDisabled ? 'Disabled by institution' : role === 'student' && premiumAccessRestricted ? 'Choose a plan' : 'Open class chats'}
          {!(role === 'student' && studentChatDisabled) && <ArrowRight size={14} />}
        </Button>
      </article>}
      {canManageCollaboration && <article className="panel dashboard-experience-card">
        <span className="dashboard-experience-icon"><Building2 size={18} /></span>
        <div><span className="eyebrow">INSTITUTION NETWORK</span><h3>Cross-institution collaborations</h3><p>Request a shared project with another institution and review incoming proposals.</p></div>
        <Button variant="secondary" onClick={() => onNavigate('institutions')}>Open institution hub <ArrowRight size={14} /></Button>
      </article>}
    </div>
  </details>
}

function DashboardClassroomCard({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [sessions, setSessions] = useState<OnlineClassSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    API<{ sessions: OnlineClassSession[] }>('/online-classes')
      .then(({ sessions: result }) => { if (active) setSessions(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load your class schedule.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const nextSession = sessions
    .filter((session) => !session.ended_at)
    .sort((left, right) => {
      const leftStarted = left.started_at ? 0 : 1
      const rightStarted = right.started_at ? 0 : 1
      return leftStarted - rightStarted || new Date(left.starts_at).getTime() - new Date(right.starts_at).getTime()
    })[0]
  const live = Boolean(nextSession?.started_at)
  return <article className="panel dashboard-experience-card dashboard-classroom-card">
    <span className={`dashboard-experience-icon ${live ? 'dashboard-live-icon' : ''}`}><CalendarDays size={18} /></span>
    <div><span className="eyebrow">{live ? 'CLASS IN PROGRESS' : 'NEXT CLASS'}</span>
      {loading ? <h3>Checking your class schedule…</h3> : error ? <><h3>Class schedule unavailable</h3><p>{error}</p></> : nextSession
        ? <><h3>{nextSession.title}</h3><p>{nextSession.class_name} · {nextSession.institution_name}</p><small>{live ? 'Your teacher has started this class. Open the schedule to join and see its whiteboard.' : `${new Date(nextSession.starts_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · ${nextSession.duration_minutes} min`}</small></>
        : <><h3>No upcoming classes</h3><p>Scheduled online classes will appear here when your institution adds them.</p></>}
    </div>
    <Button variant="secondary" onClick={() => onNavigate('online-classes')}>{live ? 'Open live class' : 'View class schedule'} <ArrowRight size={14} /></Button>
  </article>
}

function RewardsDashboardCard({ audience, onNavigate }: { audience: 'student' | 'teacher'; onNavigate: (page: string) => void }) {
  const isTeacher = audience === 'teacher'
  return <section className="panel reward-panel reward-dashboard-card">
    <div className="panel-heading">
      <div>
        <span className="eyebrow">{isTeacher ? 'CLASS RECOGNITION' : 'ACADEMIC RECOGNITION'}</span>
        <h3>{isTeacher ? 'Academic rewards for your classes' : 'Track your academic rewards'}</h3>
        <p>{isTeacher
          ? 'Review class evidence, run VesterAI analysis, approve awards and manage student appeals.'
          : 'See class reports and approved awards. Eligible awards can be requested for M-PESA withdrawal after teacher and finance review.'}</p>
      </div>
      <Award size={19} />
    </div>
    <Button onClick={() => onNavigate('academic-rewards')}>{isTeacher ? 'Open class rewards' : 'View my rewards'} <ArrowRight size={14} /></Button>
  </section>
}

function TeacherClassesPanel() {
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [progress, setProgress] = useState<LearnerProgress | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    API<{ classes: typeof classes }>('/teacher/classes')
      .then((result) => {
        setClasses(result.classes)
        const firstStudent = result.classes.flatMap((item) => item.students || [])[0]
        setSelectedStudentId(firstStudent?.student_user_id || '')
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load your class rosters.'))
  }, [])
  useEffect(() => {
    if (!selectedStudentId) {
      setProgress(null)
      return
    }
    API<LearnerProgress>(`/teacher/students/${selectedStudentId}/progress`)
      .then((result) => { setProgress(result); setError('') })
      .catch((reason) => { setProgress(null); setError(reason instanceof Error ? reason.message : 'Could not load learner progress.') })
  }, [selectedStudentId])
  const learnerCount = new Set(classes.flatMap((item) => item.students || []).map((student) => student.student_user_id)).size
  return <>
    <DashboardWelcome eyebrow="TEACHING OVERVIEW" title="Every learner, moving forward." description="Your classes and learner progress are gathered here, ready for the next useful conversation." icon={<GraduationCap size={24} />} />
    <div className="dashboard-role-metrics">
      <MetricCard icon={<BookOpen size={17} />} label="Assigned classes" value={classes.length} note="Your teaching rosters" tint="violet" />
      <MetricCard icon={<Users size={17} />} label="Learners" value={learnerCount} note="Across assigned classes" tint="mint" />
      <MetricCard icon={<TrendingUp size={17} />} label="Average score" value={progress ? `${progress.metrics.averageScore}%` : '—'} note={progress ? `For ${progress.learner.displayName || 'selected learner'}` : 'Select a learner to review'} tint="amber" />
    </div>
    <section className="panel class-roster-manager teacher-classes-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR TEACHING ROSTERS</span><h3>Assigned classes</h3></div><GraduationCap size={18} /></div>
    {error && <div className="form-alert" role="alert">{error}</div>}
    {classes.length ? <div className="teacher-dashboard-grid"><div>{classes.map((item) => <div className="teacher-class-card" key={item.id}><strong>{item.name}{item.academic_level ? ` · ${item.academic_level}` : ''}</strong><small>{item.institution_name} · {(item.students || []).length} students</small>{(item.students || []).map((student) => <button className={`teacher-student-link ${student.student_user_id === selectedStudentId ? 'teacher-student-selected' : ''}`} key={student.student_user_id} onClick={() => setSelectedStudentId(student.student_user_id)}><span className="avatar avatar-small">{initials(student.display_name || student.email)}</span><span><strong>{student.display_name || student.email}</strong><small>{student.academic_level || student.email}</small></span><ChevronRight size={14} /></button>)}</div>)}</div>
      {progress ? <LearnerProgressPanel progress={progress} /> : <div className="connection-hint">Select a learner from an assigned class to review their progress.</div>}
    </div> : !error && <div className="connection-hint">An institution administrator will assign classes and student rosters here.</div>}
    </section>
  </>
}

function LearnerProgressPanel({ progress }: { progress: LearnerProgress }) {
  return <section className="learner-report"><div className="learner-report-heading"><span className="eyebrow">LEARNER PROGRESS</span><h3>{progress.learner.displayName || progress.learner.email}</h3><p>{progress.learner.academicLevel || progress.learner.educationSector}</p></div>
    <div className="learner-report-metrics"><article><strong>{progress.metrics.averageScore}%</strong><small>Average score</small></article><article><strong>{progress.metrics.completedAssessments}</strong><small>Completed practice</small></article><article><strong>{progress.metrics.practiceLast7Days}</strong><small>Last 7 days</small></article></div>
    {progress.mastery.length > 0 && <div className="learner-report-section"><span className="eyebrow">TOPICS TO SUPPORT</span>{progress.mastery.slice(0, 5).map((topic) => <div className="learner-mastery-row" key={topic.id}><span><strong>{topic.topic}</strong><small>{topic.subject_name}</small></span><b>{Math.round(topic.mastery_score)}%</b><span className="learner-mastery-bar"><i style={{ width: `${Math.min(100, Math.max(0, topic.mastery_score))}%` }} /></span></div>)}</div>}
    <div className="learner-report-section"><span className="eyebrow">RECENT PRACTICE</span>{progress.recentResults.length ? progress.recentResults.slice(0, 5).map((result) => <div className="learner-result-row" key={result.id}><span><strong>{result.title}</strong><small>{result.subject_name || result.topic} · {formattedDate(result.submitted_at)}</small></span><b>{result.score}/{result.total}</b></div>) : <div className="connection-hint">No completed practice results yet.</div>}</div>
    {progress.activities?.length ? <div className="learner-report-section"><span className="eyebrow">ACTIVITY OVERVIEWS · ADVISORY</span>{progress.activities.slice(0, 5).map((activity) => <div className="learner-result-row" key={activity.id}><span><strong>{activity.title}</strong><small>{activity.overview_status === 'ready' ? activity.overview_text : activity.overview_status === 'failed' ? 'Overview unavailable; recorded activity remains available.' : 'AI overview is being prepared.'}</small></span><b>{activity.verification_status === 'verified' ? 'Verified' : 'Reported'}</b></div>)}</div> : null}
  </section>
}

function TeacherCommandCentre({ onNavigate, compact = false }: { onNavigate: (page: string) => void; compact?: boolean }) {
  const [data, setData] = useState<TeacherCommandCentreData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    API<TeacherCommandCentreData>('/teacher/command-centre')
      .then((result) => { if (active) setData(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load the teaching overview.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return <>
    {!compact && <PageHeading eyebrow="TEACHER COMMAND CENTRE" title="Your next best actions." description="A live overview of your assigned classes, work awaiting marking, scheduled classes, and lesson drafts." action={<Button variant="secondary" onClick={() => onNavigate('teacher-lessons')}>Open AI Lesson Studio <ArrowRight size={14} /></Button>} />}
    {loading && <section className="panel teacher-command-state" role="status">Loading your teaching priorities…</section>}
    {error && <section className="panel teacher-command-state teacher-command-error" role="alert"><ShieldAlert size={18} /><span>{error}</span></section>}
    {data && <>
      {!compact && <div className="dashboard-role-metrics teacher-command-metrics">
        <MetricCard icon={<Users size={17} />} label="Assigned classes" value={data.summary.assignedClasses} note="Current teacher assignments" tint="violet" />
        <MetricCard icon={<GraduationCap size={17} />} label="Learners" value={data.summary.learners} note="Across your assigned rosters" tint="blue" />
        <MetricCard icon={<ClipboardCheck size={17} />} label="Submissions to mark" value={data.summary.submissionsToMark} note="Submitted work without a mark" tint="orange" />
        <MetricCard icon={<CalendarDays size={17} />} label="Upcoming classes" value={data.summary.upcomingClasses} note="Scheduled or currently live" tint="green" />
      </div>}
      <div className="teacher-command-grid">
        <section className="panel teacher-command-card">
          <div className="panel-heading"><div><span className="eyebrow">MARKING QUEUE</span><h3>Submitted work</h3><p>Only submitted work without a mark is listed.</p></div><ClipboardCheck size={19} /></div>
          {data.pendingMarking.length ? <div className="teacher-command-list">{data.pendingMarking.map((item) => <div className="teacher-command-row" key={item.id}>
            <span><strong>{item.title}</strong><small>{item.class_name} · {item.pending_count} {item.pending_count === 1 ? 'submission' : 'submissions'}{item.due_at ? ` · Due ${new Date(item.due_at).toLocaleDateString()}` : ''}</small></span>
            <Button variant="quiet" onClick={() => onNavigate('assignments')}>Review <ArrowRight size={13} /></Button>
          </div>)}</div> : <EmptyState icon={<CheckCircle2 size={20} />} title="No submissions are waiting for marks" text="New submitted work will appear here." />}
          {data.pendingMarking.length > 0 && <Button variant="secondary" onClick={() => onNavigate('assignments')}>Open assignments <ArrowRight size={14} /></Button>}
        </section>
        <section className="panel teacher-command-card">
          <div className="panel-heading"><div><span className="eyebrow">CLASS SCHEDULE</span><h3>Next sessions</h3><p>Upcoming and currently running online classes.</p></div><CalendarDays size={19} /></div>
          {data.upcomingClasses.length ? <div className="teacher-command-list">{data.upcomingClasses.map((session) => <div className="teacher-command-row" key={session.id}>
            <span><strong>{session.title}</strong><small>{session.class_name} · {session.started_at ? 'In progress' : new Date(session.starts_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></span>
            {session.started_at && <span className="invitation-status invitation-accepted">Live</span>}
          </div>)}</div> : <EmptyState icon={<CalendarDays size={20} />} title="No sessions scheduled" text="Classes you schedule will appear here." />}
          <Button variant="secondary" onClick={() => onNavigate('online-classes')}>Open virtual classes <ArrowRight size={14} /></Button>
        </section>
        <section className="panel teacher-command-card teacher-command-focus">
          <div className="panel-heading"><div><span className="eyebrow">LESSON PREPARATION</span><h3>Review your lesson drafts</h3><p>{data.summary.draftLessonPlans} saved draft{data.summary.draftLessonPlans === 1 ? '' : 's'} need teacher review.</p></div><BookOpen size={19} /></div>
          <Button onClick={() => onNavigate('teacher-lessons')}>Open AI Lesson Studio <ArrowRight size={14} /></Button>
        </section>
        <section className="panel teacher-command-card">
          <div className="panel-heading"><div><span className="eyebrow">LEARNER SUPPORT · ADVISORY</span><h3>Topics to review together</h3><p>Prompts use recorded mastery below 50% after at least two attempts. They are not risk scores or conclusions.</p></div><TrendingUp size={19} /></div>
          {data.supportPrompts.length ? <div className="teacher-command-list">{data.supportPrompts.map((prompt) => <div className="teacher-command-row" key={`${prompt.class_id}-${prompt.student_user_id}-${prompt.topic}`}>
            <span><strong>{prompt.student_name || 'Learner'} · {prompt.topic}</strong><small>{prompt.class_name} · {prompt.subject_name} · recorded mastery {Math.round(prompt.mastery_score)}% across {prompt.attempts} attempts{prompt.last_assessed_at ? ` · assessed ${formattedDate(prompt.last_assessed_at)}` : ''}</small><small>Source: {prompt.source.replaceAll('_', ' ')}. {prompt.recommended_follow_up}</small></span>
          </div>)}</div> : <EmptyState icon={<CheckCircle2 size={20} />} title="No mastery prompts right now" text="Prompts appear when recorded mastery is below 50% after at least two attempts." />}
          {data.summary.supportPromptCount > data.supportPrompts.length && <small className="teacher-support-more">Showing {data.supportPrompts.length} of {data.summary.supportPromptCount} prompts.</small>}
        </section>
      </div>
      {!compact && <section className="panel teacher-command-classes">
        <div className="panel-heading"><div><span className="eyebrow">YOUR CLASSES</span><h3>Assigned teaching groups</h3><p>{data.summary.attendanceSessionsThisWeek} attendance session{data.summary.attendanceSessionsThisWeek === 1 ? '' : 's'} recorded in the last seven days.</p></div><Users size={19} /></div>
        {data.classes.length ? <div className="teacher-command-class-grid">{data.classes.map((classItem) => <article className="teacher-class-card" key={classItem.id}><strong>{classItem.name}</strong><small>{classItem.academic_level || 'Class level not set'} · {classItem.student_count} learners</small><Button variant="quiet" onClick={() => onNavigate('dashboard')}>View roster <ArrowRight size={13} /></Button></article>)}</div> : <EmptyState icon={<Users size={20} />} title="No assigned classes" text="Your institution’s class assignments will appear here." />}
      </section>}
    </>}
  </>
}

function TeacherLessonStudio({ onNotify }: { onNotify: (message: string, kind?: ToastKind) => void }) {
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [curricula, setCurricula] = useState<TeacherCurriculum[]>([])
  const [curriculumId, setCurriculumId] = useState('')
  const [assignedCurriculumId, setAssignedCurriculumId] = useState('')
  const [curriculumDetail, setCurriculumDetail] = useState<TeacherCurriculumDetail | null>(null)
  const [outcomeId, setOutcomeId] = useState('')
  const [plans, setPlans] = useState<TeacherLessonPlan[]>([])
  const [activePlan, setActivePlan] = useState<TeacherLessonPlan | null>(null)
  const [durationMinutes, setDurationMinutes] = useState(45)
  const [title, setTitle] = useState('')
  const [lessonFocus, setLessonFocus] = useState('')
  const [teacherContext, setTeacherContext] = useState('')
  const [teacherNotes, setTeacherNotes] = useState('')
  const [loadingClasses, setLoadingClasses] = useState(true)
  const [loadingCurriculum, setLoadingCurriculum] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [assigningCurriculum, setAssigningCurriculum] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    API<{ classes: InstitutionClass[] }>('/teacher/classes')
      .then(({ classes: result }) => {
        if (!active) return
        setClasses(result)
        setClassId(result[0]?.id || '')
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load your assigned classes.') })
      .finally(() => { if (active) setLoadingClasses(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!classId) {
      setCurricula([])
      setPlans([])
      setCurriculumId('')
      setAssignedCurriculumId('')
      setCurriculumDetail(null)
      setActivePlan(null)
      return
    }
    let active = true
    setError('')
    setCurriculumId('')
    setCurriculumDetail(null)
    setOutcomeId('')
    setActivePlan(null)
    setLoadingCurriculum(true)
    Promise.all([
      API<TeacherCurriculaResult>(`/teacher/curricula?classId=${encodeURIComponent(classId)}`),
      API<{ plans: TeacherLessonPlan[] }>(`/teacher/lesson-plans?classId=${encodeURIComponent(classId)}`),
    ])
      .then(([curriculumResult, planResult]) => {
        if (!active) return
        setCurricula(curriculumResult.curricula)
        setAssignedCurriculumId(curriculumResult.assignedCurriculumId || '')
        setCurriculumId(curriculumResult.assignedCurriculumId || '')
        setPlans(planResult.plans)
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load lesson studio data.') })
      .finally(() => { if (active) setLoadingCurriculum(false) })
    return () => { active = false }
  }, [classId])

  useEffect(() => {
    if (!classId || !curriculumId || curriculumId !== assignedCurriculumId) {
      setCurriculumDetail(null)
      setOutcomeId('')
      return
    }
    let active = true
    setCurriculumDetail(null)
    setOutcomeId('')
    API<TeacherCurriculumDetail>(`/teacher/curricula/${encodeURIComponent(curriculumId)}?classId=${encodeURIComponent(classId)}`)
      .then((result) => { if (active) setCurriculumDetail(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load curriculum outcomes.') })
    return () => { active = false }
  }, [classId, curriculumId, assignedCurriculumId])

  const outcomes = (curriculumDetail?.learningAreas || []).filter((item) => item.outcome_id && item.outcome_title)
  const assignCurriculum = async () => {
    if (!classId || !curriculumId || assigningCurriculum) return
    setAssigningCurriculum(true)
    setError('')
    try {
      const { assignment } = await API<{ assignment: { curriculum_id: string } }>('/teacher/curricula/assignment', request('POST', {
        classId,
        curriculumId,
      }))
      setAssignedCurriculumId(assignment.curriculum_id)
      onNotify('Curriculum assigned to this class. Lesson generation will use its official outcomes.', 'success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not assign this curriculum to the class.')
    } finally { setAssigningCurriculum(false) }
  }
  const handleGenerate = async (event: FormEvent) => {
    event.preventDefault()
    if (!classId || !curriculumId || curriculumId !== assignedCurriculumId || !outcomeId) {
      setError('Assign an active curriculum to this class, then choose one of its learning outcomes.')
      return
    }
    setGenerating(true)
    setError('')
    try {
      const { plan } = await API<{ plan: TeacherLessonPlan }>('/teacher/lesson-plans/generate', request('POST', {
        classId, curriculumId, outcomeId, durationMinutes, title, lessonFocus, teacherContext,
      }))
      setActivePlan(plan)
      setTeacherNotes(plan.plan.teacherNotes)
      setPlans((current) => [plan, ...current.filter((item) => item.id !== plan.id)])
      onNotify('Lesson draft generated and saved. Review it before use.', 'success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not generate the lesson draft.')
    } finally {
      setGenerating(false)
    }
  }

  const savePlan = async (status: 'draft' | 'approved') => {
    if (!activePlan) return
    setSaving(true)
    setError('')
    try {
      const { plan } = await API<{ plan: TeacherLessonPlan }>(`/teacher/lesson-plans/${activePlan.id}`, request('PATCH', {
        title: activePlan.title,
        teacherNotes,
        status,
      }))
      setActivePlan(plan)
      setPlans((current) => current.map((item) => item.id === plan.id ? plan : item))
      onNotify(status === 'approved' ? 'Lesson marked reviewed and approved.' : 'Lesson draft saved.', 'success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save your lesson review.')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <PageHeading eyebrow="VESTER AI LESSON ARCHITECT" title="Plan with the curriculum in view." description="Generate a structured lesson draft from an assigned class and an existing curriculum outcome. You remain responsible for reviewing and approving it." />
    <section className="panel teacher-lesson-builder">
      <div className="panel-heading"><div><span className="eyebrow">CREATE A LESSON DRAFT</span><h3>Start with a learning outcome</h3><p>Curriculum choices are limited to active global or institution curricula available to this class.</p></div><BookOpen size={19} /></div>
      {error && <div className="teacher-lesson-error" role="alert"><ShieldAlert size={17} />{error}</div>}
      {loadingClasses ? <div className="teacher-command-state" role="status">Loading assigned classes…</div> : classes.length === 0 ? <EmptyState icon={<GraduationCap size={20} />} title="No assigned classes" text="A current class assignment is required to create a curriculum-linked lesson." /> : <form className="teacher-studio-form" onSubmit={handleGenerate}>
        <label>Assigned class<select value={classId} onChange={(event) => setClassId(event.target.value)} required>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}{item.academic_level ? ` · ${item.academic_level}` : ''}</option>)}</select></label>
        <label>Curriculum assigned to this class<select value={curriculumId} onChange={(event) => { setCurriculumId(event.target.value); setCurriculumDetail(null); setOutcomeId('') }} disabled={loadingCurriculum || !curricula.length} required><option value="">{loadingCurriculum ? 'Loading curricula…' : curricula.length ? 'Select an active curriculum' : 'No active curriculum available'}</option>{curricula.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.learning_area_count} learning areas</option>)}</select></label>
        {curriculumId && curriculumId !== assignedCurriculumId && <div className="teacher-studio-wide teacher-curriculum-assignment"><span>This curriculum is not assigned to the selected class. Assign it before using its outcomes.</span><Button type="button" variant="secondary" onClick={() => void assignCurriculum()} disabled={assigningCurriculum}>{assigningCurriculum ? 'Assigning…' : 'Assign curriculum to class'} <Check size={14} /></Button></div>}
        {!curricula.length && !loadingCurriculum && <p className="teacher-outcome-context teacher-studio-wide">No active curriculum is available to this school. An institution administrator must activate or import one before lesson planning can continue.</p>}
        <label className="teacher-studio-wide">Learning outcome<select value={outcomeId} onChange={(event) => setOutcomeId(event.target.value)} disabled={!curriculumDetail || !outcomes.length} required><option value="">{outcomes.length ? 'Select an official learning outcome' : 'Select a curriculum with available outcomes'}</option>{outcomes.map((item) => <option key={item.outcome_id} value={item.outcome_id}>{item.outcome_code} · {item.outcome_title}{item.grade_band ? ` · ${item.grade_band}` : ''}</option>)}</select></label>
        {outcomeId && curriculumDetail && <p className="teacher-outcome-context teacher-studio-wide">{outcomes.find((item) => item.outcome_id === outcomeId)?.outcome_description || 'This curriculum outcome has no additional description.'}</p>}
        <label>Lesson title (optional)<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="Let Vester suggest a title" /></label>
        <label>Duration (minutes)<input type="number" value={durationMinutes} min={15} max={180} step={1} onChange={(event) => setDurationMinutes(Number(event.target.value))} required /></label>
        <label className="teacher-studio-wide">Lesson focus (optional)<input value={lessonFocus} onChange={(event) => setLessonFocus(event.target.value)} maxLength={800} placeholder="e.g. use visual models before introducing the formula" /></label>
        <label className="teacher-studio-wide">Teaching context (optional)<textarea value={teacherContext} onChange={(event) => setTeacherContext(event.target.value)} maxLength={2000} rows={3} placeholder="Share resources, constraints, or teaching preferences. Do not include learner names or personal information." /></label>
        <div className="teacher-studio-wide teacher-studio-submit"><small>AI-generated material is a draft, not verified curriculum advice. Review for accuracy, safety, and local requirements.</small><Button type="submit" disabled={generating || loadingCurriculum || !outcomeId || curriculumId !== assignedCurriculumId}>{generating ? 'Creating lesson draft…' : 'Generate lesson draft'} <ArrowRight size={14} /></Button></div>
      </form>}
    </section>
    <div className="teacher-lesson-workspace">
      <section className="panel teacher-lesson-library">
        <div className="panel-heading"><div><span className="eyebrow">SAVED LESSONS</span><h3>Class lesson library</h3><p>Teacher-created plans for this assigned class.</p></div><FileText size={19} /></div>
        {loadingCurriculum && !plans.length ? <div className="teacher-command-state" role="status">Loading saved lesson plans…</div> : plans.length ? <div className="teacher-lesson-list">{plans.map((item) => <button className={`teacher-lesson-list-item ${activePlan?.id === item.id ? 'teacher-lesson-list-selected' : ''}`} key={item.id} onClick={() => { setActivePlan(item); setTeacherNotes(item.plan.teacherNotes) }}><span><strong>{item.title}</strong><small>{item.outcome_code} · {item.duration_minutes} min</small></span><span className={`invitation-status ${item.status === 'approved' ? 'invitation-accepted' : ''}`}>{item.status}</span></button>)}</div> : <EmptyState icon={<BookOpen size={20} />} title="No lesson plans saved yet" text="Generate your first draft from an available curriculum outcome." />}
      </section>
      <section className="panel teacher-lesson-detail">
        {!activePlan ? <EmptyState icon={<BookOpen size={20} />} title="Your lesson draft will appear here" text="Generate a lesson or select one from the class library to review its activities and teaching notes." /> : <>
          <div className="panel-heading"><div><span className="eyebrow">{activePlan.curriculum_name} · {activePlan.outcome_code}</span><h3>{activePlan.title}</h3><p>{activePlan.class_name} · {activePlan.duration_minutes} minutes · {activePlan.outcome_title}</p></div><span className={`invitation-status ${activePlan.status === 'approved' ? 'invitation-accepted' : ''}`}>{activePlan.status}</span></div>
          <div className="teacher-lesson-section"><h4>Learning objectives</h4><ul>{activePlan.plan.objectives.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></div>
          <div className="teacher-lesson-section"><h4>Materials</h4>{activePlan.plan.materials.length ? <ul>{activePlan.plan.materials.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : <p>No additional materials listed.</p>}</div>
          <div className="teacher-lesson-section"><h4>Teaching sequence</h4><div className="teacher-lesson-sequence">{activePlan.plan.sequence.map((step, index) => <article key={`${index}-${step.title}`}><span className="teacher-lesson-step-time">{step.minutes} min</span><div><strong>{step.title}</strong><p><b>Teacher:</b> {step.teacherActions}</p><p><b>Learners:</b> {step.studentActions}</p><small><b>Check:</b> {step.checkForUnderstanding}</small></div></article>)}</div></div>
          <div className="teacher-lesson-section teacher-lesson-differentiation"><h4>Differentiation & inclusion</h4><p><b>Support:</b> {activePlan.plan.differentiation.support}</p><p><b>Extension:</b> {activePlan.plan.differentiation.extension}</p><p><b>Inclusive practice:</b> {activePlan.plan.differentiation.inclusion}</p></div>
          <div className="teacher-lesson-section"><h4>Formative assessment</h4><ul>{activePlan.plan.formativeAssessment.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul><p><b>Follow-up:</b> {activePlan.plan.followUp}</p></div>
          <label className="teacher-review-notes">Your review notes<textarea value={teacherNotes} onChange={(event) => setTeacherNotes(event.target.value)} maxLength={2000} rows={3} placeholder="Record adjustments before using this plan." /></label>
          <div className="teacher-review-actions"><Button variant="secondary" disabled={saving} onClick={() => void savePlan('draft')}>{saving ? 'Saving…' : 'Save review notes'}</Button>{activePlan.status !== 'approved' && <Button disabled={saving} onClick={() => void savePlan('approved')}>{saving ? 'Saving…' : 'Approve after review'} <Check size={14} /></Button>}</div>
          <p className="teacher-approval-note">Approval records your review; it does not certify the AI content as an official curriculum document.</p>
        </>}
      </section>
    </div>
  </>
}

type OnlineClassSession = {
  id: string
  title: string
  description: string
  starts_at: string
  duration_minutes: number
  meeting_url: string
  class_id: string
  class_name: string
  institution_name: string
  teacher_name: string
  started_at: string | null
  ended_at: string | null
  teacher_seconds: number
  virtual_classroom_id?: string
  my_attended_seconds?: number
  my_attendance_active?: number
}
type OnlineClassAttendance = {
  session: { id: string; title: string; started_at: string; ended_at: string; teacher_seconds: number }
  summary: { total_students: number; fully_attended: number; partially_attended: number; did_not_attend: number }
  attendance: Array<{
    student_user_id: string
    display_name: string
    email: string
    academic_level: string
    attended_seconds: number
    percentage: number
    status: 'fully_attended' | 'partially_attended' | 'did_not_attend'
  }>
}

function OnlineClassesPage({ isTeacher, onNotify }: { isTeacher: boolean; onNotify: (message: string, kind?: ToastKind) => void }) {
  const [sessions, setSessions] = useState<OnlineClassSession[]>([])
  const sessionsRef = useRef(sessions)
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [startsAt, setStartsAt] = useState(() => dateTimeInputValue(new Date(Date.now() + 60 * 60_000)))
  const [durationMinutes, setDurationMinutes] = useState(45)
  const [meetingUrl, setMeetingUrl] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busySessionId, setBusySessionId] = useState('')
  const [reports, setReports] = useState<Record<string, OnlineClassAttendance>>({})
  const [openReports, setOpenReports] = useState<Record<string, boolean>>({})
  const [reportSearch, setReportSearch] = useState('')
  const [reportFilter, setReportFilter] = useState('all')
  const load = async () => {
    try {
      const [sessionResult, classResult] = await Promise.all([
        API<{ sessions: OnlineClassSession[] }>('/online-classes'),
        isTeacher ? API<{ classes: InstitutionClass[] }>('/teacher/classes') : Promise.resolve({ classes: [] }),
      ])
      const completedSessions = isTeacher ? sessionResult.sessions.filter((session) => session.ended_at
        && sessionsRef.current.some((previous) => previous.id === session.id && previous.started_at && !previous.ended_at)) : []
      sessionsRef.current = sessionResult.sessions
      setSessions(sessionResult.sessions)
      setClasses(classResult.classes)
      setClassId((current) => classResult.classes.some((item) => item.id === current) ? current : classResult.classes[0]?.id || '')
      if (completedSessions.length) {
        const completedReports = await Promise.all(completedSessions.map((session) =>
          API<OnlineClassAttendance>(`/online-classes/${session.id}/attendance`)))
        setReports((current) => ({
          ...current,
          ...Object.fromEntries(completedSessions.map((session, index) => [session.id, completedReports[index]])),
        }))
        setOpenReports((current) => ({
          ...current,
          ...Object.fromEntries(completedSessions.map((session) => [session.id, true])),
        }))
        completedSessions.forEach((session, index) => {
          const summary = completedReports[index].summary
          onNotify(`${session.title} attendance: ${summary.fully_attended} fully attended, ${summary.partially_attended} partially attended, ${summary.did_not_attend} did not attend.`, 'success')
        })
      }
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load online classes.')
    } finally { setLoading(false) }
  }
  useEffect(() => { sessionsRef.current = sessions }, [sessions])
  useEffect(() => { void load() }, [isTeacher, onNotify])
  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const activeSessions = sessionsRef.current.filter((session) => session.started_at && !session.ended_at
          && (isTeacher || session.my_attendance_active))
        await Promise.all(activeSessions.map((session) => API(
          `/online-classes/${session.id}/attendance/${isTeacher ? 'teacher-heartbeat' : 'heartbeat'}`,
          request('POST'),
        )))
        await load()
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Could not update class attendance.')
      }
    }, 20_000)
    return () => window.clearInterval(timer)
  }, [isTeacher, onNotify])
  const schedule = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await API(`/classes/${classId}/online-classes`, request('POST', {
        title, description, startsAt: new Date(startsAt).toISOString(), durationMinutes, meetingUrl,
      }))
      setTitle('')
      setDescription('')
      setMeetingUrl('')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not schedule this online class.')
    }
  }
  const startTracking = async (session: OnlineClassSession) => {
    setBusySessionId(session.id)
    try {
      await API(`/online-classes/${session.id}/attendance/start`, request('POST'))
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start attendance tracking.')
    } finally { setBusySessionId('') }
  }
  const endTracking = async (session: OnlineClassSession) => {
    setBusySessionId(session.id)
    try {
      await API(`/online-classes/${session.id}/attendance/end`, request('POST'))
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not finish this online class.')
    } finally { setBusySessionId('') }
  }
  const joinTracking = async (session: OnlineClassSession) => {
    setBusySessionId(session.id)
    try {
      await API(`/online-classes/${session.id}/attendance/join`, request('POST'))
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start your attendance timer.')
    } finally { setBusySessionId('') }
  }
  const leaveTracking = async (session: OnlineClassSession) => {
    setBusySessionId(session.id)
    try {
      await API(`/online-classes/${session.id}/attendance/leave`, request('POST'))
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not stop your attendance timer.')
    } finally { setBusySessionId('') }
  }
  const toggleReport = async (session: OnlineClassSession) => {
    if (openReports[session.id]) {
      setOpenReports((current) => ({ ...current, [session.id]: false }))
      return
    }
    try {
      const report = reports[session.id] || await API<OnlineClassAttendance>(`/online-classes/${session.id}/attendance`)
      setReports((current) => ({ ...current, [session.id]: report }))
      setOpenReports((current) => ({ ...current, [session.id]: true }))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load the attendance report.')
    }
  }
  const attendanceLabel = (session: OnlineClassSession) => {
    const seconds = Math.min(session.my_attended_seconds || 0, session.teacher_seconds || 0)
    const percentage = session.teacher_seconds ? seconds / session.teacher_seconds * 100 : 0
    return percentage >= 70 ? 'Fully attended' : percentage >= 20 ? 'Partially attended' : 'Did not attend'
  }
  const attendanceStatusLabel = (status: OnlineClassAttendance['attendance'][number]['status']) => ({
    fully_attended: 'Fully attended',
    partially_attended: 'Partially attended',
    did_not_attend: 'Did not attend',
  })[status]
  const formatAttendanceTime = (seconds: number) => `${Math.floor(seconds / 60)} min`
  return <><PageHeading eyebrow="LIVE LEARNING" title="Virtual classes & whiteboard" description="Keep class sessions connected to their institution roster, with the time and join link in one place." />
    <section className="panel virtual-classroom-hint"><div><span className="eyebrow">DIGITAL WHITEBOARD</span><h2>Built into active class sessions</h2><p>{isTeacher ? 'Start a scheduled class to open its board here. Learners in the session can view the saved board.' : 'When your teacher starts a class, its digital whiteboard appears below that session.'} The meeting link opens separately; keep this page open to use the board.</p></div><CalendarDays size={20} /></section>
    {error && <div className="form-alert" role="alert">{error}</div>}
    {isTeacher && <section className="panel online-class-scheduler"><div className="panel-heading"><div><span className="eyebrow">TEACHER TOOLS</span><h3>Schedule an online class</h3></div><CalendarDays size={18} /></div>
      {classes.length ? <form className="online-class-form" onSubmit={schedule}><label>Class<select required value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.institution_name}</option>)}</select></label><label>Class title<input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Reviewing fractions" /></label><label>Meeting link<input required type="url" value={meetingUrl} onChange={(event) => setMeetingUrl(event.target.value)} placeholder="https://..." /></label><label>Starts at<input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label><label>Duration (minutes)<input required type="number" min={15} max={240} value={durationMinutes} onChange={(event) => setDurationMinutes(Number(event.target.value))} /></label><label className="online-class-description">Notes for learners<textarea maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What should learners prepare?" /></label><Button type="submit">Schedule class <CalendarDays size={14} /></Button></form> : <div className="connection-hint">You need an institution-assigned class before you can schedule a session.</div>}
    </section>}
    <section className="panel online-class-list"><div className="panel-heading"><div><span className="eyebrow">{isTeacher ? 'YOUR SCHEDULE' : 'YOUR CLASS SCHEDULE'}</span><h3>{isTeacher ? 'Scheduled sessions' : 'Upcoming classes'}</h3><p>Attendance is tracked while the class page remains open. Keep it open during the meeting.</p></div><CalendarDays size={18} /></div>
      {loading ? <div className="connection-hint">Loading class schedule...</div> : sessions.length ? sessions.map((session) => {
        const classHasStarted = Boolean(session.started_at && !session.ended_at)
        const classHasEnded = Boolean(session.ended_at)
        const joined = Boolean(session.my_attendance_active)
        const report = reports[session.id]
        const filteredStudents = report?.attendance.filter((student) => {
          const matchesSearch = `${student.display_name} ${student.email} ${student.academic_level}`.toLowerCase().includes(reportSearch.trim().toLowerCase())
          return matchesSearch && (reportFilter === 'all' || student.status === reportFilter)
        }) || []
        return <article className="online-class-entry" key={session.id}>
          <div className="online-class-row"><div className="online-class-date"><strong>{new Date(session.starts_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</strong><small>{new Date(session.starts_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small></div>
            <div className="online-class-details"><strong>{session.title}</strong><small>{session.class_name} · {session.institution_name} · {session.duration_minutes} min{!isTeacher && session.teacher_name ? ` · ${session.teacher_name}` : ''}</small>{session.description && <p>{session.description}</p>}
              {isTeacher ? <small>{classHasEnded ? `Taught ${formatAttendanceTime(session.teacher_seconds)} · class ended` : classHasStarted ? `Teaching ${formatAttendanceTime(session.teacher_seconds)} · attendance tracking active` : 'Attendance tracking starts when you begin the class.'}</small>
                : classHasEnded ? <small>{attendanceLabel(session)} · attended ${formatAttendanceTime(session.my_attended_seconds || 0)} of ${formatAttendanceTime(session.teacher_seconds)} taught</small>
                  : classHasStarted ? <small>{joined ? `Attendance running · ${formatAttendanceTime(session.my_attended_seconds || 0)} recorded` : 'Join the meeting to start your attendance timer.'}</small>
                    : <small>{new Date(session.starts_at).getTime() > Date.now() ? 'Waiting for the teacher to start the class' : 'Teacher has not started attendance tracking yet'}</small>}
            </div>
            {isTeacher ? <div className="online-class-actions">
              {!classHasStarted && !classHasEnded && <Button disabled={busySessionId === session.id || new Date(session.starts_at).getTime() > Date.now()} onClick={() => void startTracking(session)}>{busySessionId === session.id ? 'Starting…' : 'Start class'} <Play size={14} /></Button>}
              {classHasStarted && <Button variant="secondary" disabled={busySessionId === session.id} onClick={() => void endTracking(session)}>{busySessionId === session.id ? 'Finishing…' : 'End class'} <Check size={14} /></Button>}
              {classHasStarted && <a className="button-secondary online-class-join" href={session.meeting_url} target="_blank" rel="noopener noreferrer">Open meeting <ArrowUpRight size={14} /></a>}
              {classHasEnded && <Button variant="quiet" onClick={() => void toggleReport(session)}>{openReports[session.id] ? 'Hide report' : 'Attendance report'} <Users size={14} /></Button>}
            </div> : <div className="online-class-actions">
              {classHasStarted && !joined && <a className="button-secondary online-class-join" href={session.meeting_url} target="_blank" rel="noopener noreferrer" onClick={() => void joinTracking(session)}>{busySessionId === session.id ? 'Joining…' : 'Join class & track'} <ArrowUpRight size={14} /></a>}
              {joined && <><a className="button-secondary online-class-join" href={session.meeting_url} target="_blank" rel="noopener noreferrer">Open meeting <ArrowUpRight size={14} /></a><Button variant="quiet" disabled={busySessionId === session.id} onClick={() => void leaveTracking(session)}>Leave class</Button></>}
            </div>}
          </div>
          {classHasStarted && session.virtual_classroom_id && <Suspense fallback={<LazyPageFallback label="Opening the classroom whiteboard…" />}>
            <VirtualWhiteboard
              api={API}
              classroomId={session.virtual_classroom_id}
              readOnly={!isTeacher}
              onNotify={onNotify}
            />
          </Suspense>}
          {isTeacher && classHasEnded && openReports[session.id] && report && <div className="online-class-report">
            <div className="online-class-report-summary"><span><strong>{report.summary.fully_attended}</strong> fully attended</span><span><strong>{report.summary.partially_attended}</strong> partially attended</span><span><strong>{report.summary.did_not_attend}</strong> did not attend</span><span><strong>{formatAttendanceTime(report.session.teacher_seconds)}</strong> taught</span></div>
            <div className="online-class-report-filters"><label>Search students<input value={reportSearch} onChange={(event) => setReportSearch(event.target.value)} placeholder="Name, email, or class level" /></label><label>Attendance<select value={reportFilter} onChange={(event) => setReportFilter(event.target.value)}><option value="all">Everyone</option><option value="fully_attended">Fully attended</option><option value="partially_attended">Partially attended</option><option value="did_not_attend">Did not attend</option></select></label></div>
            {filteredStudents.length ? <div className="online-class-report-list">{filteredStudents.map((student) => <div className="online-class-report-student" key={student.student_user_id}><span><strong>{student.display_name || student.email}</strong><small>{student.email}{student.academic_level ? ` · ${student.academic_level}` : ''}</small></span><span>{formatAttendanceTime(student.attended_seconds)} · {student.percentage}%</span><b className={`online-attendance-status ${student.status}`}>{attendanceStatusLabel(student.status)}</b></div>)}</div> : <div className="connection-hint">No students match this search.</div>}
          </div>}
        </article>
      }) : <EmptyState icon={<CalendarDays size={20} />} title="No sessions scheduled yet" text={isTeacher ? 'Schedule a session for one of your assigned classes.' : 'Your teacher’s upcoming sessions will appear here.'} />}
    </section>
  </>
}

type TimedCatSummary = { id: string; class_id: string; title: string; subject: string; topic: string; instructions: string; duration_minutes: number; opens_at: string; archived_at?: string | null; class_name: string; assigned_students?: number; completed_attempts?: number; average_score?: number; state?: string; attempt_id?: string; started_at?: string; submitted_at?: string; score?: number; total?: number }
type LearnerPortfolioEntry = { id: string; title: string; description: string; reflection: string; prototype_html?: string; status: string; submitted_at?: string; updated_at: string; latest_review_feedback?: string | null; latest_review_decision?: string | null; owner_name?: string; is_owner?: number; assets?: LearningAsset[]; collaborators?: Array<{ user_id: string; display_name: string; email: string; status: string }> }
type PortfolioDraft = { title: string; description: string; reflection: string; prototypeHtml: string }
const portfolioPreviewDocument = (source: string) => `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'"></head><body>${source}</body></html>`
type AssignmentItem = { id: string; class_id: string; class_name: string; title: string; instructions: string; assignment_type: string; due_at?: string; time_limit_minutes?: number | null; max_score: number; status: string; submission_status?: string; submission_reason?: 'manual' | 'time_expired' | null; submitted_at?: string; score?: number; feedback?: string; submission_content?: string; submission_started_at?: string; submission_expires_at?: string | null; attachments?: LearningAsset[]; submission_attachments?: LearningAsset[] }
type AssignmentRubricCriterion = { id: string; name: string; description: string; maxPoints: number }
type AssignmentRubric = { id: string; assignment_id: string; criteria: AssignmentRubricCriterion[] }
type AssignmentRubricInput = { id?: string; name: string; description: string; maxPoints: string }
type AssignmentAiMarkDraft = {
  id: string
  status: 'pending' | 'applied' | 'dismissed'
  suggested_score: number
  confidence: number
  final_score?: number | null
  draft: {
    criteria: Array<{ criterionId: string; name: string; maxPoints: number; points: number; evidence: string; rationale: string }>
    suggestedScore: number
    confidence: number
    feedback: string
    uncertainties: string[]
  }
}
type AssignmentOcrPage = { pageNumber: number; text: string }
type AssignmentOcrDraft = {
  id: string
  asset_id: string
  original_name: string
  media_type: string
  source_sha256: string
  status: 'pending' | 'reviewed' | 'dismissed'
  reviewed_at?: string | null
  stale: boolean
  pages: AssignmentOcrPage[]
}
type AssignmentReviewSubmission = {
  student_user_id: string
  display_name: string
  email: string
  content: string
  submitted_at: string
  score?: number
  feedback?: string
  attachments: LearningAsset[]
  ocrDrafts: AssignmentOcrDraft[]
  aiMarkDraft?: AssignmentAiMarkDraft | null
}
type CatAnswer = number | boolean | string | Array<number | null>
type CatVisualCredit = Pick<VisualResource, 'title' | 'sourceUrl' | 'license' | 'artist'>
type TimedCatQuestion = {
  type: CatQuestionDraft['type']
  prompt: string
  options?: string[]
  pairs?: Array<{ prompt: string; answer?: number }>
  answer?: CatAnswer
  imageAssetId?: string
  imageUrl?: string
  imageCredit?: CatVisualCredit
}
type CatQuestionDraft = {
  type: 'multiple-choice' | 'true-false' | 'short-answer' | 'matching'
  prompt: string
  options: string[]
  answer: number | boolean | string
  pairs: Array<{ prompt: string; answer: number }>
  imageAssetId?: string
  imageAssetName?: string
  imageUrl?: string
  imageCredit?: CatVisualCredit
  acceptedAnswers: string[]
  markingGuide: string
  explanation?: string
}
type ReusableCatQuestion = { id: string; questionType: CatQuestionDraft['type']; prompt: string; content: Partial<CatQuestionDraft> & { explanation?: string } }
type CatReviewAttempt = { id: string; student_user_id: string; display_name: string; email: string; score: number | null; original_score: number | null; revised_score: number | null; total: number; submitted_at: string | null }
type CatIntegrityEvent = { sequence: number; eventType: string; actorRole: 'student' | 'teacher' | 'system'; occurredAt: string; details: Record<string, unknown> }
type CatIntegrityTrail = { status: 'verified' | 'tampered' | 'unavailable'; coverage: 'complete' | 'partial' | 'in_progress' | 'unavailable'; source: string; limitations: string; events: CatIntegrityEvent[] }
type CatAiMarkSuggestion = { questionIndex: number; awardPoint: boolean; confidence: number; evidence: string; rationale: string }
type CatAiMarkDraft = { id: string; status: 'pending' | 'applied' | 'dismissed'; sourceSha256: string; suggestions: CatAiMarkSuggestion[] }
type CatReviewQuestion = { prompt: string; type: string; options?: string[]; selected?: CatAnswer; correct: boolean; answer?: CatAnswer; acceptedAnswers?: string[]; explanation?: string; markingGuide?: string; imageUrl?: string; imageCredit?: CatVisualCredit }
type CatAttemptReviewData = {
  attempt: { id: string; studentUserId: string; studentName: string; score: number; originalScore: number; total: number }
  integrity: CatIntegrityTrail
  review: CatReviewQuestion[]
  aiMarkDraft?: CatAiMarkDraft | null
}
type CatAppeal = { id: string; attempt_id: string; assessment_title: string; student_name: string; student_email: string; reason: string; status: string; original_score: number; original_total: number; revision_score: number | null; resolution?: string }
const newCatQuestion = (type: CatQuestionDraft['type'] = 'multiple-choice'): CatQuestionDraft => ({
  type,
  prompt: '',
  options: type === 'matching' ? ['Choice 1', 'Choice 2', 'Choice 3'] : ['', '', '', ''],
  answer: type === 'true-false' ? true : type === 'short-answer' ? '' : 0,
  pairs: type === 'matching' ? [{ prompt: '', answer: 0 }, { prompt: '', answer: 1 }] : [],
  acceptedAnswers: [],
  markingGuide: '',
})

const visualResourceCitation = (resource: VisualResource) => [
  `![${resource.title.replace(/^File:/, '').replace(/[\]\r\n]/g, ' ')}](${resource.thumbnailUrl})`,
  `Visual reference: ${resource.title.replace(/^File:/, '')}`,
  `Source: ${resource.sourceUrl}`,
  `Creator: ${resource.artist || 'Not listed'} · License: ${resource.license}`,
].join('\n')

function LinkifiedText({ text, className }: { text: string; className?: string }) {
  const renderLinks = (value: string, keyPrefix: string) => value.split(/(https?:\/\/[^\s<>]+)/g).map((part, index) => {
    if (!/^https?:\/\//i.test(part)) return part
    try {
      const url = new URL(part)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return part
      return <a key={`${keyPrefix}-${index}`} href={url.toString()} target="_blank" rel="noopener noreferrer">{part}</a>
    } catch {
      return part
    }
  })
  return <span className={className} style={{ whiteSpace: 'pre-wrap' }}>
    {text.split(/(!\[[^\]\r\n]{1,300}\]\(https:\/\/upload\.wikimedia\.org\/[^\s)]+\))/g).map((part, index) => {
      const image = part.match(/^!\[([^\]]{1,300})\]\((https:\/\/upload\.wikimedia\.org\/[^\s)]+)\)$/)
      if (image) {
        return <figure className="visual-reference-embed" key={`image-${index}`}><img src={image[2]} alt={image[1]} loading="lazy" referrerPolicy="no-referrer" /><figcaption>{image[1]}</figcaption></figure>
      }
      return renderLinks(part, `text-${index}`)
    })}
  </span>
}

function ClassCatsPage({ isTeacher }: { isTeacher: boolean }) {
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [assessments, setAssessments] = useState<TimedCatSummary[]>([])
  const [questionBank, setQuestionBank] = useState<ReusableCatQuestion[]>([])
  const [reviewAssessmentId, setReviewAssessmentId] = useState('')
  const [reviewAttempts, setReviewAttempts] = useState<CatReviewAttempt[]>([])
  const [selectedReview, setSelectedReview] = useState<CatAttemptReviewData | null>(null)
  const [aiProcessingConsent, setAiProcessingConsent] = useState(false)
  const [approvedAiQuestionIndexes, setApprovedAiQuestionIndexes] = useState<number[]>([])
  const [aiMarkDecisionNote, setAiMarkDecisionNote] = useState('')
  const [appeals, setAppeals] = useState<CatAppeal[]>([])
  const [myAppeals, setMyAppeals] = useState<CatAppeal[]>([])
  const [appealReason, setAppealReason] = useState('')
  const [appealAttemptId, setAppealAttemptId] = useState('')
  const [appealResolution, setAppealResolution] = useState('')
  const [appealRevisionScore, setAppealRevisionScore] = useState('')
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [topic, setTopic] = useState('')
  const [instructions, setInstructions] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(30)
  const [opensAt, setOpensAt] = useState(() => dateTimeInputValue(new Date()))
  const [questions, setQuestions] = useState<CatQuestionDraft[]>([newCatQuestion(), newCatQuestion(), newCatQuestion()])
  const [uploadingImageFor, setUploadingImageFor] = useState<number | null>(null)
  const [activeAttemptId, setActiveAttemptId] = useState('')
  const [loading, setLoading] = useState(true)
  const [showArchivedCats, setShowArchivedCats] = useState(false)
  const load = async () => {
    try {
      if (isTeacher) {
        const [classResult, assessmentResult, questionResult, appealResult] = await Promise.all([
          API<{ classes: InstitutionClass[] }>('/teacher/classes?includeSubjectAssignments=1'),
          API<{ assessments: TimedCatSummary[] }>(`/teacher/class-cats${showArchivedCats ? '?includeArchived=1' : ''}`),
          API<{ questions: ReusableCatQuestion[] }>('/assessment-questions'),
          API<{ appeals: CatAppeal[] }>('/assessment-appeals'),
        ])
        setClasses(classResult.classes)
        setClassId((current) => classResult.classes.some((item) => item.id === current) ? current : classResult.classes[0]?.id || '')
        setAssessments(assessmentResult.assessments)
        setQuestionBank(questionResult.questions)
        setAppeals(appealResult.appeals)
      } else {
        const [result, appealResult] = await Promise.all([
          API<{ assessments: TimedCatSummary[] }>('/student/class-cats'),
          API<{ appeals: CatAppeal[] }>('/assessment-appeals/mine'),
        ])
        setAssessments(result.assessments)
        setMyAppeals(appealResult.appeals)
      }
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load class CATs.')
    } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [isTeacher, showArchivedCats])
  useEffect(() => {
    const selectedClass = classes.find((item) => item.id === classId)
    if (selectedClass && !selectedClass.is_class_teacher) {
      setSubject((current) => selectedClass.subjects?.includes(current) ? current : selectedClass.subjects?.[0] || '')
    }
  }, [classId, classes])
  const createCat = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await API(`/classes/${classId}/cats`, request('POST', {
        title, subject, topic, instructions, durationMinutes, opensAt: new Date(opensAt).toISOString(),
        questions: questions.map(({ imageAssetName, ...question }) => ({ ...question, explanation: question.explanation || '' })),
      }))
      setTitle('')
      setTopic('')
      setInstructions('')
      setQuestions([newCatQuestion(), newCatQuestion(), newCatQuestion()])
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create this CAT.')
    }
  }
  const updateQuestion = (index: number, patch: Partial<CatQuestionDraft>) => {
    setQuestions((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item))
  }
  const chooseQuestionType = (index: number, type: CatQuestionDraft['type']) => {
    setQuestions((current) => current.map((item, itemIndex) => itemIndex === index
      ? {
          ...newCatQuestion(type),
          prompt: item.prompt,
          imageAssetId: item.imageAssetId,
          imageAssetName: item.imageAssetName,
          imageUrl: item.imageUrl,
          imageCredit: item.imageCredit,
        }
      : item))
  }
  const reuseQuestion = (index: number, questionId: string) => {
    const savedQuestion = questionBank.find((item) => item.id === questionId)
    if (!savedQuestion) return
    const content = savedQuestion.content
    setQuestions((current) => current.map((item, itemIndex) => itemIndex === index ? {
      ...newCatQuestion(savedQuestion.questionType),
      ...content,
      type: savedQuestion.questionType,
      prompt: savedQuestion.prompt,
      options: Array.isArray(content.options) ? [...content.options] : newCatQuestion(savedQuestion.questionType).options,
      pairs: Array.isArray(content.pairs) ? content.pairs.map((pair) => ({ ...pair })) : [],
      imageAssetName: undefined,
    } as CatQuestionDraft : item))
  }
  const uploadQuestionImage = async (index: number, file?: File) => {
    if (!file) return
    setUploadingImageFor(index)
    setError('')
    try {
      const asset = await uploadLearningAsset(file)
      updateQuestion(index, { imageAssetId: asset.id, imageAssetName: asset.original_name, imageUrl: undefined, imageCredit: undefined })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not upload this question image.')
    } finally { setUploadingImageFor(null) }
  }
  const startCat = async (id: string) => {
    try {
      const result = await API<{ attempt: { id: string } }>(`/class-cats/${id}/start`, request('POST'))
      setActiveAttemptId(result.attempt.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start this CAT.')
    }
  }
  const loadCatReview = async (id: string) => {
    try {
      const result = await API<{ attempts: CatReviewAttempt[] }>(`/class-cats/${id}/attempts`)
      setReviewAssessmentId(id)
      setReviewAttempts(result.attempts)
      setSelectedReview(null)
      setAiProcessingConsent(false)
      setApprovedAiQuestionIndexes([])
      setAiMarkDecisionNote('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load CAT attempts.')
    }
  }
  const viewCatAttempt = async (studentId: string) => {
    try {
      const result = await API<CatAttemptReviewData>(`/class-cats/${reviewAssessmentId}/attempts/${studentId}`)
      setSelectedReview(result)
      setAiProcessingConsent(false)
      setApprovedAiQuestionIndexes([])
      setAiMarkDecisionNote('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not review this CAT attempt.')
    }
  }
  const generateCatAiMark = async () => {
    if (!selectedReview || !aiProcessingConsent) return
    try {
      const result = await API<{ aiMarkDraft: CatAiMarkDraft }>(
        `/class-cats/${reviewAssessmentId}/attempts/${selectedReview.attempt.studentUserId}/ai-mark`,
        request('POST', { confirmedAiProcessing: true }),
      )
      setSelectedReview((current) => current ? { ...current, aiMarkDraft: result.aiMarkDraft } : current)
      setApprovedAiQuestionIndexes([])
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not generate AI marking suggestions.')
    }
  }
  const decideCatAiMark = async (decision: 'apply' | 'dismiss') => {
    if (!selectedReview?.aiMarkDraft) return
    try {
      await API(
        `/class-cats/${reviewAssessmentId}/attempts/${selectedReview.attempt.studentUserId}/ai-mark/${selectedReview.aiMarkDraft.id}`,
        request('PATCH', {
          decision,
          acceptedQuestionIndexes: decision === 'apply' ? approvedAiQuestionIndexes : [],
          note: aiMarkDecisionNote,
        }),
      )
      await viewCatAttempt(selectedReview.attempt.studentUserId)
      const result = await API<{ attempts: CatReviewAttempt[] }>(`/class-cats/${reviewAssessmentId}/attempts`)
      setReviewAttempts(result.attempts)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the CAT marking decision.')
    }
  }
  const decideAppeal = async (appeal: CatAppeal, status: 'under_review' | 'resolved' | 'declined') => {
    try {
      await API(`/assessment-appeals/${appeal.id}`, request('POST', {
        status,
        resolution: appealResolution,
        ...(status === 'resolved' ? { revisionScore: Number(appealRevisionScore) } : {}),
      }))
      const result = await API<{ appeals: CatAppeal[] }>('/assessment-appeals')
      setAppeals(result.appeals)
      setAppealResolution('')
      setAppealRevisionScore('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not record this appeal decision.')
    }
  }
  const submitCatAppeal = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await API(`/class-cat-attempts/${appealAttemptId}/appeal`, request('POST', { reason: appealReason }))
      setAppealReason('')
      setAppealAttemptId('')
      const result = await API<{ appeals: CatAppeal[] }>('/assessment-appeals/mine')
      setMyAppeals(result.appeals)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit this appeal.')
    }
  }
  const setCatArchived = async (assessment: TimedCatSummary) => {
    const archived = !assessment.archived_at
    if (archived && !window.confirm(`Archive “${assessment.title}”? Submitted results will be preserved.`)) return
    try {
      await API(`/class-cats/${assessment.id}/archive`, request('PATCH', { archived }))
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this CAT.')
    }
  }
  if (activeAttemptId) return <TimedCatAttempt attemptId={activeAttemptId} onDone={() => { setActiveAttemptId(''); void load() }} />
  return <><PageHeading eyebrow="TIMED CLASS ASSESSMENTS" title="Class CATs" description={isTeacher ? 'Create and review timed assessments for learners on your assigned rosters.' : 'Your teacher’s timed CATs appear here. Answers save automatically and each CAT is marked when time ends.'} />
    {error && <div className="form-alert" role="alert">{error}</div>}
    {isTeacher && <section className="panel cat-author-panel"><div className="panel-heading"><div><span className="eyebrow">ASSESSMENT AUTHORING</span><h3>Create a timed CAT</h3></div><ClipboardCheck size={18} /></div>
      {classes.length ? <form className="cat-author-form" onSubmit={createCat}><label>Class<select required value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.institution_name}</option>)}</select></label><label>CAT title<input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Weekly science CAT" /></label><label>Subject{classes.find((item) => item.id === classId)?.is_class_teacher
          ? <input maxLength={100} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Science" />
          : <select required value={subject} onChange={(event) => setSubject(event.target.value)}>{(classes.find((item) => item.id === classId)?.subjects || []).map((name) => <option key={name} value={name}>{name}</option>)}</select>}</label><label>Topic<input required maxLength={120} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Topic being assessed" /></label><label>Opens at<input required type="datetime-local" value={opensAt} onChange={(event) => setOpensAt(event.target.value)} /></label><label>Duration (minutes)<input required type="number" min={5} max={180} value={durationMinutes} onChange={(event) => setDurationMinutes(Number(event.target.value))} /></label><label className="cat-instructions">Instructions<textarea maxLength={1000} value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Instructions shown before the CAT" /></label>
        {questions.map((question, index) => <fieldset className="cat-question-editor" key={index}>
          <legend>Question {index + 1}</legend>
          {questionBank.length > 0 && <label>Reuse a saved question<select value="" onChange={(event) => reuseQuestion(index, event.target.value)}><option value="">Choose from your question bank</option>{questionBank.map((savedQuestion) => <option value={savedQuestion.id} key={savedQuestion.id}>{savedQuestion.prompt.slice(0, 100)}</option>)}</select></label>}
          <label>Question type<select value={question.type} onChange={(event) => chooseQuestionType(index, event.target.value as CatQuestionDraft['type'])}>
            <option value="multiple-choice">Multiple choice</option><option value="true-false">True or false</option><option value="short-answer">Short answer</option><option value="matching">Matching dropdowns</option>
          </select></label>
          <label>Question text<textarea required maxLength={1000} value={question.prompt} onChange={(event) => updateQuestion(index, { prompt: event.target.value })} /></label>
          <div className="cat-question-media">
            <label className="cat-image-upload"><ImagePlus size={14} />{uploadingImageFor === index ? 'Uploading image…' : question.imageAssetName || 'Browse for a circuit or image'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingImageFor !== null} onChange={(event) => { void uploadQuestionImage(index, event.target.files?.[0]); event.target.value = '' }} /></label>
            <details className="cat-visual-browser"><summary>Browse web diagrams and circuits</summary><VisualResourceBrowser
              api={API}
              buttonLabel="Use in question"
              onSelect={(resource) => updateQuestion(index, {
                imageAssetId: undefined,
                imageAssetName: undefined,
                imageUrl: resource.thumbnailUrl,
                imageCredit: {
                  title: resource.title,
                  sourceUrl: resource.sourceUrl,
                  license: resource.license,
                  artist: resource.artist,
                },
              })}
            /></details>
            {question.imageAssetId && <><img src={`/api/learning-assets/${question.imageAssetId}`} alt={`Question ${index + 1} attachment`} /><Button type="button" variant="quiet" onClick={() => updateQuestion(index, { imageAssetId: undefined, imageAssetName: undefined })}>Remove image <X size={13} /></Button></>}
            {question.imageUrl && <div className="cat-web-visual"><img src={question.imageUrl} alt={question.imageCredit?.title || `Question ${index + 1} diagram`} referrerPolicy="no-referrer" /><span>{question.imageCredit?.title} · {question.imageCredit?.license}</span><a href={question.imageCredit?.sourceUrl} target="_blank" rel="noopener noreferrer">Check source and license <ArrowUpRight size={12} /></a><Button type="button" variant="quiet" onClick={() => updateQuestion(index, { imageUrl: undefined, imageCredit: undefined })}>Remove visual <X size={13} /></Button></div>}
          </div>
          {question.type === 'multiple-choice' && <>
            <div className="cat-options-editor">{question.options.map((option, optionIndex) => <label key={optionIndex}>Option {optionIndex + 1}<input required maxLength={300} value={option} onChange={(event) => updateQuestion(index, { options: question.options.map((value, valueIndex) => valueIndex === optionIndex ? event.target.value : value) })} /></label>)}</div>
            <label>Correct answer<select value={String(question.answer)} onChange={(event) => updateQuestion(index, { answer: Number(event.target.value) })}>{question.options.map((option, optionIndex) => <option key={optionIndex} value={optionIndex}>Option {optionIndex + 1}{option ? ` · ${option.slice(0, 42)}` : ''}</option>)}</select></label>
          </>}
          {question.type === 'true-false' && <label>Correct answer<select value={String(question.answer)} onChange={(event) => updateQuestion(index, { answer: event.target.value === 'true' })}><option value="true">True</option><option value="false">False</option></select></label>}
          {question.type === 'short-answer' && <>
            <label>Expected answer<input required maxLength={1000} value={String(question.answer)} onChange={(event) => updateQuestion(index, { answer: event.target.value })} /></label>
            <label>Other accepted answers<textarea maxLength={8000} value={(question.acceptedAnswers || []).join(' | ')} onChange={(event) => updateQuestion(index, { acceptedAnswers: event.target.value.split('|').map((answer) => answer.trim()).filter(Boolean).slice(0, 8) })} placeholder="Optional. Separate clear alternatives with |" /></label>
            <label>What makes an answer correct?<textarea maxLength={1000} value={question.markingGuide || ''} onChange={(event) => updateQuestion(index, { markingGuide: event.target.value })} placeholder="For a definition, note the essential idea. The teacher can request an AI comparison after submissions." /></label>
          </>}
          {question.type === 'matching' && <div className="cat-matching-editor">
            <span>Write each prompt, then choose its matching case. Matches must be unique.</span>
            {question.pairs.map((pair, pairIndex) => <div key={pairIndex}><label>Match prompt {pairIndex + 1}<input required maxLength={300} value={pair.prompt} onChange={(event) => updateQuestion(index, { pairs: question.pairs.map((value, valueIndex) => valueIndex === pairIndex ? { ...value, prompt: event.target.value } : value) })} /></label><label>Matching case<select value={pair.answer} onChange={(event) => updateQuestion(index, { pairs: question.pairs.map((value, valueIndex) => valueIndex === pairIndex ? { ...value, answer: Number(event.target.value) } : value) })}>{question.options.map((option, optionIndex) => <option key={optionIndex} value={optionIndex}>{option || `Case ${optionIndex + 1}`}</option>)}</select></label></div>)}
            <div className="cat-options-editor">{question.options.map((option, optionIndex) => <label key={optionIndex}>Case {optionIndex + 1}<input required maxLength={300} value={option} onChange={(event) => updateQuestion(index, { options: question.options.map((value, valueIndex) => valueIndex === optionIndex ? event.target.value : value) })} /></label>)}</div>
            {question.pairs.length < 10 && question.pairs.length < question.options.length && <Button type="button" variant="secondary" onClick={() => updateQuestion(index, { pairs: [...question.pairs, { prompt: '', answer: question.pairs.length }] })}>Add matching prompt <Plus size={13} /></Button>}
          </div>}
        </fieldset>)}
        <div className="cat-author-actions"><Button type="button" variant="secondary" disabled={questions.length >= 30} onClick={() => setQuestions((current) => [...current, newCatQuestion()])}>Add a question <Plus size={14} /></Button>{questions.length > 3 && <Button type="button" variant="quiet" onClick={() => setQuestions((current) => current.slice(0, -1))}>Remove last question</Button>}<Button type="submit">Create timed CAT <ClipboardCheck size={14} /></Button></div>
      </form> : <div className="connection-hint">An institution administrator will assign classes before you can author a CAT.</div>}
    </section>}
    <section className="panel cat-list-panel"><div className="panel-heading"><div><span className="eyebrow">{isTeacher ? 'CLASS ASSESSMENTS' : 'YOUR ASSESSMENTS'}</span><h3>{isTeacher ? 'CAT results' : 'Available CATs'}</h3></div>{isTeacher ? <Button variant="secondary" onClick={() => setShowArchivedCats((current) => !current)}>{showArchivedCats ? 'Hide archived' : 'Show archived'}</Button> : <ClipboardCheck size={18} />}</div>
      {loading ? <div className="connection-hint">Loading CATs...</div> : assessments.length ? assessments.map((assessment) => <article className="cat-list-row" key={assessment.id}><div><strong>{assessment.title}{assessment.archived_at ? ' · Archived' : ''}</strong><small>{assessment.class_name} · {assessment.subject || assessment.topic} · {assessment.duration_minutes} min · opens {new Date(assessment.opens_at).toLocaleString()}</small>{isTeacher ? <small>{assessment.completed_attempts}/{assessment.assigned_students} submitted · class average {assessment.average_score}%</small> : <small>{assessment.state === 'completed' ? `Marked: ${assessment.score}/${assessment.total}` : assessment.state === 'in_progress' ? 'In progress · resume any time before the timer ends' : assessment.state === 'upcoming' ? 'Not open yet' : 'Ready when you are'}</small>}{assessment.instructions && <p>{assessment.instructions}</p>}</div>{isTeacher ? <div className="cat-row-actions"><Button variant="secondary" onClick={() => void loadCatReview(assessment.id)}>Review attempts <ArrowRight size={14} /></Button><Button variant="quiet" onClick={() => void setCatArchived(assessment)}>{assessment.archived_at ? 'Restore' : 'Archive'}</Button></div> : <Button disabled={assessment.state === 'upcoming' || assessment.state === 'completed'} onClick={() => void startCat(assessment.id)}>{assessment.state === 'in_progress' ? 'Resume CAT' : 'Start CAT'} <ArrowRight size={14} /></Button>}</article>) : <EmptyState icon={<ClipboardCheck size={19} />} title={showArchivedCats ? 'No archived CATs' : 'No class CATs yet'} text={isTeacher ? 'Create a timed CAT for one of your assigned classes.' : 'Your teacher has not assigned a timed CAT yet.'} />}
    </section>
    {isTeacher && reviewAssessmentId && <section className="panel cat-list-panel">
      <div className="panel-heading"><div><span className="eyebrow">INDIVIDUAL REVIEW</span><h3>Learner attempts</h3></div><ShieldCheck size={18} /></div>
      {reviewAttempts.map((attempt) => <article className="cat-list-row" key={attempt.id}>
        <div><strong>{attempt.display_name || attempt.email}</strong><small>{attempt.email} · {attempt.submitted_at ? `Score ${attempt.revised_score ?? attempt.score}/${attempt.total}` : 'Not submitted'}</small></div>
        <Button variant="secondary" disabled={!attempt.submitted_at} onClick={() => void viewCatAttempt(attempt.student_user_id)}>Review answers</Button>
      </article>)}
      {!reviewAttempts.length && <div className="connection-hint">No learner attempts yet.</div>}
      {selectedReview && <CatIntegrityTimeline integrity={selectedReview.integrity} />}
      {selectedReview && <section className="cat-ai-mark-review">
        <div><span className="eyebrow">ASSISTED SHORT-ANSWER REVIEW</span><h4>Compare answers by meaning</h4>
          <p>AI suggestions are not official marks. Only unmatched short answers and their question guidance are sent for comparison; review the quoted evidence and approve each point yourself.</p></div>
        {(!selectedReview.aiMarkDraft || selectedReview.aiMarkDraft.status !== 'pending') && <div className="cat-ai-mark-consent">
          <label><input type="checkbox" checked={aiProcessingConsent} onChange={(event) => setAiProcessingConsent(event.target.checked)} /> I confirm this CAT data may be processed by the institution's configured AI provider.</label>
          <Button type="button" variant="secondary" disabled={!aiProcessingConsent} onClick={() => void generateCatAiMark()}>{selectedReview.aiMarkDraft ? 'Review remaining answers' : 'Generate suggestions'} <Brain size={14} /></Button>
        </div>}
        {selectedReview.aiMarkDraft?.status === 'pending' && <>
          <div className="cat-ai-mark-suggestions">{selectedReview.aiMarkDraft.suggestions.map((suggestion) => {
            const item = selectedReview.review[suggestion.questionIndex]
            return <article key={suggestion.questionIndex}>
              <label className="cat-ai-mark-select"><input type="checkbox" disabled={!suggestion.awardPoint} checked={approvedAiQuestionIndexes.includes(suggestion.questionIndex)} onChange={(event) => setApprovedAiQuestionIndexes((current) => event.target.checked
                ? [...current, suggestion.questionIndex]
                : current.filter((index) => index !== suggestion.questionIndex))} />Question {suggestion.questionIndex + 1}: {suggestion.awardPoint ? 'suggested for a point' : 'no point suggested'}</label>
              <small>Confidence {Math.round(suggestion.confidence * 100)}% · {item?.prompt}</small>
              <p><strong>Learner evidence:</strong> “{suggestion.evidence || 'No exact supporting excerpt provided'}”</p>
              <p>{suggestion.rationale}</p>
            </article>
          })}</div>
          <label className="cat-ai-mark-note">Teacher decision note<input maxLength={2000} value={aiMarkDecisionNote} onChange={(event) => setAiMarkDecisionNote(event.target.value)} placeholder="Optional context for this review" /></label>
          <div className="cat-ai-mark-actions"><Button type="button" disabled={!approvedAiQuestionIndexes.length} onClick={() => void decideCatAiMark('apply')}>Approve selected points <Check size={14} /></Button><Button type="button" variant="quiet" onClick={() => void decideCatAiMark('dismiss')}>Dismiss suggestions</Button></div>
        </>}
        {selectedReview.aiMarkDraft && selectedReview.aiMarkDraft.status !== 'pending' && <p className="cat-ai-mark-final">AI suggestions {selectedReview.aiMarkDraft.status}. Only points explicitly approved by the teacher affect the official CAT score.</p>}
      </section>}
      {selectedReview && <div className="answer-review">{selectedReview.review.map((item, index) => <article className={`answer-review-item ${item.correct ? 'review-correct' : 'review-incorrect'}`} key={index}>
        <strong>{index + 1}. {item.prompt}</strong>
        {item.imageUrl && <figure className="cat-question-web-visual"><img className="cat-question-image" src={item.imageUrl} alt={item.imageCredit?.title || 'Assessment diagram'} loading="lazy" referrerPolicy="no-referrer" /><figcaption>{item.imageCredit?.title} · {item.imageCredit?.license} <a href={item.imageCredit?.sourceUrl} target="_blank" rel="noopener noreferrer">Source</a></figcaption></figure>}
        <span>{item.correct ? 'Correct' : 'Incorrect'} · learner answered {JSON.stringify(item.selected ?? null)} · answer {JSON.stringify(item.answer ?? null)}</span>
        {item.acceptedAnswers?.length ? <p><strong>Accepted alternatives:</strong> {item.acceptedAnswers.join(' · ')}</p> : null}
        {item.markingGuide && <p><strong>Teacher's marking guide:</strong> {item.markingGuide}</p>}
        {item.explanation && <p>{item.explanation}</p>}
      </article>)}</div>}
    </section>}
    {isTeacher && <section className="panel cat-list-panel">
      <div className="panel-heading"><div><span className="eyebrow">MARK REVIEW</span><h3>CAT appeals</h3></div><ShieldCheck size={18} /></div>
      {appeals.length ? appeals.map((appeal) => <article className="cat-list-row" key={appeal.id}>
        <div><strong>{appeal.student_name || appeal.student_email} · {appeal.assessment_title}</strong><small>Original mark {appeal.original_score}/{appeal.original_total} · {appeal.status.replaceAll('_', ' ')}</small><p>{appeal.reason}</p>{appeal.resolution && <small>Decision: {appeal.resolution}</small>}</div>
        {['open', 'under_review'].includes(appeal.status) && <div className="cat-navigation">
          <label>Decision note<input value={appealResolution} onChange={(event) => setAppealResolution(event.target.value)} maxLength={2000} /></label>
          <label>Revised score<input type="number" min={0} max={appeal.original_total} value={appealRevisionScore} onChange={(event) => setAppealRevisionScore(event.target.value)} /></label>
          {appeal.status === 'open' && <Button variant="secondary" onClick={() => void decideAppeal(appeal, 'under_review')}>Start review</Button>}
          <Button onClick={() => void decideAppeal(appeal, 'resolved')} disabled={!appealResolution.trim() || appealRevisionScore === ''}>Resolve</Button>
          <Button variant="secondary" onClick={() => void decideAppeal(appeal, 'declined')} disabled={!appealResolution.trim()}>Decline</Button>
        </div>}
      </article>) : <div className="connection-hint">No CAT appeals need review.</div>}
    </section>}
    {!isTeacher && <section className="panel cat-list-panel">
      <div className="panel-heading"><div><span className="eyebrow">MARK REVIEW</span><h3>Appeal a CAT result</h3></div><ShieldCheck size={18} /></div>
      <form className="inline-create" onSubmit={(event) => void submitCatAppeal(event)}>
        <select required value={appealAttemptId} onChange={(event) => setAppealAttemptId(event.target.value)} aria-label="CAT result to appeal">
          <option value="">Select a completed CAT</option>
          {assessments.filter((item) => item.state === 'completed' && item.attempt_id).map((item) => <option value={item.attempt_id} key={item.attempt_id}>{item.title} · {item.score}/{item.total}</option>)}
        </select>
        <textarea required maxLength={2000} value={appealReason} onChange={(event) => setAppealReason(event.target.value)} placeholder="Explain why you believe the mark needs review." />
        <Button type="submit" disabled={!appealAttemptId || !appealReason.trim()}>Submit appeal <ArrowRight size={14} /></Button>
      </form>
      {myAppeals.map((appeal) => <article className="cat-list-row" key={appeal.id}><div><strong>{appeal.assessment_title}</strong><small>{appeal.status.replaceAll('_', ' ')} · Original mark {appeal.original_score}/{appeal.original_total}</small><p>{appeal.reason}</p>{appeal.resolution && <small>Teacher decision: {appeal.resolution}</small>}</div></article>)}
    </section>}
  </>
}

function CatIntegrityTimeline({ integrity }: { integrity: CatIntegrityTrail }) {
  const labels: Record<string, string> = {
    attempt_started: 'Assessment started',
    answer_saved: 'Answer checkpoint saved',
    attempt_submitted: 'Submitted by learner',
    attempt_timed_out: 'Submitted automatically at timeout',
    teacher_reviewed: 'Teacher opened individual review',
    ai_mark_draft_generated: 'AI suggestions generated for teacher review',
    ai_mark_draft_approved: 'Teacher approved selected AI suggestions',
    ai_mark_draft_dismissed: 'Teacher dismissed AI suggestions',
    appeal_opened: 'Student requested mark review',
    appeal_decision: 'Teacher recorded an appeal decision',
  }
  const statusLabel = integrity.status === 'verified'
    ? 'Sequence verified'
    : integrity.status === 'tampered' ? 'Sequence check failed' : 'No event history available'
  return <section className="panel cat-integrity-panel">
    <div className="panel-heading"><div><span className="eyebrow">TRANSPARENT RECORD</span><h3>Assessment event history</h3></div><ShieldCheck size={18} /></div>
    <strong className={`cat-integrity-status cat-integrity-${integrity.status}`}>{statusLabel}</strong>
    {integrity.events.length ? <ol className="cat-integrity-events">{integrity.events.map((event) => <li key={event.sequence}>
      <span>{labels[event.eventType] || event.eventType.replaceAll('_', ' ')}</span>
      {event.eventType === 'appeal_decision' && typeof event.details.status === 'string' && <small>{event.details.status.replaceAll('_', ' ')}</small>}
      <small>{event.actorRole} · {new Date(event.occurredAt).toLocaleString()}</small>
    </li>)}</ol> : <p className="cat-integrity-note">This attempt predates event logging or has no recorded events.</p>}
    <p className="cat-integrity-note">{integrity.source} · {integrity.coverage.replaceAll('_', ' ')} history. {integrity.limitations}</p>
  </section>
}

function TimedCatAttempt({ attemptId, onDone }: { attemptId: string; onDone: () => void }) {
  const [assessment, setAssessment] = useState<{ title: string; subject: string; topic: string; instructions: string; durationMinutes: number; questions: TimedCatQuestion[] } | null>(null)
  const [attempt, setAttempt] = useState<{ id: string; answers: Record<string, CatAnswer>; startedAt: string; submittedAt?: string; score?: number; total: number; expiresAt: string; integrity: CatIntegrityTrail } | null>(null)
  const [answers, setAnswers] = useState<Record<string, CatAnswer>>({})
  const [currentQuestion, setCurrentQuestion] = useState(0)
  const [reviewing, setReviewing] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)
  useEffect(() => {
    API<{ assessment: NonNullable<typeof assessment>; attempt: NonNullable<typeof attempt> }>(`/class-cat-attempts/${attemptId}`)
      .then((result) => {
        setAssessment(result.assessment)
        setAttempt(result.attempt)
        setAnswers(result.attempt.answers)
        const firstUnanswered = result.assessment.questions.findIndex((_, index) => result.attempt.answers[String(index)] === undefined)
        setCurrentQuestion(firstUnanswered === -1 ? 0 : firstUnanswered)
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not open this CAT.'))
  }, [attemptId])
  const finish = useCallback(async (timeExpired = false) => {
    if (!attempt || attempt.submittedAt || submitting.current) return
    if (!timeExpired && assessment?.questions.some((question, index) => {
      const answer = answers[String(index)]
      return answer === undefined || (question.type === 'short-answer' && !(typeof answer === 'string' && answer.trim()))
        || (question.type === 'matching' && (!Array.isArray(answer) || answer.some((value) => value === null)))
    })) {
      setError('Answer each question before finishing the CAT.')
      return
    }
    submitting.current = true
    try {
      setSaving(true)
      await API(`/class-cat-attempts/${attempt.id}`, request('PATCH', { answers }))
      await API(`/class-cat-attempts/${attempt.id}/submit`, request('POST'))
      const result = await API<{ assessment: NonNullable<typeof assessment>; attempt: NonNullable<typeof attempt> }>(`/class-cat-attempts/${attempt.id}`)
      setAssessment(result.assessment)
      setAttempt(result.attempt)
      setAnswers(result.attempt.answers)
      setReviewing(false)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit this CAT.')
      submitting.current = false
    } finally { setSaving(false) }
  }, [answers, assessment, attempt])
  useEffect(() => {
    if (!attempt || attempt.submittedAt) return
    const updateTime = () => {
      const left = Math.max(0, Math.ceil((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000))
      setSecondsLeft(left)
      if (left === 0) void finish(true)
    }
    updateTime()
    const timer = window.setInterval(updateTime, 1000)
    return () => window.clearInterval(timer)
  }, [attempt, finish])
  useEffect(() => {
    if (!attempt || attempt.submittedAt || !assessment) return
    const timer = window.setTimeout(async () => {
      try {
        setSaving(true)
        const result = await API<{ submitted: true; score: number; total: number; submittedAt: string; integrity: CatIntegrityTrail } | { saved: true }>(`/class-cat-attempts/${attempt.id}`, request('PATCH', { answers }))
        if ('submitted' in result) setAttempt((current) => current ? {
          ...current,
          submittedAt: result.submittedAt,
          score: result.score,
          total: result.total,
          integrity: result.integrity,
        } : current)
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Could not autosave CAT answers.')
      } finally { setSaving(false) }
    }, 650)
    return () => window.clearTimeout(timer)
  }, [answers, assessment, attempt])
  if (error && !assessment) return <><PageHeading eyebrow="TIMED CLASS ASSESSMENT" title="CAT unavailable" /><div className="form-alert" role="alert">{error}</div><Button variant="secondary" onClick={onDone}>Back to CATs</Button></>
  if (!assessment || !attempt) return <div className="empty-state">Loading your CAT...</div>
  const timeDisplay = `${Math.floor(secondsLeft / 60).toString().padStart(2, '0')}:${(secondsLeft % 60).toString().padStart(2, '0')}`
  const question = assessment.questions[currentQuestion]
  const isComplete = assessment.questions.every((item, index) => {
    const answer = answers[String(index)]
    return answer !== undefined && !(item.type === 'short-answer' && !(typeof answer === 'string' && answer.trim()))
      && !(item.type === 'matching' && (!Array.isArray(answer) || answer.some((value) => value === null)))
  })
  return <><PageHeading eyebrow="TIMED CLASS ASSESSMENT" title={assessment.title} description={`${assessment.subject || assessment.topic} · ${assessment.questions.length} questions`} action={<span className={`cat-countdown ${secondsLeft < 60 && !attempt.submittedAt ? 'cat-countdown-urgent' : ''}`}>{attempt.submittedAt ? 'Marked' : timeDisplay}</span>} />
    {!attempt.submittedAt && assessment.instructions && <section className="panel cat-instructions-card"><strong>Instructions</strong><p>{assessment.instructions}</p></section>}
    {error && <div className="form-alert" role="alert">{error}</div>}
    {attempt.submittedAt && <section className="panel cat-result-card"><CheckCircle2 size={20} /><div><span className="eyebrow">CAT MARKED</span><h3>{attempt.score}/{attempt.total}</h3><p>Your answers were saved and marked automatically.</p></div>{reviewing ? <Button variant="secondary" onClick={() => setReviewing(false)}>View results</Button> : <Button variant="secondary" onClick={() => { setCurrentQuestion(0); setReviewing(true) }}>Review answers</Button>}<Button variant="quiet" onClick={onDone}>Back to CATs</Button></section>}
    {attempt.submittedAt && <CatIntegrityTimeline integrity={attempt.integrity} />}
    {(!attempt.submittedAt || reviewing) && <><div className="cat-progress-meta"><span>{reviewing ? 'Review' : 'Question'} {currentQuestion + 1} of {assessment.questions.length}</span><span>{Object.keys(answers).length}/{assessment.questions.length} answered</span></div><div className="quiz-progress"><span style={{ width: `${(currentQuestion + 1) / assessment.questions.length * 100}%` }} /></div>
      <section className="panel cat-take-question">
        <span className="eyebrow">QUESTION {String(currentQuestion + 1).padStart(2, '0')} OF {assessment.questions.length} · {question.type.replaceAll('-', ' ')}</span>
        <h3>{question.prompt}</h3>
        {question.imageAssetId && <img className="cat-question-image" src={`/api/learning-assets/${question.imageAssetId}`} alt="Diagram or image for this question" />}
        {question.imageUrl && <figure className="cat-question-web-visual"><img className="cat-question-image" src={question.imageUrl} alt={question.imageCredit?.title || 'Assessment diagram'} loading="lazy" referrerPolicy="no-referrer" /><figcaption>{question.imageCredit?.title} · {question.imageCredit?.license} <a href={question.imageCredit?.sourceUrl} target="_blank" rel="noopener noreferrer">Source</a></figcaption></figure>}
        {question.type === 'multiple-choice' && <div className="cat-answer-options">{(question.options || []).map((option, optionIndex) => {
          const selected = answers[String(currentQuestion)] === optionIndex
          const correct = attempt.submittedAt && question.answer === optionIndex
          const label = [selected ? 'cat-answer-selected' : '', correct ? 'cat-answer-correct' : '', reviewing && selected && !correct ? 'cat-answer-incorrect' : ''].filter(Boolean).join(' ')
          return <label className={label} key={optionIndex}><input type="radio" name={`cat-${attempt.id}-question-${currentQuestion}`} checked={selected} disabled={Boolean(attempt.submittedAt)} onChange={() => setAnswers((current) => ({ ...current, [String(currentQuestion)]: optionIndex }))} /><span>{option}</span>{reviewing && <small>{correct ? selected ? 'Your answer · Correct' : 'Correct answer' : selected ? 'Your answer' : ''}</small>}</label>
        })}</div>}
        {question.type === 'true-false' && <div className="cat-answer-options">{[true, false].map((value) => {
          const selected = answers[String(currentQuestion)] === value
          const correct = attempt.submittedAt && question.answer === value
          const label = [selected ? 'cat-answer-selected' : '', correct ? 'cat-answer-correct' : '', reviewing && selected && !correct ? 'cat-answer-incorrect' : ''].filter(Boolean).join(' ')
          return <label className={label} key={String(value)}><input type="radio" name={`cat-${attempt.id}-question-${currentQuestion}`} checked={selected} disabled={Boolean(attempt.submittedAt)} onChange={() => setAnswers((current) => ({ ...current, [String(currentQuestion)]: value }))} /><span>{value ? 'True' : 'False'}</span>{reviewing && correct && <small>{selected ? 'Your answer · Correct' : 'Correct answer'}</small>}</label>
        })}</div>}
        {question.type === 'short-answer' && <label className="cat-short-answer"><span>Your answer</span><input value={typeof answers[String(currentQuestion)] === 'string' ? answers[String(currentQuestion)] as string : ''} disabled={Boolean(attempt.submittedAt)} onChange={(event) => setAnswers((current) => ({ ...current, [String(currentQuestion)]: event.target.value }))} placeholder="Type a concise answer" />{reviewing && <small>Expected answer: {String(question.answer || '')}</small>}</label>}
        {question.type === 'matching' && <div className="cat-matching-answers">{(question.pairs || []).map((pair, pairIndex) => {
          const currentAnswer = answers[String(currentQuestion)]
          const selected = Array.isArray(currentAnswer) ? currentAnswer[pairIndex] : null
          const correct = attempt.submittedAt && selected === pair.answer
          return <label className={correct ? 'cat-answer-correct' : reviewing && selected !== null ? 'cat-answer-incorrect' : ''} key={pairIndex}>
            <span>{pair.prompt}</span>
            <select value={selected === null || selected === undefined ? '' : selected} disabled={Boolean(attempt.submittedAt)} onChange={(event) => {
              const next = Array.from({ length: question.pairs?.length || 0 }, (_, index) => Array.isArray(currentAnswer) ? currentAnswer[index] ?? null : null)
              next[pairIndex] = event.target.value === '' ? null : Number(event.target.value)
              setAnswers((current) => ({ ...current, [String(currentQuestion)]: next }))
            }}><option value="">Choose a matching case</option>{(question.options || []).map((option, optionIndex) => <option value={optionIndex} key={optionIndex}>{option}</option>)}</select>
            {reviewing && <small>{correct ? 'Correct' : `Correct match: ${(question.options || [])[pair.answer ?? -1] || 'not available'}`}</small>}
          </label>
        })}</div>}
      </section>
      <div className="cat-submit-bar"><span>{saving ? 'Saving answers...' : attempt.submittedAt ? `Reviewing question ${currentQuestion + 1} of ${assessment.questions.length}` : `${Object.keys(answers).length}/${assessment.questions.length} answered`}</span><div className="cat-navigation"><Button variant="secondary" disabled={currentQuestion === 0 || saving} onClick={() => setCurrentQuestion((index) => index - 1)}>{reviewing ? 'Previous' : 'Previous question'} <ChevronLeft size={14} /></Button>{currentQuestion < assessment.questions.length - 1 ? <Button disabled={saving || (!reviewing && answers[String(currentQuestion)] === undefined)} onClick={() => setCurrentQuestion((index) => index + 1)}>{reviewing ? 'Next' : 'Next question'} <ChevronRight size={14} /></Button> : reviewing ? <Button onClick={() => setReviewing(false)}>Back to results</Button> : <Button disabled={saving || !isComplete} onClick={() => void finish()}>{saving ? 'Saving...' : 'Finish CAT'} <Check size={14} /></Button>}</div></div>
    </>}
  </>
}

function StudentConnectionsPanel({ learningAccess, memberships, onRefreshAccess }: { learningAccess: LearningAccess; memberships: InstitutionMembership[]; onRefreshAccess: () => Promise<void> }) {
  const studentInstitutions = memberships.filter((membership) => membership.role === 'student')
  const [institutionId, setInstitutionId] = useState(studentInstitutions[0]?.institution_id || '')
  const [guardianEmail, setGuardianEmail] = useState('')
  const [invitations, setInvitations] = useState<Array<{ id: string; guardian_email: string; status: string; institution_name: string }>>([])
  const [error, setError] = useState('')
  const [checkingAccess, setCheckingAccess] = useState(false)
  const loadInvitations = async () => {
    try {
      const result = await API<{ outgoing: typeof invitations }>('/guardian/invitations')
      setInvitations(result.outgoing)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load parent invitations.')
    }
  }
  useEffect(() => { void loadInvitations() }, [])
  const invite = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await API('/guardian/invitations', request('POST', { institutionId, guardianEmail }))
      setGuardianEmail('')
      await loadInvitations()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not send this invitation.')
    }
  }
  const checkAccess = async () => {
    setCheckingAccess(true)
    try {
      await onRefreshAccess()
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not refresh your school connection.')
    } finally {
      setCheckingAccess(false)
    }
  }
  return <><PageHeading eyebrow="SCHOOL & FAMILY CONNECTIONS" title="Your learning connections" description="Your school and family can support your learning when the right people are securely linked." />
    {learningAccess.teacherLinkRequired && !learningAccess.teacherLinked && <section className="panel connection-required"><span className="connection-status-icon"><ShieldAlert size={20} /></span><div><span className="eyebrow">TEACHER LINK REQUIRED</span><h2>Your school needs to connect you to a class</h2><p>For early childhood, primary, and secondary learning, your institution must add you to a class before learning tools can be used. Please ask your institution administrator to roster your student account.</p><Button variant="secondary" disabled={checkingAccess} onClick={() => void checkAccess()}>{checkingAccess ? 'Checking...' : 'Check connection status'}</Button></div></section>}
    {learningAccess.classes.length > 0 && <section className="panel connection-class-list"><div className="panel-heading"><div><span className="eyebrow">YOUR SCHOOL CLASSES</span><h3>Connected educators</h3></div><Users size={18} /></div>{learningAccess.classes.map((item) => <div className="connection-row" key={item.class_id}><span><strong>{item.class_name}</strong><small>{item.institution_name}{item.teacher_name ? ` · Teacher: ${item.teacher_name}` : ''}</small></span><CheckCircle2 size={17} /></div>)}</section>}
    <section className="panel guardian-invite-panel"><div className="panel-heading"><div><span className="eyebrow">PARENT ACCESS</span><h3>Invite a parent or guardian</h3></div><UserPlus size={18} /></div><p>They can view your progress only after accepting the invitation with their parent account.</p>
      {studentInstitutions.length > 0 ? <form className="inline-create guardian-invite-form" onSubmit={invite}><select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)} aria-label="Institution for parent invitation">{studentInstitutions.map((item) => <option value={item.institution_id} key={item.institution_id}>{item.institution_name}</option>)}</select><input type="email" required value={guardianEmail} onChange={(event) => setGuardianEmail(event.target.value)} placeholder="Parent's account email" aria-label="Parent's account email" /><Button type="submit">Send invitation <ArrowRight size={14} /></Button></form> : <p className="connection-hint">You can invite a parent after your school adds your account to its institution.</p>}
      {error && <div className="form-alert" role="alert">{error}</div>}
      {invitations.length > 0 && <div className="connection-invitations">{invitations.map((item) => <div className="connection-row" key={item.id}><span><strong>{item.guardian_email}</strong><small>{item.institution_name}</small></span><span className={`invitation-status invitation-${item.status}`}>{item.status}</span></div>)}</div>}
    </section>
  </>
}

function GuardianInvitationsPanel() {
  const [incoming, setIncoming] = useState<Array<{ id: string; student_name: string; student_email: string; institution_name: string }>>([])
  const [links, setLinks] = useState<Array<{ student_user_id: string; student_name: string; student_email: string; institution_name: string }>>([])
  const [reports, setReports] = useState<Record<string, LearnerProgress>>({})
  const [error, setError] = useState('')
  const load = async () => {
    try {
      const result = await API<{ incoming: typeof incoming; links: typeof links }>('/guardian/invitations')
      setIncoming(result.incoming)
      setLinks(result.links)
      const uniqueLinks = [...new Map(result.links.map((item) => [item.student_user_id, item])).values()]
      const progress = await Promise.all(uniqueLinks.map(async (item) => {
        try {
          return [item.student_user_id, await API<LearnerProgress>(`/guardian/students/${item.student_user_id}/progress`)] as const
        } catch (reason) {
          throw new Error(`Could not load progress for ${item.student_name || item.student_email}: ${reason instanceof Error ? reason.message : 'access failed'}`)
        }
      }))
      setReports(Object.fromEntries(progress))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load learner invitations.')
    }
  }
  useEffect(() => { void load() }, [])
  const respond = async (id: string, accepted: boolean) => {
    try {
      await API(`/guardian/invitations/${id}`, request('POST', { accepted }))
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this invitation.')
    }
  }
  const linkedLearners = [...new Map(links.map((item) => [item.student_user_id, item])).values()]
  const practiceThisWeek = Object.values(reports).reduce((total, report) => total + report.metrics.practiceLast7Days, 0)
  const averageScore = linkedLearners.length && linkedLearners.every((item) => reports[item.student_user_id])
    ? Math.round(linkedLearners.reduce((total, item) => total + reports[item.student_user_id].metrics.averageScore, 0) / linkedLearners.length)
    : null
  return <>
    <DashboardWelcome eyebrow="FAMILY OVERVIEW" title="Stay close to their progress." description="See connected learners, review their recent work, and respond to new access invitations." icon={<Users size={23} />} />
    <div className="dashboard-role-metrics">
      <MetricCard icon={<Users size={17} />} label="Linked learners" value={linkedLearners.length} note="Connected to your account" tint="violet" />
      <MetricCard icon={<MessageCircle size={17} />} label="Invitations" value={incoming.length} note="Waiting for your response" tint="amber" />
      <MetricCard icon={<TrendingUp size={17} />} label="Practice this week" value={practiceThisWeek} note={averageScore === null ? 'Across connected learners' : `${averageScore}% average score`} tint="mint" />
    </div>
    <section className="panel guardian-invite-panel"><div className="panel-heading"><div><span className="eyebrow">LEARNER CONNECTIONS</span><h3>Parent access invitations</h3></div><Users size={18} /></div>
    {error && <div className="form-alert" role="alert">{error}</div>}
    {incoming.length ? incoming.map((item) => <div className="connection-row" key={item.id}><span><strong>{item.student_name || item.student_email}</strong><small>{item.institution_name} · invited you as a guardian</small></span><div className="connection-actions"><Button onClick={() => void respond(item.id, true)}>Accept</Button><Button variant="quiet" onClick={() => void respond(item.id, false)}>Decline</Button></div></div>) : <div className="connection-hint">No pending invitations. A learner must invite you, and you must accept before their progress is shared.</div>}
    {linkedLearners.length > 0 && <><div className="panel-heading guardian-linked-heading"><div><span className="eyebrow">LINKED LEARNERS</span><h3>Progress reports</h3></div></div>{linkedLearners.map((item) => <div className="parent-learner-report" key={item.student_user_id}><div className="connection-row"><span><strong>{item.student_name || item.student_email}</strong><small>{item.institution_name}</small></span><span className="invitation-status invitation-accepted">Linked</span></div>{reports[item.student_user_id] && <LearnerProgressPanel progress={reports[item.student_user_id]} />}</div>)}</>}
    </section>
  </>
}

type AdminMember = { user_id: string; email: string; display_name: string; role: Role; created_at: string }

function AdminActionQueue({ institutionId, students, requesterId }: { institutionId: string; students: AdminMember[]; requesterId: string }) {
  type ActionRequest = {
    id: string; requester_user_id: string; requester_name: string; subject_user_id: string; subject_name: string;
    action_type: string; action_title: string; status: string; created_at: string; result_json: string
  }
  const [requests, setRequests] = useState<ActionRequest[]>([])
  const [studentId, setStudentId] = useState('')
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const load = async () => {
    if (!institutionId) { setRequests([]); return }
    setLoading(true)
    setRequests([])
    try {
      const result = await API<{ requests: ActionRequest[] }>(`/agent/requests?institutionId=${encodeURIComponent(institutionId)}`)
      setRequests(result.requests)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load the institution action queue.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [institutionId])
  useEffect(() => {
    if (!studentId) setStudentId(students.find((student) => student.role === 'student')?.user_id || '')
  }, [studentId, students])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId || !students.some((student) => student.user_id === studentId) || !title.trim() || loading) return
    setLoading(true)
    try {
      await API('/agent/requests', request('POST', {
        institutionId,
        subjectUserId: studentId,
        actionType: 'create_study_task',
        idempotencyKey: crypto.randomUUID(),
        payload: { title: title.trim(), dueDate: dueDate || null },
      }))
      setTitle('')
      setDueDate('')
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not submit this task for approval.') }
    finally { setLoading(false) }
  }
  const review = async (id: string, decision: 'approve' | 'reject') => {
    setBusyId(id)
    try {
      await API(`/agent/requests/${id}/${decision}`, request('POST'))
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not review this action request.') }
    finally { setBusyId('') }
  }
  return <section className="panel workflow-panel admin-action-queue">
    <div className="panel-heading"><div><span className="eyebrow">HUMAN-APPROVED ACTIONS</span><h3>Study-task request queue</h3></div><ShieldCheck size={18} /></div>
    <p>Task requests are validated against this institution. A different authorized reviewer must approve before a learner task is created.</p>
    {error && <div className="form-alert" role="alert">{error}</div>}
    <form className="teacher-studio-form workflow-form" onSubmit={(event) => void submit(event)}>
      <label>Learner<select value={students.some((student) => student.user_id === studentId) ? studentId : ''} onChange={(event) => setStudentId(event.target.value)} required><option value="">Select a student</option>{students.filter((student) => student.role === 'student').map((student) => <option key={student.user_id} value={student.user_id}>{student.display_name || student.email}</option>)}</select></label>
      <label>Due date (optional)<input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
      <label className="teacher-studio-wide">Task title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required placeholder="e.g. Revise linear equations" /></label>
      <div className="teacher-studio-wide"><Button type="submit" disabled={loading || !institutionId || !students.some((student) => student.user_id === studentId) || !title.trim()}>{loading ? 'Saving…' : 'Request approval'} <ArrowRight size={14} /></Button></div>
    </form>
    {loading && !requests.length ? <p className="connection-hint">Loading action requests…</p> : requests.length ? <div className="workflow-review-list">{requests.map((item) => {
      const actionTitle = item.action_title || item.action_type.replaceAll('_', ' ')
      const isRequester = item.requester_user_id === requesterId
      return <article className="workflow-review-item" key={item.id}>
        <div className="workflow-card-heading"><div><strong>{actionTitle}</strong><small>For {item.subject_name || 'learner'} · requested by {item.requester_name || 'institution staff'} · {formattedDate(item.created_at)}</small></div><span className={`invitation-status ${item.status === 'executed' ? 'invitation-accepted' : ''}`}>{item.status.replaceAll('_', ' ')}</span></div>
        {item.status === 'executed' && <p className="connection-hint">Approved task was created for the learner.</p>}
        {item.status === 'pending' && <div className="workflow-review-controls"><Button variant="secondary" disabled={busyId === item.id || isRequester} onClick={() => void review(item.id, 'reject')}>Reject</Button><Button disabled={busyId === item.id || isRequester} onClick={() => void review(item.id, 'approve')}>{isRequester ? 'Awaiting another reviewer' : 'Approve and create task'} <Check size={14} /></Button></div>}
      </article>
    })}</div> : !error && <p className="connection-hint">No action requests have been submitted for this institution.</p>}
  </section>
}

function SuperAdminAiAccessPanel({ institutionId }: { institutionId: string }) {
  const [students, setStudents] = useState<Array<{ user_id: string; email: string; display_name: string; grant_active: number; expires_at?: string; revoked_at?: string | null }>>([])
  const [days, setDays] = useState(30)
  const [reason, setReason] = useState('')
  const [busyUserId, setBusyUserId] = useState('')
  const [error, setError] = useState('')
  const load = async () => {
    if (!institutionId) { setStudents([]); return }
    try {
      const result = await API<{ students: typeof students }>(`/super-admin/ai-access?institutionId=${encodeURIComponent(institutionId)}`)
      setStudents(result.students)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load AI access grants.') }
  }
  useEffect(() => { void load() }, [institutionId])
  const grant = async (studentId: string) => {
    setBusyUserId(studentId)
    try {
      await API('/super-admin/ai-access', request('POST', { institutionId, userId: studentId, days, reason }))
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not extend AI access.') }
    finally { setBusyUserId('') }
  }
  const revoke = async (studentId: string) => {
    setBusyUserId(studentId)
    try {
      await API(`/super-admin/ai-access/${studentId}?institutionId=${encodeURIComponent(institutionId)}`, { method: 'DELETE' })
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not revoke AI access.') }
    finally { setBusyUserId('') }
  }
  return <section className="panel institution-ai-access-panel">
    <div className="panel-heading"><div><span className="eyebrow">PLATFORM-APPROVED AI ACCESS</span><h3>Extend learner tutor access</h3></div><Brain size={18} /></div>
    <p>Only platform super administrators can grant temporary access when a learner’s subscription or trial is inactive. Existing plan quotas still apply; every grant is recorded and expires automatically.</p>
    {error && <div className="form-alert" role="alert">{error}</div>}
    <div className="institution-ai-access-controls"><label>Extend by (days)<input type="number" min={1} max={365} value={days} onChange={(event) => setDays(Number(event.target.value))} /></label><label>Reason (optional)<input maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. approved scholarship" /></label></div>
    {students.map((student) => <article className="institution-ai-access-row" key={student.user_id}><span><strong>{student.display_name || student.email}</strong><small>{student.email} · {student.grant_active ? `Access until ${formattedDate(student.expires_at || '')}` : 'No active access grant'}</small></span><Button variant="secondary" disabled={!institutionId || days < 1 || days > 365 || busyUserId === student.user_id} onClick={() => void grant(student.user_id)}>{busyUserId === student.user_id ? 'Saving…' : student.grant_active ? 'Extend access' : 'Grant access'} <ArrowRight size={13} /></Button>{Boolean(student.grant_active) && <Button variant="quiet" disabled={busyUserId === student.user_id} onClick={() => void revoke(student.user_id)}>Revoke</Button>}</article>)}
    {!students.length && !error && <div className="connection-hint">{institutionId ? 'Students in this institution will appear here.' : 'Select an institution in the platform scope above to manage approved access.'}</div>}
  </section>
}

function ClassSubjectTeacherManager({ institutionId, classItem, teachers, onChanged }: {
  institutionId: string
  classItem: InstitutionClass
  teachers: Array<Pick<AdminMember, 'user_id' | 'email' | 'display_name'>>
  onChanged: () => Promise<void>
}) {
  const [subjectName, setSubjectName] = useState('')
  const [teacherUserId, setTeacherUserId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const assign = async (event: FormEvent) => {
    event.preventDefault()
    if (!subjectName.trim() || !teacherUserId || saving) return
    setSaving(true)
    try {
      await API(`/institutions/${institutionId}/classes/${classItem.id}/subject-teachers`, request('POST', {
        subjectName: subjectName.trim(), teacherUserId,
      }))
      setSubjectName('')
      setError('')
      await onChanged()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not assign this subject teacher.') }
    finally { setSaving(false) }
  }
  const unassign = async (assignmentId: string) => {
    setSaving(true)
    try {
      await API(`/institutions/${institutionId}/classes/${classItem.id}/subject-teachers/${assignmentId}`, { method: 'DELETE' })
      setError('')
      await onChanged()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not remove this subject-teacher assignment.') }
    finally { setSaving(false) }
  }
  return <details className="class-subject-teacher-manager">
    <summary>Subject teachers ({classItem.subject_teachers?.length || 0})</summary>
    {error && <div className="form-alert" role="alert">{error}</div>}
    {classItem.subject_teachers?.map((assignment) => <div className="class-subject-teacher-row" key={assignment.id}>
      <span><strong>{assignment.subject_name}</strong><small>{assignment.teacher_name || assignment.teacher_email}</small></span>
      <Button type="button" variant="quiet" disabled={saving} onClick={() => void unassign(assignment.id)}>Remove</Button>
    </div>)}
    <form className="institution-management-form" onSubmit={(event) => void assign(event)}>
      <label>Subject<input required maxLength={120} value={subjectName} onChange={(event) => setSubjectName(event.target.value)} placeholder="e.g. Mathematics" /></label>
      <label>Subject teacher<select required value={teacherUserId} onChange={(event) => setTeacherUserId(event.target.value)}><option value="">Select an educator</option>{teachers.map((teacher) => <option value={teacher.user_id} key={teacher.user_id}>{teacher.display_name || teacher.email}</option>)}</select></label>
      <Button type="submit" disabled={saving || !subjectName.trim() || !teacherUserId}>{saving ? 'Saving…' : 'Assign subject'} <Plus size={14} /></Button>
    </form>
  </details>
}

type InstitutionTeacherBillingData = {
  educators: Array<{ user_id: string; email: string; display_name: string; role: Role; covered_until: string | null }>
  plans: Array<{ id: string; name: string; amount_minor: number; currency: string; billing_period: string }>
  subscriptions: Array<{ id: string; plan_id: string; status: string; starts_at: string | null; ends_at: string | null; plan_name: string; currency: string; seat_price_minor: number; total_amount_minor: number | null; payment_status: string | null; invoice_number: string | null; seat_count: number; created_at: string }>
}

function InstitutionTeacherBilling({ institutionId }: { institutionId: string }) {
  const [data, setData] = useState<InstitutionTeacherBillingData | null>(null)
  const [planId, setPlanId] = useState('')
  const [teacherUserIds, setTeacherUserIds] = useState<string[]>([])
  const [phone, setPhone] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = async () => {
    if (!institutionId) { setData(null); setLoading(false); return }
    try {
      const result = await API<InstitutionTeacherBillingData>(`/institutions/${institutionId}/teacher-subscriptions`)
      setData(result)
      setPlanId((current) => result.plans.some((plan) => plan.id === current) ? current : result.plans[0]?.id || '')
      setTeacherUserIds((current) => {
        const valid = current.filter((id) => result.educators.some((educator) => educator.user_id === id))
        return valid.length ? valid : result.educators.filter((educator) => educator.covered_until).map((educator) => educator.user_id)
      })
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load teacher-seat billing.') }
    finally { setLoading(false) }
  }
  useEffect(() => { setData(null); setLoading(true); setNotice(''); void load() }, [institutionId])
  const selectedPlan = data?.plans.find((plan) => plan.id === planId)
  const totalMinor = (selectedPlan?.amount_minor || 0) * teacherUserIds.length
  const checkout = async (event: FormEvent) => {
    event.preventDefault()
    if (!planId || !teacherUserIds.length || !phone.trim() || submitting) return
    setSubmitting(true)
    setNotice('')
    try {
      await API(`/institutions/${institutionId}/teacher-subscriptions/checkout`, request('POST', {
        planId, teacherUserIds, phoneNumber: phone, idempotencyKey: crypto.randomUUID(),
      }))
      setNotice('M-PESA payment prompt sent. Teacher access begins after Safaricom verifies the payment.')
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not initiate teacher-seat payment.') }
    finally { setSubmitting(false) }
  }
  return <section className="panel institution-teacher-billing">
    <div className="panel-heading"><div><span className="eyebrow">TEACHER ACCESS BILLING</span><h3>School-paid monthly teacher seats</h3></div><CreditCard size={18} /></div>
    <p>Choose the teachers the institution will cover for the next monthly period. Each selected seat uses the existing monthly plan rate. Access is granted only after the M-PESA callback verifies the full payment.</p>
    {error && <div className="form-alert" role="alert">{error}</div>}
    {notice && <div className="connection-hint" role="status">{notice}</div>}
    {loading ? <div className="connection-hint">Loading teacher seats…</div> : <form className="institution-teacher-billing-form" onSubmit={(event) => void checkout(event)}>
      <label>Monthly plan<select required value={planId} onChange={(event) => setPlanId(event.target.value)}><option value="">Select a plan</option>{data?.plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {money(plan.amount_minor, plan.currency)} per teacher</option>)}</select></label>
      <label>M-PESA phone<input required type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712345678" /></label>
      <div className="institution-teacher-seat-list"><strong>Select paid teacher seats</strong>{data?.educators.map((teacher) => <label className="institution-teacher-seat-row" key={teacher.user_id}>
        <input type="checkbox" checked={teacherUserIds.includes(teacher.user_id)} onChange={(event) => setTeacherUserIds((current) => event.target.checked
          ? [...current, teacher.user_id]
          : current.filter((id) => id !== teacher.user_id))} />
        <span><strong>{teacher.display_name || teacher.email}</strong><small>{teacher.role}{teacher.covered_until ? ` · school access through ${formattedDate(teacher.covered_until)}` : ''}</small></span>
      </label>)}
        {!data?.educators.length && <span className="connection-hint">Add teachers to this institution before selecting paid seats.</span>}
      </div>
      <div className="institution-teacher-billing-total"><span>{teacherUserIds.length} selected · one month</span><strong>{selectedPlan ? money(totalMinor, selectedPlan.currency) : 'Choose a plan'}</strong></div>
      <Button type="submit" disabled={submitting || !planId || !teacherUserIds.length || !phone.trim()}>{submitting ? 'Starting payment…' : 'Pay for selected seats'} <ArrowRight size={14} /></Button>
    </form>}
    {data?.subscriptions.length ? <div className="institution-teacher-subscription-history"><h4>Recent school teacher subscriptions</h4>{data.subscriptions.slice(0, 6).map((subscription) => <div className="institution-teacher-subscription-row" key={subscription.id}>
      <span><strong>{subscription.plan_name} · {subscription.seat_count} seats</strong><small>{subscription.payment_status || subscription.status}{subscription.invoice_number ? ` · ${subscription.invoice_number}` : ''}{subscription.ends_at ? ` · through ${formattedDate(subscription.ends_at)}` : ''}</small></span>
      <b>{subscription.total_amount_minor ? money(subscription.total_amount_minor, subscription.currency) : subscription.status.replaceAll('_', ' ')}</b>
    </div>)}</div> : null}
  </section>
}

function AdminDashboardPage({ role: activeRole, requesterId, onNavigate }: { role: Role; requesterId: string; onNavigate: (page: string) => void }) {
  const [memberships, setMemberships] = useState<InstitutionMembership[]>([])
  const [members, setMembers] = useState<AdminMember[]>([])
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [institutionId, setInstitutionId] = useState('')
  const [className, setClassName] = useState('')
  const [classLevel, setClassLevel] = useState('')
  const [classTeacherId, setClassTeacherId] = useState('')
  const [selectedClassId, setSelectedClassId] = useState('')
  const [rosterStudentId, setRosterStudentId] = useState('')
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [studentProgress, setStudentProgress] = useState<LearnerProgress | null>(null)
  const [memberSearch, setMemberSearch] = useState('')
  const [activeMemberTable, setActiveMemberTable] = useState<'students' | 'teachers'>('students')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberRole, setMemberRole] = useState<Role>('student')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const role = portalRoles.find((item) => item.value === activeRole) || portalRoles[0]
  const institutionRoles: Role[] = ['student', 'parent', 'teacher', 'lecturer', 'tutor', 'content_manager', 'administrator', 'registrar', 'admissions_officer', 'finance_officer', 'safeguarding_officer']
  const loadInstitution = async (id: string) => {
    if (!id) {
      setMembers([])
      setClasses([])
      return
    }
    try {
      const [memberResult, classResult] = await Promise.all([
        API<{ members: AdminMember[] }>(`/institutions/${id}/members`),
        API<{ classes: InstitutionClass[] }>(`/institutions/${id}/classes`),
      ])
      setMembers(memberResult.members)
      setClasses(classResult.classes)
      setClassTeacherId((current) => memberResult.members.some((member) => member.user_id === current)
        ? current
        : memberResult.members.find((member) => ['teacher', 'lecturer', 'tutor'].includes(member.role))?.user_id || '')
      setSelectedClassId((current) => classResult.classes.some((item) => item.id === current)
        ? current
        : classResult.classes[0]?.id || '')
      setSelectedStudentId((current) => memberResult.members.some((member) => member.user_id === current && member.role === 'student')
        ? current
        : '')
      setStudentProgress(null)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load the institution dashboard.')
    }
  }
  useEffect(() => {
    API<{ memberships: InstitutionMembership[] }>('/access')
      .then(({ memberships: available }) => {
        const managed = available.filter((item) => ['administrator', 'registrar', 'admissions_officer', 'finance_officer', 'safeguarding_officer', 'super_admin'].includes(item.role))
        setMemberships(managed)
        const first = managed[0]?.institution_id || ''
        setInstitutionId(first)
        return loadInstitution(first)
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load your institution workspace.'))
      .finally(() => setLoading(false))
  }, [])
  const updateRole = async (member: AdminMember, nextRole: Role) => {
    if (!institutionId) return
    try {
      await API(`/institutions/${institutionId}/members`, request('POST', { email: member.email, role: nextRole }))
      await loadInstitution(institutionId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update the member role.')
    }
  }
  const removeInstitutionMember = async (member: AdminMember) => {
    if (!institutionId || !window.confirm(`Remove ${member.display_name || member.email} from this institution? Their account and learning history will remain.`)) return
    try {
      await API(`/institutions/${institutionId}/members/${encodeURIComponent(member.user_id)}`, { method: 'DELETE' })
      await loadInstitution(institutionId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove this institution member.')
    }
  }
  const createClass = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId) return
    try {
      await API(`/institutions/${institutionId}/classes`, request('POST', {
        name: className, academicLevel: classLevel, teacherUserId: classTeacherId,
      }))
      setClassName('')
      setClassLevel('')
      await loadInstitution(institutionId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create this class.')
    }
  }
  const addStudentToClass = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId || !selectedClassId || !rosterStudentId) return
    try {
      await API(`/institutions/${institutionId}/classes/${selectedClassId}/students`, request('POST', { studentUserId: rosterStudentId }))
      setRosterStudentId('')
      await loadInstitution(institutionId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add this student to the class.')
    }
  }
  const reassignClassTeacher = async (classId: string, teacherUserId: string) => {
    if (!institutionId || !teacherUserId) return
    try {
      await API(`/institutions/${institutionId}/classes/${classId}`, request('PATCH', { teacherUserId }))
      await loadInstitution(institutionId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not assign this teacher to the class.')
    }
  }
  const addInstitutionMember = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId || !memberEmail.trim()) return
    try {
      await API(`/institutions/${institutionId}/members`, request('POST', { email: memberEmail.trim(), role: memberRole }))
      setMemberEmail('')
      setMemberRole('student')
      await loadInstitution(institutionId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add this member.')
    }
  }
  const toggleStudentChat = async () => {
    const institution = memberships.find((item) => item.institution_id === institutionId)
    if (!institution) return
    const enabled = institution.student_chat_enabled === 0
    try {
      const result = await API<{ institution: { student_chat_enabled: number } }>(
        `/institutions/${institutionId}`,
        request('PATCH', { studentChatEnabled: enabled }),
      )
      setMemberships((current) => current.map((item) => item.institution_id === institutionId
        ? { ...item, student_chat_enabled: result.institution.student_chat_enabled }
        : item))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update student chat access.')
    }
  }
  const loadStudentProgress = async (studentId: string) => {
    setSelectedStudentId(studentId)
    setStudentProgress(null)
    try {
      const progress = await API<LearnerProgress>(`/institutions/${institutionId}/students/${studentId}/progress`)
      setStudentProgress(progress)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load learner progress.')
    }
  }
  const counts = {
    learners: members.filter((member) => member.role === 'student').length,
    educators: members.filter((member) => ['teacher', 'lecturer', 'tutor'].includes(member.role)).length,
  }
  const teachers = members.filter((member) => ['teacher', 'lecturer', 'tutor'].includes(member.role))
  const students = members.filter((member) => member.role === 'student')
  const activeInstitution = memberships.find((item) => item.institution_id === institutionId)
  const studentChatEnabled = activeInstitution?.student_chat_enabled !== 0
  const normalizedMemberSearch = memberSearch.trim().toLowerCase()
  const filteredStudents = students.filter((member) => `${member.display_name} ${member.email}`.toLowerCase().includes(normalizedMemberSearch))
  const filteredTeachers = teachers.filter((member) => `${member.display_name} ${member.email}`.toLowerCase().includes(normalizedMemberSearch))
  const classSizeData = classes.slice(0, 8).map((item) => ({
    name: item.name.length > 16 ? `${item.name.slice(0, 14)}…` : item.name,
    learners: Number(item.student_count) || 0,
  }))
  return <><PageHeading eyebrow="INSTITUTION OPERATIONS" title={`${role.label} dashboard`} description={role.description} />
    <div className="admin-workspace-bar panel"><div><span className="eyebrow">ACTIVE INSTITUTION</span><strong>{activeInstitution?.institution_name || 'No institution selected'}</strong></div><select value={institutionId} onChange={(event) => { setInstitutionId(event.target.value); void loadInstitution(event.target.value) }} aria-label="Active institution">{memberships.map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}</select></div>
    {error && <div className="form-alert" role="alert">{error}</div>}
    <div className="portal-metrics admin-metrics"><MetricCard className="admin-metric-learners" icon={<GraduationCap size={17} />} label="Learners" value={counts.learners} note="Enrolled accounts" tint="violet" /><MetricCard className="admin-metric-educators" icon={<BookOpen size={17} />} label="Educators" value={counts.educators} note="Teaching team" tint="mint" /><MetricCard className="admin-metric-classes" icon={<Activity size={17} />} label="Classes" value={classes.length} note="Teacher-led learning" tint="amber" /><MetricCard className="admin-metric-members" icon={<Users size={17} />} label="Total members" value={members.length} note="Institution directory" tint="rose" /></div>
    <div className="admin-overview-grid">
      <section className="panel admin-class-chart">
        <div className="panel-heading"><div><span className="eyebrow">CLASSROOM SNAPSHOT</span><h3>Learners by class</h3></div><span className="admin-chart-icon"><Users size={18} /></span></div>
        {classSizeData.length ? <div className="admin-class-chart-plot"><ResponsiveContainer width="100%" height={220}><BarChart data={classSizeData} margin={{ top: 12, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--line)" />
          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 10 }} dy={8} />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
          <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--text)', boxShadow: 'var(--shadow)' }} formatter={(value) => [value, 'Learners']} />
          <Bar dataKey="learners" name="Learners" fill="#4a9dce" radius={[6, 6, 0, 0]} maxBarSize={38} />
        </BarChart></ResponsiveContainer></div> : <div className="admin-chart-empty"><Users size={22} /><strong>Your class snapshot will appear here</strong><span>Create a class to start organising learners.</span></div>}
      </section>
      <section className="panel admin-chat-policy"><div className="admin-policy-heading"><span className={`admin-policy-icon ${studentChatEnabled ? 'policy-enabled' : 'policy-restricted'}`}><MessageCircle size={18} /></span><span className="eyebrow">STUDENT CHAT POLICY</span></div><h3>{studentChatEnabled ? 'Student chat is enabled' : 'Student chat is restricted'}</h3><p>{studentChatEnabled ? 'Students can chat with classmates and teachers connected through institution classes.' : 'Students in this institution cannot open or send class chat messages until access is restored.'}</p><Button variant={studentChatEnabled ? 'secondary' : 'primary'} onClick={() => void toggleStudentChat()} disabled={!institutionId}>{studentChatEnabled ? 'Restrict student chat' : 'Enable student chat'}</Button></section>
    </div>
    <details className="dashboard-disclosure admin-management-disclosure">
      <summary><span>INSTITUTION MANAGEMENT</span><strong>Classes, enrolment, people and learner records</strong></summary>
    <div className="institution-management-grid">
      <section className="panel institution-create-card">
        <div className="panel-heading"><div><span className="eyebrow">CLASS MANAGEMENT</span><h3>Create a class</h3></div><GraduationCap size={18} /></div>
        <form className="institution-management-form" onSubmit={createClass}><label>Class name<input required value={className} onChange={(event) => setClassName(event.target.value)} placeholder="e.g. Mathematics 4A" /></label><label>Level or year<input value={classLevel} onChange={(event) => setClassLevel(event.target.value)} placeholder="Optional" /></label><label>Assigned teacher<select required value={classTeacherId} onChange={(event) => setClassTeacherId(event.target.value)}><option value="">Select a teacher</option>{teachers.map((teacher) => <option value={teacher.user_id} key={teacher.user_id}>{teacher.display_name || teacher.email}</option>)}</select></label><Button type="submit" disabled={!institutionId || !teachers.length}>Create class <Plus size={14} /></Button></form>
      </section>
      <section className="panel institution-roster-card">
        <div className="panel-heading"><div><span className="eyebrow">STUDENT ENROLMENT</span><h3>Add students to a class</h3></div><UserPlus size={18} /></div>
        <form className="institution-management-form" onSubmit={addStudentToClass}><label>Class<select required value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)}><option value="">Select a class</option>{classes.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Student<select required value={rosterStudentId} onChange={(event) => setRosterStudentId(event.target.value)}><option value="">Select an enrolled student</option>{students.map((student) => <option value={student.user_id} key={student.user_id}>{student.display_name || student.email}</option>)}</select></label><Button type="submit" disabled={!selectedClassId || !rosterStudentId}>Add to roster <UserPlus size={14} /></Button></form>
      </section>
    </div>
    <section className="panel institution-classes-panel"><div className="panel-heading"><div><span className="eyebrow">CLASS DIRECTORY</span><h3>Classes, teachers, and rosters</h3></div><span className="portal-badge">{classes.length} classes</span></div>
      {classes.length ? <div className="institution-class-table">{classes.map((item) => <article className="institution-class-row" key={item.id}><div className="institution-class-title"><strong>{item.name}</strong><small>{item.academic_level || 'No level set'} · {item.student_count} students</small></div><label>Assigned class teacher<select value={item.teacher_user_id} onChange={(event) => void reassignClassTeacher(item.id, event.target.value)} aria-label={`Class teacher for ${item.name}`}><option value="">Select a teacher</option>{teachers.map((teacher) => <option value={teacher.user_id} key={teacher.user_id}>{teacher.display_name || teacher.email}</option>)}</select></label><div className="institution-class-students">{item.students?.slice(0, 4).map((student) => <button key={student.student_user_id} onClick={() => void loadStudentProgress(student.student_user_id)}>{initials(student.display_name || student.email)}<span>{student.display_name || student.email}</span></button>)}</div><ClassSubjectTeacherManager institutionId={institutionId} classItem={item} teachers={teachers} onChanged={() => loadInstitution(institutionId)} /></article>)}</div> : <div className="connection-hint">{loading ? 'Loading classes…' : teachers.length ? 'Create a class to begin organising learners.' : 'Add a teacher before creating classes.'}</div>}
    </section>
    {activeRole === 'administrator' && institutionId && <InstitutionTeacherBilling institutionId={institutionId} />}
    <section className="panel institution-member-card"><div className="institution-member-head"><div><span className="eyebrow">INSTITUTION DIRECTORY</span><h3>People and access</h3></div><form className="institution-add-member" onSubmit={addInstitutionMember}><input type="email" required value={memberEmail} onChange={(event) => setMemberEmail(event.target.value)} placeholder="Existing account email" aria-label="Existing account email" /><select value={memberRole} onChange={(event) => setMemberRole(event.target.value as Role)} aria-label="Member role"><option value="student">Student</option><option value="teacher">Teacher</option><option value="lecturer">Lecturer</option><option value="tutor">Tutor</option><option value="parent">Parent / guardian</option></select><Button type="submit" disabled={!institutionId || !memberEmail.trim()}>Add member <Plus size={14} /></Button></form></div>
      <div className="institution-member-tools"><label className="institution-member-search"><Search size={15} /><input type="search" value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} placeholder="Search students or teachers" /></label><div className="institution-member-tabs" aria-label="Member list"><button className={activeMemberTable === 'students' ? 'active' : ''} onClick={() => setActiveMemberTable('students')}>Students <span>{filteredStudents.length}</span></button><button className={activeMemberTable === 'teachers' ? 'active' : ''} onClick={() => setActiveMemberTable('teachers')}>Teachers <span>{filteredTeachers.length}</span></button></div></div>
      {activeMemberTable === 'students' ? <div className="institution-member-table">
        <div className="institution-member-table-head"><span>Student</span><span>Role</span><span>Actions</span></div>
        {filteredStudents.map((member) => <div className="institution-member-row" key={member.user_id}>
          <span className="institution-member-name"><span className="avatar">{initials(member.display_name || member.email)}</span><span><strong>{member.display_name || member.email}</strong><small>{member.email}</small></span></span>
          <select value={member.role} onChange={(event) => void updateRole(member, event.target.value as Role)} aria-label={`Role for ${member.email}`}>{institutionRoles.map((item) => <option key={item} value={item}>{portalRoles.find((entry) => entry.value === item)?.label || item}</option>)}</select>
          <span className="institution-member-actions">
            <Button variant="quiet" onClick={() => void loadStudentProgress(member.user_id)}>View progress <ArrowRight size={13} /></Button>
            {activeRole === 'administrator' && !['administrator', 'super_admin'].includes(member.role) && <Button variant="quiet" className="button-danger" onClick={() => void removeInstitutionMember(member)}>Remove</Button>}
          </span>
        </div>)}
        {!filteredStudents.length && <div className="connection-hint">No students match this search.</div>}
      </div> : <div className="institution-member-table">
        <div className="institution-member-table-head"><span>Teacher</span><span>Role</span><span>Actions</span></div>
        {filteredTeachers.map((member) => <div className="institution-member-row" key={member.user_id}>
          <span className="institution-member-name"><span className="avatar">{initials(member.display_name || member.email)}</span><span><strong>{member.display_name || member.email}</strong><small>{member.email}</small></span></span>
          <select value={member.role} onChange={(event) => void updateRole(member, event.target.value as Role)} aria-label={`Role for ${member.email}`}>{institutionRoles.map((item) => <option key={item} value={item}>{portalRoles.find((entry) => entry.value === item)?.label || item}</option>)}</select>
          <span className="institution-member-actions">
            <span className="institution-member-status">Educator</span>
            {activeRole === 'administrator' && <Button variant="quiet" className="button-danger" onClick={() => void removeInstitutionMember(member)}>Remove</Button>}
          </span>
        </div>)}
        {!filteredTeachers.length && <div className="connection-hint">No teachers match this search.</div>}
      </div>}
    </section>
    <div className="admin-progress-grid">{selectedStudentId && studentProgress ? <LearnerProgressPanel progress={studentProgress} /> : <section className="panel admin-progress-placeholder"><span className="eyebrow">SCHOOL-WIDE PROGRESS</span><h3>Review learner progress</h3><p>Select a student from a class roster or student table to view assessment results, recent practice, and topic mastery.</p></section>}<section className="panel portal-note admin-permissions"><span className="eyebrow">ROLE RESPONSIBILITIES</span><h3>{role.label}</h3><p>{activeRole === 'finance_officer' ? 'Monitor billing activity, subscriptions and payment follow-up for this institution.' : activeRole === 'safeguarding_officer' ? 'Keep learner support workflows private, documented and ready for authorised follow-up.' : activeRole === 'admissions_officer' ? 'Coordinate applicant onboarding and connect new learners to the right programme.' : activeRole === 'registrar' ? 'Maintain accurate enrolment, programme and academic records.' : 'Coordinate institution users, class assignments, progress reports and student chat access.'}</p><Button variant="quiet" onClick={() => onNavigate('institutions')}>Open institution hub <ArrowRight size={14} /></Button></section></div>
    </details>
    {['administrator', 'registrar', 'safeguarding_officer'].includes(activeRole) && <AdminActionQueue institutionId={institutionId} students={students} requesterId={requesterId} />}
  </>
}

function SuperAdminPage({ section }: { section: string }) {
  const [data, setData] = useState<SuperAdminData | null>(null)
  const [institutionId, setInstitutionId] = useState('')
  const [accounts, setAccounts] = useState<Array<SuperAdminData['users'][number] & { email_verified?: boolean }>>([])
  const [accountCursor, setAccountCursor] = useState<string | null>(null)
  const [userQuery, setUserQuery] = useState('')
  const [userRoleFilter, setUserRoleFilter] = useState('')
  const [userStatusFilter, setUserStatusFilter] = useState('')
  const [accountRoleDrafts, setAccountRoleDrafts] = useState<Record<string, Role>>({})
  const [accountInstitutionDrafts, setAccountInstitutionDrafts] = useState<Record<string, string>>({})
  const [newEmail, setNewEmail] = useState('')
  const [newName, setNewName] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState<Role>('student')
  const [schoolName, setSchoolName] = useState('')
  const [schoolSector, setSchoolSector] = useState('university')
  const [schoolCountry, setSchoolCountry] = useState('KE')
  const [schoolTimezone, setSchoolTimezone] = useState('Africa/Nairobi')
  const [schoolAdminName, setSchoolAdminName] = useState('')
  const [schoolAdminEmail, setSchoolAdminEmail] = useState('')
  const [schoolAdminPassword, setSchoolAdminPassword] = useState('')
  const [editingSchoolId, setEditingSchoolId] = useState('')
  const [editingSchoolName, setEditingSchoolName] = useState('')
  const [editingSchoolSector, setEditingSchoolSector] = useState('university')
  const [editingSchoolCountry, setEditingSchoolCountry] = useState('')
  const [editingSchoolTimezone, setEditingSchoolTimezone] = useState('')
  const [schoolMemberEmail, setSchoolMemberEmail] = useState('')
  const [schoolMemberRole, setSchoolMemberRole] = useState<Role>('student')
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [testingModeAllowed, setTestingModeAllowed] = useState(true)
  const [institutionMembers, setInstitutionMembers] = useState<Array<{ id: string; email: string; display_name: string; account_status: string; role: string }>>([])
  const [rewardSettings, setRewardSettings] = useState<Array<{ institution_id: string; institution_name: string; ksh_per_coin_minor?: number; updated_at: string; reward_account_count: number }>>([])
  const [rewardCoinRate, setRewardCoinRate] = useState('')
  const [finance, setFinance] = useState<{
    summary: { payments: number; collected_minor: number; pending_minor: number; subscription_revenue_minor: number }
    outstanding: { outstanding_minor: number }
    recent: Array<{ id: string; display_name: string; category_name: string; amount_minor: number; currency: string; status: string; payment_reference: string }>
  } | null>(null)
  const [monthlyBills, setMonthlyBills] = useState<MonthlyBill[]>([])
  const [eligibleStudentCount, setEligibleStudentCount] = useState(0)
  const [eligibleStudents, setEligibleStudents] = useState<Array<{ id: string; email: string; display_name: string }>>([])
  const [billMonth, setBillMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [billAudience, setBillAudience] = useState<'school' | 'individual'>('school')
  const [billStudentId, setBillStudentId] = useState('')
  const [billTitle, setBillTitle] = useState('')
  const [billDescription, setBillDescription] = useState('')
  const [billAmount, setBillAmount] = useState('')
  const [billDueAt, setBillDueAt] = useState('')
  const [auditQuery, setAuditQuery] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState('')
  const roleOptions: Role[] = ['student', 'parent', 'teacher', 'lecturer', 'tutor', 'content_manager', 'administrator', 'registrar', 'admissions_officer', 'finance_officer', 'safeguarding_officer', 'super_admin']
  const schoolSectorOptions = [
    ['early_childhood', 'Early childhood'],
    ['primary', 'Primary school'],
    ['secondary', 'Secondary / high school'],
    ['technical_vocational', 'Technical / vocational'],
    ['college', 'College'],
    ['polytechnic', 'Polytechnic'],
    ['university', 'University'],
    ['postgraduate', 'Postgraduate'],
    ['professional', 'Professional training'],
    ['adult_continuing', 'Adult / continuing education'],
    ['independent', 'Independent learning'],
  ] as const
  const loadAccounts = async (append = false, cursor = '') => {
    try {
      const params = new URLSearchParams()
      if (userQuery.trim()) params.set('q', userQuery.trim())
      if (userRoleFilter) params.set('role', userRoleFilter)
      if (userStatusFilter) params.set('status', userStatusFilter)
      if (cursor) params.set('cursor', cursor)
      const result = await API<{ users: Array<SuperAdminData['users'][number] & { email_verified?: boolean }>; nextCursor: string | null }>(`/super-admin/users?${params}`)
      setAccounts((current) => append ? [...current, ...result.users] : result.users)
      setAccountCursor(result.nextCursor)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load platform accounts.')
    }
  }
  const load = async () => {
    setLoading(true)
    try {
      const [overview, config, financeData, users, rewardResult] = await Promise.all([
        API<SuperAdminData>('/super-admin/overview'),
        API<{ settings: Array<{ setting_key: string; setting_value: string }>; aiAccess?: { testingModeAllowed?: boolean } }>('/super-admin/config'),
        API<NonNullable<typeof finance>>('/super-admin/finance'),
        API<{ users: Array<SuperAdminData['users'][number] & { email_verified?: boolean }>; nextCursor: string | null }>('/super-admin/users'),
        API<{ settings: typeof rewardSettings }>('/rewards/settings'),
      ])
      setSettings(Object.fromEntries(config.settings.map((item) => [item.setting_key, item.setting_value])))
      setTestingModeAllowed(config.aiAccess?.testingModeAllowed !== false)
      setData({ ...overview, settings: config.settings })
      setFinance(financeData)
      setAccounts(users.users)
      setAccountCursor(users.nextCursor)
      setRewardSettings(rewardResult.settings)
      const selectedRate = rewardResult.settings.find((item) => item.institution_id === institutionId)?.ksh_per_coin_minor
      if (selectedRate) setRewardCoinRate(String(selectedRate))
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load global administration data.') }
    finally { setLoading(false) }
  }
  const loadInstitutionMembers = async (id: string) => {
    if (!id) { setInstitutionMembers([]); return }
    try {
      const result = await API<{ members: Array<{ id: string; email: string; display_name: string; account_status: string; role: string }> }>(`/super-admin/institutions/${id}`)
      setInstitutionMembers(result.members)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not open institution administration.') }
  }
  useEffect(() => { void load() }, [])
  useEffect(() => { if (!institutionId && data?.institutions[0]) setInstitutionId(data.institutions[0].id) }, [data, institutionId])
  useEffect(() => { void loadInstitutionMembers(institutionId) }, [institutionId])
  const loadMonthlyBills = async () => {
    if (!institutionId) { setMonthlyBills([]); setEligibleStudentCount(0); setEligibleStudents([]); return }
    try {
      const result = await API<{ bills: MonthlyBill[]; eligibleStudentCount: number; eligibleStudents: typeof eligibleStudents }>(`/super-admin/monthly-bills?institutionId=${encodeURIComponent(institutionId)}`)
      setMonthlyBills(result.bills)
      setEligibleStudentCount(result.eligibleStudentCount)
      setEligibleStudents(result.eligibleStudents)
      if (!result.eligibleStudents.some((student) => student.id === billStudentId)) setBillStudentId(result.eligibleStudents[0]?.id || '')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load monthly bills.') }
  }
  useEffect(() => { if (section === 'monthly-bills') void loadMonthlyBills() }, [section, institutionId])
  const updateAccount = async (account: SuperAdminData['users'][number]) => {
    const role = accountRoleDrafts[account.id]
    const assignedInstitution = accountInstitutionDrafts[account.id]
    if (!role || !assignedInstitution) return
    try {
      await API(`/super-admin/users/${account.id}`, request('PATCH', {
        role, institutionId: assignedInstitution,
      }))
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update account access.') }
  }
  const updateStatus = async (id: string, value: string) => {
    try {
      await API(`/super-admin/users/${id}`, request('PATCH', { accountStatus: value }))
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update account status.') }
  }
  const deleteAccount = async (account: SuperAdminData['users'][number]) => {
    const confirmation = window.prompt(`Permanently delete ${account.email} and its account data? Type DELETE ${account.email} to continue.`)
    if (confirmation !== `DELETE ${account.email}`) return
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const result = await API<{ storageCleanupIncomplete: boolean }>(`/super-admin/users/${encodeURIComponent(account.id)}`, { method: 'DELETE' })
      await load()
      await loadAccounts()
      setSuccess(result.storageCleanupIncomplete
        ? `${account.email} was deleted, but some stored files need platform support cleanup.`
        : `${account.email} and its account data were permanently deleted.`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not permanently delete this account.') }
    finally { setSaving(false) }
  }
  const createAccount = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await API('/super-admin/users', request('POST', { email: newEmail, displayName: newName, password: newPassword, role: newRole, institutionId: institutionId || undefined }))
      setNewEmail(''); setNewName(''); setNewPassword(''); await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create this account.') }
    finally { setSaving(false) }
  }
  const createSchool = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const result = await API<{ institution: { id: string; name: string }; administrator: { email: string } }>('/super-admin/institutions', request('POST', {
        name: schoolName,
        educationSector: schoolSector,
        countryCode: schoolCountry,
        timezone: schoolTimezone,
        adminName: schoolAdminName,
        adminEmail: schoolAdminEmail,
        adminPassword: schoolAdminPassword,
      }))
      setSchoolName('')
      setSchoolCountry('KE')
      setSchoolTimezone('Africa/Nairobi')
      setSchoolSector('university')
      setSchoolAdminName('')
      setSchoolAdminEmail('')
      setSchoolAdminPassword('')
      setInstitutionId(result.institution.id)
      await load()
      setError('')
      setSuccess(`${result.institution.name} and its school administrator (${result.administrator.email}) were created.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create the school.')
    } finally {
      setSaving(false)
    }
  }
  const editSchool = async (event: FormEvent) => {
    event.preventDefault()
    if (!editingSchoolId) return
    setSaving(true)
    try {
      await API(`/super-admin/institutions/${editingSchoolId}`, request('PATCH', {
        name: editingSchoolName, educationSector: editingSchoolSector,
        countryCode: editingSchoolCountry, timezone: editingSchoolTimezone,
      }))
      setEditingSchoolId('')
      await load()
      setSuccess('School details updated.')
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update school details.') }
    finally { setSaving(false) }
  }
  const beginSchoolEdit = (school: SuperAdminData['institutions'][number]) => {
    setEditingSchoolId(school.id)
    setEditingSchoolName(school.name)
    setEditingSchoolSector(school.education_sector || 'university')
    setEditingSchoolCountry(school.country_code)
    setEditingSchoolTimezone(school.timezone)
  }
  const deleteSchool = async (school: SuperAdminData['institutions'][number]) => {
    if (!window.confirm(`Delete ${school.name} and its institution data? This cannot be undone.`)) return
    setSaving(true)
    try {
      await API(`/super-admin/institutions/${school.id}`, { method: 'DELETE' })
      if (institutionId === school.id) setInstitutionId('')
      if (editingSchoolId === school.id) setEditingSchoolId('')
      await load()
      setSuccess(`${school.name} was deleted.`)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not delete this school.') }
    finally { setSaving(false) }
  }
  const addSchoolMember = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId) return
    setSaving(true)
    try {
      await API(`/super-admin/institutions/${institutionId}/members`, request('POST', { email: schoolMemberEmail, role: schoolMemberRole }))
      setSchoolMemberEmail('')
      await loadInstitutionMembers(institutionId)
      await load()
      setSuccess('Member added to the selected school.')
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add this member.') }
    finally { setSaving(false) }
  }
  const updateSchoolMember = async (memberId: string, role: Role) => {
    if (!institutionId) return
    try {
      await API(`/super-admin/institutions/${institutionId}/members/${memberId}`, request('PATCH', { role }))
      await loadInstitutionMembers(institutionId)
      await load()
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update this member.') }
  }
  const removeSchoolMember = async (member: typeof institutionMembers[number]) => {
    if (!institutionId || !window.confirm(`Remove ${member.display_name || member.email} from this school? Their account and memberships elsewhere will remain.`)) return
    try {
      await API(`/super-admin/institutions/${institutionId}/members/${member.id}`, { method: 'DELETE' })
      await loadInstitutionMembers(institutionId)
      await load()
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not remove this school member.') }
  }
  const saveRewardSettings = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId) { setError('Select an institution first.'); return }
    setSaving(true)
    try {
      await API('/rewards/settings', request('PUT', { institutionId, kshPerCoinMinor: Number(rewardCoinRate) }))
      await load()
      setSuccess('Institution reward coin rate saved.')
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the reward coin rate.') }
    finally { setSaving(false) }
  }
  const saveSettings = async (event: FormEvent) => {
    event.preventDefault()
    try { await API('/super-admin/config', request('PATCH', settings)); await load(); setSuccess('Global configuration saved.'); setError('') }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save global configuration.') }
  }
  const createMonthlyBill = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId) { setError('Select an institution before creating a monthly bill.'); return }
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      await API('/super-admin/monthly-bills', request('POST', {
        institutionId,
        billingMonth: billMonth,
        audienceType: billAudience,
        targetStudentId: billAudience === 'individual' ? billStudentId : undefined,
        title: billTitle,
        description: billDescription,
        amountMinor: Math.round(Number(billAmount) * 100),
        dueAt: billDueAt,
      }))
      const studentName = eligibleStudents.find((student) => student.id === billStudentId)?.display_name || 'the selected student'
      setSuccess(`Draft created for ${billAudience === 'school' ? selected?.name || 'the selected institution' : studentName}. Review the recipient before posting.`)
      setBillTitle('')
      setBillDescription('')
      setBillAmount('')
      await loadMonthlyBills()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create this monthly bill.') }
    finally { setSaving(false) }
  }
  const postMonthlyBill = async (bill: MonthlyBill) => {
    const recipient = bill.audience_type === 'individual'
      ? bill.target_student_name || bill.target_student_email || 'the selected student'
      : `${bill.student_count} active students`
    if (!window.confirm(`Post ${bill.title} for ${bill.billing_month} to ${recipient} at ${bill.institution_name}?`)) return
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const result = await API<{ studentCount: number }>(`/super-admin/monthly-bills/${bill.id}/post`, request('POST'))
      setSuccess(`${bill.title} posted to ${result.studentCount} ${result.studentCount === 1 ? 'student' : 'students'}. Their fee statements are now updated.`)
      await Promise.all([loadMonthlyBills(), load()])
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not post this monthly bill.') }
    finally { setSaving(false) }
  }
  if (!data) return <div className="panel"><div className="empty-state">{error || 'Loading global administration data...'}</div>{error && <Button variant="secondary" onClick={() => void load()}>Retry</Button>}</div>
  const selected = data.institutions.find((item) => item.id === institutionId)
  const money = (minor: number) => `KES ${(minor / 100).toLocaleString()}`
  const sectionTitles: Record<string, string> = {
    overview: 'Platform overview', institutions: 'Institution oversight', users: 'Users and permissions',
    academic: 'Academic oversight', finance: 'Finance oversight', 'monthly-bills': 'Monthly bills', audit: 'Audit trails',
    operations: 'Server and database', config: 'Platform configuration',
  }
  const filteredAudit = data.audit.filter((item) => `${item.action} ${item.actor} ${item.resource_type} ${item.resource_id || ''}`.toLowerCase().includes(auditQuery.toLowerCase()))
  const humanBytes = (bytes: number) => bytes >= 1024 * 1024 * 1024
    ? `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
    : bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`
  const formatUptime = (seconds: number) => {
    const days = Math.floor(seconds / 86400)
    const hours = Math.floor((seconds % 86400) / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    return `${days}d ${hours}h ${minutes}m`
  }
  return <><PageHeading eyebrow="GLOBAL ADMINISTRATION" title={sectionTitles[section] || sectionTitles.overview} description="Platform-wide oversight of institutions, accounts, learning activity, finance, security, and service health." action={<Button variant="secondary" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh overview'} <Activity size={14} /></Button>} />
    {error && <div className="form-alert" role="alert">{error}</div>}
    <section className="super-admin-toolbar panel"><div><span className="eyebrow">PLATFORM SCOPE</span><strong>Administrative view · no learner dashboard tools</strong></div><select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)} aria-label="Select institution for administration"><option value="">All institutions</option>{data.institutions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></section>
    {section === 'overview' && <>
      <div className="super-admin-metrics">{[
        { label: 'Institutions', value: data.metrics.institutions, note: 'Connected workspaces', tint: 'violet', icon: <Building2 size={18} /> },
        { label: 'Accounts', value: data.metrics.users, note: `${data.metrics.activeUsers} active · ${data.metrics.suspendedUsers} suspended`, tint: 'blue', icon: <Users size={18} /> },
        { label: 'Learners', value: data.metrics.students, note: `${data.metrics.educators} educators`, tint: 'mint', icon: <GraduationCap size={18} /> },
        { label: 'Classes', value: data.institutions.reduce((total, item) => total + item.class_count, 0), note: 'Across all institutions', tint: 'amber', icon: <BookOpen size={18} /> },
      ].map((item) => <MetricCard key={item.label} className={`super-admin-metric super-admin-metric-${item.tint}`} icon={item.icon} label={item.label} value={item.value} note={item.note} tint={item.tint} />)}</div>
      <details className="dashboard-disclosure super-admin-secondary-metrics">
        <summary><span>FINANCE SNAPSHOT</span><strong>Active plans and revenue</strong></summary>
        <div className="super-admin-metrics">
          <MetricCard className="super-admin-metric super-admin-metric-rose" icon={<CreditCard size={18} />} label="Active plans" value={data.metrics.activeSubscriptions} note={`${data.metrics.trialUsers} trials · ${data.metrics.graceUsers} grace`} tint="rose" />
          <MetricCard className="super-admin-metric super-admin-metric-teal" icon={<TrendingUp size={18} />} label="Collected" value={money(data.metrics.revenueMinor)} note={`${money(data.metrics.monthlyRecurringRevenueMinor)} active plan MRR`} tint="teal" />
        </div>
      </details>
      <div className="super-admin-grid">
        <section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">PLATFORM ACTIVITY</span><h3>Learning events · last 7 days</h3></div><Activity size={19} /></div><div className="super-admin-chart"><ResponsiveContainer width="100%" height={220}><AreaChart data={data.activity}><defs><linearGradient id="platformActivity" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} /><stop offset="95%" stopColor="#6366f1" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="var(--line)" /><XAxis dataKey="day" tickFormatter={(value: string) => value.slice(5)} /><YAxis allowDecimals={false} /><Tooltip /><Area type="monotone" dataKey="events" stroke="#6366f1" fill="url(#platformActivity)" /></AreaChart></ResponsiveContainer></div></section>
        <section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">ATTENTION REQUIRED</span><h3>Platform watchlist</h3></div><ShieldAlert size={19} /></div><div className="admin-detail-grid"><div><strong>{data.metrics.unverifiedUsers}</strong><small>Unverified accounts</small></div><div><strong>{data.operations.failedDocuments}</strong><small>Failed documents</small></div><div><strong>{data.operations.failedPayments}</strong><small>Failed payments</small></div><div><strong>{data.metrics.expiredSubscriptions}</strong><small>Expired plans</small></div></div><p className="config-footnote">These counts are sourced from account, document, payment, and subscription records.</p></section>
      </div>
      <section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">INSTITUTION PERFORMANCE</span><h3>Network-wide academic overview</h3></div><TrendingUp size={19} /></div><div className="super-admin-table">{data.academic.slice(0, 10).map((item) => <div className="admin-row" key={item.id}><span><strong>{item.name}</strong><small>{item.students} students · {item.assessments} completed assessments</small></span><em>{item.average_score}% weighted score</em></div>)}</div></section>
    </>}
    {section === 'schools' && <div className="super-admin-grid">
      <section className="panel super-admin-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">NEW SCHOOL</span><h3>Create school and school administrator</h3></div>
          <Building2 size={19} />
        </div>
        {success && <div className="form-alert" role="status">{success}</div>}
        <form className="admin-create-form" onSubmit={createSchool}>
          <input required placeholder="School name" value={schoolName} onChange={(event) => { setSchoolName(event.target.value); setSuccess('') }} />
          <select value={schoolSector} onChange={(event) => setSchoolSector(event.target.value)} aria-label="School education sector">
            {schoolSectorOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
          <input required maxLength={2} placeholder="Country code (KE)" value={schoolCountry} onChange={(event) => setSchoolCountry(event.target.value.toUpperCase())} />
          <input placeholder="Timezone" value={schoolTimezone} onChange={(event) => setSchoolTimezone(event.target.value)} />
          <input placeholder="Administrator name" value={schoolAdminName} onChange={(event) => setSchoolAdminName(event.target.value)} />
          <input required type="email" placeholder="Administrator email" value={schoolAdminEmail} onChange={(event) => setSchoolAdminEmail(event.target.value)} />
          <input required minLength={MIN_PASSWORD_LENGTH} type="password" placeholder="Temporary password (12+ characters)" value={schoolAdminPassword} onChange={(event) => setSchoolAdminPassword(event.target.value)} />
          <Button type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create school and admin'} <Plus size={14} /></Button>
        </form>
      </section>
      <section className="panel super-admin-panel">
        <div className="panel-heading"><div><span className="eyebrow">CONNECTED SCHOOLS</span><h3>Schools on this platform</h3></div><Users size={19} /></div>
        <div className="super-admin-table">
          {data.institutions.map((item) => <article className="super-admin-account" key={item.id}>
            <div className="admin-row"><span><strong>{item.name}</strong><small>{item.country_code} · {item.member_count} members · {item.administrator_count} administrators</small></span><em>{item.class_count} classes</em><Button variant="secondary" onClick={() => { setInstitutionId(item.id); setSuccess('') }}>Open</Button><Button variant="quiet" onClick={() => beginSchoolEdit(item)}>Edit</Button><Button variant="quiet" disabled={saving} onClick={() => void deleteSchool(item)}>Delete</Button></div>
            {editingSchoolId === item.id && <form className="admin-create-form" onSubmit={(event) => void editSchool(event)}>
              <input required value={editingSchoolName} onChange={(event) => setEditingSchoolName(event.target.value)} aria-label="School name" />
              <select value={editingSchoolSector} onChange={(event) => setEditingSchoolSector(event.target.value)} aria-label="Education sector">{schoolSectorOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
              <input required maxLength={2} value={editingSchoolCountry} onChange={(event) => setEditingSchoolCountry(event.target.value.toUpperCase())} aria-label="Country code" />
              <input value={editingSchoolTimezone} onChange={(event) => setEditingSchoolTimezone(event.target.value)} aria-label="Timezone" />
              <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save school'} <Check size={14} /></Button>
              <Button type="button" variant="quiet" onClick={() => setEditingSchoolId('')}>Cancel</Button>
            </form>}
          </article>)}
        </div>
        {!data.institutions.length && <div className="empty-state">No schools have been created yet.</div>}
      </section>
    </div>}
    {section === 'institutions' && <div className="super-admin-grid">
      <section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">INSTITUTION DIRECTORY</span><h3>{selected?.name || 'All institutions'}</h3></div><Building2 size={19} /></div><div className="super-admin-table">{data.institutions.map((item) => <article className="super-admin-account" key={item.id}><div className="admin-row"><span><strong>{item.name}</strong><small>{item.country_code} · {item.member_count} members · {item.class_count} classes</small></span><em>{item.student_chat_enabled ? 'Chat enabled' : 'Chat restricted'}</em><Button variant="secondary" onClick={() => setInstitutionId(item.id)}>Open</Button><Button variant="quiet" onClick={() => beginSchoolEdit(item)}>Edit</Button><Button variant="quiet" disabled={saving} onClick={() => void deleteSchool(item)}>Delete</Button></div>{editingSchoolId === item.id && <form className="admin-create-form" onSubmit={(event) => void editSchool(event)}><input required value={editingSchoolName} onChange={(event) => setEditingSchoolName(event.target.value)} aria-label="School name" /><select value={editingSchoolSector} onChange={(event) => setEditingSchoolSector(event.target.value)} aria-label="Education sector">{schoolSectorOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select><input required maxLength={2} value={editingSchoolCountry} onChange={(event) => setEditingSchoolCountry(event.target.value.toUpperCase())} aria-label="Country code" /><input value={editingSchoolTimezone} onChange={(event) => setEditingSchoolTimezone(event.target.value)} aria-label="Timezone" /><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save school'} <Check size={14} /></Button><Button type="button" variant="quiet" onClick={() => setEditingSchoolId('')}>Cancel</Button></form>}</article>)}</div></section>
      <section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">INSTITUTION WORKSPACE</span><h3>{selected?.name || 'Select an institution'}</h3></div><Users size={19} /></div>{selected && <><div className="admin-detail-grid"><div><strong>{selected.member_count}</strong><small>Members</small></div><div><strong>{selected.student_count}</strong><small>Students</small></div><div><strong>{selected.educator_count}</strong><small>Educators</small></div><div><strong>{selected.class_count}</strong><small>Classes</small></div></div><form className="institution-add-member" onSubmit={(event) => void addSchoolMember(event)}><input required type="email" placeholder="Existing account email" value={schoolMemberEmail} onChange={(event) => setSchoolMemberEmail(event.target.value)} aria-label="Member account email" /><select value={schoolMemberRole} onChange={(event) => setSchoolMemberRole(event.target.value as Role)} aria-label="School member role">{roleOptions.filter((role) => role !== 'super_admin').map((role) => <option value={role} key={role}>{portalRoles.find((item) => item.value === role)?.label || role}</option>)}</select><Button type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add member'} <UserPlus size={14} /></Button></form><div className="super-admin-table">{institutionMembers.map((member) => <div className="admin-row" key={member.id}><span><strong>{member.display_name || member.email}</strong><small>{member.email} · {member.account_status}</small></span><select value={member.role} onChange={(event) => void updateSchoolMember(member.id, event.target.value as Role)} aria-label={`Role for ${member.email}`}>{roleOptions.filter((role) => role !== 'super_admin').map((role) => <option value={role} key={role}>{portalRoles.find((item) => item.value === role)?.label || role}</option>)}</select><Button variant="quiet" onClick={() => void removeSchoolMember(member)}>Remove</Button></div>)}</div>{!institutionMembers.length && <div className="empty-state">This institution has no members.</div>}</>}</section>
    </div>}
    {section === 'monthly-bills' && <>
      {success && <div className="form-alert" role="status">{success}</div>}
      <section className="panel super-admin-panel monthly-bill-create-panel">
        <div className="panel-heading"><div><span className="eyebrow">NEW INSTITUTION BILL</span><h3>{selected?.name || 'Select one institution above'}</h3></div><CalendarDays size={19} /></div>
        <p className="billing-help">Create a school-wide bill or a bill for one student. Posting creates only the assigned fee accounts, notifies the recipients, and makes those posted bills payable through verified M-PESA.</p>
        <form className="monthly-bill-form" onSubmit={(event) => void createMonthlyBill(event)}>
          <label>Bill audience<select value={billAudience} onChange={(event) => setBillAudience(event.target.value as typeof billAudience)}><option value="school">Entire school</option><option value="individual">One individual student</option></select></label>
          {billAudience === 'individual' && <label>Student<select required value={billStudentId} onChange={(event) => setBillStudentId(event.target.value)}><option value="">Select a student</option>{eligibleStudents.map((student) => <option value={student.id} key={student.id}>{student.display_name || student.email} · {student.email}</option>)}</select></label>}
          <label>Billing month<input type="month" required value={billMonth} onChange={(event) => setBillMonth(event.target.value)} /></label>
          <label>Bill title<input required maxLength={120} value={billTitle} onChange={(event) => setBillTitle(event.target.value)} placeholder="Tuition, laboratory fees, etc." /></label>
          <label>Amount per student (KES)<input type="number" required min="0.01" max="1000000" step="0.01" inputMode="decimal" value={billAmount} onChange={(event) => setBillAmount(event.target.value)} /></label>
          <label>Due date<input type="date" required value={billDueAt} onChange={(event) => setBillDueAt(event.target.value)} /></label>
          <label className="monthly-bill-description">Description<textarea maxLength={500} value={billDescription} onChange={(event) => setBillDescription(event.target.value)} placeholder="Optional details shown on student statements" /></label>
          <div className="monthly-bill-preview"><span><strong>{billAudience === 'school' ? eligibleStudentCount : billStudentId ? 1 : 0}</strong><small>{billAudience === 'school' ? 'active students will receive this bill' : 'student will receive this bill'}</small></span><span><strong>{money(Math.round((billAudience === 'school' ? eligibleStudentCount : billStudentId ? 1 : 0) * Number(billAmount || 0) * 100))}</strong><small>total to post</small></span></div>
          <Button type="submit" disabled={saving || !institutionId || (billAudience === 'school' ? eligibleStudentCount === 0 : !billStudentId)}>{saving ? 'Saving…' : 'Create bill draft'} <Plus size={14} /></Button>
        </form>
      </section>
      <section className="panel super-admin-panel monthly-bill-list-panel"><div className="panel-heading"><div><span className="eyebrow">MONTHLY BILL REGISTER</span><h3>{selected?.name || 'Select an institution'}</h3></div><Button variant="secondary" onClick={() => void loadMonthlyBills()} disabled={!institutionId}>Refresh <Activity size={14} /></Button></div>
        {monthlyBills.length ? <div className="monthly-bill-list">{monthlyBills.map((bill) => <article className="monthly-bill-row" key={bill.id}><div className="monthly-bill-row-copy"><strong>{bill.title} · {bill.billing_month}</strong><span>{bill.audience_type === 'individual' ? `Individual · ${bill.target_student_name || bill.target_student_email || 'Student'}` : 'School-wide'} · {bill.description || bill.institution_name} · Due {formattedDate(bill.due_at)}</span><small>{bill.student_count} students · {bill.paid_count} fully paid · {money(bill.outstanding_minor)} outstanding</small></div><div className="monthly-bill-row-actions"><span className={`payment-status status-${bill.status}`}>{bill.status}</span>{bill.status === 'draft' && <Button onClick={() => void postMonthlyBill(bill)} disabled={saving || bill.student_count === 0}>Post bill <ArrowRight size={14} /></Button>}</div></article>)}</div> : <div className="empty-state">No bills have been drafted for this institution.</div>}
      </section>
    </>}
    {section === 'users' && <>
      {success && <div className="form-alert auth-success" role="status">{success}</div>}
      <SuperAdminAiAccessPanel institutionId={institutionId} />
      <div className="super-admin-grid">
      <section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">ACCOUNT PROVISIONING</span><h3>Create a platform account</h3></div><UserPlus size={19} /></div><form className="admin-create-form" onSubmit={createAccount}><input required type="email" placeholder="Email address" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} /><input placeholder="Display name" value={newName} onChange={(event) => setNewName(event.target.value)} /><input required minLength={MIN_PASSWORD_LENGTH} type="password" placeholder="Temporary password (12+ characters)" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><select value={newRole} onChange={(event) => setNewRole(event.target.value as Role)} aria-label="New account role">{roleOptions.map((value) => <option value={value} key={value}>{portalRoles.find((item) => item.value === value)?.label || value}</option>)}</select><Button type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create account'} <Plus size={14} /></Button></form></section>
      <section className="panel super-admin-panel">
        <div className="panel-heading"><div><span className="eyebrow">ACCOUNT DIRECTORY</span><h3>Search and manage users</h3></div><ShieldCheck size={19} /></div>
        <form className="admin-user-search" onSubmit={(event) => { event.preventDefault(); void loadAccounts() }}>
          <input type="search" placeholder="Search name or email" value={userQuery} onChange={(event) => setUserQuery(event.target.value)} />
          <select value={userRoleFilter} onChange={(event) => setUserRoleFilter(event.target.value)} aria-label="Filter by role">
            <option value="">All roles</option>
            {roleOptions.map((value) => <option key={value} value={value}>{portalRoles.find((item) => item.value === value)?.label || value}</option>)}
          </select>
          <select value={userStatusFilter} onChange={(event) => setUserStatusFilter(event.target.value)} aria-label="Filter by account status">
            <option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
          </select>
          <Button type="submit" variant="secondary">Search <Search size={14} /></Button>
        </form>
        <div className="super-admin-table">
          {accounts.map((account) => <article className="super-admin-account" key={account.id}>
            <div className="admin-row">
              <span><strong>{account.display_name || account.email}</strong><small>{account.email} · {account.roles.join(', ') || 'No assigned role'} · {account.email_verified ? 'Verified' : 'Unverified'}</small></span>
              <select value={account.account_status} onChange={(event) => void updateStatus(account.id, event.target.value)} aria-label={`Status for ${account.email}`}>
                <option value="active">Active</option><option value="suspended">Suspended</option>
              </select>
            </div>
            <div className="super-admin-account-controls">
              <select value={accountRoleDrafts[account.id] || account.roles[0] || 'student'} onChange={(event) => setAccountRoleDrafts((current) => ({ ...current, [account.id]: event.target.value as Role }))} aria-label={`New role for ${account.email}`}>
                {roleOptions.map((value) => <option value={value} key={value}>{portalRoles.find((item) => item.value === value)?.label || value}</option>)}
              </select>
              <select value={accountInstitutionDrafts[account.id] || institutionId || data.institutions[0]?.id || ''} onChange={(event) => setAccountInstitutionDrafts((current) => ({ ...current, [account.id]: event.target.value }))} aria-label={`Institution for ${account.email}`}>
                {data.institutions.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select>
              <Button variant="quiet" onClick={() => void updateAccount(account)}>Save assignment</Button>
              <Button variant="quiet" className="button-danger" disabled={saving} onClick={() => void deleteAccount(account)}>Delete permanently <Trash2 size={14} /></Button>
            </div>
          </article>)}
        </div>
        {accountCursor && <Button variant="secondary" onClick={() => void loadAccounts(true, accountCursor)}>Load more accounts <ArrowDown size={14} /></Button>}
        {!accounts.length && <div className="empty-state">No accounts match those filters.</div>}
      </section>
      </div>
    </>}
    {section === 'academic' && <><section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">LEARNING ACTIVITY</span><h3>Learning events · last 7 days</h3></div><TrendingUp size={19} /></div><div className="super-admin-chart"><ResponsiveContainer width="100%" height={240}><AreaChart data={data.activity}><CartesianGrid strokeDasharray="3 3" stroke="var(--line)" /><XAxis dataKey="day" tickFormatter={(value: string) => value.slice(5)} /><YAxis allowDecimals={false} /><Tooltip /><Area type="monotone" dataKey="events" stroke="#6366f1" fill="#818cf833" /></AreaChart></ResponsiveContainer></div></section><section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">ASSESSMENT OUTCOMES</span><h3>Institution score and participation</h3></div><ClipboardCheck size={19} /></div><div className="super-admin-table">{data.academic.map((item) => <div className="admin-row" key={item.id}><span><strong>{item.name}</strong><small>{item.students} students · {item.assessments} submitted assessments</small></span><em>{item.average_score}% weighted average</em></div>)}</div></section></>}
    {section === 'finance' && finance && <><div className="super-admin-metrics">{[['Collected', money(finance.summary.collected_minor), 'Verified institution fee payments'], ['Pending', money(finance.summary.pending_minor), 'Payments being processed'], ['Outstanding', money(finance.outstanding.outstanding_minor), 'Unpaid institution fees'], ['Subscriptions', money(finance.summary.subscription_revenue_minor), 'Subscription revenue']].map(([label, value, note]) => <article className="metric-card" key={String(label)}><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><small>{note}</small></article>)}</div><section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">RECENT TRANSACTIONS</span><h3>Institution fee payments</h3></div><CreditCard size={19} /></div><div className="super-admin-table">{finance.recent.map((payment) => <div className="admin-row" key={payment.id}><span><strong>{payment.display_name} · {payment.category_name}</strong><small>{payment.payment_reference}</small></span><em>{payment.currency} {(payment.amount_minor / 100).toLocaleString()} · {payment.status}</em></div>)}</div>{!finance.recent.length && <div className="empty-state">No institution fee transactions recorded yet.</div>}</section></>}
    {section === 'rewards' && <><section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">INSTITUTION COIN POLICY</span><h3>Reward conversion rate</h3></div><Target size={18} /></div>{error && <div className="form-alert" role="alert">{error}</div>}{success && <div className="form-alert auth-success" role="status">{success}</div>}<form className="admin-config-form" onSubmit={saveRewardSettings}><label>Institution<select value={institutionId} onChange={(event) => { setInstitutionId(event.target.value); const setting = rewardSettings.find((item) => item.institution_id === event.target.value); setRewardCoinRate(setting?.ksh_per_coin_minor ? String(setting.ksh_per_coin_minor) : '') }}><option value="">Select institution</option>{data.institutions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>KSh minor units per 1 coin<input type="number" min="1" step="1" value={rewardCoinRate} onChange={(event) => setRewardCoinRate(event.target.value)} placeholder="For example 100 for KES 1 per coin" /></label><Button type="submit" disabled={saving || !institutionId || !rewardCoinRate}>Save coin rate <Check size={14} /></Button></form><div className="reward-admin-settings">{rewardSettings.map((setting) => <div key={setting.institution_id}><strong>{setting.institution_name}</strong><small>{setting.ksh_per_coin_minor ? `${setting.ksh_per_coin_minor} KSh minor units per coin` : 'Conversion not configured'}</small><em>{setting.reward_account_count} class reward accounts</em></div>)}</div><p className="billing-help">Class funds are credited only after a confirmed M-PESA payment. Avoid manually crediting coins for real-money awards.</p></section><RewardFinancePanel /></>}
    {section === 'operations' && <><div className="super-admin-metrics">{[['Database', data.operations.databaseFile, `${humanBytes(data.operations.databaseSizeBytes)} main · ${humanBytes(data.operations.databaseWalSizeBytes)} WAL · schema ${data.operations.schemaVersion}`], ['Database mode', data.operations.journalMode.toUpperCase(), 'SQLite journal mode'], ['API process', formatUptime(data.operations.uptimeSeconds), `Node ${data.operations.nodeVersion}`], ['Active sessions', data.operations.activeSessions, 'Unrevoked, unexpired sessions'], ['Learning events', data.operations.eventsLast24Hours, 'Last 24 hours'], ['Document queue', data.operations.queuedDocuments + data.operations.processingDocuments, `${data.operations.queuedDocuments} queued · ${data.operations.processingDocuments} processing`]].map(([label, value, note]) => <article className="metric-card" key={String(label)}><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><small>{note}</small></article>)}</div><div className="super-admin-grid"><section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">SERVER PROCESS</span><h3>Runtime status</h3></div><Activity size={19} /></div><div className="admin-detail-grid"><div><strong>{formatUptime(data.operations.uptimeSeconds)}</strong><small>Process uptime</small></div><div><strong>{humanBytes(data.operations.memoryBytes)}</strong><small>Resident memory</small></div><div><strong>{data.operations.nodeVersion}</strong><small>Node runtime</small></div><div><strong>{data.operations.activeSessions}</strong><small>Live sessions</small></div></div><p className="config-footnote">This panel reports the current API process; it does not replace external uptime checks or alerting.</p></section><section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">DATA & BACKGROUND WORK</span><h3>Database and queue health</h3></div><ShieldCheck size={19} /></div><div className="admin-detail-grid"><div><strong>{data.operations.databaseFile}</strong><small>Database file</small></div><div><strong>{humanBytes(data.operations.databaseSizeBytes + data.operations.databaseWalSizeBytes)}</strong><small>Database + WAL size</small></div><div><strong>{data.operations.failedDocuments}</strong><small>Failed documents</small></div><div><strong>{data.operations.failedPayments}</strong><small>Failed payments</small></div></div><p className="config-footnote">SQLite WAL mode is enabled. Keep the database and its WAL files on persistent storage and back them up together using a SQLite-safe backup process.</p></section></div></>}
    {section === 'audit' && <section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">SECURITY OVERSIGHT</span><h3>Recent platform audit events</h3></div><Activity size={19} /></div><label className="audit-search"><Search size={15} /><input placeholder="Filter action, actor, or resource" value={auditQuery} onChange={(event) => setAuditQuery(event.target.value)} /></label><div className="super-admin-table">{filteredAudit.map((item) => <div className="admin-row" key={item.id}><span><strong>{item.action}</strong><small>{item.actor} · {item.resource_type} · {formattedDate(item.created_at)}</small></span><em>{item.resource_id || 'system'}</em></div>)}</div>{!filteredAudit.length && <div className="empty-state">No matching audit records in the latest 50 events.</div>}</section>}
    {section === 'config' && <section className="panel super-admin-panel"><div className="panel-heading"><div><span className="eyebrow">GLOBAL CONFIGURATION</span><h3>Platform policy and learning defaults</h3></div><Settings2 size={19} /></div><form className="admin-config-form" onSubmit={saveSettings}>
      <div className="ai-access-policy">
        <span className="ai-access-policy-icon"><Brain size={19} /></span>
        <div><strong>AI service access</strong><p>Testing mode gives learners unrestricted free access. Hosted mode enables the 30-day free plan, then pauses AI-generated activities until a paid plan is active.</p></div>
        <label>Access mode<select value={settings.ai_access_mode || 'hosted'} onChange={(event) => setSettings((current) => ({ ...current, ai_access_mode: event.target.value }))}><option value="testing" disabled={!testingModeAllowed}>Open testing access</option><option value="hosted">Hosted · 30-day free plan</option></select></label>
      </div>
      <label>AI model<input value={settings.ai_model || ''} onChange={(event) => setSettings((current) => ({ ...current, ai_model: event.target.value }))} /></label><label>Academic defaults<textarea value={settings.academic_defaults || ''} onChange={(event) => setSettings((current) => ({ ...current, academic_defaults: event.target.value }))} /></label><label>Examination rules<textarea value={settings.examination_rules || ''} onChange={(event) => setSettings((current) => ({ ...current, examination_rules: event.target.value }))} /></label><label>Platform policy<textarea value={settings.platform_policy || ''} onChange={(event) => setSettings((current) => ({ ...current, platform_policy: event.target.value }))} /></label><Button type="submit">Save global configuration <Check size={14} /></Button></form><p className="config-footnote">{data.metrics.aiInputTokens + data.metrics.aiOutputTokens} AI tokens · {data.metrics.aiEstimatedCostMicros === null ? 'Cost estimate unavailable until both token rates are configured.' : `Estimated $${(data.metrics.aiEstimatedCostMicros / 1_000_000).toFixed(6)} USD`} · {data.metrics.aiUnpricedCalls} unpriced calls · {data.metrics.aiFailedCalls} failed calls · {data.metrics.aiMeanLatencyMs} ms mean success latency.</p></section>}
  </>
}

type SubscriptionPlan = { id: string; name: string; currency: string; amount_minor: number; billing_period: string; entitlements_json: string }
type Subscription = { id: string; plan_name: string; currency: string; amount_minor: number; billing_period: string; status: string; starts_at?: string; ends_at?: string }

export function RolePortalsPage({ activeRole, onRoleChange, memberships, onNavigate }: { activeRole: Role; onRoleChange: (role: Role) => void; memberships: InstitutionMembership[]; onNavigate: (page: string) => void }) {
  const assignedRoles = [...new Set(memberships.map((membership) => membership.role as Role))]
  const roles = assignedRoles.length ? assignedRoles : ['student' as Role]
  return <><PageHeading eyebrow="YOUR ASSIGNED ROLES" title="Role portals" description="Switch between dashboards assigned to your account. Administrators assign roles from the institution hub." />
    <div className="portal-role-tabs">{roles.map((value) => { const item = portalRoles.find((role) => role.value === value) || portalRoles[0]; return <button className={value === activeRole ? 'portal-role-active' : ''} key={value} onClick={() => onRoleChange(value)}>{item.label}</button> })}</div>
    <RoleDashboardPage role={activeRole} onNavigate={onNavigate} onRoleChange={onRoleChange} />
  </>
}

export function InstitutionPage({ onError }: { onError: (message: string) => void }) {
  const [memberships, setMemberships] = useState<InstitutionMembership[]>([])
  const [members, setMembers] = useState<Array<{ user_id: string; email: string; display_name: string; role: string }>>([])
  const [name, setName] = useState('')
  const [educationSector, setEducationSector] = useState('university')
  const [selectedEducationSector, setSelectedEducationSector] = useState('university')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberRole, setMemberRole] = useState('student')
  const [selectedId, setSelectedId] = useState('')
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [className, setClassName] = useState('')
  const [classLevel, setClassLevel] = useState('')
  const [classTeacherId, setClassTeacherId] = useState('')
  const [selectedClassId, setSelectedClassId] = useState('')
  const [rosterStudentId, setRosterStudentId] = useState('')
  const [institutionDirectory, setInstitutionDirectory] = useState<Array<{ institution_id: string; institution_name: string }>>([])
  const [collaborationRequests, setCollaborationRequests] = useState<Array<{ id: string; title: string; status: string; collaboration_type: string; requester_institution_name: string; target_institution_name: string }>>([])
  const [collaborationTargetId, setCollaborationTargetId] = useState('')
  const [collaborationTitle, setCollaborationTitle] = useState('')
  const [collaborationPurpose, setCollaborationPurpose] = useState('')
  const [loading, setLoading] = useState(true)
  const load = async (requestedId = selectedId) => {
    try {
      const result = await API<{ memberships: InstitutionMembership[] }>('/access')
      setMemberships(result.memberships)
      const collaborationResult = await API<{ requests: typeof collaborationRequests }>('/collaborations')
      setCollaborationRequests(collaborationResult.requests)
      try {
        const directory = await API<{ institutions: typeof institutionDirectory }>('/institution-directory')
        setInstitutionDirectory(directory.institutions)
      } catch {
        setInstitutionDirectory(result.memberships.map((membership) => ({
          institution_id: membership.institution_id,
          institution_name: membership.institution_name,
        })))
      }
      const selected = result.memberships.find((item) => item.institution_id === requestedId) || result.memberships[0]
      if (selected) {
        setSelectedId(selected.institution_id)
        setSelectedEducationSector(selected.institution_education_sector || 'university')
        const admin = selected.role === 'administrator' || selected.role === 'super_admin'
        if (admin || institutionAdminRoles.includes(selected.role as Role)) {
          const memberResult = await API<{ members: Array<{ user_id: string; email: string; display_name: string; role: string }> }>(`/institutions/${selected.institution_id}/members`)
          setMembers(memberResult.members)
          setClassTeacherId(memberResult.members.find((member) => ['teacher', 'lecturer', 'tutor'].includes(member.role))?.user_id || '')
        } else setMembers([])
        if (admin || institutionAdminRoles.includes(selected.role as Role) || ['teacher', 'lecturer', 'tutor'].includes(selected.role)) {
          const classResult = await API<{ classes: InstitutionClass[] }>(`/institutions/${selected.institution_id}/classes`)
          setClasses(classResult.classes)
          setSelectedClassId(classResult.classes[0]?.id || '')
        } else setClasses([])
      } else {
        setMembers([])
        setClasses([])
      }
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not load institution access.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  const create = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    try {
      const result = await API<{ institution: { id: string } }>('/institutions', request('POST', { name, educationSector }))
      setName('')
      await load(result.institution.id)
      onError('Institution workspace created.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not create institution.') }
  }
  const invite = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedId || !memberEmail.trim()) return
    try {
      await API(`/institutions/${selectedId}/members`, request('POST', { email: memberEmail, role: memberRole }))
      setMemberEmail('')
      await load()
      onError('Institution member access updated.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not update institution access.') }
  }
  const assignRole = async (member: { email: string; role: string }) => {
    try {
      await API(`/institutions/${selectedId}/members`, request('POST', { email: member.email, role: member.role }))
      await load()
      onError(`Role assigned to ${member.email}.`)
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not assign this role.') }
  }
  const removeMember = async (member: { user_id: string; email: string; display_name: string }) => {
    const name = member.display_name || member.email
    if (!selectedId || !window.confirm(`Remove ${name} from this institution? Their account and existing learning records will remain.`)) return
    try {
      await API(`/institutions/${selectedId}/members/${encodeURIComponent(member.user_id)}`, { method: 'DELETE' })
      await load(selectedId)
      onError(`${name} was removed from this institution. Their account remains active.`)
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not remove this institution member.') }
  }
  const createClass = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await API(`/institutions/${selectedId}/classes`, request('POST', { name: className, academicLevel: classLevel, teacherUserId: classTeacherId }))
      setClassName('')
      setClassLevel('')
      await load(selectedId)
      onError('Class created.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not create this class.') }
  }
  const addStudent = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await API(`/institutions/${selectedId}/classes/${selectedClassId}/students`, request('POST', { studentUserId: rosterStudentId }))
      setRosterStudentId('')
      await load(selectedId)
      onError('Student added to the class roster.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not add this student to the class.') }
  }
  const updateInstitutionSector = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await API(`/institutions/${selectedId}`, request('PATCH', { educationSector: selectedEducationSector }))
      await load(selectedId)
      onError('Institution education level updated.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not update institution education level.') }
  }
  const createCollaboration = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedId || !collaborationTargetId || !collaborationTitle.trim()) return
    try {
      await API('/collaborations', request('POST', {
        requesterInstitutionId: selectedId,
        targetInstitutionId: collaborationTargetId,
        title: collaborationTitle,
        purpose: collaborationPurpose,
        collaborationType: 'project',
        submit: true,
      }))
      setCollaborationTitle('')
      setCollaborationPurpose('')
      await load(selectedId)
      onError('Cross-institution collaboration request submitted.')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not submit the collaboration request.')
    }
  }
  const respondToCollaboration = async (requestId: string, status: 'negotiating' | 'accepted' | 'declined') => {
    try {
      await API(`/collaborations/${requestId}`, request('PATCH', { status }))
      await load(selectedId)
      onError(status === 'accepted' ? 'Collaboration accepted and project workspace created.' : `Collaboration marked ${status}.`)
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not update this collaboration.')
    }
  }
  const selected = memberships.find((item) => item.institution_id === selectedId)
  const teachers = members.filter((member) => ['teacher', 'lecturer', 'tutor'].includes(member.role))
  const students = members.filter((member) => member.role === 'student')
  return <><PageHeading eyebrow="CONNECTED LEARNING COMMUNITIES" title="Institution hub" description="Manage institution access, roles, and the academic workspace without changing application code." />
    {loading ? <div className="empty-state">Loading your institution access...</div> : <div className="platform-grid">
      <section className="panel platform-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR ACCESS</span><h3>Institutions and roles</h3></div><Building2 size={19} /></div>
        {memberships.length ? <div className="institution-list">{memberships.map((item) => <button className={`institution-card ${selectedId === item.institution_id ? 'institution-selected' : ''}`} key={item.institution_id} onClick={() => { void load(item.institution_id) }}><span className="university-mark"><Building2 size={16} /></span><span><strong>{item.institution_name}</strong><small>{item.role} · {item.institution_education_sector || 'university'} · {item.country_code}</small></span><ChevronRight size={15} /></button>)}</div> : <div className="empty-state">You are not connected to an institution yet.</div>}
        <form className="inline-create institution-create-form" onSubmit={create}><input required value={name} onChange={(event) => setName(event.target.value)} placeholder="New institution name" aria-label="New institution name" /><select value={educationSector} onChange={(event) => setEducationSector(event.target.value)} aria-label="Institution education level">{educationLevelOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select><Button type="submit">Create workspace <Plus size={14} /></Button></form>
      </section>
      <section className="panel platform-panel"><div className="panel-heading"><div><span className="eyebrow">ROLE-BASED ACCESS</span><h3>{selected ? `${selected.institution_name} members` : 'Member directory'}</h3></div><UsersIcon /></div>
        {selected && (selected.role === 'administrator' || selected.role === 'super_admin' || institutionAdminRoles.includes(selected.role as Role)) ? <><form className="institution-config-form" onSubmit={updateInstitutionSector}><label>Education level<select value={selectedEducationSector} onChange={(event) => setSelectedEducationSector(event.target.value)}>{educationLevelOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><Button type="submit">Save institution level <Check size={14} /></Button></form><div className="member-list">{members.map((member) => <div className="member-row" key={member.user_id}><span className="avatar">{initials(member.display_name || member.email)}</span><span><strong>{member.display_name || member.email}</strong><small>{member.email}</small></span><select value={member.role} onChange={(event) => setMembers((current) => current.map((item) => item.user_id === member.user_id ? { ...item, role: event.target.value } : item))} aria-label={`Role for ${member.email}`}>{portalRoles.filter((item) => item.value !== 'super_admin').map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select><Button variant="secondary" onClick={() => void assignRole(member)}>Save role</Button>{selected.role === 'administrator' && !['administrator', 'super_admin'].includes(member.role) && <Button variant="quiet" className="button-danger" onClick={() => void removeMember(member)}>Remove</Button>}</div>)}</div><form className="inline-create" onSubmit={invite}><input type="email" required value={memberEmail} onChange={(event) => setMemberEmail(event.target.value)} placeholder="Existing account email" aria-label="Existing account email" /><select value={memberRole} onChange={(event) => setMemberRole(event.target.value)} aria-label="Institution role">{portalRoles.filter((item) => item.value !== 'super_admin').map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select><Button type="submit">Add member <Plus size={14} /></Button></form>
          <div className="class-roster-manager"><div className="panel-heading"><div><span className="eyebrow">CLASS ROSTERS</span><h3>Teacher-led classes</h3></div><GraduationCap size={18} /></div>
            <form className="inline-create" onSubmit={createClass}><input required value={className} onChange={(event) => setClassName(event.target.value)} placeholder="Class name" aria-label="Class name" /><input value={classLevel} onChange={(event) => setClassLevel(event.target.value)} placeholder="Level (optional)" aria-label="Academic level" /><select required value={classTeacherId} onChange={(event) => setClassTeacherId(event.target.value)} aria-label="Class teacher"><option value="">Select a teacher</option>{teachers.map((teacher) => <option value={teacher.user_id} key={teacher.user_id}>{teacher.display_name || teacher.email}</option>)}</select><Button type="submit" disabled={!teachers.length}>Create class <Plus size={14} /></Button></form>
            {classes.map((item) => <div className="class-roster-row" key={item.id}><span><strong>{item.name}{item.academic_level ? ` · ${item.academic_level}` : ''}</strong><small>{item.teacher_name || item.teacher_email} · {item.student_count} students</small>{item.students && item.students.length > 0 && <span className="class-roster-students">{item.students.map((student) => student.display_name || student.email).join(', ')}</span>}</span>{selected && (selected.role === 'administrator' || selected.role === 'super_admin' || institutionAdminRoles.includes(selected.role as Role)) && <ClassSubjectTeacherManager institutionId={selectedId} classItem={item} teachers={teachers} onChanged={() => load(selectedId)} />}</div>)}
            {selected && (selected.role === 'administrator' || selected.role === 'super_admin' || institutionAdminRoles.includes(selected.role as Role)) && <InstitutionTeacherBilling institutionId={selectedId} />}
            {classes.length > 0 && <form className="inline-create roster-add-form" onSubmit={addStudent}><select required value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)} aria-label="Class to add student to">{classes.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><select required value={rosterStudentId} onChange={(event) => setRosterStudentId(event.target.value)} aria-label="Student to add to class"><option value="">Select an enrolled student</option>{students.map((student) => <option value={student.user_id} key={student.user_id}>{student.display_name || student.email}</option>)}</select><Button type="submit" disabled={!students.length}>Add to roster <UserPlus size={14} /></Button></form>}
          </div>
        </> : selected && ['teacher', 'lecturer', 'tutor'].includes(selected.role) ? <div className="class-roster-manager"><div className="panel-heading"><div><span className="eyebrow">YOUR CLASSES</span><h3>Assigned rosters</h3></div><GraduationCap size={18} /></div>{classes.length ? classes.map((item) => <div className="class-roster-row" key={item.id}><span><strong>{item.name}{item.academic_level ? ` · ${item.academic_level}` : ''}</strong><small>{item.institution_name} · {item.student_count} students</small>{item.students && item.students.length > 0 && <span className="class-roster-students">{item.students.map((student) => student.display_name || student.email).join(', ')}</span>}</span></div>) : <div className="empty-state">No classes assigned yet.</div>}</div> : <div className="empty-state">Administrators can manage institution members and class rosters here.</div>}
      </section>
      {selected && (selected.role === 'administrator' || selected.role === 'super_admin' || institutionAdminRoles.includes(selected.role as Role)) && <section className="panel platform-panel collaboration-panel">
        <div className="panel-heading"><div><span className="eyebrow">INTER-INSTITUTION NETWORK</span><h3>Collaborations</h3></div><UsersIcon /></div>
        <form className="institution-config-form" onSubmit={createCollaboration}>
          <label>Partner institution
            <select required value={collaborationTargetId} onChange={(event) => setCollaborationTargetId(event.target.value)}>
              <option value="">Select institution</option>
              {institutionDirectory.filter((item) => item.institution_id !== selectedId).map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}
            </select>
          </label>
          <label>Project title<input required maxLength={180} value={collaborationTitle} onChange={(event) => setCollaborationTitle(event.target.value)} placeholder="Shared research or learning project" /></label>
          <label>Purpose<textarea maxLength={5000} value={collaborationPurpose} onChange={(event) => setCollaborationPurpose(event.target.value)} placeholder="What will both institutions work on?" /></label>
          <Button type="submit" disabled={!collaborationTargetId || !collaborationTitle.trim()}>Send collaboration request <ArrowRight size={14} /></Button>
        </form>
        <div className="collaboration-list">
          {collaborationRequests.map((request) => <article className="collaboration-request" key={request.id}>
            <span><strong>{request.title}</strong><small>{request.requester_institution_name} ↔ {request.target_institution_name} · {request.collaboration_type}</small></span>
            <b className={`collaboration-status collaboration-${request.status}`}>{request.status}</b>
            {request.target_institution_name === selected.institution_name && ['submitted','negotiating'].includes(request.status) && <div className="collaboration-actions">
              <Button variant="secondary" onClick={() => void respondToCollaboration(request.id, 'negotiating')}>Negotiate</Button>
              <Button onClick={() => void respondToCollaboration(request.id, 'accepted')}>Accept</Button>
              <Button variant="quiet" onClick={() => void respondToCollaboration(request.id, 'declined')}>Decline</Button>
            </div>}
          </article>)}
          {!collaborationRequests.length && <div className="empty-state">No cross-institution requests yet.</div>}
        </div>
      </section>}
    </div>}
  </>
}

function UsersIcon() {
  return <span className="platform-icon"><GraduationCap size={18} /></span>
}

export function PlansPage({ onError }: { onError: (message: string) => void }) {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [loading, setLoading] = useState(true)
  const load = async () => {
    try {
      const [planResult, subscriptionResult] = await Promise.all([
        API<{ plans: SubscriptionPlan[] }>('/subscription-plans'),
        API<{ subscriptions: Subscription[] }>('/subscriptions'),
      ])
      setPlans(planResult.plans)
      setSubscriptions(subscriptionResult.subscriptions)
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not load plans and billing.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  const activate = async (planId: string) => {
    try {
      await API('/subscriptions', request('POST', { planId }))
      await load()
      onError('Subscription updated. Payment providers activate paid plans after verified checkout.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not activate this plan.') }
  }
  const active = subscriptions.find((item) => item.status === 'active')
  return <><PageHeading eyebrow="SIMPLE, TRANSPARENT ACCESS" title="Plans & billing" description="Choose a learning plan in Kenyan shillings. Paid checkout remains protected behind verified provider callbacks." />
    {loading ? <div className="empty-state">Loading plans...</div> : <><section className="panel current-plan"><div><span className="eyebrow">CURRENT ACCESS</span><h3>{active ? active.plan_name : 'No active plan'}</h3><p>{active ? `${active.status} · ${active.ends_at ? `renews ${formattedDate(active.ends_at)}` : 'provider checkout pending'}` : 'Activate the Free plan to start learning.'}</p></div><CreditCard size={22} /></section>
      <div className="plans-grid">{plans.map((plan) => {
        let entitlements: Record<string, unknown> = {}
        try { entitlements = JSON.parse(plan.entitlements_json) } catch { entitlements = {} }
        const isInstitutional = plan.name.toLowerCase() === 'institutional'
        return <article className={`panel plan-card ${active?.plan_name === plan.name ? 'plan-active' : ''}`} key={plan.id}><span className="eyebrow">{plan.name.toUpperCase()}</span><h3>{plan.amount_minor ? `${plan.currency} ${(plan.amount_minor / 100).toLocaleString()}` : isInstitutional ? 'Custom' : 'Free'}</h3><p className="plan-period">{plan.billing_period} access</p><div className="plan-entitlements">{Object.entries(entitlements).map(([key, value]) => <span key={key}><Check size={14} /> {String(value)} {key.replaceAll('_', ' ')}</span>)}</div><Button variant={active?.plan_name === plan.name ? 'secondary' : 'primary'} onClick={() => isInstitutional ? onError('Institutional licensing requires an administrator-led setup.') : void activate(plan.id)}>{active?.plan_name === plan.name ? 'Active plan' : isInstitutional ? 'Contact institution' : plan.amount_minor ? 'Choose plan' : 'Activate free plan'}</Button></article>
      })}</div></>}
  </>
}

function DashboardWelcome({ eyebrow, title, description, icon }: { eyebrow: string; title: string; description: string; icon: ReactNode }) {
  return <section className="dashboard-role-banner">
    <div className="dashboard-role-copy"><span className="dashboard-role-eyebrow">{eyebrow}</span><h2>{title}</h2><p>{description}</p></div>
    <span className="dashboard-role-icon" aria-hidden="true">{icon}</span>
  </section>
}
function AIServiceAccessGate({ onNavigate }: { onNavigate: (page: string) => void }) {
  return <section className="ai-service-gate panel" role="status">
    <span className="ai-service-gate-icon"><ShieldAlert size={24} /></span>
    <span className="eyebrow">YOUR 30-DAY FREE PLAN</span>
    <h2>This AI service is paused</h2>
    <p>Your free access lasts exactly 30 days after email verification. Choose a paid plan to restore AI tutor, laboratories, academic rewards, generated exams, class CATs and chat.</p>
    <div className="ai-service-gate-available"><CheckCircle2 size={16} /><span>Notes, study planning, library, study videos and billing remain available.</span></div>
    <Button onClick={() => onNavigate('payments')}>View plans and payment options <ArrowRight size={15} /></Button>
  </section>
}
function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow text-vester-blue">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="heading-action">{action}</div>}</div>
}
function Button({ children, onClick, variant = 'primary', type = 'button', disabled = false, className = '' }: { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'quiet'; type?: 'button' | 'submit'; disabled?: boolean; className?: string }) {
  return <button type={type} onClick={onClick} disabled={disabled} className={`button-${variant} ${className}`} aria-disabled={disabled}>{children}</button>
}
function LazyPageFallback({ label }: { label: string }) {
  return <div className="lazy-page-fallback" role="status" aria-live="polite">
    <span className="button-spinner" aria-hidden="true" />
    <span>{label}</span>
  </div>
}

function DashboardPage({ user, data, tasks, attempts, mastery, pendingTaskIds, onNavigate, onCreateSubject, onOpenVideos, onToggleTask }: { user: User; data: Dashboard | null; tasks: Task[]; attempts: Attempt[]; mastery: Mastery[]; pendingTaskIds: string[]; onNavigate: (page: string) => void; onCreateSubject: () => void; onOpenVideos: (topic: string) => void; onToggleTask: (task: Task) => void }) {
  const [now, setNow] = useState(() => new Date())
  const [learningPlan, setLearningPlan] = useState<LearningPlan | null>(null)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    let active = true
    API<LearningPlan>('/learning/plan')
      .then((plan) => { if (active) setLearningPlan(plan) })
      .catch((error) => {
        if (active) {
          setLearningPlan(null)
          console.error('Could not load the adaptive learning plan:', error)
        }
      })
    return () => { active = false }
  }, [])
  const hour = eastAfricaHour(now)
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const focusTopic = learningPlan?.recommendations[0] || mastery.filter((item) => item.mastery_score < 70).slice().sort((left, right) => left.mastery_score - right.mastery_score)[0]
  const nextRecommendations = learningPlan?.recommendations.slice(1, 4) || []
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: EAST_AFRICA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const upcomingTasks = tasks.filter((task) => !task.completed).slice(0, 3)
  const practicedToday = attempts.filter((attempt) => {
    const submittedAt = new Date(`${attempt.submitted_at.replace(' ', 'T')}Z`)
    return new Intl.DateTimeFormat('en-CA', { timeZone: EAST_AFRICA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(submittedAt) === todayKey
  }).length
  const dueTasks = tasks.filter((task) => !task.completed && task.due_date && task.due_date.slice(0, 10) <= todayKey).length
  return <>
    <div className="welcome-banner"><div className="welcome-copy"><span className="eyebrow light-eyebrow"><span className="live-dot" /> YOUR DAY, YOUR PACE · EAST AFRICA TIME</span><h1>{greeting}{user.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}.</h1><p>Curiosity looks good on you. What would you like to understand today?</p><div className="welcome-actions"><Button onClick={() => onNavigate('tutor')}>Talk to {user.tutorName || 'your tutor'} <ArrowRight size={16} /></Button><button className="text-button-light" onClick={() => onNavigate('subjects')}>Explore subjects <ArrowRight size={14} /></button></div></div><div className="welcome-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="hero-book"><BookOpen size={54} strokeWidth={1.35} /><CheckCircle2 className="book-spark" size={19} /></div><div className="orbit-dot dot-a" /><div className="orbit-dot dot-b" /><div className="orbit-dot dot-c" /><div className="floating-label">Your next “aha”<span>is closer than you think</span></div></div><div className="banner-grain" /></div>
    <div className="section-title-row"><div><span className="eyebrow">A QUICK LOOK</span><h2>Your learning, at a glance</h2></div><button className="subtle-link" onClick={() => onNavigate('progress')}>View progress <ArrowRight size={14} /></button></div>
    <div className="stats-grid">
      <MetricCard icon={<BookOpen size={17} />} label="Your subjects" value={data?.metrics.subjects ?? 0} note="In your learning space" tint="violet" />
      <MetricCard icon={<CheckCircle2 size={17} />} label="Practice finished" value={data?.metrics.completedAssessments ?? 0} note="Completed assessments" tint="mint" />
      <MetricCard icon={<Target size={17} />} label="Average score" value={`${data?.metrics.averageScore ?? 0}%`} note="Across submitted practice" tint="amber" />
      <MetricCard icon={<CalendarDays size={17} />} label="Coming up" value={data?.metrics.activeTasks ?? 0} note="Open study activities" tint="rose" />
    </div>
    <section className="learning-loop panel">
      <div className="learning-loop-main">
        <div className="learning-loop-heading"><span className="learning-loop-icon"><Target size={17} /></span><div><span className="eyebrow">YOUR PERSONAL STUDY LOOP</span><h2>A good next step for today</h2></div></div>
        {focusTopic ? <>
          <div className="learning-focus-topic"><span>{focusTopic.subject_name} · {focusTopic.estimatedMinutes ? `${focusTopic.estimatedMinutes} min focus` : 'Recommended focus'}</span><strong>{focusTopic.topic}</strong><small>{focusTopic.reason || (focusTopic.mastery_score < 40 ? 'Revisit the foundations before advancing.' : 'Practise this topic to strengthen retention.')}</small>{focusTopic.objective && <small className="learning-focus-objective">Goal: {focusTopic.objective}</small>}</div>
          <div className="learning-focus-progress"><span><i style={{ width: `${Math.min(100, Math.max(0, focusTopic.mastery_score))}%` }} /></span><small>{Math.round(focusTopic.mastery_score)}% mastery · {focusTopic.attempts} practice {focusTopic.attempts === 1 ? 'attempt' : 'attempts'}</small></div>
          <div className="learning-focus-actions"><Button onClick={() => onNavigate(focusTopic.prerequisiteBlocked ? 'tutor' : 'exams')}><Target size={15} /> {focusTopic.nextAction || 'Practise this topic'}</Button><Button variant="secondary" onClick={() => onOpenVideos(focusTopic.topic)}><Play size={15} /> Watch a lesson</Button><Button variant="quiet" onClick={() => onNavigate('tutor')}><MessageCircle size={15} /> Ask your tutor</Button></div>
          {nextRecommendations.length > 0 && <div className="learning-plan-queue"><span className="eyebrow">THEN, WHEN YOU’RE READY</span>{nextRecommendations.map((item, index) => <button key={item.id} onClick={() => onOpenVideos(item.topic)} aria-label={`Open a lesson for ${item.topic}`}><i>{index + 2}</i><span><strong>{item.topic}</strong><small>{item.subject_name} · {Math.round(item.mastery_score)}% mastery</small></span><ArrowRight size={14} /></button>)}</div>}
        </> : mastery.length > 0 ? <div className="learning-focus-topic"><span>STRONG FOUNDATIONS</span><strong>Your tracked topics are on track</strong><small>You’ve reached 70% mastery across your current topics. Keep it growing with a new lesson or practice set.</small><Button onClick={() => onNavigate('exams')}>Find your next challenge <ArrowRight size={14} /></Button></div> : <div className="learning-focus-topic"><span>START WITH A QUICK CHECK-IN</span><strong>Your first practice helps us find the right level</strong><small>Try a short assessment to build a personal topic plan.</small><Button onClick={() => onNavigate('exams')}>Explore practice <ArrowRight size={14} /></Button></div>}
      </div>
      <div className="learning-loop-today"><span className="eyebrow">TODAY · {formatEastAfricaDate(now, { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()}</span><div><CheckCircle2 size={16} /><span><strong>{practicedToday}</strong><small>practice {practicedToday === 1 ? 'result' : 'results'} today</small></span></div><div><CalendarDays size={16} /><span><strong>{dueTasks}</strong><small>{dueTasks === 1 ? 'study step' : 'study steps'} due</small></span></div><Button variant="quiet" onClick={() => onNavigate('planner')}>View my study plan <ArrowRight size={14} /></Button></div>
    </section>
    <details className="dashboard-disclosure dashboard-secondary-disclosure">
      <summary><span>MORE FROM YOUR LEARNING</span><strong>Courses, tasks, progress and recent activity</strong></summary>
      <RewardsDashboardCard audience="student" onNavigate={onNavigate} />
    <div className="dashboard-columns">
      <section className="panel subject-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR COURSES</span><h3>Keep your momentum</h3></div><button className="icon-btn" onClick={onCreateSubject} aria-label="Add a subject"><Plus size={18} /></button></div>
        {data?.subjects.length ? <div className="subject-list">{data.subjects.slice(0, 4).map((subject, i) => <button className="subject-row" key={subject.id} onClick={() => onNavigate('subjects')}><span className="subject-icon" style={{ '--subject-color': subject.color || subjectColors[i % subjectColors.length] } as React.CSSProperties}><BookOpen size={17} /></span><span className="subject-details"><strong>{subject.name}</strong><small>{subject.code || 'Your course'}</small></span><span className="subject-open"><ArrowUpRight size={15} /></span></button>)}</div> : <EmptyState icon={<BookOpen size={19} />} title="Your subjects live here" text="Add a course to shape your personal learning space." action={<Button variant="secondary" onClick={onCreateSubject}>Add your first subject <Plus size={14} /></Button>} />}
        <button className="panel-footer-link" onClick={() => onNavigate('subjects')}>All subjects <ArrowRight size={14} /></button>
      </section>
      <section className="panel focus-panel"><div className="panel-heading"><div><span className="eyebrow">A GENTLE NUDGE</span><h3>Your next small step</h3></div><span className="sparkle-soft"><Target size={17} /></span></div>
        {upcomingTasks.length ? <div className="focus-list">{upcomingTasks.map((task) => <div className="focus-item" key={task.id}><button className="focus-task-toggle" disabled={pendingTaskIds.includes(task.id)} onClick={() => onToggleTask(task)} aria-label={`Complete ${task.title}`} title={pendingTaskIds.includes(task.id) ? 'This task has a change waiting to sync' : 'Mark complete'}><Check size={13} /></button><div><strong>{task.title}</strong><small>{task.subject_name || task.task_type}{task.due_date ? ` · ${friendlyDate(task.due_date)}` : ''}</small></div></div>)}</div> : <EmptyState icon={<BookOpen size={18} />} title="Make a little room to learn" text="Set a gentle reminder for your next study session." action={<Button variant="secondary" onClick={() => onNavigate('planner')}>Plan a study session <ArrowRight size={14} /></Button>} />}
        <button className="panel-footer-link" onClick={() => onNavigate('planner')}>Open planner <ArrowRight size={14} /></button>
      </section>
    </div>
    <div className="dashboard-bottom">
      <section className="panel chart-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR MOMENTUM</span><h3>Practice over time</h3></div><button className="chart-period" onClick={() => onNavigate('progress')}>All time <ChevronDown size={13} /></button></div>{data?.recent.length ? <ProgressChart attempts={data.recent} /> : <EmptyState icon={<Activity size={18} />} title="Your progress takes shape as you practice" text="Try an assessment and come back to see your results here." action={<Button variant="secondary" onClick={() => onNavigate('exams')}>Explore practice <ArrowRight size={14} /></Button>} />}</section>
      <section className="panel tutor-card"><div className="tutor-card-top"><div className="tutor-avatar"><GraduationCap size={21} /></div><span className="online-indicator"><i /> READY WHEN YOU ARE</span></div><span className="eyebrow">YOUR PERSONAL TUTOR</span><h3>{user.tutorName || 'Alex'}<span className="tutor-period">.</span></h3><p>Whether it's a tricky concept or a fresh idea, we can figure it out together.</p><button className="tutor-card-link" onClick={() => onNavigate('tutor')}>Start a conversation <ArrowRight size={15} /></button><div className="tutor-orb orb-one" /><div className="tutor-orb orb-two" /></section>
    </div>
    <div className="dashboard-bottom second-row">
      <section className="panel recent-panel"><div className="panel-heading"><div><span className="eyebrow">LITTLE WINS</span><h3>Recent practice</h3></div><button className="subtle-link" onClick={() => onNavigate('progress')}>See all <ArrowRight size={14} /></button></div>{data?.recent.length ? data.recent.slice(0, 4).map((item) => <div className="recent-item" key={item.id}><span className="recent-icon"><CheckCircle2 size={16} /></span><div className="recent-copy"><strong>{item.title}</strong><small>{item.subject_name || item.topic} · {formattedDate(item.submitted_at)}</small></div><span className="recent-score">{Math.round(item.score / item.total * 100)}%</span></div>) : <div className="panel-empty-inline"><span className="empty-icon-sm"><Target size={17} /></span><span>Each practice is a chance to grow. Your results will appear here.</span></div>}</section>
      <section className="quote-card"><span className="quote-mark">“</span><p>Education is not the filling of a pail, but the lighting of a fire.</p><small>W. B. Yeats <span>·</span> Keep your curiosity lit</small><div className="quote-stars">✳</div></section>
    </div>
    </details>
    <span className="sr-only">Welcome to your personalized learning dashboard.</span>
  </>
}

function AssignmentsPage({ role, onNotify }: { role: Role; onNotify: (message: string, kind?: ToastKind) => void }) {
  const [assignments, setAssignments] = useState<AssignmentItem[]>([])
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [subjectName, setSubjectName] = useState('')
  const [title, setTitle] = useState('')
  const [instructions, setInstructions] = useState('')
  const [assignmentType, setAssignmentType] = useState('written')
  const [dueAt, setDueAt] = useState('')
  const [timeLimitMinutes, setTimeLimitMinutes] = useState('')
  const [maxScore, setMaxScore] = useState(100)
  const [status, setStatus] = useState('published')
  const [submissions, setSubmissions] = useState<Record<string, string>>({})
  const [assignmentAssets, setAssignmentAssets] = useState<LearningAsset[]>([])
  const [submissionAssets, setSubmissionAssets] = useState<Record<string, LearningAsset[]>>({})
  const [draftStatus, setDraftStatus] = useState<Record<string, string>>({})
  const [reviews, setReviews] = useState<Record<string, AssignmentReviewSubmission[]>>({})
  const [reviewOpen, setReviewOpen] = useState<Record<string, boolean>>({})
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { score: string; feedback: string }>>({})
  const [rubrics, setRubrics] = useState<Record<string, AssignmentRubric | null>>({})
  const [rubricDrafts, setRubricDrafts] = useState<Record<string, AssignmentRubricInput[]>>({})
  const [aiProcessingConsent, setAiProcessingConsent] = useState<Record<string, boolean>>({})
  const [ocrProcessingConsent, setOcrProcessingConsent] = useState<Record<string, boolean>>({})
  const [ocrTextDrafts, setOcrTextDrafts] = useState<Record<string, string[]>>({})
  const [approvalDraftIds, setApprovalDraftIds] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyAssignmentId, setBusyAssignmentId] = useState('')
  const [busyMarkKey, setBusyMarkKey] = useState('')
  const [busyOcrKey, setBusyOcrKey] = useState('')
  const [clock, setClock] = useState(Date.now())
  const [error, setError] = useState('')
  const draftTimers = useRef<Record<string, number>>({})
  const isEducator = ['teacher', 'lecturer', 'tutor'].includes(role)
  const load = useCallback(async () => {
    try {
      const [assignmentResult, classResult] = await Promise.all([
        API<{ assignments: AssignmentItem[] }>('/assignments'),
        isEducator ? API<{ classes: InstitutionClass[] }>('/teacher/classes?includeSubjectAssignments=1') : Promise.resolve({ classes: [] }),
      ])
      setAssignments(assignmentResult.assignments)
      setSubmissions((current) => Object.fromEntries(assignmentResult.assignments.map((item) => [item.id, current[item.id] ?? item.submission_content ?? ''])))
      setSubmissionAssets((current) => Object.fromEntries(assignmentResult.assignments.map((item) => [item.id, current[item.id] ?? item.submission_attachments ?? []])))
      setClasses(classResult.classes)
      setClassId((current) => classResult.classes.some((item) => item.id === current) ? current : classResult.classes[0]?.id || '')
      const currentClass = classResult.classes.find((item) => item.id === classId) || classResult.classes[0]
      if (currentClass && !currentClass.is_class_teacher && currentClass.subjects?.length === 1) setSubjectName(currentClass.subjects[0])
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load assignments.')
    } finally { setLoading(false) }
  }, [isEducator])
  useEffect(() => {
    const selectedClass = classes.find((item) => item.id === classId)
    if (selectedClass && !selectedClass.is_class_teacher) {
      setSubjectName((current) => selectedClass.subjects?.includes(current) ? current : selectedClass.subjects?.[0] || '')
    }
  }, [classId, classes])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (isEducator) return
    const nextExpiry = assignments
      .filter((assignment) => assignment.time_limit_minutes && assignment.submission_status !== 'submitted' && assignment.submission_expires_at)
      .map((assignment) => Date.parse(assignment.submission_expires_at!))
      .filter((expiresAt) => Number.isFinite(expiresAt))
      .sort((left, right) => left - right)[0]
    if (nextExpiry === undefined) return
    const timer = window.setTimeout(() => { void load() }, Math.max(0, nextExpiry - Date.now()) + 250)
    return () => window.clearTimeout(timer)
  }, [assignments, isEducator, load])
  const createAssignment = async (event: FormEvent) => {
    event.preventDefault()
    if (!classId || !title.trim() || !instructions.trim() || saving) return
    setSaving(true)
    try {
      await API('/assignments', request('POST', {
        classId, subjectName, title, instructions, assignmentType, maxScore, status,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        timeLimitMinutes: timeLimitMinutes ? Number(timeLimitMinutes) : null,
        assetIds: assignmentAssets.map((asset) => asset.id),
      }))
      setTitle('')
      setInstructions('')
      setSubjectName('')
      setDueAt('')
      setTimeLimitMinutes('')
      setAssignmentAssets([])
      await load()
      onNotify(status === 'draft' ? 'Assignment saved as a draft.' : 'Assignment published to your class.', 'success')
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : 'Could not create this assignment.', 'error')
    } finally { setSaving(false) }
  }
  const uploadFiles = async (event: React.ChangeEvent<HTMLInputElement>, assignmentId?: string) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length) return
    const existing = assignmentId ? submissionAssets[assignmentId] || [] : assignmentAssets
    if (existing.length + files.length > 10) { onNotify('You can attach up to 10 files.', 'error'); return }
    setBusyAssignmentId(assignmentId || 'create')
    try {
      const results = await Promise.allSettled(files.map(uploadLearningAsset))
      const uploaded = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
      if (assignmentId) {
        const nextAssets = [...existing, ...uploaded]
        setSubmissionAssets((current) => ({ ...current, [assignmentId]: nextAssets }))
        const assignment = assignments.find((item) => item.id === assignmentId)
        if (assignment) queueDraftSave(assignment, submissions[assignmentId] || '', nextAssets)
      } else setAssignmentAssets((current) => [...current, ...uploaded])
      const failedCount = results.filter((result) => result.status === 'rejected').length
      if (failedCount) throw new Error(`${failedCount} file${failedCount === 1 ? '' : 's'} could not be uploaded. Successful uploads were kept.`)
      onNotify(`${uploaded.length} file${uploaded.length === 1 ? '' : 's'} uploaded.`, 'success')
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not upload the selected files.', 'error') }
    finally { setBusyAssignmentId('') }
  }
  const queueDraftSave = (assignment: AssignmentItem, content: string, assets: LearningAsset[]) => {
    if (!assignment.time_limit_minutes || !assignment.submission_started_at || assignment.submission_status === 'submitted') return
    window.clearTimeout(draftTimers.current[assignment.id])
    setDraftStatus((current) => ({ ...current, [assignment.id]: 'Saving draft…' }))
    draftTimers.current[assignment.id] = window.setTimeout(async () => {
      try {
        await API(`/assignments/${assignment.id}/submissions/draft`, request('PATCH', { content, assetIds: assets.map((asset) => asset.id) }))
        setDraftStatus((current) => ({ ...current, [assignment.id]: 'Draft saved' }))
      } catch (reason) {
        setDraftStatus((current) => ({ ...current, [assignment.id]: reason instanceof Error ? reason.message : 'Draft could not be saved' }))
      }
    }, 700)
  }
  const startAssignment = async (assignment: AssignmentItem) => {
    setBusyAssignmentId(assignment.id)
    try {
      await API(`/assignments/${assignment.id}/start`, request('POST'))
      await load()
      onNotify('Timed assignment started. Your work is saved as a draft while the timer runs.', 'success')
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not start this assignment.', 'error') }
    finally { setBusyAssignmentId('') }
  }
  const submitAssignment = async (assignment: AssignmentItem) => {
    const content = submissions[assignment.id]?.trim()
    const assets = submissionAssets[assignment.id] || []
    if ((!content && !assets.length) || busyAssignmentId) return
    setBusyAssignmentId(assignment.id)
    try {
      await API(`/assignments/${assignment.id}/submissions`, request('POST', { content, assetIds: assets.map((asset) => asset.id) }))
      await load()
      onNotify('Your assignment was submitted.', 'success')
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : 'Could not submit this assignment.', 'error')
    } finally { setBusyAssignmentId('') }
  }
  const defaultRubricDraft = (maximum: number): AssignmentRubricInput[] => {
    const midpoint = Math.round((maximum / 2) * 100) / 100
    return [
      { name: 'Understanding', description: 'Accuracy and understanding of the key ideas.', maxPoints: String(midpoint) },
      { name: 'Evidence and explanation', description: 'Relevant evidence, reasoning, and clarity of explanation.', maxPoints: String(Math.round((maximum - midpoint) * 100) / 100) },
    ]
  }
  const loadReviews = async (assignment: AssignmentItem) => {
    try {
      const [result, rubricResult] = await Promise.all([
        API<{ submissions: AssignmentReviewSubmission[] }>(`/assignments/${assignment.id}/submissions`),
        API<{ rubric: AssignmentRubric | null }>(`/assignments/${assignment.id}/rubric`),
      ])
      setReviews((current) => ({ ...current, [assignment.id]: result.submissions }))
      setOcrTextDrafts((current) => ({
        ...current,
        ...Object.fromEntries(result.submissions.flatMap((submission) => submission.ocrDrafts.map((draft) => [
          draft.id,
          current[draft.id] ?? draft.pages.map((page) => page.text),
        ]))),
      }))
      setRubrics((current) => ({ ...current, [assignment.id]: rubricResult.rubric }))
      setRubricDrafts((current) => ({
        ...current,
        [assignment.id]: rubricResult.rubric
          ? rubricResult.rubric.criteria.map((criterion) => ({ ...criterion, maxPoints: String(criterion.maxPoints) }))
          : current[assignment.id] || defaultRubricDraft(Number(assignment.max_score)),
      }))
      setAiProcessingConsent((current) => Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(`${assignment.id}:`)),
      ))
      setApprovalDraftIds((current) => {
        const next = { ...current }
        result.submissions.forEach((submission) => {
          const key = `${assignment.id}:${submission.student_user_id}`
          if (next[key] && (submission.aiMarkDraft?.id !== next[key] || submission.aiMarkDraft.status !== 'pending')) next[key] = ''
        })
        return next
      })
      setReviewOpen((current) => ({ ...current, [assignment.id]: true }))
      setReviewDrafts((current) => {
        const drafts = { ...current }
        result.submissions.forEach((submission) => {
          const key = `${assignment.id}:${submission.student_user_id}`
          if (!drafts[key]) drafts[key] = { score: submission.score === undefined ? '' : String(submission.score), feedback: submission.feedback || '' }
        })
        return drafts
      })
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not load student submissions.', 'error') }
  }
  const saveRubric = async (assignment: AssignmentItem) => {
    const criteria = rubricDrafts[assignment.id] || []
    try {
      const result = await API<{ rubric: AssignmentRubric }>(`/assignments/${assignment.id}/rubric`, request('PUT', {
        criteria: criteria.map((criterion) => ({
          ...(criterion.id ? { id: criterion.id } : {}),
          name: criterion.name,
          description: criterion.description,
          maxPoints: Number(criterion.maxPoints),
        })),
      }))
      setRubrics((current) => ({ ...current, [assignment.id]: result.rubric }))
      setRubricDrafts((current) => ({
        ...current,
        [assignment.id]: result.rubric.criteria.map((criterion) => ({ ...criterion, maxPoints: String(criterion.maxPoints) })),
      }))
      onNotify('Marking rubric saved. AI marking remains a teacher-reviewed draft.', 'success')
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not save this marking rubric.', 'error') }
  }
  const generateAiMark = async (assignment: AssignmentItem, submission: AssignmentReviewSubmission, ocrDraftId?: string) => {
    const key = `${assignment.id}:${submission.student_user_id}`
    if (!aiProcessingConsent[key]) {
      onNotify('Confirm your institution’s AI-processing policy and verify the response has no personal information.', 'error')
      return
    }
    if (ocrDraftId) {
      const ocrDraft = submission.ocrDrafts.find((draft) => draft.id === ocrDraftId)
      if (!ocrDraft || ocrDraft.status !== 'reviewed' || ocrDraft.stale) {
        onNotify('Review the current OCR transcript before using it for AI marking.', 'error')
        return
      }
    } else if (submission.attachments.length || !submission.content.trim()) {
      onNotify('AI marking is available only for text-only written responses. Review uploaded files manually.', 'error')
      return
    }
    setBusyMarkKey(key)
    try {
      await API(`/assignments/${assignment.id}/submissions/${submission.student_user_id}/ai-mark`, request('POST', {
        confirmedAiProcessing: true,
        ...(ocrDraftId ? { ocrDraftId } : {}),
      }))
      await loadReviews(assignment)
      onNotify('AI marking draft generated. No official mark was changed.', 'success')
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not generate an AI marking draft.', 'error') }
    finally { setBusyMarkKey('') }
  }
  const requestScriptOcr = async (assignment: AssignmentItem, submission: AssignmentReviewSubmission, asset: LearningAsset) => {
    const key = `${assignment.id}:${submission.student_user_id}:${asset.id}`
    if (!ocrProcessingConsent[key]) {
      onNotify('Confirm your institution permits sending this scan to the configured OCR provider.', 'error')
      return
    }
    setBusyOcrKey(key)
    try {
      const result = await API<{ draft: AssignmentOcrDraft }>(
        `/assignments/${assignment.id}/submissions/${submission.student_user_id}/ocr`,
        request('POST', { assetId: asset.id, confirmedOcrProcessing: true }),
      )
      setOcrTextDrafts((current) => ({
        ...current,
        [result.draft.id]: result.draft.pages.map((page) => page.text),
      }))
      await loadReviews(assignment)
      onNotify('OCR transcript created as an unreviewed draft. Verify it before use.', 'success')
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not recognize this script.', 'error') }
    finally { setBusyOcrKey('') }
  }
  const reviewScriptOcr = async (
    assignment: AssignmentItem,
    submission: AssignmentReviewSubmission,
    draft: AssignmentOcrDraft,
    status: 'reviewed' | 'dismissed',
  ) => {
    const text = ocrTextDrafts[draft.id] ?? draft.pages.map((page) => page.text)
    const pages = draft.pages.map((page, index) => ({
      pageNumber: page.pageNumber,
      text: text[index] ?? '',
    }))
    try {
      await API(`/assignments/${assignment.id}/submissions/${submission.student_user_id}/ocr/${draft.id}`, request('PATCH', { pages, status }))
      await loadReviews(assignment)
      onNotify(status === 'reviewed' ? 'OCR transcript reviewed and saved.' : 'OCR transcript dismissed.', 'success')
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not save the OCR review.', 'error') }
  }
  const useAiMarkDraft = (assignment: AssignmentItem, submission: AssignmentReviewSubmission) => {
    const markDraft = submission.aiMarkDraft
    if (!markDraft || markDraft.status !== 'pending') return
    const key = `${assignment.id}:${submission.student_user_id}`
    setReviewDrafts((current) => ({
      ...current,
      [key]: { score: String(markDraft.draft.suggestedScore), feedback: markDraft.draft.feedback },
    }))
    setApprovalDraftIds((current) => ({ ...current, [key]: markDraft.id }))
  }
  const dismissAiMarkDraft = async (assignment: AssignmentItem, submission: AssignmentReviewSubmission) => {
    const markDraft = submission.aiMarkDraft
    if (!markDraft || markDraft.status !== 'pending') return
    try {
      await API(`/assignments/${assignment.id}/marking-drafts/${markDraft.id}`, request('PATCH', {}))
      await loadReviews(assignment)
      onNotify('AI marking draft dismissed. The official mark is unchanged.', 'success')
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not dismiss this AI marking draft.', 'error') }
  }
  const markSubmission = async (assignment: AssignmentItem, studentId: string) => {
    const key = `${assignment.id}:${studentId}`
    const draft = reviewDrafts[key]
    if (!draft || draft.score === '') { onNotify('Enter a score before saving feedback.', 'error'); return }
    setBusyMarkKey(key)
    try {
      await API(`/assignments/${assignment.id}/submissions/${studentId}`, request('PATCH', {
        score: Number(draft.score),
        feedback: draft.feedback,
        aiMarkDraftId: approvalDraftIds[key],
      }))
      setApprovalDraftIds((current) => ({ ...current, [key]: '' }))
      await loadReviews(assignment)
      onNotify('Submission feedback saved.', 'success')
    } catch (reason) { onNotify(reason instanceof Error ? reason.message : 'Could not save submission feedback.', 'error') }
    finally { setBusyMarkKey('') }
  }
  return <>
    <PageHeading eyebrow="ACADEMIC WORK" title="Assignments" description={isEducator ? 'Create assignments for your assigned classes and review their submission progress.' : 'Review assignments published for your enrolled classes and submit your work here.'} />
    {error && <div className="form-alert" role="alert">{error}</div>}
    {isEducator && <section className="panel assignment-create-panel">
      <div className="panel-heading"><div><span className="eyebrow">EDUCATOR TOOLS</span><h3>Create an assignment</h3></div><FileText size={18} /></div>
      {classes.length ? <form className="assignment-create-form" onSubmit={createAssignment}>
        <label>Class<select required value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.institution_name}</option>)}</select></label>
        <label>Subject{classes.find((item) => item.id === classId)?.is_class_teacher
          ? <input maxLength={120} value={subjectName} onChange={(event) => setSubjectName(event.target.value)} placeholder="Optional" />
          : <select required value={subjectName} onChange={(event) => setSubjectName(event.target.value)}>{(classes.find((item) => item.id === classId)?.subjects || []).map((subject) => <option key={subject} value={subject}>{subject}</option>)}</select>}</label>
        <label>Title<input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>Instructions<textarea required maxLength={10000} value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label>
        <label>Type<select value={assignmentType} onChange={(event) => setAssignmentType(event.target.value)}><option value="written">Written</option><option value="practical">Practical</option><option value="project">Project</option><option value="presentation">Presentation</option><option value="portfolio">Portfolio</option></select></label>
        <label>Due date<input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} /></label>
        <label>Time limit (minutes)<input type="number" min="1" max="720" value={timeLimitMinutes} onChange={(event) => setTimeLimitMinutes(event.target.value)} placeholder="Optional · up to 12 hours" /></label>
        <label>Maximum score<input type="number" min="1" max="100000" value={maxScore} onChange={(event) => setMaxScore(Number(event.target.value))} /></label>
        <label>Publish state<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="published">Publish now</option><option value="draft">Save draft</option></select></label>
        <label className="assignment-file-picker">Attach files<input type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md,.csv,.jpg,.jpeg,.png,.webp,.mp4,.mov,.webm" onChange={(event) => void uploadFiles(event)} /></label>
        {assignmentAssets.length > 0 && <div className="assignment-asset-list">{assignmentAssets.map((asset) => <span key={asset.id}>{asset.original_name}<button type="button" onClick={() => setAssignmentAssets((current) => current.filter((item) => item.id !== asset.id))} aria-label={`Remove ${asset.original_name}`}>×</button></span>)}</div>}
        <Button type="submit" disabled={saving || busyAssignmentId === 'create' || !classId || !title.trim() || !instructions.trim()}>{busyAssignmentId === 'create' ? 'Uploading attachment…' : saving ? 'Saving…' : status === 'draft' ? 'Save draft' : 'Publish assignment'} <ArrowRight size={14} /></Button>
      </form> : <div className="connection-hint">No assigned classes are available for creating an assignment.</div>}
    </section>}
    <section className="panel assignment-list-panel">
      <div className="panel-heading"><div><span className="eyebrow">{isEducator ? 'YOUR CLASSWORK' : 'YOUR COURSEWORK'}</span><h3>{isEducator ? 'Assignments you manage' : 'Assignments for your classes'}</h3></div><ClipboardCheck size={18} /></div>
      {loading ? <div className="connection-hint">Loading assignments…</div> : assignments.length ? <div className="assignment-list">
        {assignments.map((assignment) => <article className="assignment-entry" key={assignment.id}>
          <div className="assignment-entry-header"><div><span className="eyebrow">{assignment.class_name} · {assignment.assignment_type.replaceAll('_', ' ')}</span><h4>{assignment.title}</h4></div><span className={`assignment-status assignment-${assignment.status}`}>{assignment.status}</span></div>
          <p>{assignment.instructions}</p>
          <div className="assignment-entry-meta"><span>{assignment.due_at ? `Due ${new Date(assignment.due_at.includes('T') ? assignment.due_at : `${assignment.due_at.replace(' ', 'T')}Z`).toLocaleString()}` : 'No due date'}{assignment.time_limit_minutes ? ` · ${assignment.time_limit_minutes} minute limit` : ''}</span><span>Maximum score: {assignment.max_score}</span></div>
          {assignment.attachments?.length ? <div className="assignment-asset-list">{assignment.attachments.map((asset) => <a key={asset.id} href={`/api/learning-assets/${asset.id}`} target="_blank" rel="noreferrer">{asset.original_name} <Download size={12} /></a>)}</div> : null}
          {isEducator && assignment.status !== 'draft' && <Button variant="secondary" onClick={() => reviewOpen[assignment.id] ? setReviewOpen((current) => ({ ...current, [assignment.id]: false })) : void loadReviews(assignment)}>{reviewOpen[assignment.id] ? 'Hide submissions' : 'Review submissions'} <ClipboardCheck size={14} /></Button>}
          {isEducator && reviewOpen[assignment.id] && <div className="assignment-review-list">
            <section className="assignment-rubric-editor">
              <div className="assignment-ai-heading"><div><strong>Marking rubric</strong><small>Define criteria and points. The total must equal {assignment.max_score}.</small></div><span>{rubrics[assignment.id] ? 'Saved' : 'Not saved'}</span></div>
              {(rubricDrafts[assignment.id] || []).map((criterion, index) => <div className="assignment-rubric-row" key={criterion.id || `new-${index}`}>
                <label>Criterion<input value={criterion.name} maxLength={120} onChange={(event) => setRubricDrafts((current) => ({ ...current, [assignment.id]: (current[assignment.id] || []).map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) }))} /></label>
                <label>What to assess<textarea value={criterion.description} maxLength={500} onChange={(event) => setRubricDrafts((current) => ({ ...current, [assignment.id]: (current[assignment.id] || []).map((item, itemIndex) => itemIndex === index ? { ...item, description: event.target.value } : item) }))} /></label>
                <label>Points<input type="number" min="0.01" step="any" value={criterion.maxPoints} onChange={(event) => setRubricDrafts((current) => ({ ...current, [assignment.id]: (current[assignment.id] || []).map((item, itemIndex) => itemIndex === index ? { ...item, maxPoints: event.target.value } : item) }))} /></label>
                {(rubricDrafts[assignment.id] || []).length > 2 && <Button variant="secondary" aria-label={`Remove ${criterion.name || 'criterion'}`} onClick={() => setRubricDrafts((current) => ({ ...current, [assignment.id]: (current[assignment.id] || []).filter((_, itemIndex) => itemIndex !== index) }))}><Trash2 size={14} /></Button>}
              </div>)}
              <div className="assignment-rubric-actions">
                <span>Points assigned: {(rubricDrafts[assignment.id] || []).reduce((total, criterion) => total + (Number(criterion.maxPoints) || 0), 0)} / {assignment.max_score}</span>
                <Button variant="secondary" onClick={() => setRubricDrafts((current) => ({ ...current, [assignment.id]: [...(current[assignment.id] || []), { name: '', description: '', maxPoints: '' }] }))} disabled={(rubricDrafts[assignment.id] || []).length >= 12}><Plus size={14} /> Add criterion</Button>
                <Button variant="secondary" onClick={() => void saveRubric(assignment)} disabled={(rubricDrafts[assignment.id] || []).length < 2}><Check size={14} /> Save rubric</Button>
              </div>
            </section>
            {(reviews[assignment.id] || []).map((submission) => {
              const key = `${assignment.id}:${submission.student_user_id}`
              const draft = reviewDrafts[key] || { score: '', feedback: '' }
              const markDraft = submission.aiMarkDraft
              return <article className="assignment-review-item" key={key}>
                <strong>{submission.display_name || submission.email}</strong><small>{submission.email} · {formattedDate(submission.submitted_at)}</small>
                <p>{submission.content || 'No written response.'}</p>
                {submission.attachments.map((asset) => <a key={asset.id} href={`/api/learning-assets/${asset.id}`} target="_blank" rel="noreferrer">{asset.original_name}</a>)}
                {markDraft && markDraft.status !== 'dismissed' && <section className="assignment-ai-mark-draft">
                  <div className="assignment-ai-heading"><strong>{markDraft.status === 'applied' ? 'Teacher-approved AI draft' : 'AI marking draft · not an official mark'}</strong><span>Suggested {markDraft.draft.suggestedScore}/{assignment.max_score} · {Math.round(markDraft.draft.confidence * 100)}% confidence</span></div>
                  {markDraft.draft.criteria.map((criterion) => <div className="assignment-ai-criterion" key={criterion.criterionId}><strong>{criterion.name}: {criterion.points}/{criterion.maxPoints}</strong><small>{criterion.rationale}</small>{criterion.evidence && <blockquote>“{criterion.evidence}”</blockquote>}</div>)}
                  {markDraft.draft.uncertainties.length > 0 && <p className="assignment-ai-caveat"><ShieldAlert size={14} /> Review carefully: {markDraft.draft.uncertainties.join(' · ')}</p>}
                  <p><strong>Suggested feedback:</strong> {markDraft.draft.feedback}</p>
                  {markDraft.status === 'pending' && <div className="assignment-ai-actions"><Button variant="secondary" onClick={() => useAiMarkDraft(assignment, submission)}>Use suggestions</Button><Button variant="secondary" onClick={() => void dismissAiMarkDraft(assignment, submission)}>Dismiss draft</Button></div>}
                  {markDraft.status === 'applied' && <small>Final teacher-approved score: {markDraft.final_score ?? markDraft.draft.suggestedScore}/{assignment.max_score}. Official marks were saved by the teacher.</small>}
                </section>}
                {submission.attachments.map((asset) => {
                  const ocrKey = `${assignment.id}:${submission.student_user_id}:${asset.id}`
                  const ocrDraft = submission.ocrDrafts.find((item) => item.asset_id === asset.id)
                  return <section className="assignment-ai-controls" key={`ocr-${asset.id}`}>
                    <a href={`/api/learning-assets/${asset.id}`} target="_blank" rel="noreferrer">{asset.original_name} <Download size={12} /></a>
                    <label><input type="checkbox" checked={Boolean(ocrProcessingConsent[ocrKey])} onChange={(event) => setOcrProcessingConsent((current) => ({ ...current, [ocrKey]: event.target.checked }))} /> I confirm institutional policy permits sending this scan to the configured OCR provider.</label>
                    <Button variant="secondary" onClick={() => void requestScriptOcr(assignment, submission, asset)} disabled={!ocrProcessingConsent[ocrKey] || busyOcrKey === ocrKey}>{busyOcrKey === ocrKey ? 'Recognizing…' : ocrDraft ? 'Run OCR again' : 'Recognize handwriting (OCR)'} <ScanLine size={14} /></Button>
                    {ocrDraft && <div className="assignment-ai-manual-note">
                      <strong>OCR transcript · {ocrDraft.status}{ocrDraft.stale ? ' · scan changed; rerun OCR' : ''}</strong>
                      <p>OCR may misread handwriting, symbols, and mathematical notation. Check every page against the original before reviewing.</p>
                      {ocrDraft.pages.map((page, index) => <label key={page.pageNumber}>Page {page.pageNumber}<textarea value={ocrTextDrafts[ocrDraft.id]?.[index] ?? page.text} onChange={(event) => setOcrTextDrafts((current) => {
                        const pages = [...(current[ocrDraft.id] ?? ocrDraft.pages.map((item) => item.text))]
                        pages[index] = event.target.value
                        return { ...current, [ocrDraft.id]: pages }
                      })} disabled={ocrDraft.status === 'dismissed' || ocrDraft.stale} /></label>)}
                      {ocrDraft.status !== 'dismissed' && <div className="assignment-ai-actions">
                        <Button variant="secondary" onClick={() => void reviewScriptOcr(assignment, submission, ocrDraft, 'reviewed')} disabled={ocrDraft.stale}>{ocrDraft.status === 'reviewed' ? 'Save transcript review' : 'Save and review transcript'} <Check size={14} /></Button>
                        {ocrDraft.status === 'pending' && <Button variant="secondary" onClick={() => void reviewScriptOcr(assignment, submission, ocrDraft, 'dismissed')}>Dismiss transcript</Button>}
                      </div>}
                      {ocrDraft.status === 'reviewed' && !ocrDraft.stale && <div className="assignment-ai-controls">
                        <label><input type="checkbox" checked={Boolean(aiProcessingConsent[key])} onChange={(event) => setAiProcessingConsent((current) => ({ ...current, [key]: event.target.checked }))} /> I confirm my institution’s policy permits AI processing of this reviewed transcript.</label>
                        <Button variant="secondary" onClick={() => void generateAiMark(assignment, submission, ocrDraft.id)} disabled={!rubrics[assignment.id] || !aiProcessingConsent[key] || busyMarkKey === key}>{busyMarkKey === key ? 'Preparing draft…' : 'Generate AI marking draft from transcript'} <Zap size={14} /></Button>
                      </div>}
                    </div>}
                  </section>
                })}
                {!submission.attachments.length && submission.content.trim() ? <div className="assignment-ai-controls">
                  <label><input type="checkbox" checked={Boolean(aiProcessingConsent[key])} onChange={(event) => setAiProcessingConsent((current) => ({ ...current, [key]: event.target.checked }))} /> I confirm my institution’s policy permits AI processing, and I checked this response for personal information.</label>
                  <Button variant="secondary" onClick={() => void generateAiMark(assignment, submission)} disabled={!rubrics[assignment.id] || !aiProcessingConsent[key] || busyMarkKey === key}>{busyMarkKey === key ? 'Preparing draft…' : 'Generate AI marking draft'} <Zap size={14} /></Button>
                </div> : !submission.attachments.length && <div className="assignment-ai-manual-note">Empty responses require manual review; AI marking supports text-only work or a reviewed OCR transcript.</div>}
                <div className="assignment-review-form">
                  <label>Score<input type="number" min="0" max={assignment.max_score} step="any" value={draft.score} onChange={(event) => setReviewDrafts((current) => ({ ...current, [key]: { ...draft, score: event.target.value } }))} /></label>
                  <label>Feedback<textarea value={draft.feedback} onChange={(event) => setReviewDrafts((current) => ({ ...current, [key]: { ...draft, feedback: event.target.value } }))} /></label>
                  <Button variant="secondary" onClick={() => void markSubmission(assignment, submission.student_user_id)} disabled={busyMarkKey === key}>{busyMarkKey === key ? 'Saving…' : approvalDraftIds[key] ? 'Save mark and approve draft' : 'Save mark'} <Check size={14} /></Button>
                </div>
              </article>
            })}
            {!reviews[assignment.id]?.length && <div className="connection-hint">No submissions yet.</div>}
          </div>}
          {role === 'student' && assignment.submission_status === 'submitted' ? <div className="assignment-submitted" role="status"><CheckCircle2 size={16} /><span>{assignment.submission_reason === 'time_expired' ? 'Automatically submitted when time expired' : 'Submitted'}{assignment.submitted_at ? ` · ${formattedDate(assignment.submitted_at)}` : ''}{assignment.score !== undefined ? ` · score ${assignment.score}/${assignment.max_score}` : ''}{assignment.feedback ? ` · ${assignment.feedback}` : ''}</span></div> : role === 'student' && assignment.status === 'published' ? <div className="assignment-submit-form">
            {assignment.time_limit_minutes && !assignment.submission_started_at ? <Button onClick={() => void startAssignment(assignment)} disabled={busyAssignmentId === assignment.id}>{busyAssignmentId === assignment.id ? 'Starting…' : 'Start timed assignment'} <Clock3 size={14} /></Button> : <>
              {assignment.time_limit_minutes && assignment.submission_expires_at && <div className={`assignment-countdown ${new Date(assignment.submission_expires_at).getTime() <= clock ? 'expired' : ''}`}>{new Date(assignment.submission_expires_at).getTime() <= clock ? 'Time expired · checking submission status…' : `Time remaining ${Math.floor((new Date(assignment.submission_expires_at).getTime() - clock) / 60000)}:${String(Math.floor(((new Date(assignment.submission_expires_at).getTime() - clock) % 60000) / 1000)).padStart(2, '0')}`} · {draftStatus[assignment.id] || 'Draft autosaves'}</div>}
              <label className="sr-only" htmlFor={`assignment-${assignment.id}`}>Your response for ${assignment.title}</label><textarea id={`assignment-${assignment.id}`} maxLength={100000} value={submissions[assignment.id] || ''} onChange={(event) => { const content = event.target.value; setSubmissions((current) => ({ ...current, [assignment.id]: content })); queueDraftSave(assignment, content, submissionAssets[assignment.id] || []) }} placeholder="Write your response…" />
              <label className="assignment-file-picker">Attach files<input type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md,.csv,.jpg,.jpeg,.png,.webp,.mp4,.mov,.webm" onChange={(event) => void uploadFiles(event, assignment.id)} /></label>
              {(submissionAssets[assignment.id] || []).map((asset) => <span className="assignment-attached-file" key={asset.id}>{asset.original_name}<button type="button" onClick={() => { const next = (submissionAssets[assignment.id] || []).filter((item) => item.id !== asset.id); setSubmissionAssets((current) => ({ ...current, [assignment.id]: next })); queueDraftSave(assignment, submissions[assignment.id] || '', next) }}>Remove</button></span>)}
              <Button onClick={() => void submitAssignment(assignment)} disabled={busyAssignmentId === assignment.id || (!submissions[assignment.id]?.trim() && !(submissionAssets[assignment.id] || []).length) || Boolean(assignment.submission_expires_at && new Date(assignment.submission_expires_at).getTime() <= clock)}>{busyAssignmentId === assignment.id ? 'Submitting…' : 'Submit work'} <Send size={14} /></Button>
            </>}
          </div> : null}
        </article>)}
      </div> : <EmptyState icon={<FileText size={18} />} title="No assignments to show" text={isEducator ? 'Published assignments and drafts for your assigned classes will appear here.' : 'Your instructors’ published assignments appear here when available.'} />}
    </section>
  </>
}

function TeacherAttendancePage({ onNotify }: { onNotify: (message: string, kind?: ToastKind) => void }) {
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [sessionDate, setSessionDate] = useState(() => {
    const now = new Date()
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  })
  const [attendanceSession, setAttendanceSession] = useState<AttendanceSessionRecord | null>(null)
  const [attendanceDrafts, setAttendanceDrafts] = useState<Record<string, AttendanceDraft>>({})
  const [classesLoading, setClassesLoading] = useState(true)
  const [registerLoading, setRegisterLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    API<{ classes: InstitutionClass[] }>('/teacher/classes')
      .then(({ classes: result }) => {
        if (!active) return
        setClasses(result)
        setClassId((current) => result.some((item) => item.id === current) ? current : result[0]?.id || '')
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load assigned classes.') })
      .finally(() => { if (active) setClassesLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!classId || !sessionDate) {
      setAttendanceSession(null)
      setAttendanceDrafts({})
      setRegisterLoading(false)
      return
    }
    let active = true
    setRegisterLoading(true)
    setError('')
    setAttendanceSession(null)
    setAttendanceDrafts({})
    const query = `classId=${encodeURIComponent(classId)}&sessionDate=${encodeURIComponent(sessionDate)}`
    API<{ sessions: AttendanceSessionRecord[] }>(`/attendance/sessions?${query}`)
      .then(async ({ sessions }) => {
        if (!active) return
        const existing = sessions.find((item) => item.class_id === classId && item.session_date === sessionDate)
        if (!existing) return
        const details = await API<{ session: AttendanceSessionRecord; records: Array<AttendanceRecord & { evidence_note: string }> }>(`/attendance/sessions/${existing.id}`)
        if (!active) return
        setAttendanceSession(details.session)
        setAttendanceDrafts(Object.fromEntries(details.records.map((record) => [
          record.student_user_id,
          { status: record.status, note: record.evidence_note || '' },
        ])))
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load the attendance register.') })
      .finally(() => { if (active) setRegisterLoading(false) })
    return () => { active = false }
  }, [classId, sessionDate])

  const selectedClass = classes.find((item) => item.id === classId)
  const students = selectedClass?.students || []
  const recordedCount = students.filter((student) => Boolean(attendanceDrafts[student.student_user_id]?.status)).length
  const updateDraft = (studentId: string, updates: Partial<AttendanceDraft>) => {
    setAttendanceDrafts((current) => ({
      ...current,
      [studentId]: { status: current[studentId]?.status || '', note: current[studentId]?.note || '', ...updates },
    }))
  }
  const openRegister = async () => {
    if (!classId || !sessionDate || saving) return
    setSaving(true)
    setError('')
    try {
      const { session } = await API<{ session: AttendanceSessionRecord }>('/attendance/sessions', request('POST', {
        classId,
        sessionDate,
        title: 'Class attendance',
      }))
      const details = await API<{ session: AttendanceSessionRecord; records: Array<AttendanceRecord & { evidence_note: string }> }>(`/attendance/sessions/${session.id}`)
      setAttendanceSession(details.session)
      setAttendanceDrafts(Object.fromEntries(details.records.map((record) => [
        record.student_user_id,
        { status: record.status, note: record.evidence_note || '' },
      ])))
      onNotify('Attendance register opened. No learners have been marked automatically.', 'success')
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not open the attendance register.'
      setError(message)
      onNotify(message, 'error')
    } finally { setSaving(false) }
  }
  const saveAttendance = async () => {
    if (!attendanceSession || saving) return
    const records = Object.fromEntries(Object.entries(attendanceDrafts)
      .filter(([, draft]) => draft.status)
      .map(([studentId, draft]) => [studentId, { status: draft.status, note: draft.note.trim() || undefined }]))
    if (!Object.keys(records).length) {
      onNotify('Mark at least one learner before saving attendance.', 'error')
      return
    }
    setSaving(true)
    try {
      const result = await API<{ records: Array<AttendanceRecord & { evidence_note: string }> }>(
        `/attendance/sessions/${attendanceSession.id}`,
        request('PATCH', { records }),
      )
      setAttendanceDrafts(Object.fromEntries(result.records.map((record) => [
        record.student_user_id,
        { status: record.status, note: record.evidence_note || '' },
      ])))
      onNotify(`${Object.keys(records).length} attendance record${Object.keys(records).length === 1 ? '' : 's'} saved. Unmarked learners were left unchanged.`, 'success')
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not save attendance.'
      setError(message)
      onNotify(message, 'error')
    } finally { setSaving(false) }
  }

  return <>
    <PageHeading eyebrow="ACADEMIC RECORDS" title="Class attendance" description="Record attendance for your assigned class. Unmarked learners are never assumed present or absent." />
    {error && <div className="form-alert" role="alert">{error}</div>}
    <section className="panel teacher-attendance-panel">
      <div className="teacher-attendance-controls">
        <label>Assigned class<select value={classId} onChange={(event) => setClassId(event.target.value)} disabled={classesLoading || !classes.length}>
          {classesLoading ? <option value="">Loading classes…</option> : classes.map((item) => <option value={item.id} key={item.id}>{item.name}{item.academic_level ? ` · ${item.academic_level}` : ''} · {item.institution_name}</option>)}
        </select></label>
        <label>Register date<input type="date" required value={sessionDate} onChange={(event) => setSessionDate(event.target.value)} /></label>
        <div className="teacher-attendance-actions">
          {!attendanceSession
            ? <Button onClick={() => void openRegister()} disabled={!classId || !sessionDate || registerLoading || saving}>{saving ? 'Opening…' : 'Open attendance register'} <ClipboardCheck size={14} /></Button>
            : <Button onClick={() => void saveAttendance()} disabled={saving || registerLoading || recordedCount === 0}>{saving ? 'Saving…' : `Save ${recordedCount} of ${students.length} records`} <Check size={14} /></Button>}
        </div>
      </div>
      {classesLoading || registerLoading
        ? <div className="connection-hint" role="status">{classesLoading ? 'Loading assigned classes…' : 'Loading this date’s attendance…'}</div>
        : !classes.length
          ? <EmptyState icon={<Users size={20} />} title="No assigned classes" text="An institution administrator must assign a class before you can take attendance." />
          : !attendanceSession
            ? <div className="teacher-attendance-empty"><ClipboardCheck size={20} /><strong>No register exists for this class and date.</strong><span>Open one to begin. Existing attendance is not overwritten.</span></div>
            : students.length
              ? <div className="teacher-attendance-list">
                <div className="teacher-attendance-summary"><strong>{attendanceSession.title}</strong><span>{recordedCount} of {students.length} learners recorded · {sessionDate}</span></div>
                {students.map((student) => {
                  const draft = attendanceDrafts[student.student_user_id] || { status: '', note: '' }
                  return <article className="teacher-attendance-row" key={student.student_user_id}>
                    <div><strong>{student.display_name || 'Student'}</strong><small>{student.academic_level || 'Learner'}</small></div>
                    <label>Status<select value={draft.status} onChange={(event) => updateDraft(student.student_user_id, { status: event.target.value as AttendanceDraft['status'] })}>
                      <option value="">Unmarked</option><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option><option value="excused">Excused</option>
                    </select></label>
                    <label>Note (optional)<input maxLength={1000} value={draft.note} onChange={(event) => updateDraft(student.student_user_id, { note: event.target.value })} placeholder="Brief factual context" /></label>
                  </article>
                })}
              </div>
              : <div className="connection-hint">This class currently has no rostered learners.</div>}
    </section>
  </>
}

function TeacherWorkloadPanel() {
  const [workload, setWorkload] = useState<{ assignedClasses: number; learners: number; submissionsToMark: number; upcomingSessions: number; workloadScore: number; advisory: string } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    API<{ workload: typeof workload }>('/teacher/workload').then(({ workload: result }) => setWorkload(result)).catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load workload summary.'))
  }, [])
  if (error) return <section className="panel portal-note"><span className="eyebrow">WORKLOAD SUMMARY</span><p>{error}</p></section>
  if (!workload) return null
  return <section className="panel teacher-workload-panel"><div className="panel-heading"><div><span className="eyebrow">TEACHING LOAD</span><h3>Workload snapshot</h3></div><ClipboardCheck size={18} /></div><div className="dashboard-role-metrics"><MetricCard icon={<BookOpen size={17} />} label="Assigned classes" value={workload.assignedClasses} note="Current rosters" tint="violet" /><MetricCard icon={<Users size={17} />} label="Learners" value={workload.learners} note="Unique assigned learners" tint="blue" /><MetricCard icon={<ClipboardCheck size={17} />} label="To mark" value={workload.submissionsToMark} note="Submitted work" tint="orange" /><MetricCard icon={<CalendarDays size={17} />} label="Upcoming" value={workload.upcomingSessions} note="Scheduled sessions" tint="green" /></div><p className="config-footnote">{workload.advisory}</p></section>
}

function TeacherProductivityPage({ onNotify }: { onNotify: (message: string, kind?: ToastKind) => void }) {
  type ProductivityTask = { id: string; title: string; details: string; category: string; priority: string; status: 'pending' | 'in_progress' | 'completed' | 'cancelled'; due_at?: string | null; revision: number; class_name?: string }
  type BehaviorRecord = { id: string; student_name: string; class_name: string; category: string; observation: string; follow_up: string; status: string; occurred_at: string }
  type AcademicReport = { id: string; student_name: string; class_name: string; title: string; period: string; summary: string; status: string; snapshot: unknown }
  type QuestionBank = { id: string; title: string; subject_name: string; status: string; item_count: number }
  type QuestionBankItem = { id: string; prompt: string; options: string[]; answer_index: number | null; explanation: string; difficulty: 'easy' | 'medium' | 'hard'; learning_outcome: string }

  const [tasks, setTasks] = useState<ProductivityTask[]>([])
  const [behavior, setBehavior] = useState<BehaviorRecord[]>([])
  const [reports, setReports] = useState<AcademicReport[]>([])
  const [banks, setBanks] = useState<QuestionBank[]>([])
  const [selectedBankId, setSelectedBankId] = useState('')
  const [bankItems, setBankItems] = useState<QuestionBankItem[]>([])
  const [bankItemPrompt, setBankItemPrompt] = useState('')
  const [bankItemOptions, setBankItemOptions] = useState('Option A\nOption B')
  const [bankItemAnswer, setBankItemAnswer] = useState(0)
  const [bankItemDifficulty, setBankItemDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium')
  const [bankItemExplanation, setBankItemExplanation] = useState('')
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [memberships, setMemberships] = useState<InstitutionMembership[]>([])
  const [institutionId, setInstitutionId] = useState('')
  const [classId, setClassId] = useState('')
  const [studentId, setStudentId] = useState('')
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDetails, setTaskDetails] = useState('')
  const [taskCategory, setTaskCategory] = useState('administration')
  const [taskPriority, setTaskPriority] = useState('normal')
  const [taskDue, setTaskDue] = useState('')
  const [behaviorCategory, setBehaviorCategory] = useState('positive')
  const [observation, setObservation] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [period, setPeriod] = useState('')
  const [reportSummary, setReportSummary] = useState('')
  const [bankTitle, setBankTitle] = useState('')
  const [bankSubject, setBankSubject] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [productivity, classResult, access] = await Promise.all([
        API<{ tasks: ProductivityTask[]; behavior: BehaviorRecord[]; reports: AcademicReport[]; questionBanks: QuestionBank[] }>('/teacher/productivity'),
        API<{ classes: InstitutionClass[] }>('/teacher/classes'),
        API<{ memberships: InstitutionMembership[] }>('/access'),
      ])
      setTasks(productivity.tasks)
      setBehavior(productivity.behavior)
      setReports(productivity.reports)
      setBanks(productivity.questionBanks)
      setSelectedBankId((current) => productivity.questionBanks.some((bank) => bank.id === current)
        ? current : productivity.questionBanks[0]?.id || '')
      setClasses(classResult.classes)
      const eligible = access.memberships.filter((item) => ['teacher', 'lecturer', 'tutor'].includes(item.role))
      setMemberships(eligible)
      setInstitutionId((current) => eligible.some((item) => item.institution_id === current) ? current : eligible[0]?.institution_id || '')
      setClassId((current) => classResult.classes.some((item) => item.id === current) ? current : classResult.classes[0]?.id || '')
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load teacher productivity data.')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!selectedBankId) {
      setBankItems([])
      return
    }
    API<{ bank: QuestionBank & { items: QuestionBankItem[] } }>(`/teacher/productivity/question-banks/${encodeURIComponent(selectedBankId)}`)
      .then(({ bank }) => setBankItems(bank.items))
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load question-bank items.'))
  }, [selectedBankId])

  useEffect(() => {
    const selected = classes.find((item) => item.id === classId)
    setStudentId((current) => selected?.students?.some((item) => item.student_user_id === current) ? current : selected?.students?.[0]?.student_user_id || '')
  }, [classId, classes])

  const createTask = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId || !taskTitle.trim() || saving) return
    setSaving(true)
    try {
      await API('/teacher/productivity/tasks', request('POST', {
        institutionId, classId: classId || null, title: taskTitle, details: taskDetails,
        category: taskCategory, priority: taskPriority, dueAt: taskDue || null,
      }))
      setTaskTitle('')
      setTaskDetails('')
      setTaskDue('')
      await load()
      onNotify('Teacher task added.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add this task.') }
    finally { setSaving(false) }
  }

  const updateTask = async (task: ProductivityTask, status: ProductivityTask['status']) => {
    try {
      await API(`/teacher/productivity/tasks/${task.id}`, request('PATCH', { revision: task.revision, status }))
      await load()
      onNotify(status === 'completed' ? 'Task completed.' : 'Task status updated.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update this task.') }
  }

  const saveBehavior = async (event: FormEvent) => {
    event.preventDefault()
    if (!classId || !studentId || !observation.trim() || saving) return
    setSaving(true)
    try {
      await API('/teacher/productivity/behavior', request('POST', {
        classId, studentUserId: studentId, category: behaviorCategory, observation, followUp,
        occurredAt: new Date().toISOString(),
      }))
      setObservation('')
      setFollowUp('')
      await load()
      onNotify('Factual classroom record saved for teacher review.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this record.') }
    finally { setSaving(false) }
  }

  const createReport = async (event: FormEvent) => {
    event.preventDefault()
    if (!classId || !studentId || !period.trim() || saving) return
    setSaving(true)
    try {
      await API('/teacher/productivity/reports', request('POST', {
        classId, studentUserId: studentId, period, summary: reportSummary,
      }))
      setReportSummary('')
      await load()
      onNotify('Evidence-based academic report draft created.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create this report.') }
    finally { setSaving(false) }
  }

  const updateBehavior = async (record: BehaviorRecord, status: 'followed_up' | 'closed') => {
    try {
      await API(`/teacher/productivity/behavior/${record.id}`, request('PATCH', {
        status,
        followUp: record.follow_up,
      }))
      await load()
      onNotify(status === 'closed' ? 'Classroom record closed.' : 'Follow-up recorded.', 'success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this classroom record.')
    }
  }

  const updateReport = async (report: AcademicReport, status: 'reviewed' | 'issued') => {
    try {
      await API(`/teacher/productivity/reports/${report.id}`, request('PATCH', {
        status,
        summary: report.summary,
      }))
      await load()
      onNotify(status === 'issued' ? 'Report marked issued.' : 'Report reviewed.', 'success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this report.')
    }
  }

  const addBankItem = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedBankId || !bankItemPrompt.trim() || saving) return
    const options = bankItemOptions.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
    if (options.length < 2) {
      setError('Objective questions need at least two answer options.')
      return
    }
    setSaving(true)
    try {
      await API(`/teacher/productivity/question-banks/${selectedBankId}/items`, request('POST', {
        prompt: bankItemPrompt,
        options,
        answerIndex: bankItemAnswer,
        explanation: bankItemExplanation,
        difficulty: bankItemDifficulty,
      }))
      setBankItemPrompt('')
      setBankItemExplanation('')
      setSelectedBankId((current) => current)
      await load()
      const { bank } = await API<{ bank: QuestionBank & { items: QuestionBankItem[] } }>(`/teacher/productivity/question-banks/${encodeURIComponent(selectedBankId)}`)
      setBankItems(bank.items)
      onNotify('Question added to the bank.', 'success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add this question.')
    } finally {
      setSaving(false)
    }
  }

  const updateBankStatus = async (bank: QuestionBank, status: 'draft' | 'published' | 'archived') => {
    try {
      await API(`/teacher/productivity/question-banks/${bank.id}`, request('PATCH', { status }))
      await load()
      onNotify(`Question bank ${status}.`, 'success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this question bank.')
    }
  }

  const createBank = async (event: FormEvent) => {
    event.preventDefault()
    if (!institutionId || !bankTitle.trim() || saving) return
    setSaving(true)
    try {
      const { bank } = await API<{ bank: QuestionBank }>('/teacher/productivity/question-banks', request('POST', {
        institutionId, title: bankTitle, subjectName: bankSubject,
      }))
      setBankTitle('')
      setBankSubject('')
      setSelectedBankId(bank.id)
      await load()
      onNotify('Question bank draft created.', 'success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create this question bank.') }
    finally { setSaving(false) }
  }

  const selectedClass = classes.find((item) => item.id === classId)
  return <>
    <PageHeading eyebrow="TEACHER OPERATIONS" title="Productivity and learner records" description="Manage teacher tasks, factual classroom observations, evidence-based report drafts and reusable question-bank containers. Human review is required." />
    {error && <section className="panel form-alert" role="alert">{error}</section>}
    {loading ? <section className="panel teacher-command-state" role="status">Loading your productivity workspace…</section> : <>
      <div className="portal-work-grid">
        <section className="panel workflow-panel">
          <div className="panel-heading"><div><span className="eyebrow">MY WORKLOAD</span><h3>Tasks and deadlines</h3></div><ClipboardCheck size={18} /></div>
          <form className="teacher-studio-form workflow-form" onSubmit={createTask}>
            <label>Institution<select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)}>{memberships.map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}</select></label>
            <label>Class<select value={classId} onChange={(event) => setClassId(event.target.value)}><option value="">No specific class</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="teacher-studio-wide">Task<input value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} maxLength={180} required placeholder="Mark period assessments" /></label>
            <label>Category<select value={taskCategory} onChange={(event) => setTaskCategory(event.target.value)}>{['lesson_preparation','marking','attendance','communication','reporting','professional_development','administration'].map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
            <label>Priority<select value={taskPriority} onChange={(event) => setTaskPriority(event.target.value)}>{['low','normal','high','urgent'].map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label className="teacher-studio-wide">Details<textarea value={taskDetails} onChange={(event) => setTaskDetails(event.target.value)} rows={3} maxLength={3000} /></label>
            <label>Deadline<input type="datetime-local" value={taskDue} onChange={(event) => setTaskDue(event.target.value)} /></label>
            <div><Button type="submit" disabled={saving || !taskTitle.trim()}>{saving ? 'Saving…' : 'Add task'} <Plus size={14} /></Button></div>
          </form>
          <div className="workflow-list">{tasks.map((task) => <article className="workflow-card panel" key={task.id}><div className="workflow-card-heading"><div><span className="eyebrow">{task.category.replaceAll('_', ' ')} · {task.priority}</span><h2>{task.title}</h2></div><span className={`invitation-status ${task.status === 'completed' ? 'invitation-accepted' : 'invitation-pending'}`}>{task.status.replaceAll('_', ' ')}</span></div>{task.details && <p className="workflow-message">{task.details}</p>}<small>{task.class_name || 'General'}{task.due_at ? ` · Due ${formattedDate(task.due_at)}` : ''}</small>{task.status !== 'completed' && <Button variant="secondary" onClick={() => void updateTask(task, 'completed')}><Check size={14} /> Complete</Button>}</article>)}</div>
        </section>
        <aside>
          <section className="panel workflow-panel">
            <div className="panel-heading"><div><span className="eyebrow">CLASSROOM RECORD</span><h3>Factual observation</h3></div><Activity size={18} /></div>
            <form className="teacher-studio-form workflow-form" onSubmit={saveBehavior}>
              <label>Class<select value={classId} onChange={(event) => setClassId(event.target.value)} required>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label>Learner<select value={studentId} onChange={(event) => setStudentId(event.target.value)} required disabled={!selectedClass?.students?.length}>{selectedClass?.students?.length ? selectedClass.students.map((item) => <option key={item.student_user_id} value={item.student_user_id}>{item.display_name || item.email}</option>) : <option value="">No learners in class</option>}</select></label>
              <label>Category<select value={behaviorCategory} onChange={(event) => setBehaviorCategory(event.target.value)}>{['positive','concern','support_needed','follow_up'].map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
              <label className="teacher-studio-wide">Factual observation<textarea value={observation} onChange={(event) => setObservation(event.target.value)} rows={4} maxLength={3000} required placeholder="Record what was observed, without diagnosis or speculation." /></label>
              <label className="teacher-studio-wide">Follow-up (optional)<textarea value={followUp} onChange={(event) => setFollowUp(event.target.value)} rows={3} maxLength={3000} /></label>
              <div className="teacher-studio-wide"><Button type="submit" disabled={saving || !studentId || !observation.trim()}>{saving ? 'Saving…' : 'Save record'} <Check size={14} /></Button></div>
            </form>
          </section>
          <section className="panel workflow-panel">
            <div className="panel-heading"><div><span className="eyebrow">QUESTION BANKS</span><h3>Reusable assessment library</h3></div><Target size={18} /></div>
            <form className="teacher-studio-form workflow-form" onSubmit={createBank}>
              <label className="teacher-studio-wide">Bank title<input value={bankTitle} onChange={(event) => setBankTitle(event.target.value)} maxLength={180} required /></label>
              <label className="teacher-studio-wide">Subject or unit<input value={bankSubject} onChange={(event) => setBankSubject(event.target.value)} maxLength={180} /></label>
              <div className="teacher-studio-wide"><Button type="submit" variant="secondary" disabled={saving || !bankTitle.trim()}>Create draft <Plus size={14} /></Button></div>
            </form>
            {banks.length > 0 && <label className="teacher-studio-wide">Selected bank<select value={selectedBankId} onChange={(event) => setSelectedBankId(event.target.value)}>{banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.title} · {bank.item_count} items</option>)}</select></label>}
            {selectedBankId && <form className="teacher-studio-form workflow-form" onSubmit={addBankItem}>
              <label className="teacher-studio-wide">Question prompt<input value={bankItemPrompt} onChange={(event) => setBankItemPrompt(event.target.value)} maxLength={3000} required /></label>
              <label className="teacher-studio-wide">Answer options (one per line)<textarea value={bankItemOptions} onChange={(event) => setBankItemOptions(event.target.value)} rows={3} maxLength={700} required /></label>
              <label>Correct option index<select value={bankItemAnswer} onChange={(event) => setBankItemAnswer(Number(event.target.value))}>{bankItemOptions.split(/\r?\n/).filter((item) => item.trim()).map((item, index) => <option key={index} value={index}>{index + 1}. {item.trim()}</option>)}</select></label>
              <label>Difficulty<select value={bankItemDifficulty} onChange={(event) => setBankItemDifficulty(event.target.value as 'easy' | 'medium' | 'hard')}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
              <label className="teacher-studio-wide">Explanation<textarea value={bankItemExplanation} onChange={(event) => setBankItemExplanation(event.target.value)} rows={2} maxLength={3000} /></label>
              <div className="teacher-studio-wide"><Button type="submit" disabled={saving || !bankItemPrompt.trim()}>{saving ? 'Adding…' : 'Add question'} <Plus size={14} /></Button></div>
            </form>}
            {banks.map((bank) => <div className="workflow-option-row" key={bank.id}>
              <button className="subtle-link" onClick={() => setSelectedBankId(bank.id)}><strong>{bank.title}</strong></button>
              <small>{bank.subject_name || 'General'} · {bank.item_count} items</small>
              {bank.status !== 'published' && <Button variant="quiet" onClick={() => void updateBankStatus(bank, 'published')}>Publish</Button>}
              {bank.status === 'published' && <Button variant="quiet" onClick={() => void updateBankStatus(bank, 'archived')}>Archive</Button>}
            </div>)}
            {bankItems.length > 0 && <div className="workflow-list">{bankItems.slice(0, 8).map((item) => <article className="workflow-card" key={item.id}><div className="workflow-card-heading"><span className="eyebrow">{item.difficulty}</span><h2>{item.prompt}</h2></div>{item.options.length > 0 && <small>{item.options.map((option, index) => `${index + 1}. ${option}`).join('  ·  ')}</small>}{item.explanation && <p className="workflow-message">{item.explanation}</p>}</article>)}</div>}
          </section>
        </aside>
      </div>
      <div className="portal-work-grid">
        <section className="panel workflow-panel">
          <div className="panel-heading"><div><span className="eyebrow">EVIDENCE-BASED REPORT</span><h3>Create an academic report draft</h3></div><FileText size={18} /></div>
          <form className="teacher-studio-form workflow-form" onSubmit={createReport}>
            <label>Class<select value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Learner<select value={studentId} onChange={(event) => setStudentId(event.target.value)} disabled={!selectedClass?.students?.length}>{selectedClass?.students?.length ? selectedClass.students.map((item) => <option key={item.student_user_id} value={item.student_user_id}>{item.display_name || item.email}</option>) : <option value="">No learners in class</option>}</select></label>
            <label className="teacher-studio-wide">Reporting period<input value={period} onChange={(event) => setPeriod(event.target.value)} maxLength={120} required placeholder="Term 1 2026" /></label>
            <label className="teacher-studio-wide">Teacher summary (optional)<textarea value={reportSummary} onChange={(event) => setReportSummary(event.target.value)} rows={4} maxLength={5000} placeholder="Add your own review of the evidence." /></label>
            <div className="teacher-studio-wide"><Button type="submit" disabled={saving || !studentId || !period.trim()}>{saving ? 'Creating…' : 'Create factual draft'} <FileText size={14} /></Button></div>
          </form>
        </section>
        <section className="panel workflow-panel">
          <div className="panel-heading"><div><span className="eyebrow">REPORT HISTORY</span><h3>Drafts awaiting review</h3></div><ShieldCheck size={18} /></div>
          {reports.length ? reports.map((report) => <article className="workflow-card" key={report.id}>
            <div className="workflow-card-heading"><div><span className="eyebrow">{report.class_name} · {report.student_name}</span><h2>{report.title}</h2></div><span className="invitation-status">{report.status}</span></div>
            <small>{report.period}</small>
            {report.summary && <p className="workflow-message">{report.summary}</p>}
            <small>Evidence snapshot: persisted mastery, attendance and marked submissions.</small>
            {report.status === 'draft' && <Button variant="secondary" onClick={() => void updateReport(report, 'reviewed')}>Mark reviewed <Check size={14} /></Button>}
            {report.status === 'reviewed' && <Button onClick={() => void updateReport(report, 'issued')}>Mark issued <Send size={14} /></Button>}
          </article>) : <p className="connection-hint">No report drafts have been created.</p>}
        </section>
      </div>
      {behavior.length > 0 && <section className="panel workflow-panel"><div className="panel-heading"><div><span className="eyebrow">RECENT OBSERVATIONS</span><h3>Classroom follow-up</h3></div><Users size={18} /></div><div className="workflow-list">{behavior.map((record) => <article className="workflow-card" key={record.id}>
        <div className="workflow-card-heading"><div><span className="eyebrow">{record.class_name} · {record.student_name}</span><h2>{record.category.replaceAll('_', ' ')}</h2></div><time>{formattedDate(record.occurred_at)}</time></div>
        <p className="workflow-message">{record.observation}</p>
        {record.follow_up && <small>Follow-up: {record.follow_up}</small>}
        <span className="invitation-status">{record.status.replaceAll('_', ' ')}</span>
        {record.status === 'open' && <Button variant="secondary" onClick={() => void updateBehavior(record, 'followed_up')}>Record follow-up <ArrowRight size={14} /></Button>}
        {record.status === 'followed_up' && <Button variant="secondary" onClick={() => void updateBehavior(record, 'closed')}>Close record <Check size={14} /></Button>}
      </article>)}</div></section>}
    </>}
  </>
}

function CareerIntelligencePage({ onError }: { onError: (message: string, kind?: ToastKind) => void }) {
  type CareerProfile = { interestsJson: string[]; skillsJson: string[]; preferred_region: string; careerGoalsJson: string[]; availability: string }
  type CareerOpportunity = { id: string; title: string; organization: string; opportunity_type: string; location: string; description: string; source_url: string; source_name: string; expires_at?: string }
  const [opportunities, setOpportunities] = useState<CareerOpportunity[]>([])
  const [interests, setInterests] = useState('')
  const [skills, setSkills] = useState('')
  const [goals, setGoals] = useState('')
  const [region, setRegion] = useState('')
  const [availability, setAvailability] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    Promise.all([API<{ profile: CareerProfile | null }>('/careers/profile'), API<{ opportunities: CareerOpportunity[] }>('/careers/opportunities')])
      .then(([profileResult, opportunityResult]) => {
        setOpportunities(opportunityResult.opportunities)
        if (profileResult.profile) {
          setInterests(profileResult.profile.interestsJson.join(', ')); setSkills(profileResult.profile.skillsJson.join(', ')); setGoals(profileResult.profile.careerGoalsJson.join(', ')); setRegion(profileResult.profile.preferred_region); setAvailability(profileResult.profile.availability)
        }
      }).catch((reason) => onError(reason instanceof Error ? reason.message : 'Could not load career information.', 'error')).finally(() => setLoading(false))
  }, [onError])
  const saveProfile = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await API('/careers/profile', request('PUT', { interests: interests.split(',').map((item) => item.trim()).filter(Boolean), skills: skills.split(',').map((item) => item.trim()).filter(Boolean), goals: goals.split(',').map((item) => item.trim()).filter(Boolean), preferredRegion: region, availability }))
      onError('Career and skills profile saved.', 'success')
    } catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not save career profile.', 'error') } finally { setSaving(false) }
  }
  return <><PageHeading eyebrow="CAREER & PATHWAYS" title="Career intelligence" description="Connect your interests and skills to verified institution opportunities. Vester does not fabricate openings or guarantee outcomes." /><div className="career-intelligence-grid"><section className="panel"><div className="panel-heading"><div><span className="eyebrow">YOUR PROFILE</span><h3>Interests and goals</h3></div><Briefcase size={18} /></div>{loading ? <p>Loading career profile…</p> : <form className="career-profile-form" onSubmit={(event) => void saveProfile(event)}><label>Interests<input value={interests} onChange={(event) => setInterests(event.target.value)} placeholder="Biology, coding, engineering" /></label><label>Skills<input value={skills} onChange={(event) => setSkills(event.target.value)} placeholder="Data analysis, communication" /></label><label>Career goals<input value={goals} onChange={(event) => setGoals(event.target.value)} placeholder="Engineer, researcher, teacher" /></label><label>Preferred region<input value={region} onChange={(event) => setRegion(event.target.value)} placeholder="Nairobi, Kenya or remote" /></label><label>Availability<input value={availability} onChange={(event) => setAvailability(event.target.value)} placeholder="Weekends, holidays, 10 hours weekly" /></label><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save career profile'} <Check size={14} /></Button></form>}</section><section className="panel"><div className="panel-heading"><div><span className="eyebrow">VERIFIED OPPORTUNITIES</span><h3>Available programmes</h3></div><Target size={18} /></div>{opportunities.length ? <div className="career-opportunity-list">{opportunities.map((item) => <article key={item.id}><div><strong>{item.title}</strong><small>{item.organization} · {item.opportunity_type} · {item.location || 'Location not stated'}</small></div>{item.description && <p>{item.description}</p>}<div className="career-opportunity-meta">{item.source_name && <span>Source: {item.source_name}</span>} {item.expires_at && <span>Expires {formattedDate(item.expires_at)}</span>}</div>{item.source_url && <a className="button-secondary" href={item.source_url} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={14} /></a>}</article>)}</div> : <div className="empty-state">No published opportunities are available to this account yet.</div>}</section></div></>
}

function ProjectsResearchPage({ memberships, onError }: { memberships: InstitutionMembership[]; onError: (message: string, kind?: ToastKind) => void }) {
  const [entries, setEntries] = useState<LearnerPortfolioEntry[]>([])
  const [invitations, setInvitations] = useState<Array<{ portfolio_id: string; title: string; owner_name: string; owner_email: string }>>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [reflection, setReflection] = useState('')
  const [prototypeHtml, setPrototypeHtml] = useState('')
  const [researchQuestion, setResearchQuestion] = useState('')
  const [researchAnswer, setResearchAnswer] = useState('')
  const [researching, setResearching] = useState(false)
  const [institutionId, setInstitutionId] = useState(() => memberships.find((item) => item.role === 'student')?.institution_id || '')
  const [revisionDrafts, setRevisionDrafts] = useState<Record<string, { title: string; description: string; reflection: string }>>({})
  const [portfolioDrafts, setPortfolioDrafts] = useState<Record<string, PortfolioDraft>>({})
  const [assets, setAssets] = useState<LearningAsset[]>([])
  const [inviteEmails, setInviteEmails] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    try {
      const [result, incoming] = await Promise.all([
        API<{ portfolios: LearnerPortfolioEntry[] }>('/portfolios'),
        API<{ invitations: typeof invitations }>('/portfolio-invitations'),
      ])
      setEntries(result.portfolios)
      setInvitations(incoming.invitations)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load your project portfolio.')
    } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 8000)
    return () => window.clearInterval(timer)
  }, [])
  const uploadFiles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length) return
    if (assets.length + files.length > 20) { onError('A project can include up to 20 files.', 'error'); return }
    setUploading(true)
    try {
      const results = await Promise.allSettled(files.map(uploadLearningAsset))
      const uploaded = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
      setAssets((current) => [...current, ...uploaded])
      const failedCount = results.filter((result) => result.status === 'rejected').length
      if (failedCount) throw new Error(`${failedCount} file${failedCount === 1 ? '' : 's'} could not be uploaded. Successful uploads were kept.`)
    }
    catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not upload project evidence.', 'error') }
    finally { setUploading(false) }
  }
  const submit = async (publish: boolean) => {
    if (!title.trim() || saving) return
    setSaving(true)
    try {
      await API('/portfolios', request('POST', { title, description, reflection, prototypeHtml, institutionId: institutionId || undefined, assetIds: assets.map((asset) => asset.id), submit: publish }))
      setTitle('')
      setDescription('')
      setReflection('')
      setPrototypeHtml('')
      setAssets([])
      await load()
      onError(publish ? 'Project evidence submitted to your portfolio.' : 'Project evidence saved as a draft.', 'success')
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Could not submit this project.')
    } finally { setSaving(false) }
  }
  const invite = async (entry: LearnerPortfolioEntry) => {
    const email = inviteEmails[entry.id]?.trim()
    if (!email) return
    try {
      await API(`/portfolios/${entry.id}/invitations`, request('POST', { email }))
      setInviteEmails((current) => ({ ...current, [entry.id]: '' }))
      await load()
      onError('Project invitation sent.', 'success')
    } catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not invite this collaborator.', 'error') }
  }
  const respondToInvitation = async (portfolioId: string, status: 'accepted' | 'declined') => {
    try {
      await API(`/portfolio-invitations/${portfolioId}`, request('PATCH', { status }))
      await load()
      onError(status === 'accepted' ? 'Project invitation accepted.' : 'Project invitation declined.', 'success')
    } catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not update this invitation.', 'error') }
  }
  const resubmitRevision = async (entry: LearnerPortfolioEntry) => {
    const revision = revisionDrafts[entry.id] || { title: entry.title, description: entry.description, reflection: entry.reflection }
    try {
      await API(`/portfolios/${entry.id}`, request('PATCH', { ...revision, submit: true }))
      setRevisionDrafts((current) => { const next = { ...current }; delete next[entry.id]; return next })
      await load()
      onError('Revised project evidence was resubmitted for teacher review.', 'success')
    } catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not resubmit this project.', 'error') }
  }
  const researchWithAi = async () => {
    if (!researchQuestion.trim() || researching) return
    setResearching(true)
    try {
      const result = await API<{ answer: string }>('/companion/answer', request('POST', { question: researchQuestion.trim() }))
      setResearchAnswer(result.answer)
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Could not research this question.', 'error')
    } finally { setResearching(false) }
  }
  const attachVisualReference = (resource: VisualResource) => {
    const citation = visualResourceCitation(resource)
    const nextDescription = `${description}${description ? '\n\n' : ''}${citation}`
    if (nextDescription.length > 4000) {
      onError('This project description is full. Shorten it before adding another visual reference.', 'error')
      return
    }
    setDescription(nextDescription)
  }
  const savePortfolioChanges = async (entry: LearnerPortfolioEntry) => {
    const changes = portfolioDrafts[entry.id]
    if (!changes) return
    try {
      await API(`/portfolios/${entry.id}`, request('PATCH', changes))
      setPortfolioDrafts((current) => { const next = { ...current }; delete next[entry.id]; return next })
      await load()
      onError('Shared project changes saved.', 'success')
    } catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not save shared project changes.', 'error') }
  }
  const updatePortfolioDraft = (entry: LearnerPortfolioEntry, field: keyof PortfolioDraft, value: string) => {
    setPortfolioDrafts((current) => ({
      ...current,
      [entry.id]: {
        title: current[entry.id]?.title ?? entry.title,
        description: current[entry.id]?.description ?? entry.description,
        reflection: current[entry.id]?.reflection ?? entry.reflection,
        prototypeHtml: current[entry.id]?.prototypeHtml ?? entry.prototype_html ?? '',
        [field]: value,
      },
    }))
  }
  return <>
    <PageHeading eyebrow="PROJECTS & RESEARCH" title="Project portfolio" description="Capture project work and reflect on what you learned. Entries are saved to your learner portfolio; they do not automatically change grades or official academic records." />
    <section className="panel project-entry-panel">
      <div className="panel-heading"><div><span className="eyebrow">ADD EVIDENCE</span><h3>Share a project or research activity</h3></div><Brain size={18} /></div>
      <form className="project-entry-form" onSubmit={(event) => { event.preventDefault(); void submit(true) }}>
        <label>Project title<input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Renewable energy field study" /></label>
        <label>What did you work on?<textarea maxLength={4000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the question, project, methods, or contribution." /></label>
        <label>Reflection<textarea maxLength={10000} value={reflection} onChange={(event) => setReflection(event.target.value)} placeholder="What did you learn? What would you improve next time?" /></label>
        <section className="portfolio-research-tools"><label>Research question<input maxLength={1000} value={researchQuestion} onChange={(event) => setResearchQuestion(event.target.value)} placeholder="What do you need to investigate?" /></label><Button type="button" variant="secondary" disabled={!researchQuestion.trim() || researching} onClick={() => void researchWithAi()}>{researching ? 'Researching…' : 'Research with AI'} <Brain size={14} /></Button>{researchAnswer && <div className="portfolio-research-answer"><p>{researchAnswer}</p><Button type="button" variant="quiet" onClick={() => setDescription((current) => `${current}${current ? '\n\n' : ''}AI research notes:\n${researchAnswer}`)}>Add research to description <ArrowRight size={13} /></Button></div>}</section>
        <div className="portfolio-visual-resources"><VisualResourceBrowser api={API} buttonLabel="Add source to project" onSelect={attachVisualReference} /></div>
        <label>Website prototype HTML<textarea className="portfolio-code-editor" maxLength={50000} value={prototypeHtml} onChange={(event) => setPrototypeHtml(event.target.value)} placeholder="Paste or write a self-contained HTML/CSS/JavaScript prototype to preview it." /></label>
        {prototypeHtml.trim() && <div className="portfolio-preview"><div className="portfolio-preview-heading"><strong>Live preview</strong><span>Isolated from your account and network</span></div><iframe title="Website prototype preview" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={portfolioPreviewDocument(prototypeHtml)} /></div>}
        {memberships.some((item) => item.role === 'student') && <label>Institution for teacher review<select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)}><option value="">Keep this portfolio private</option>{memberships.filter((item) => item.role === 'student').map((item) => <option key={item.institution_id} value={item.institution_id}>{item.institution_name}</option>)}</select></label>}
        <div className="project-upload-controls"><label>Upload files, photos, or videos<input type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md,.csv,.jpg,.jpeg,.png,.webp,.mp4,.mov,.webm" onChange={(event) => void uploadFiles(event)} /></label><label>Take a photo<input type="file" accept="image/*" capture="environment" onChange={(event) => void uploadFiles(event)} /></label></div>
        {assets.length > 0 && <div className="portfolio-asset-grid">{assets.map((asset) => <div key={asset.id}><a href={`/api/learning-assets/${asset.id}`} target="_blank" rel="noreferrer">{asset.media_type.startsWith('image/') ? <img src={`/api/learning-assets/${asset.id}`} alt={asset.original_name} /> : asset.media_type.startsWith('video/') ? <video src={`/api/learning-assets/${asset.id}`} controls /> : <FileText size={22} />}</a><span>{asset.original_name}</span><button type="button" onClick={() => setAssets((current) => current.filter((item) => item.id !== asset.id))}>Remove</button></div>)}</div>}
        <div className="project-entry-actions"><Button type="button" variant="secondary" disabled={saving || uploading || !title.trim()} onClick={() => void submit(false)}>{saving ? 'Saving…' : 'Save draft'} <FileText size={14} /></Button><Button type="submit" disabled={saving || uploading || !title.trim()}>{saving ? 'Submitting…' : 'Submit to my portfolio'} <ArrowRight size={14} /></Button></div>
      </form>
    </section>
    {invitations.length > 0 && <section className="panel project-invitations"><div className="panel-heading"><div><span className="eyebrow">COLLABORATION</span><h3>Project invitations</h3></div><Users size={18} /></div>{invitations.map((invitation) => <div className="project-invitation-row" key={invitation.portfolio_id}><span><strong>{invitation.title}</strong><small>Invited by {invitation.owner_name || invitation.owner_email}</small></span><Button variant="secondary" onClick={() => void respondToInvitation(invitation.portfolio_id, 'accepted')}>Accept</Button><Button variant="quiet" onClick={() => void respondToInvitation(invitation.portfolio_id, 'declined')}>Decline</Button></div>)}</section>}
    <section className="panel project-portfolio-panel">
      <div className="panel-heading"><div><span className="eyebrow">YOUR SUBMISSIONS</span><h3>Portfolio evidence</h3></div><FileText size={18} /></div>
      {error && <div className="form-alert" role="alert">{error}</div>}
      {loading ? <div className="connection-hint">Loading your portfolio…</div> : entries.length ? <div className="project-entry-list">{entries.map((entry) => <article className="project-entry-item" key={entry.id}>
        <div><h4>{entry.title}{entry.owner_name && !entry.is_owner ? ` · shared by ${entry.owner_name}` : ''}</h4><p><LinkifiedText text={entry.description || 'No project description added.'} /></p>{entry.reflection && <blockquote><LinkifiedText text={entry.reflection} /></blockquote>}
          {entry.assets?.length ? <div className="portfolio-asset-grid">{entry.assets.map((asset) => <div key={asset.id}><a href={`/api/learning-assets/${asset.id}`} target="_blank" rel="noreferrer">{asset.media_type.startsWith('image/') ? <img src={`/api/learning-assets/${asset.id}`} alt={asset.original_name} /> : asset.media_type.startsWith('video/') ? <video src={`/api/learning-assets/${asset.id}`} controls /> : <FileText size={22} />}</a><span>{asset.original_name}</span></div>)}</div> : null}
          {entry.collaborators?.length ? <div className="portfolio-collaborators"><strong>Collaborators</strong>{entry.collaborators.map((person) => <span key={person.user_id}>{person.display_name || person.email} · {person.status}</span>)}</div> : null}
          {entry.collaborators?.some((person) => person.status === 'accepted') && <details className="portfolio-shared-editor"><summary>Edit shared project</summary><label>Project title<input maxLength={180} value={portfolioDrafts[entry.id]?.title ?? entry.title} onChange={(event) => updatePortfolioDraft(entry, 'title', event.target.value)} /></label><label>Project description<textarea maxLength={4000} value={portfolioDrafts[entry.id]?.description ?? entry.description} onChange={(event) => updatePortfolioDraft(entry, 'description', event.target.value)} /></label><label>Reflection<textarea maxLength={10000} value={portfolioDrafts[entry.id]?.reflection ?? entry.reflection} onChange={(event) => updatePortfolioDraft(entry, 'reflection', event.target.value)} /></label><label>Website prototype HTML<textarea className="portfolio-code-editor" maxLength={50000} value={portfolioDrafts[entry.id]?.prototypeHtml ?? entry.prototype_html ?? ''} onChange={(event) => updatePortfolioDraft(entry, 'prototypeHtml', event.target.value)} /></label>{(portfolioDrafts[entry.id]?.prototypeHtml ?? entry.prototype_html ?? '').trim() && <div className="portfolio-preview"><div className="portfolio-preview-heading"><strong>Live preview</strong><span>Isolated from your account and network</span></div><iframe title={`${entry.title} website prototype preview`} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={portfolioPreviewDocument(portfolioDrafts[entry.id]?.prototypeHtml ?? entry.prototype_html ?? '')} /></div>}<Button type="button" disabled={!portfolioDrafts[entry.id]} onClick={() => void savePortfolioChanges(entry)}>Save shared changes <Check size={14} /></Button></details>}
              {entry.latest_review_feedback && <p className="connection-hint"><strong>Teacher feedback:</strong> {entry.latest_review_feedback}</p>}
              {entry.status === 'needs_revision' && entry.is_owner === 1 && <div className="workflow-student-submit">
                <label>Revise title<input maxLength={180} value={revisionDrafts[entry.id]?.title ?? entry.title} onChange={(event) => setRevisionDrafts((current) => ({ ...current, [entry.id]: { title: event.target.value, description: current[entry.id]?.description ?? entry.description, reflection: current[entry.id]?.reflection ?? entry.reflection } }))} /></label>
                <label>Revise project description<textarea maxLength={4000} value={revisionDrafts[entry.id]?.description ?? entry.description} onChange={(event) => setRevisionDrafts((current) => ({ ...current, [entry.id]: { title: current[entry.id]?.title ?? entry.title, description: event.target.value, reflection: current[entry.id]?.reflection ?? entry.reflection } }))} /></label>
                <label>Revise reflection<textarea maxLength={10000} value={revisionDrafts[entry.id]?.reflection ?? entry.reflection} onChange={(event) => setRevisionDrafts((current) => ({ ...current, [entry.id]: { title: current[entry.id]?.title ?? entry.title, description: current[entry.id]?.description ?? entry.description, reflection: event.target.value } }))} /></label>
                <Button onClick={() => void resubmitRevision(entry)}>Resubmit for review <Send size={14} /></Button>
              </div>}
          {entry.is_owner && <form className="project-invite-form" onSubmit={(event) => { event.preventDefault(); void invite(entry) }}><label>Invite a student<input type="email" required value={inviteEmails[entry.id] || ''} onChange={(event) => setInviteEmails((current) => ({ ...current, [entry.id]: event.target.value }))} placeholder="Friend’s account email" /></label><Button type="submit" variant="secondary">Invite <UserPlus size={14} /></Button></form>}
        </div>
        <span className={`project-entry-status status-${entry.status}`}>{entry.status.replaceAll('_', ' ')}</span>
      </article>)}</div> : <EmptyState icon={<Brain size={18} />} title="Your project work will appear here" text="Add a project above to keep a record of what you explored and learned." />}
    </section>
  </>
}

const money = (minor: number, currency = 'KES') => `${currency} ${(minor / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
const paymentStatusLabel = (status: BillingPayment['status']) => status.charAt(0).toUpperCase() + status.slice(1)

function BillingPage({ initialTab, memberships, onError }: { initialTab: 'statement' | 'payment'; memberships: InstitutionMembership[]; onError: (message: string) => void }) {
  const [data, setData] = useState<BillingOverview | null>(null)
  const [subscription, setSubscription] = useState<SubscriptionData | null>(null)
  const [institutionId, setInstitutionId] = useState(() => memberships.find((item) => item.role === 'student' || item.role === 'parent')?.institution_id || '')
  const [selectedAccount, setSelectedAccount] = useState('')
  const [feeAmount, setFeeAmount] = useState('')
  const [selectedPlanId, setSelectedPlanId] = useState('')
  const [phone, setPhone] = useState('')
  const [tab, setTab] = useState<'statement' | 'payment' | 'history' | 'receipts' | 'plans'>(initialTab)
  const [submitting, setSubmitting] = useState(false)
  const [review, setReview] = useState(false)
  const [feeReview, setFeeReview] = useState(false)
  const billingMemberships = memberships.filter((item) => item.role === 'student' || item.role === 'parent')
  const feeAccount = data?.accounts.find((account) => account.id === selectedAccount)
  const feeOutstandingMinor = feeAccount ? Math.max(0, feeAccount.assessed_minor - feeAccount.paid_minor) : 0
  const load = async () => {
    try {
      const billingPath = institutionId ? `/billing/overview?institutionId=${encodeURIComponent(institutionId)}` : '/billing/overview'
      const [result, subscriptionResult] = await Promise.all([API<BillingOverview>(billingPath), API<SubscriptionData>('/subscription')])
      setData(result)
      setSubscription(subscriptionResult)
      if (!result.accounts.some((account) => account.id === selectedAccount)) setSelectedAccount(result.accounts[0]?.id || '')
      if (!selectedPlanId) {
        const availablePlan = subscriptionResult.plans.find((plan) => plan.id !== 'plan-free' && plan.id !== subscriptionResult.entitlement?.plan_id)
          || subscriptionResult.plans.find((plan) => plan.id !== 'plan-free')
        if (availablePlan) setSelectedPlanId(availablePlan.id)
      }
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not load billing information.') }
  }
  useEffect(() => { void load() }, [institutionId])
  const hasPendingFeePayments = Boolean(data?.payments.some((payment) => ['pending', 'processing'].includes(payment.status)))
  useEffect(() => {
    if (!hasPendingFeePayments) return
    let active = true
    const refreshPaymentStatus = async () => {
      try {
        const path = institutionId ? `/billing/overview?institutionId=${encodeURIComponent(institutionId)}` : '/billing/overview'
        const result = await API<BillingOverview>(path)
        if (active) setData(result)
      } catch (error) {
        if (active) onError(error instanceof Error ? error.message : 'Could not refresh payment status.')
      }
    }
    const timer = window.setInterval(() => { void refreshPaymentStatus() }, 5000)
    window.addEventListener('focus', refreshPaymentStatus)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshPaymentStatus)
    }
  }, [institutionId, hasPendingFeePayments, onError])
  useEffect(() => {
    if (feeAccount) setFeeAmount((feeOutstandingMinor / 100).toFixed(2))
  }, [selectedAccount, data])
  const outstanding = data?.totalOutstandingMinor || 0
  const lifecycle = subscription?.entitlement
  const institutionCoverage = subscription?.institutionCoverage || []
  const subscriptionExpiry = lifecycle?.state === 'TRIAL_ACTIVE' ? lifecycle.trial_ends_at : lifecycle?.state === 'GRACE_PERIOD' ? lifecycle.grace_ends_at : lifecycle?.period_ends_at
  const daysRemaining = subscriptionExpiry ? Math.max(0, Math.ceil((new Date(`${subscriptionExpiry.replace(' ', 'T')}Z`).getTime() - Date.now()) / 86400000)) : 0
  const subscribe = async (planId: string) => {
    setSubmitting(true)
    try {
      await API('/subscription/checkout', request('POST', { planId, phoneNumber: phone, idempotencyKey: crypto.randomUUID() }))
      setReview(false)
      await load()
      onError('M-PESA subscription prompt initiated. Access updates after Safaricom verifies the payment.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not initiate subscription payment.') }
    finally { setSubmitting(false) }
  }
  const payInstitutionFee = async () => {
    if (!feeAccount || !institutionId) return
    setSubmitting(true)
    try {
      await API(`/billing/payments?institutionId=${encodeURIComponent(institutionId)}`, request('POST', {
        feeAccountId: feeAccount.id,
        feeCategoryId: feeAccount.fee_category_id,
        amountMinor: Math.round(Number(feeAmount) * 100),
        phoneNumber: phone,
        idempotencyKey: crypto.randomUUID(),
      }))
      setFeeReview(false)
      await load()
      onError('Institution bill payment prompt sent. The balance updates after Safaricom verifies payment.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not initiate this bill payment.') }
    finally { setSubmitting(false) }
  }
  const selectPlan = (planId: string) => {
    setSelectedPlanId(planId)
    setReview(false)
    setTab('payment')
  }
  const selectedPlan = subscription?.plans.find((plan) => plan.id === selectedPlanId)
  const toggleAutoRenew = async () => {
    try {
      const result = await API<{ entitlement: SubscriptionLifecycle }>('/subscription/preferences', request('PATCH', { autoRenew: !Boolean(lifecycle?.auto_renew) }))
      setSubscription((current) => current ? { ...current, entitlement: result.entitlement } : current)
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not update renewal preference.') }
  }
  return <><PageHeading eyebrow="BILLING & PAYMENTS" title="Fees, payments and subscriptions" description="Review your institution fee statement, manage VESTER access, pay securely with M-PESA, and track verified transactions." />
    {billingMemberships.length > 0 && <label className="billing-institution-select"><span>Institution fee account</span><select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)}>{billingMemberships.map((membership) => <option key={membership.institution_id} value={membership.institution_id}>{membership.institution_name}</option>)}</select></label>}
    {lifecycle && <section className="panel subscription-status-card"><div><span className="eyebrow">VESTER ACCESS</span><h3>{lifecycle.plan_name || 'VESTER FREE'} · {lifecycle.state.replaceAll('_', ' ')}</h3><p>{lifecycle.state === 'GRACE_PERIOD' ? `AI activities are paused. Payment grace window: ${daysRemaining} day${daysRemaining === 1 ? '' : 's'} remaining.` : subscriptionExpiry ? `${daysRemaining} day${daysRemaining === 1 ? '' : 's'} remaining · expires ${formattedDate(subscriptionExpiry)}` : 'Choose a plan to continue using AI learning services.'}</p></div><div className="subscription-status-actions"><label className="renew-toggle"><input type="checkbox" checked={Boolean(lifecycle.auto_renew)} onChange={() => void toggleAutoRenew()} /> Auto-renew with my consent</label>{institutionCoverage.length === 0 && lifecycle.state !== 'ACTIVE' && lifecycle.state !== 'TRIAL_ACTIVE' && <Button onClick={() => setTab('plans')}>Renew access <ArrowRight size={15} /></Button>}</div></section>}
    {institutionCoverage.map((coverage) => <section className="panel institution-coverage-note" key={coverage.institution_id}><CheckCircle2 size={18} /><div><strong>Your institution is paying for your teacher access</strong><span>{coverage.institution_name} · {coverage.plan_name} · access through {formattedDate(coverage.ends_at)}. You do not need to buy an individual plan while this seat is active.</span></div></section>)}
    {lifecycle?.state === 'TRIAL_ACTIVE' && <section className="panel billing-access-note"><CheckCircle2 size={18} /><div><strong>AI-generated services are available during your 30-day free plan</strong><span>Your free period begins after email verification. After 30 days, AI-generated activities pause until you activate a paid plan. Institution fees remain available throughout.</span></div><Button variant="secondary" onClick={() => setTab('payment')}>Pay fees <ArrowRight size={15} /></Button></section>}
    <div className="billing-summary"><MetricCard icon={<CreditCard size={17} />} label="Outstanding balance" value={money(outstanding)} note={`For ${data?.institution.institution_name || 'this institution'}`} tint="rose" /><MetricCard icon={<CheckCircle2 size={17} />} label="Verified payments" value={data?.payments.filter((item) => item.status === 'successful').length || 0} note="Successful transactions" tint="mint" /><MetricCard icon={<Clock3 size={17} />} label="Awaiting confirmation" value={data?.payments.filter((item) => ['pending', 'processing'].includes(item.status)).length || 0} note="Safaricom callbacks pending" tint="amber" /></div>
    <div className="billing-tabs">{[['statement', 'Fee statement'], ['payment', 'Make a payment'], ['history', 'Payment history'], ['receipts', 'Invoices & receipts'], ['plans', 'Payment plans']].map(([value, label]) => <button key={value} className={tab === value ? 'billing-tab-active' : ''} onClick={() => setTab(value as typeof tab)}>{label}</button>)}</div>
    {tab === 'statement' && <section className="panel billing-panel"><div className="panel-heading"><div><span className="eyebrow">FEE STATEMENT</span><h3>{data?.institution.institution_name || 'Institution account'}</h3></div><span className="portal-badge">Tenant-isolated</span></div><div className="billing-table">{data?.accounts.map((item) => <div className="billing-row" key={item.id}><span><strong>{item.category_name}</strong><small>{item.description}{item.due_at ? ` · Due ${formattedDate(item.due_at)}` : ''}</small></span><span><strong>{money(Math.max(0, item.assessed_minor - item.paid_minor), item.currency)}</strong><small>Outstanding of {money(item.assessed_minor, item.currency)}</small></span><Button variant="secondary" onClick={() => { setSelectedAccount(item.id); setTab('payment') }}>Pay this fee</Button></div>)}</div>{!data?.accounts.length && <div className="empty-state">No bills have been posted to this institution account yet.</div>}</section>}
    {tab === 'payment' && <section className="panel billing-panel"><div className="panel-heading"><div><span className="eyebrow">INSTITUTION MONTHLY BILL</span><h3>Pay a posted bill</h3></div><CreditCard size={18} /></div>{feeAccount ? <div className="billing-form"><label>Bill<select value={selectedAccount} onChange={(event) => setSelectedAccount(event.target.value)}>{data?.accounts.map((account) => <option key={account.id} value={account.id}>{account.category_name} · {money(Math.max(0, account.assessed_minor - account.paid_minor), account.currency)} due</option>)}</select></label><div className="selected-bill"><span><small>{feeAccount.description}{feeAccount.due_at ? ` · Due ${formattedDate(feeAccount.due_at)}` : ''}</small><strong>{feeAccount.category_name}</strong></span><strong>{money(feeOutstandingMinor, feeAccount.currency)}<small> outstanding</small></strong></div><label>Amount to pay<input type="number" min="0.01" max={(feeOutstandingMinor / 100).toFixed(2)} step="0.01" value={feeAmount} onChange={(event) => setFeeAmount(event.target.value)} inputMode="decimal" /></label><label>M-PESA phone number<input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712 345 678 or 0112 345 678" inputMode="tel" /></label><div className="billing-security"><ShieldCheck size={17} /><span>Safaricom will request your M-PESA PIN through the official STK prompt. VESTER never asks for your PIN.</span></div><Button onClick={() => setFeeReview(true)} disabled={feeOutstandingMinor <= 0 || !phone || !Number.isFinite(Number(feeAmount)) || Number(feeAmount) <= 0}>Review institution bill <ArrowRight size={15} /></Button></div> : <EmptyState icon={<CreditCard size={20} />} title="No posted institution bill" text="Your institution has not posted a bill to this account yet." />}</section>}
    {tab === 'payment' && <section className="panel billing-panel"><div className="panel-heading"><div><span className="eyebrow">MONTHLY VESTER BILL</span><h3>Set your monthly plan</h3></div><span className="portal-badge">No registration fee</span></div><p className="billing-help">Choose one monthly VESTER plan. You will pay only the selected plan amount: KES 100, KES 150 or KES 200. Institutional registration and tuition fees are not included here.</p><div className="billing-form"><label>Monthly plan<select value={selectedPlanId} onChange={(event) => setSelectedPlanId(event.target.value)}>{subscription?.plans.filter((plan) => plan.id !== 'plan-free').map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {money(plan.amount_minor, plan.currency)} per month</option>)}</select></label>{selectedPlan && <div className="selected-bill"><span><small>Selected bill</small><strong>{selectedPlan.name}</strong></span><strong>{money(selectedPlan.amount_minor, selectedPlan.currency)}<small> / month</small></strong></div>}<label>M-PESA phone number<input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712 345 678 or 0112 345 678" inputMode="tel" /></label><div className="billing-security"><ShieldCheck size={17} /><span>VESTER never requests or stores your M-PESA PIN. Safaricom will request it through the official STK prompt.</span></div><Button onClick={() => setReview(true)} disabled={!selectedPlan || !phone}>Review selected bill <ArrowRight size={15} /></Button></div></section>}
    {tab === 'history' && <section className="panel billing-panel"><div className="panel-heading"><div><span className="eyebrow">PAYMENT HISTORY</span><h3>Transactions</h3></div></div><div className="billing-table">{data?.payments.map((item) => <div className="billing-row" key={item.id}><span><strong>{item.category_name}</strong><small>{item.payment_reference} · {formattedDate(item.created_at)}</small></span><span><strong>{money(item.amount_minor, item.currency)}</strong><small className={`payment-status status-${item.status}`}>{paymentStatusLabel(item.status)}{item.failure_reason ? ` · ${item.failure_reason}` : ''}</small></span>{item.status === 'successful' && item.receipt_number ? <a className="button-secondary billing-download" href={`/api/billing/payments/${item.id}/receipt`}>Download receipt</a> : <span className="billing-state-action">Awaiting update</span>}</div>)}</div></section>}
    {tab === 'receipts' && <section className="panel billing-panel"><div className="panel-heading"><div><span className="eyebrow">INVOICES & RECEIPTS</span><h3>Verified documents</h3></div></div><div className="billing-table">{data?.payments.filter((item) => item.status === 'successful').map((item) => <div className="billing-row" key={item.id}><span><strong>{item.receipt_number || item.payment_reference}</strong><small>{item.category_name} · {formattedDate(item.completed_at || item.created_at)}</small></span><strong>{money(item.amount_minor, item.currency)}</strong><a className="button-secondary billing-download" href={`/api/billing/payments/${item.id}/receipt`}>Download PDF</a></div>)}</div></section>}
    {tab === 'plans' && <>
      <section className="panel billing-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">VESTER SUBSCRIPTIONS</span><h3>Choose your access plan</h3></div>
          <span className="portal-badge">30-day billing</span>
        </div>
        <p className="billing-help">Choose a plan to preselect it for payment. You can review the amount and enter your M-PESA number before any payment prompt is sent.</p>
        <div className="subscription-plan-grid">
          {subscription?.plans.filter((plan) => plan.id !== 'plan-free').map((plan) => {
            const isCurrent = lifecycle?.plan_id === plan.id && ['ACTIVE', 'TRIAL_ACTIVE'].includes(lifecycle.state)
            const isSelected = selectedPlanId === plan.id
            return <article className={`panel plan-card ${isSelected ? 'plan-selected' : ''} ${isCurrent ? 'plan-active' : ''}`} key={plan.id}>
              <span className="eyebrow">{plan.name}</span>
              <h3>{money(plan.amount_minor, plan.currency)}</h3>
              <p className="plan-period">per month</p>
              <div className="plan-entitlements">
                <span><Check size={14} /> 30-day verified access</span>
                <span><Check size={14} /> AI tutoring and resources</span>
                <span><Check size={14} /> Cancel automatic renewal anytime</span>
              </div>
              <Button
                variant={isSelected ? 'secondary' : 'primary'}
                onClick={() => selectPlan(plan.id)}
                disabled={isCurrent}
              >
                {isCurrent ? 'Current plan' : isSelected ? 'Selected · continue' : 'Choose this plan'}
              </Button>
            </article>
          })}
        </div>
      </section>
      <section className="panel billing-panel">
        <div className="panel-heading"><div><span className="eyebrow">INSTITUTION PAYMENT PLANS</span><h3>Fee instalments</h3></div></div>
        <EmptyState icon={<CalendarDays size={20} />} title="No fee instalment plan is active" text="Ask your institution finance office to approve an instalment plan for outstanding fees." />
      </section>
    </>}
    {feeReview && feeAccount && <div className="modal-backdrop"><section className="modal-card"><button className="icon-btn modal-close" onClick={() => setFeeReview(false)} aria-label="Close review"><X size={18} /></button><span className="eyebrow">REVIEW INSTITUTION BILL</span><h2>{money(Math.round(Number(feeAmount) * 100), feeAccount.currency)}</h2><p>{feeAccount.category_name} · {data?.institution.institution_name}</p><p className="billing-help">The M-PESA prompt will be sent to the number ending {phone.replace(/\D/g, '').slice(-4)}. Payment posts to this institution bill after Safaricom verification.</p><div className="result-actions"><Button variant="secondary" onClick={() => setFeeReview(false)}>Edit details</Button><Button onClick={() => void payInstitutionFee()} disabled={submitting}>{submitting ? 'Starting…' : 'Initiate M-PESA prompt'} <ArrowRight size={15} /></Button></div></section></div>}
    {review && selectedPlan && <div className="modal-backdrop"><section className="modal-card"><button className="icon-btn modal-close" onClick={() => setReview(false)}><X size={18} /></button><span className="eyebrow">REVIEW SELECTED BILL</span><h2>{money(selectedPlan.amount_minor, selectedPlan.currency)}</h2><p>{selectedPlan.name} monthly plan · M-PESA number ending {phone.replace(/\D/g, '').slice(-4)}</p><p className="billing-help">Selecting “Initiate M-PESA prompt” will send only this monthly bill to Safaricom. Do not enter your PIN here.</p><div className="result-actions"><Button variant="secondary" onClick={() => setReview(false)}>Edit details</Button><Button onClick={() => void subscribe(selectedPlan.id)} disabled={submitting}>{submitting ? 'Starting…' : 'Initiate M-PESA prompt'} <ArrowRight size={15} /></Button></div></section></div>}
  </>
}

type LibraryBook = {
  id: string
  title: string
  authors: string[]
  publishedYear: number | null
  source: string
  coverUrl: string
  readerUrl: string
  externalUrl: string
  availability: string
  format: string
  publicDomain: boolean
  schoolPriority?: boolean
}

function LibraryPage({ subjects }: { subjects: Subject[] }) {
  const [query, setQuery] = useState('')
  const [subject, setSubject] = useState('')
  const [books, setBooks] = useState<LibraryBook[]>([])
  const [selected, setSelected] = useState<LibraryBook | null>(null)
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState('')
  const search = async (event: FormEvent) => {
    event.preventDefault()
    if (!query.trim()) return
    setLoading(true)
    setError('')
    setSelected(null)
    try {
      const params = new URLSearchParams({ q: query.trim() })
      if (subject) params.set('subject', subject)
      const result = await API<{ books?: LibraryBook[]; results?: LibraryBook[] }>(`/library/search?${params.toString()}`)
      const matches = result.results || result.books || []
      setBooks(matches)
      setSearched(true)
    } catch (reason) {
      setBooks([])
      setError(reason instanceof Error ? reason.message : 'Book search is unavailable. Please try again.')
    } finally {
      setLoading(false)
    }
  }
  return <>
    <PageHeading eyebrow="OPEN CATALOGS & READERS" title="Library" description="Search public book catalogs and read books in your workspace when a provider offers an online reader." />
    <section className="library-search-panel">
      <div className="library-search-copy"><span className="eyebrow">A WORLD OF BOOKS</span><h2>Find your next read.</h2><p>Search Open Library, Project Gutenberg, and Internet Archive. Reading access depends on each provider and book rights.</p></div>
      <form className="library-search-form" onSubmit={(event) => void search(event)}>
        <label className="library-subject-select"><span>Subject</span><select value={subject} onChange={(event) => setSubject(event.target.value)}><option value="">All subjects</option>{Array.from(new Set(['Mathematics', 'English', 'Kiswahili', 'Biology', 'Chemistry', 'Physics', 'Geography', 'History', 'CRE', 'IRE', 'Business Studies', 'Agriculture', 'Computer Studies', 'Literature', ...subjects.map((item) => item.name)])).map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        <div className="library-query"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a title, author, or topic" aria-label="Search books" maxLength={120} /></div>
        <Button type="submit" disabled={loading || !query.trim()}>{loading ? 'Searching…' : 'Search books'} <ArrowRight size={15} /></Button>
      </form>
      {error && <p className="library-error" role="alert">{error}</p>}
    </section>
    {selected && <section className="library-reader panel"><div className="library-reader-heading"><div><span className="eyebrow">{selected.source} · {selected.availability}</span><h2>{selected.title}</h2><p>{selected.authors.join(', ') || 'Author not listed'}{selected.publishedYear ? ` · ${selected.publishedYear}` : ''}</p></div><div className="library-reader-actions"><a className="button-secondary" href={selected.externalUrl} target="_blank" rel="noreferrer">Open at source <ArrowRight size={14} /></a><button type="button" className="icon-btn" onClick={() => setSelected(null)} aria-label="Close reader"><X size={16} /></button></div></div>{selected.readerUrl && <iframe className="library-reader-frame" src={selected.readerUrl} title={`Read ${selected.title}`} referrerPolicy="no-referrer" allow="fullscreen" />}</section>}
    {books.length > 0 ? <section className="library-results"><div className="library-results-heading"><div><span className="eyebrow">SEARCH RESULTS</span><h2>{books.length} books and editions</h2></div><span>Choose a title to open its reader</span></div><div className="library-book-grid">{books.map((book) => <article className="library-book" key={book.id}><button className="library-book-cover" onClick={() => setSelected(book)} aria-label={`Read ${book.title}`}>{book.coverUrl ? <img src={book.coverUrl} alt="" loading="lazy" /> : <span><BookOpen size={25} /><small>{book.source}</small></span>}</button><div className="library-book-info"><span className="library-book-source">{book.source} · {book.format}</span>{book.schoolPriority && <span className="library-school-badge">School / revision priority</span>}<h3>{book.title}</h3><p>{book.authors.join(', ') || 'Author not listed'}</p><small>{book.availability}</small><Button variant="secondary" onClick={() => setSelected(book)} disabled={!book.readerUrl}>Read in page <BookOpen size={14} /></Button></div></article>)}</div></section> : searched && !loading && <div className="empty-state">No matching books were found. Try another title, author, or subject.</div>}
    <p className="library-rights-note"><BookOpen size={15} /> The library links to provider-hosted books and readers. It does not bypass borrowing rules, paywalls, or copyright restrictions.</p>
  </>
}

type LabActionDetail = { lab: LabId; parameters: Record<string, string | number> }

function useLaboratoryAction(lab: LabId, apply: (parameters: Record<string, string | number>) => void) {
  const applyRef = useRef(apply)
  useEffect(() => { applyRef.current = apply }, [apply])
  useEffect(() => {
    const handleAction = (event: Event) => {
      const detail = (event as CustomEvent<LabActionDetail>).detail
      if (detail?.lab === lab) applyRef.current(detail.parameters)
    }
    window.addEventListener('laboratory:guided-action', handleAction)
    return () => window.removeEventListener('laboratory:guided-action', handleAction)
  }, [lab])
}

function useLaboratorySnapshot(
  lab: LabId,
  snapshot: () => Record<string, unknown>,
  restore?: (state: Record<string, unknown>) => void,
) {
  const snapshotRef = useRef(snapshot)
  const restoreRef = useRef(restore)
  useEffect(() => { snapshotRef.current = snapshot }, [snapshot])
  useEffect(() => { restoreRef.current = restore }, [restore])
  useEffect(() => {
    const handleRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: LabId; snapshot?: Record<string, unknown> }>).detail
      if (detail?.lab === lab) detail.snapshot = {
        ...(detail.snapshot || {}),
        ...snapshotRef.current(),
      }
    }
    window.addEventListener('laboratory:state-request', handleRequest)
    const handleRestore = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: LabId; snapshot?: Record<string, unknown> }>).detail
      if (detail?.lab === lab && detail.snapshot && restoreRef.current) restoreRef.current(detail.snapshot)
    }
    window.addEventListener('laboratory:state-restore', handleRestore)
    return () => {
      window.removeEventListener('laboratory:state-request', handleRequest)
      window.removeEventListener('laboratory:state-restore', handleRestore)
    }
  }, [lab])
}

type LabControlDetail = { lab: LabId; action: 'reset' | 'pause' | 'resume' }

function useLaboratoryControl(lab: LabId, apply: (action: LabControlDetail['action']) => void) {
  const applyRef = useRef(apply)
  useEffect(() => { applyRef.current = apply }, [apply])
  useEffect(() => {
    const handleControl = (event: Event) => {
      const detail = (event as CustomEvent<LabControlDetail>).detail
      if (detail?.lab === lab) applyRef.current(detail.action)
    }
    window.addEventListener('laboratory:workspace-control', handleControl)
    return () => window.removeEventListener('laboratory:workspace-control', handleControl)
  }, [lab])
}

function LaboratoriesPage({ userId, onNavigate }: { userId: string; onNavigate: (page: string) => void }) {
  type CataloguePractical = {
    revision_id: string; title: string; summary: string; subject_name: string; grade_or_programme: string;
    topic: string; classification: string
  }
  type CataloguePracticalDetail = {
    id: string; title: string; summary: string; subject_name: string; grade_or_programme: string;
    topic: string; objectives: string[]; apparatus: string[]; hazards: string[]; safetyPrecautions: string[];
    ppe: string[]; procedure: string[]; accessibilityNotes: string[];
    sources: Array<{ document_title: string; source_kind: string; source_url?: string; permission_status: string; page_reference: string; section_reference: string }>
  }
  const [lab, setLab] = useState<LabId>('electronics')
  const [serverEntries, setServerEntries] = useState<Partial<Record<LabId, LabNotebookEntry[]>>>({})
  const [syncError, setSyncError] = useState('')
  const [cataloguePracticals, setCataloguePracticals] = useState<CataloguePractical[]>([])
  const [selectedCataloguePractical, setSelectedCataloguePractical] = useState<CataloguePracticalDetail | null>(null)
  const [catalogueLoading, setCatalogueLoading] = useState(true)
  const [catalogueError, setCatalogueError] = useState('')
  const [catalogueQuery, setCatalogueQuery] = useState('')
  const [catalogueSubject, setCatalogueSubject] = useState('')
  const [contextOnly, setContextOnly] = useState(true)
  const [catalogueProfile, setCatalogueProfile] = useState<{ countryCode: string; pathway: string; gradeOrProgramme: string } | null>(null)
  const [instructorQuestion, setInstructorQuestion] = useState('')
  const [instructorAnswer, setInstructorAnswer] = useState('')
  const [instructorDisclaimer, setInstructorDisclaimer] = useState('')
  const [instructorLoading, setInstructorLoading] = useState(false)
  const [assignedSession, setAssignedSession] = useState<LaboratorySession | null>(null)
  const [assignedLab, setAssignedLab] = useState<LabId | null>(null)
  const [submittingAssignedSession, setSubmittingAssignedSession] = useState(false)
  const [workspaceFullscreen, setWorkspaceFullscreen] = useState(false)
  const [savingWorkspace, setSavingWorkspace] = useState(false)
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false)
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false)
  const [selectedEquipment, setSelectedEquipment] = useState('')
  const [procedureStep, setProcedureStep] = useState(0)
  const [workspacePractical, setWorkspacePractical] = useState<{ id: string; lab: LabId } | null>(null)
  const [workspacePaused, setWorkspacePaused] = useState(false)
  const [lowPowerMode, setLowPowerMode] = useState(false)
  const activeSessions = useRef(new Map<LabId, LaboratorySession>())
  const pendingSessions = useRef(new Map<LabId, Promise<LaboratorySession>>())
  const catalogueRequestVersion = useRef(0)
  const labs: Array<{ id: LabId; title: string; description: string; icon: ReactNode }> = [
    { id: 'electronics', title: 'Electronics', description: 'Circuits and Ohm’s Law', icon: <Zap size={20} /> },
    { id: 'programming', title: 'Programming', description: 'C and other runnable languages', icon: <BookOpen size={20} /> },
    { id: 'statistics', title: 'Statistics', description: 'Data and distributions', icon: <TrendingUp size={20} /> },
    { id: 'chemistry', title: 'Chemistry', description: 'Moles, pH and solutions', icon: <FlaskConical size={20} /> },
    { id: 'biology', title: 'Biology', description: 'Inheritance and genetics', icon: <Activity size={20} /> },
    { id: 'physics', title: 'Physics', description: 'Motion and projectiles', icon: <Target size={20} /> },
    { id: 'mathematics', title: 'Mathematics', description: 'Quadratics and graphing', icon: <Brain size={20} /> },
    { id: 'engineering', title: 'Engineering', description: 'Voltage and power analysis', icon: <Settings2 size={20} /> },
  ]

  useEffect(() => {
    let active = true
    API<{ practicals: CataloguePractical[]; profile?: { countryCode: string; pathway: string; gradeOrProgramme: string } }>(`/practicals?contextOnly=${contextOnly ? 'true' : 'false'}`)
      .then(({ practicals, profile }) => {
        if (!active) return
        setCataloguePracticals(practicals)
        if (profile) setCatalogueProfile(profile)
      })
      .catch((reason) => { if (active) setCatalogueError(reason instanceof Error ? reason.message : 'Could not load published practicals.') })
      .finally(() => { if (active) setCatalogueLoading(false) })
    return () => { active = false }
  }, [contextOnly])

  useEffect(() => {
    let pending: { sessionId: string; lab: LabId } | null = null
    try {
      const saved = sessionStorage.getItem('vester:assigned-laboratory-session')
      if (saved) {
        const parsed = JSON.parse(saved) as { sessionId?: unknown; lab?: unknown }
        if (typeof parsed.sessionId === 'string' && typeof parsed.lab === 'string'
          && labs.some((item) => item.id === parsed.lab)) {
          pending = { sessionId: parsed.sessionId, lab: parsed.lab as LabId }
        }
      }
    } catch {
      setSyncError('Could not read the saved assignment launch details. Open the simulator from your assigned practical again.')
    }
    if (!pending) return
    let active = true
    API<{ session: LaboratorySession }>(`/laboratories/sessions/${encodeURIComponent(pending.sessionId)}`)
      .then(({ session }) => {
        if (!active) return
        if (!session.teacher_lab_assignment_id || !['in_progress', 'paused'].includes(session.status)) {
          throw new Error('This assigned lab session is no longer active.')
        }
        activeSessions.current.set(pending!.lab, session)
        setAssignedSession(session)
        setAssignedLab(pending!.lab)
        setLab(pending!.lab)
        sessionStorage.removeItem('vester:assigned-laboratory-session')
      })
      .catch((reason) => {
        if (active) {
          setSyncError(reason instanceof Error ? reason.message : 'Could not open the assigned practical session.')
          sessionStorage.removeItem('vester:assigned-laboratory-session')
        }
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    setSyncError('')
    API<{ sessions: Array<LaboratorySession & { notebookEntries?: LabNotebookEntry[] }> }>(`/laboratories/sessions?code=${encodeURIComponent(lab)}`)
      .then(({ sessions }) => {
        if (!active) return
        const entries = sessions.flatMap((session) => session.notebookEntries || [])
          .sort((left, right) => Date.parse(right.recordedAt) - Date.parse(left.recordedAt))
        setServerEntries((current) => ({ ...current, [lab]: entries }))
        const cachedAssignedSession = activeSessions.current.get(lab)
        const openSession = cachedAssignedSession?.teacher_lab_assignment_id
          && ['in_progress', 'paused'].includes(cachedAssignedSession.status)
          ? cachedAssignedSession
          : sessions.find((session) => ['in_progress', 'paused'].includes(session.status))
        if (openSession) activeSessions.current.set(lab, openSession)
        else activeSessions.current.delete(lab)
        const openAssignedOrActive = openSession
        if (openAssignedOrActive) {
          API<{ state: { state_json?: string; content?: { snapshot?: Record<string, unknown> } } | null }>(
            `/laboratories/sessions/${encodeURIComponent(openAssignedOrActive.id)}/state`,
          ).then(({ state }) => {
            if (!active) return
            const snapshot = state?.content?.snapshot
            if (snapshot) window.dispatchEvent(new CustomEvent('laboratory:state-restore', {
              detail: { lab, snapshot },
            }))
          }).catch(() => undefined)
        }
      })
      .catch((reason) => {
        if (active) setSyncError(reason instanceof Error ? reason.message : 'Could not load server-saved laboratory records.')
      })
    return () => { active = false }
  }, [lab])

  useEffect(() => {
    setSelectedEquipment('')
    setWorkspacePaused(false)
    setProcedureStep(0)
    if (workspacePractical && workspacePractical.lab !== lab) setWorkspacePractical(null)
  }, [lab])

  useEffect(() => {
    const handleRestore = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: LabId; snapshot?: Record<string, unknown> }>).detail
      const step = detail?.snapshot?.procedureStep
      if (detail?.lab === lab && typeof step === 'number' && Number.isInteger(step) && step >= 0 && step <= 30) {
        setProcedureStep(step)
      }
    }
    window.addEventListener('laboratory:state-restore', handleRestore)
    return () => window.removeEventListener('laboratory:state-restore', handleRestore)
  }, [lab])

  useEffect(() => {
    const handleFullscreenChange = () => setWorkspaceFullscreen(document.fullscreenElement?.id === 'lab-workspace')
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  const ensureSession = async (targetLab: LabId) => {
    const cached = activeSessions.current.get(targetLab)
    if (cached && ['in_progress', 'paused'].includes(cached.status)) return cached
    const existingRequest = pendingSessions.current.get(targetLab)
    if (existingRequest) return existingRequest
    const pending = (async () => {
      const { sessions } = await API<{ sessions: LaboratorySession[] }>(`/laboratories/sessions?code=${encodeURIComponent(targetLab)}`)
      const openSession = sessions.find((session) => ['in_progress', 'paused'].includes(session.status))
      if (openSession) {
        activeSessions.current.set(targetLab, openSession)
        return openSession
      }
      const result = await API<{ session: LaboratorySession }>('/laboratories/sessions', request('POST', { laboratoryDefinitionId: targetLab }))
      activeSessions.current.set(targetLab, result.session)
      return result.session
    })()
    pendingSessions.current.set(targetLab, pending)
    try {
      return await pending
    } finally {
      pendingSessions.current.delete(targetLab)
    }
  }

  const persistLabEntry = async (targetLab: LabId, entry: LabNotebookEntry) => {
    const session = await ensureSession(targetLab)
    const prompt = labNotebookPrompts[targetLab]
    await API(`/laboratories/sessions/${encodeURIComponent(session.id)}/measurements`, request('POST', {
      clientEntryId: entry.id,
      measurementType: prompt.measurement,
      value: { measurement: entry.measurement },
      source: 'simulation',
    }))
    await API(`/laboratories/sessions/${encodeURIComponent(session.id)}/evidence`, request('POST', {
      clientEntryId: entry.id,
      title: prompt.title,
      observation: entry.observation,
      conclusion: entry.conclusion,
    }))
    if (session.teacher_lab_assignment_id) {
      setAssignedSession(session)
      setAssignedLab(targetLab)
      activeSessions.current.set(targetLab, session)
    } else {
      await API(`/laboratories/sessions/${encodeURIComponent(session.id)}`, request('PATCH', { status: 'submitted' }))
      activeSessions.current.delete(targetLab)
    }
    setServerEntries((current) => ({
      ...current,
      [targetLab]: [{ ...entry, sessionId: session.id }, ...(current[targetLab] || []).filter((item) => item.id !== entry.id)],
    }))
    setSyncError('')
  }
  const saveExperimentNotebookReport = async (targetLab: LabId, entry: LabNotebookEntry) => {
    saveLabNotebookEntry(userId, targetLab, entry)
    await persistLabEntry(targetLab, entry)
  }

  const openCataloguePractical = async (revisionId: string) => {
    const requestVersion = ++catalogueRequestVersion.current
    try {
      const { practical } = await API<{ practical: CataloguePracticalDetail }>(`/practicals/${revisionId}`)
      if (requestVersion === catalogueRequestVersion.current) {
        setSelectedCataloguePractical(practical)
        setCatalogueError('')
        if (workspacePractical?.id !== revisionId) setWorkspacePractical(null)
      }
    } catch (reason) {
      if (requestVersion === catalogueRequestVersion.current) {
        setCatalogueError(reason instanceof Error ? reason.message : 'Could not open this practical.')
      }
    }
  }
  const askLaboratoryInstructor = async (event: FormEvent) => {
    event.preventDefault()
    if (!instructorQuestion.trim() || instructorLoading) return
    setInstructorLoading(true)
    setInstructorAnswer('')
    setInstructorDisclaimer('')
    setSyncError('')
    try {
      const session = await ensureSession(lab)
      if (session.exam_restricted || session.assistance_mode === 'controlled_exam') {
        throw new Error('AI laboratory assistance is disabled in controlled examination mode.')
      }
      const detail: { lab: LabId; snapshot?: Record<string, unknown> } = { lab }
      window.dispatchEvent(new CustomEvent('laboratory:state-request', { detail }))
      const selectedPractical = workspacePractical?.lab === lab
        && selectedCataloguePractical?.id === workspacePractical.id
        && (!session.practical_revision_id || session.practical_revision_id === workspacePractical.id)
        ? { ...selectedCataloguePractical, lab }
        : null
      const instructorContext = buildInstructorContext({
        lab,
        snapshot: { ...(detail.snapshot || {}), procedureStep },
        assignedPracticalId: session.practical_revision_id || null,
        parameters: session.parameters_json || '{}',
        practical: selectedPractical,
        procedureStep,
        observations: (serverEntries[lab] || []).slice(0, 10).map((entry) =>
          `${entry.measurement}: ${entry.observation}${entry.conclusion ? ` Conclusion: ${entry.conclusion}` : ''}`,
        ),
      })
      const result = await API<{ guidance: string; disclaimer: string }>(
        `/laboratories/sessions/${encodeURIComponent(session.id)}/instructor`,
        request('POST', {
          question: instructorQuestion,
          ...instructorContext,
        }),
      )
      setInstructorAnswer(result.guidance)
      setInstructorDisclaimer(result.disclaimer)
    } catch (reason) {
      setSyncError(reason instanceof Error ? reason.message : 'The AI Laboratory Instructor could not respond.')
    } finally {
      setInstructorLoading(false)
    }
  }
  const saveLaboratoryState = async () => {
    setSavingWorkspace(true)
    try {
      const session = await ensureSession(lab)
      const detail: { lab: LabId; snapshot?: Record<string, unknown> } = { lab }
      window.dispatchEvent(new CustomEvent('laboratory:state-request', { detail }))
      detail.snapshot = { ...(detail.snapshot || {}), procedureStep }
      await API(
        `/laboratories/sessions/${encodeURIComponent(session.id)}/state`,
        request('PUT', {
          state: {
            lab,
            snapshot: detail.snapshot || null,
            parameters: session.parameters_json || '{}',
            savedAt: new Date().toISOString(),
          },
        }),
      )
      setSyncError('')
      setInstructorDisclaimer('Simulation state saved to your Vester account.')
      return true
    } catch (reason) {
      setSyncError(reason instanceof Error ? reason.message : 'Could not save the laboratory state.')
      return false
    } finally {
      setSavingWorkspace(false)
    }
  }
  const saveAndReturnToDashboard = async () => {
    if (!await saveLaboratoryState()) return
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
    } catch {
      setSyncError('The laboratory state was saved, but this browser could not exit full-screen mode.')
      return
    }
    onNavigate('dashboard')
  }
  const submitAssignedSession = async () => {
    if (!assignedSession || !assignedLab || submittingAssignedSession) return
    setSubmittingAssignedSession(true)
    try {
      const { session } = await API<{ session: LaboratorySession }>(
        `/laboratories/sessions/${encodeURIComponent(assignedSession.id)}`,
        request('PATCH', { status: 'submitted' }),
      )
      activeSessions.current.delete(assignedLab)
      setAssignedSession(null)
      setAssignedLab(null)
      setSyncError('')
      onNavigate('student-lab-assignments')
      void session
    } catch (reason) { setSyncError(reason instanceof Error ? reason.message : 'Could not submit the assigned practical session.') }
    finally { setSubmittingAssignedSession(false) }
  }

  const deleteLabEntry = async (targetLab: LabId, entry: LabNotebookEntry) => {
    if (!entry.sessionId) return
    await API(`/laboratories/sessions/${encodeURIComponent(entry.sessionId)}/evidence/${encodeURIComponent(entry.id)}`, request('DELETE'))
    setServerEntries((current) => ({
      ...current,
      [targetLab]: (current[targetLab] || []).filter((item) => item.id !== entry.id),
    }))
  }

  const visibleCataloguePracticals = cataloguePracticals.filter((practical) => {
    const query = catalogueQuery.trim().toLowerCase()
    const subject = catalogueSubject.trim().toLowerCase()
    return (!query || [practical.title, practical.summary, practical.topic, practical.subject_name]
      .some((value) => value?.toLowerCase().includes(query)))
      && (!subject || practical.subject_name?.toLowerCase().includes(subject))
  })

  const activeLab = labs.find((item) => item.id === lab)!
  const openCatalogueInWorkspace = async (practical: CataloguePractical) => {
    const subject = `${practical.subject_name} ${practical.title} ${practical.topic}`.toLowerCase()
    const targetLab: LabId =
      /chem|acid|base|titration|salt|reaction/.test(subject) ? 'chemistry'
      : /circuit|electric|electronic|ohm|resistor/.test(subject) ? 'electronics'
      : /phys|motion|force|optic|lens/.test(subject) ? 'physics'
      : /biology|microscop|genetic|cell|osmosis|ecosystem/.test(subject) ? 'biology'
      : /statistic|probab|data|regression/.test(subject) ? 'statistics'
      : /math|algebra|geometry|function|quadratic/.test(subject) ? 'mathematics'
      : 'electronics'
    const requestVersion = ++catalogueRequestVersion.current
    setWorkspacePractical({ id: practical.revision_id, lab: targetLab })
    setSelectedCataloguePractical(null)
    setLab(targetLab)
    setCatalogueError('')
    try {
      const { practical: detail } = await API<{ practical: CataloguePracticalDetail }>(`/practicals/${practical.revision_id}`)
      if (requestVersion === catalogueRequestVersion.current) setSelectedCataloguePractical(detail)
    } catch (reason) {
      if (requestVersion === catalogueRequestVersion.current) {
        setCatalogueError(reason instanceof Error ? reason.message : 'Could not load the practical details.')
      }
    }
    window.requestAnimationFrame(() => document.getElementById('lab-workspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const equipmentLibrary: Record<LabId, string[]> = {
    electronics: ['Battery / power supply', 'Resistor', 'Variable resistor', 'Switch', 'Ammeter', 'Voltmeter', 'Bulb / LED', 'Connecting wire'],
    programming: ['Code editor', 'Test input', 'Terminal', 'Compiler', 'Debugger', 'Language runtime'],
    statistics: ['Dataset', 'Histogram', 'Bar chart', 'Pie chart', 'Scatter plot', 'Regression tool'],
    chemistry: ['Burette', 'Conical flask', 'Pipette', 'Measuring cylinder', 'Beaker', 'Thermometer', 'Reagent bottle', 'Retort stand'],
    biology: ['Microscope', 'Prepared slide', 'Cover slip', 'Cells', 'Genetics cross', 'Petri dish', 'Specimen tray'],
    physics: ['Projectile launcher', 'Track', 'Timer', 'Object / mass', 'Light source', 'Lens', 'Mirror', 'Optical screen'],
    mathematics: ['Coordinate axes', 'Function graph', 'Slider', 'Geometric shape', 'Vector', 'Equation editor'],
    engineering: ['DC source', 'Resistors', 'Breadboard', 'Switch', 'Meter', 'Voltage probe'],
  }

  return <>
    <PageHeading eyebrow="PRACTICAL LEARNING" title="Digital laboratories" description="Construct experiments, collect evidence and complete syllabus-aligned practical work." />
    <section className="panel workflow-panel">
      <div className="panel-heading"><div><span className="eyebrow">KENYA-FIRST SYLLABUS CATALOGUE</span><h2>Published practicals</h2></div><FlaskConical size={18} /></div>
      <p className="workflow-resource-description">Browse reviewed practicals by subject and programme. Catalogue entries show their source attribution and are not official unless explicitly verified as such.</p>
      <div className="lab-catalogue-controls">
        <label><span>Search practicals</span><input value={catalogueQuery} onChange={(event) => setCatalogueQuery(event.target.value)} placeholder="Title, subject or topic" maxLength={120} /></label>
        <label><span>Subject</span><input value={catalogueSubject} onChange={(event) => setCatalogueSubject(event.target.value)} placeholder="Chemistry, Biology…" maxLength={120} /></label>
        <label className="lab-catalogue-context-toggle"><input type="checkbox" checked={contextOnly} onChange={(event) => setContextOnly(event.target.checked)} /><span>Use my academic context</span></label>
      </div>
      {catalogueProfile && <p className="lab-catalogue-profile" role="status">Profile context: {catalogueProfile.countryCode || 'Country not set'} · {catalogueProfile.pathway.replaceAll('_', ' ') || 'Pathway not set'}{catalogueProfile.gradeOrProgramme ? ` · ${catalogueProfile.gradeOrProgramme}` : ''}</p>}
      {catalogueError && <p className="form-alert" role="alert">{catalogueError}</p>}
      {catalogueLoading ? <p role="status">Loading published practicals…</p>
        : visibleCataloguePracticals.length ? <div className="workflow-list">{visibleCataloguePracticals.map((practical) => <article className="workflow-review-item" key={practical.revision_id}>
          <div className="workflow-card-heading"><div><span className="eyebrow">{practical.classification.replaceAll('_', ' ')}{practical.subject_name ? ` · ${practical.subject_name}` : ''}{practical.grade_or_programme ? ` · ${practical.grade_or_programme}` : ''}</span><h3>{practical.title}</h3></div></div>
          {practical.summary && <p>{practical.summary}</p>}
          {practical.topic && <small>{practical.topic}</small>}
          <div className="lab-catalogue-actions">
            <Button variant="secondary" onClick={() => void openCataloguePractical(practical.revision_id)}>View procedure <ArrowRight size={14} /></Button>
            <Button onClick={() => openCatalogueInWorkspace(practical)}>Open in simulator <FlaskConical size={14} /></Button>
          </div>
          {selectedCataloguePractical?.id === practical.revision_id && <div className="workflow-review-list">
            {selectedCataloguePractical.objectives.length > 0 && <><strong>Objectives</strong><ul className="workflow-procedure">{selectedCataloguePractical.objectives.map((item, index) => <li key={`${practical.revision_id}-objective-${index}`}>{item}</li>)}</ul></>}
            {selectedCataloguePractical.apparatus.length > 0 && <p><strong>Apparatus:</strong> {selectedCataloguePractical.apparatus.join(', ')}</p>}
            {selectedCataloguePractical.hazards.length > 0 && <p><strong>Hazards:</strong> {selectedCataloguePractical.hazards.join(' ')}</p>}
            {selectedCataloguePractical.safetyPrecautions.length > 0 && <p><strong>Safety:</strong> {selectedCataloguePractical.safetyPrecautions.join(' ')}</p>}
            {selectedCataloguePractical.ppe.length > 0 && <p><strong>Protective equipment:</strong> {selectedCataloguePractical.ppe.join(', ')}</p>}
            {selectedCataloguePractical.procedure.length > 0 && <ol className="workflow-procedure">{selectedCataloguePractical.procedure.map((step, index) => <li key={`${practical.revision_id}-step-${index}`}>{step}</li>)}</ol>}
            {selectedCataloguePractical.accessibilityNotes.length > 0 && <p><strong>Accessibility:</strong> {selectedCataloguePractical.accessibilityNotes.join(' ')}</p>}
            <h4>Sources and attribution</h4>
            {selectedCataloguePractical.sources.map((source, index) => <p key={`${source.document_title}-${index}`}>
              <strong>{source.document_title}</strong> · {source.source_kind.replaceAll('_', ' ')} · reuse: {source.permission_status}
              {source.page_reference && ` · p. ${source.page_reference}`}{source.section_reference && ` · ${source.section_reference}`}
              {source.source_url && <> · <a href={source.source_url} target="_blank" rel="noreferrer">Open source</a></>}
            </p>)}
          </div>}
        </article>)}</div>
        : <p className="connection-hint">{cataloguePracticals.length
          ? 'No practicals match the current search and subject filters.'
          : 'No published practicals are available for this context. Existing laboratory simulations and teacher-assigned practicals remain available below and in Assigned practicals.'}</p>}
    </section>
    {assignedSession && <section className="panel workflow-panel" role="status">
      <div><span className="eyebrow">ASSIGNED PRACTICAL SESSION</span><h2>Simulator results are linked to your assignment</h2><p>Save your measurements and evidence, then submit the practical when you are ready.</p></div>
      <Button disabled={submittingAssignedSession} onClick={() => void submitAssignedSession()}>{submittingAssignedSession ? 'Submitting…' : 'Submit practical session'} <Send size={14} /></Button>
    </section>}
    <section id="lab-workspace" className={`lab-workspace ${workspaceFullscreen ? 'lab-workspace-fullscreen' : ''} ${lowPowerMode ? 'lab-low-power' : ''}`} aria-label="Vester digital laboratory workspace">
      <header className="lab-workspace-toolbar">
        <div className="lab-workspace-title"><span className="lab-workspace-status"><i /> LIVE WORKSPACE</span><strong>{activeLab.title} laboratory</strong><small>{activeLab.description}</small></div>
        <div className="lab-workspace-actions">
          <button type="button" className="icon-btn" title={leftPanelCollapsed ? 'Show library panel' : 'Hide library panel'} aria-label={leftPanelCollapsed ? 'Show library panel' : 'Hide library panel'} onClick={() => setLeftPanelCollapsed((collapsed) => !collapsed)}><ChevronLeft size={16} /></button>
          <button type="button" className="lab-workspace-control-button" onClick={() => {
            setWorkspacePaused((paused) => {
              window.dispatchEvent(new CustomEvent<LabControlDetail>('laboratory:workspace-control', {
                detail: { lab, action: paused ? 'resume' : 'pause' },
              }))
              return !paused
            })
          }}>{workspacePaused ? <Play size={14} /> : <Pause size={14} />} {workspacePaused ? 'Resume' : 'Pause'}</button>
          <button type="button" className="lab-workspace-control-button" onClick={() => {
            setWorkspacePaused(false)
            window.dispatchEvent(new CustomEvent<LabControlDetail>('laboratory:workspace-control', {
              detail: { lab, action: 'reset' },
            }))
          }}><RotateCcw size={14} /> Reset</button>
          <button type="button" className={`lab-workspace-control-button ${lowPowerMode ? 'active' : ''}`} aria-pressed={lowPowerMode} onClick={() => setLowPowerMode((enabled) => !enabled)}><Settings2 size={14} /> {lowPowerMode ? 'Standard graphics' : 'Low-power'}</button>
          <Button type="button" variant="secondary" disabled={savingWorkspace} onClick={() => void saveLaboratoryState()}><Save size={14} /> {savingWorkspace ? 'Saving…' : 'Save'}</Button>
          <button type="button" className="lab-workspace-fullscreen-button" onClick={async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen()
              else {
                await document.getElementById('lab-workspace')?.requestFullscreen()
                setRightPanelCollapsed(true)
              }
            } catch {
              setSyncError('Full-screen mode is not available in this browser.')
            }
          }}>{workspaceFullscreen ? 'Exit immersive' : 'Enter immersive lab'} <ArrowUpRight size={14} /></button>
          {workspaceFullscreen && <button type="button" className="lab-workspace-fullscreen-button" disabled={savingWorkspace} onClick={() => void saveAndReturnToDashboard()}><Home size={14} /> Save & return to dashboard</button>}
          <button type="button" className="icon-btn" title={rightPanelCollapsed ? 'Show instruction panel' : 'Hide instruction panel'} aria-label={rightPanelCollapsed ? 'Show instruction panel' : 'Hide instruction panel'} onClick={() => setRightPanelCollapsed((collapsed) => !collapsed)}><ChevronRight size={16} /></button>
        </div>
      </header>
      <div className={`lab-workspace-body ${leftPanelCollapsed ? 'lab-left-collapsed' : ''} ${rightPanelCollapsed ? 'lab-right-collapsed' : ''}`}>
        <aside className="lab-workspace-library">
          <div className="lab-workspace-panel-heading"><div><span className="eyebrow">SUBJECTS</span><h3>Experiment library</h3></div><Search size={15} /></div>
          <nav className="lab-subject-list" aria-label="Laboratory subjects">
            {labs.map((item) => <button type="button" key={item.id} className={lab === item.id ? 'active' : ''} onClick={() => setLab(item.id)}><span>{item.icon}</span><span><strong>{item.title}</strong><small>{item.description}</small></span></button>)}
          </nav>
          <div className="lab-component-library">
            <span className="eyebrow">COMPONENTS</span>
            {equipmentLibrary[lab].map((item) => <button
              type="button"
              draggable
              key={item}
              onDragStart={(event) => event.dataTransfer.setData('text/plain', item)}
              onClick={() => {
                setSelectedEquipment(item)
                window.dispatchEvent(new CustomEvent<{ lab: LabId; component: string }>('laboratory:component-added', {
                  detail: { lab, component: item },
                }))
              }}
            >{item}</button>)}
          </div>
        </aside>
        <main
          className="lab-workspace-canvas"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            const component = event.dataTransfer.getData('text/plain') || selectedEquipment
            setSelectedEquipment(component)
            if (component) window.dispatchEvent(new CustomEvent<{ lab: LabId; component: string }>('laboratory:component-added', {
              detail: { lab, component },
            }))
          }}
        >
          <div className="lab-workspace-canvas-heading"><div><span className="eyebrow">INTERACTIVE EXPERIMENT CANVAS</span><h2>{activeLab.title} · {lab === 'electronics' ? 'Electricity' : activeLab.description}</h2></div><span className="lab-live-reading">LIVE</span></div>
          {selectedEquipment && <div className="lab-selected-component" role="status"><Check size={13} /> Added to workspace: <strong>{selectedEquipment}</strong><button type="button" onClick={() => setSelectedEquipment('')} aria-label="Clear selected component"><X size={13} /></button></div>}
          <div id="lab-simulator" className="lab-workspace-simulator">
            {lab === 'electronics' && <ElectronicsLaboratory
              onSaveReport={(entry) => saveExperimentNotebookReport('electronics', entry)}
              assistanceDisabled={Boolean(
                (assignedLab === 'electronics'
                  && (assignedSession?.exam_restricted || assignedSession?.assistance_mode === 'controlled_exam'))
                || (() => {
                  const session = activeSessions.current.get('electronics')
                  return session && ['in_progress', 'paused'].includes(session.status)
                    && (session.exam_restricted || session.assistance_mode === 'controlled_exam')
                })(),
              )}
            />}
            {lab === 'programming' && <ProgrammingLaboratory />}
            {lab === 'statistics' && <StatisticsLaboratory />}
            {lab === 'chemistry' && <>
              <Suspense fallback={<LazyPageFallback label="Preparing the chemistry laboratory…" />}>
                <Chemistry3DLab userId={userId} onRecordResult={async (entry) => {
                  saveLabNotebookEntry(userId, 'chemistry', entry)
                  await persistLabEntry('chemistry', entry)
                }} />
              </Suspense>
              <ChemistryLaboratory />
            </>}
            {lab === 'biology' && <BiologyLaboratory />}
            {lab === 'physics' && <PhysicsLaboratory onSaveReport={(entry) => saveExperimentNotebookReport('physics', entry)} />}
            {lab === 'mathematics' && <MathematicsLaboratory />}
            {lab === 'engineering' && <EngineeringLaboratory />}
          </div>
          <LaboratoryPracticalGuide
            lab={lab}
            labTitle={activeLab.title}
            procedureStep={procedureStep}
            onProgress={setProcedureStep}
          />
        </main>
        <aside className="lab-workspace-instructions">
          <div className="lab-workspace-panel-heading"><div><span className="eyebrow">WORKBENCH</span><h3>Instructions & instructor</h3></div><Brain size={15} /></div>
          <section className="lab-theory-card">
            <span className="eyebrow">OBJECTIVE</span>
            <h4>{labNotebookPrompts[lab].objective}</h4>
            <p>{labNotebookPrompts[lab].measurement}</p>
          </section>
          <section className="lab-observation-card">
            <span className="eyebrow">OBSERVATION NOTE</span>
            <p>Record measurements and explain unexpected results before submitting.</p>
            <Button type="button" variant="secondary" onClick={() => document.querySelector('.lab-notebook')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Open notebook <ArrowRight size={14} /></Button>
          </section>
          <section className="lab-instructor-panel" aria-labelledby="lab-instructor-title">
            <div className="lab-instructor-heading"><div><span className="eyebrow">AI LABORATORY INSTRUCTOR</span><h4 id="lab-instructor-title">Contextual guidance</h4></div><Brain size={16} /></div>
            <p>{assignedSession?.exam_restricted || assignedSession?.assistance_mode === 'controlled_exam'
              ? 'AI assistance is disabled for this controlled examination.'
              : 'Ask about apparatus, setup, readings or calculations.'}</p>
            <form className="lab-instructor-form" onSubmit={(event) => void askLaboratoryInstructor(event)}>
              <textarea value={instructorQuestion} onChange={(event) => setInstructorQuestion(event.target.value)} maxLength={1200} rows={3} placeholder="What does this observation suggest?" />
              <Button type="submit" disabled={instructorLoading || !instructorQuestion.trim() || Boolean(assignedSession?.exam_restricted || assignedSession?.assistance_mode === 'controlled_exam')}>{instructorLoading ? 'Preparing…' : 'Ask instructor'} <Brain size={14} /></Button>
            </form>
            {instructorAnswer && <div className="lab-instructor-answer" role="status"><strong>Guidance</strong><p>{instructorAnswer}</p>{instructorDisclaimer && <small>{instructorDisclaimer}</small>}</div>}
          </section>
        </aside>
      </div>
    </section>
    <LaboratoryNotebook
      lab={lab}
      userId={userId}
      serverEntries={serverEntries[lab] || []}
      syncError={syncError}
      onSyncEntry={(entry) => persistLabEntry(lab, entry)}
      onDeleteEntry={(entry) => deleteLabEntry(lab, entry)}
    />
  </>
}

function LaboratoryPracticalGuide({ lab, labTitle, procedureStep, onProgress }: {
  lab: LabId
  labTitle: string
  procedureStep: number
  onProgress: (step: number) => void
}) {
  type Paper = { id: string; title: string; status: 'queued' | 'processing' | 'ready' | 'failed'; processing_error?: string }
  const [file, setFile] = useState<File | null>(null)
  const [paper, setPaper] = useState<Paper | null>(null)
  const [status, setStatus] = useState('Upload a question paper to build a guided practical for this simulator.')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [guide, setGuide] = useState<LabGuidePlan | null>(null)
  const [activeStep, setActiveStep] = useState(0)
  const [draftAnswer, setDraftAnswer] = useState('')
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [stepStarted, setStepStarted] = useState(false)
  const storageKey = paper ? `lab-guide:${paper.id}:${lab}` : ''

  useEffect(() => {
    setGuide(null)
    setActiveStep(0)
    onProgress(0)
    setDraftAnswer('')
    setStepStarted(false)
    if (!paper) { setAnswers({}); return }
    try { setAnswers(JSON.parse(localStorage.getItem(storageKey) || '{}') as Record<number, string>) } catch { setAnswers({}) }
  }, [lab, paper?.id, onProgress])

  useEffect(() => setActiveStep(procedureStep), [procedureStep])

  const runStep = (index: number, plan = guide) => {
    const step = plan?.steps[index]
    if (!step) return
    setActiveStep(index)
    onProgress(index)
    setDraftAnswer(answers[index] || '')
    setStepStarted(true)
    window.dispatchEvent(new CustomEvent<LabActionDetail>('laboratory:guided-action', { detail: { lab, parameters: step.controls || {} } }))
    window.requestAnimationFrame(() => document.getElementById('lab-simulator')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  const pollPaper = async (documentId: string) => {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const result = await API<{ document: Paper; passages: unknown[] }>(`/documents/${documentId}/passages`)
      setPaper(result.document)
      if (result.document.status === 'ready') {
        setStatus(`Question paper read. Building your ${labTitle.toLowerCase()} project now…`)
        await buildGuide(documentId)
        return
      }
      if (result.document.status === 'failed') throw new Error(result.document.processing_error || 'The paper could not be read. Scanned PDFs may need OCR configured by your school.')
      setStatus(`Reading the question paper… ${attempt + 1}/30`)
      await new Promise<void>((resolve) => window.setTimeout(resolve, 1500))
    }
    setStatus('The paper is still processing. You can continue checking its status in your document library.')
  }

  const uploadPaper = async (event: FormEvent) => {
    event.preventDefault()
    if (!file) return
    setBusy(true)
    setError('')
    setGuide(null)
    setStatus('Uploading question paper…')
    try {
      const response = await fetch('/api/documents', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type, 'X-File-Name': file.name }, body: file })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Could not upload this question paper.')
      const uploaded = payload.document as Paper
      setPaper(uploaded)
      setStatus('Upload complete. Reading the question paper…')
      await pollPaper(uploaded.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not process this question paper.')
      setStatus('')
    } finally { setBusy(false) }
  }

  const buildGuide = async (documentId = paper?.id) => {
    if (!documentId) return
    setBusy(true)
    setError('')
    setGuide(null)
    setStatus(`Building a ${labTitle.toLowerCase()} project from the processed paper…`)
    try {
      const result = await API<{ material: LabGuidePlan }>('/documents/generate', request('POST', { documentId, tool: 'lab-guide', labId: lab }))
      if (!result.material || !Array.isArray(result.material.steps) || result.material.steps.length < 3) throw new Error('The guided project could not be prepared. Try another question paper.')
      setGuide(result.material)
      runStep(0, result.material)
      setStatus(`${result.material.steps.length} guided steps are ready. Step 1 is now active in the simulator.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not build the guided practical.')
      setStatus('')
    } finally { setBusy(false) }
  }

  const recordAnswer = () => {
    const answer = draftAnswer.trim()
    if (!answer || !guide) return
    const updated = { ...answers, [activeStep]: answer }
    setAnswers(updated)
    try { localStorage.setItem(storageKey, JSON.stringify(updated)) } catch { setError('This browser could not save the answer on this device.') }
  }

  const exportAnswers = () => {
    if (!guide || !paper) return
    const report = [guide.title, `${labTitle} · ${paper.title}`, '', guide.objective, '', ...guide.steps.flatMap((step, index) => [
      `${index + 1}. ${step.title}`, step.explanation, `Action: ${step.action}`, `Question: ${step.question}`,
      `Your answer: ${answers[index] || 'Not answered'}`, `Expected observation: ${step.expectedObservation}`,
      ...(step.calculation ? [`Calculation: ${step.calculation}`] : []), '',
    ])].join('\n')
    const url = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${lab}-practical-answers.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  const step = guide?.steps[activeStep]
  const completed = Boolean(guide?.steps.every((_, index) => answers[index]?.trim()))
  return <section className="lab-guide panel" aria-label={`${labTitle} question-paper practical guide`}>
    <div className="lab-guide-heading"><div><span className="eyebrow">QUESTION PAPER → GUIDED PROJECT</span><h2>Work through it in the simulator</h2><p>Upload a paper and the tutor will turn its relevant question into explained, interactive steps for {labTitle.toLowerCase()}.</p></div><span className="lab-guide-step-count">{guide ? `${activeStep + 1} / ${guide.steps.length}` : 'PAPER-LED'}</span></div>
    <form className="lab-guide-upload" onSubmit={(event) => void uploadPaper(event)}><label className="lab-guide-file"><span>Question paper</span><input type="file" accept=".pdf,.docx,.pptx,.txt,.md" onChange={(event) => setFile(event.target.files?.[0] || null)} /><small>{file?.name || 'PDF, DOCX, PPTX, TXT, or Markdown'}</small></label><Button type="submit" variant="secondary" disabled={busy || !file}>{busy ? 'Reading paper…' : 'Upload and start practical'} <Upload size={14} /></Button>{paper?.status === 'ready' && !guide && <Button type="button" onClick={() => void buildGuide()} disabled={busy}>{busy ? 'Preparing…' : `Retry ${labTitle.toLowerCase()} project`} <RotateCcw size={14} /></Button>}</form>
    {status && <p className="lab-guide-status" role="status"><Activity size={15} />{status}</p>}{error && <p className="lab-inline-error" role="alert">{error}</p>}
    {guide && step && <div className="lab-guide-project"><div className="lab-guide-progress" aria-label={`Step ${activeStep + 1} of ${guide.steps.length}`}><i style={{ width: `${(activeStep + 1) / guide.steps.length * 100}%` }} /></div><div className="lab-guide-step-heading"><div><span className="eyebrow">{guide.title}</span><h3>{activeStep + 1}. {step.title}</h3></div>{stepStarted && <span className="lab-guide-live">LIVE IN SIMULATOR</span>}</div><p className="lab-guide-explanation">{step.explanation}</p><div className="lab-guide-action"><strong>Do this in the project</strong><p>{step.action}</p><Button type="button" variant="secondary" onClick={() => runStep(activeStep)}>{stepStarted ? 'Replay this step' : 'Run this step'} <Play size={14} /></Button></div>{stepStarted && <div className="lab-guide-checkpoint"><label><span>{step.question}</span><textarea rows={3} maxLength={2000} value={draftAnswer} onChange={(event) => setDraftAnswer(event.target.value)} placeholder="Record your observation or answer" /></label>{answers[activeStep] ? <div className="lab-guide-recorded"><span><CheckCircle2 size={15} /> Answer recorded on this device</span><Button type="button" variant="secondary" onClick={recordAnswer} disabled={!draftAnswer.trim() || draftAnswer === answers[activeStep]}>Save changes <Check size={14} /></Button></div> : <Button type="button" onClick={recordAnswer} disabled={!draftAnswer.trim()}>Record answer <Check size={14} /></Button>}{answers[activeStep] && <div className="lab-guide-feedback"><strong>Expected observation</strong><p>{step.expectedObservation}</p>{step.calculation && <p><b>Calculation:</b> {step.calculation}</p>}</div>}{answers[activeStep] && <div className="lab-guide-navigation">{activeStep > 0 && <Button type="button" variant="secondary" onClick={() => runStep(activeStep - 1)}>Previous step <ArrowLeft size={14} /></Button>}{activeStep < guide.steps.length - 1 ? <Button type="button" onClick={() => runStep(activeStep + 1)}>Next step <ArrowRight size={14} /></Button> : <Button type="button" onClick={exportAnswers} disabled={!completed}>Download answer record <FileText size={14} /></Button>}</div>}</div>}</div>}
    {completed && <p className="lab-guide-complete"><CheckCircle2 size={16} /> Practical complete. Your answers are saved in this browser.</p>}
  </section>
}

function saveLabNotebookEntry(userId: string, lab: LabId, entry: LabNotebookEntry) {
  const storageKey = `lab-notebook:${userId}:${lab}`
  const saved = localStorage.getItem(storageKey)
  const parsed: unknown = saved ? JSON.parse(saved) : []
  if (!Array.isArray(parsed) || parsed.some((item) => !item || typeof item.id !== 'string' || typeof item.measurement !== 'string' || typeof item.observation !== 'string' || typeof item.conclusion !== 'string' || typeof item.recordedAt !== 'string')) {
    throw new Error('Saved practical notes have an unexpected format.')
  }
  const next: LabNotebookEntry[] = [entry, ...parsed.filter((item: LabNotebookEntry) => item.id !== entry.id)]
  localStorage.setItem(storageKey, JSON.stringify(next))
  window.dispatchEvent(new CustomEvent('laboratory:notebook-updated', { detail: { userId, lab } }))
}

const labNotebookPrompts: Record<LabId, { title: string; objective: string; measurement: string }> = {
  electronics: { title: 'Build and measure a circuit', objective: 'Change one circuit component at a time and observe how current responds.', measurement: 'Voltage, resistance and measured current' },
  programming: { title: 'Test a C program', objective: 'Make a prediction, run the program with test input, then compare the output with your prediction.', measurement: 'Input used and actual program output' },
  statistics: { title: 'Investigate a dataset', objective: 'Compare two datasets and explain how their centre and spread differ.', measurement: 'Dataset and calculated summary' },
  chemistry: { title: 'Find an acid concentration', objective: 'Titrate a measured acid sample with a known base and identify the equivalence volume.', measurement: 'Volume of titrant at the colour change' },
  biology: { title: 'Observe a biological specimen', objective: 'Change magnification and focus, then describe the structures visible in the selected sample.', measurement: 'Specimen, magnification and observed structures' },
  physics: { title: 'Explore projectile motion', objective: 'Change launch angle while keeping speed constant; compare range and flight time.', measurement: 'Launch speed, angle, range and flight time' },
  mathematics: { title: 'Map a quadratic graph', objective: 'Change one coefficient at a time and relate the graph shape to its roots.', measurement: 'Equation, discriminant and roots' },
  engineering: { title: 'Design a voltage divider', objective: 'Vary one resistor and compare the predicted output voltage with your design target.', measurement: 'Source, resistor values and output voltage' },
}

function LaboratoryNotebook({ lab, userId, serverEntries, syncError, onSyncEntry, onDeleteEntry }: {
  lab: LabId
  userId: string
  serverEntries: LabNotebookEntry[]
  syncError: string
  onSyncEntry: (entry: LabNotebookEntry) => Promise<void>
  onDeleteEntry: (entry: LabNotebookEntry) => Promise<void>
}) {
  const prompt = labNotebookPrompts[lab]
  const storageKey = `lab-notebook:${userId}:${lab}`
  const [entries, setEntries] = useState<LabNotebookEntry[]>([])
  const [measurement, setMeasurement] = useState('')
  const [observation, setObservation] = useState('')
  const [conclusion, setConclusion] = useState('')
  const [error, setError] = useState('')
  const [syncMessage, setSyncMessage] = useState('')
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    const refreshEntries = () => {
      try {
        const saved = localStorage.getItem(storageKey)
        const parsed: unknown = saved ? JSON.parse(saved) : []
        if (!Array.isArray(parsed) || parsed.some((item) => !item || typeof item.id !== 'string' || typeof item.measurement !== 'string' || typeof item.observation !== 'string' || typeof item.conclusion !== 'string' || typeof item.recordedAt !== 'string')) {
          throw new Error('Saved practical notes have an unexpected format.')
        }
        setEntries(parsed as LabNotebookEntry[])
        setError('')
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Could not load saved practical notes.')
      }
    }
    const handleNotebookUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ userId: string; lab: LabId }>).detail
      if (detail?.userId === userId && detail.lab === lab) refreshEntries()
    }
    refreshEntries()
    window.addEventListener('laboratory:notebook-updated', handleNotebookUpdate)
    return () => window.removeEventListener('laboratory:notebook-updated', handleNotebookUpdate)
  }, [storageKey, userId, lab])

  const saveEntries = (next: LabNotebookEntry[]) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setEntries(next)
      setError('')
      return true
    } catch {
      setError('Could not save this practical on the device. Check available browser storage and try again.')
      return false
    }
  }

  const notebookEntries = [...serverEntries, ...entries.filter((entry) => !serverEntries.some((serverEntry) => serverEntry.id === entry.id))]
    .sort((left, right) => Date.parse(right.recordedAt) - Date.parse(left.recordedAt))

  const recordTrial = async (event: FormEvent) => {
    event.preventDefault()
    if (!measurement.trim() || !observation.trim() || !conclusion.trim()) {
      setError('Record a measurement, observation and conclusion for this trial.')
      return
    }
    const entry: LabNotebookEntry = { id: crypto.randomUUID(), measurement: measurement.trim(), observation: observation.trim(), conclusion: conclusion.trim(), recordedAt: new Date().toISOString() }
    const next = [entry, ...entries]
    if (saveEntries(next)) {
      setMeasurement('')
      setObservation('')
      setConclusion('')
      setSyncing(true)
      setSyncMessage('Saving a server-backed copy…')
      try {
        await onSyncEntry(entry)
        setSyncMessage('Saved on this device and to your Vester account.')
      } catch (reason) {
        setSyncMessage(`Saved on this device only. Server sync failed: ${reason instanceof Error ? reason.message : 'Please try again.'}`)
      } finally {
        setSyncing(false)
      }
    }
  }

  const deleteEntry = async (entry: LabNotebookEntry) => {
    if (entry.sessionId) {
      try {
        await onDeleteEntry(entry)
      } catch (reason) {
        setSyncMessage(`Could not update the server record: ${reason instanceof Error ? reason.message : 'Please try again.'}`)
        return
      }
    }
    if (entries.some((item) => item.id === entry.id)) saveEntries(entries.filter((item) => item.id !== entry.id))
    setSyncMessage('Trial removed from your active notebook.')
  }

  const downloadNotebook = () => {
    const content = [`${prompt.title}\n${prompt.objective}`, ...notebookEntries.map((entry, index) => `\nTrial ${notebookEntries.length - index} · ${new Date(entry.recordedAt).toLocaleString()}\nMeasurement: ${entry.measurement}\nObservation: ${entry.observation}\nConclusion: ${entry.conclusion}`)].join('\n')
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${lab}-practical-notebook.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  return <section className="lab-notebook panel" aria-label={`${lab} practical notebook`}>
    <div className="lab-notebook-heading"><div><span className="eyebrow">YOUR DIGITAL LAB BOOK</span><h2>{prompt.title}</h2><p>{prompt.objective}</p></div><span className="lab-notebook-count">{notebookEntries.length} trial{notebookEntries.length === 1 ? '' : 's'} saved</span></div>
    <form className="lab-notebook-form" onSubmit={(event) => void recordTrial(event)}>
      <label><span>Measurement</span><input value={measurement} onChange={(event) => setMeasurement(event.target.value)} maxLength={240} placeholder={prompt.measurement} /></label>
      <label><span>Observation</span><textarea value={observation} onChange={(event) => setObservation(event.target.value)} maxLength={1200} rows={3} placeholder="What changed when you adjusted the controls?" /></label>
      <label><span>Conclusion</span><textarea value={conclusion} onChange={(event) => setConclusion(event.target.value)} maxLength={1200} rows={3} placeholder="What does the evidence tell you? What would you test next?" /></label>
      {error && <p className="lab-inline-error" role="alert">{error}</p>}
      {syncError && <p className="lab-inline-error" role="alert">Could not load server-saved records. Existing device notes remain available. {syncError}</p>}
      {syncMessage && <p className={syncMessage.includes('failed') || syncMessage.includes('Could not') ? 'lab-inline-error' : 'lab-guide-status'} role={syncMessage.includes('failed') || syncMessage.includes('Could not') ? 'alert' : 'status'}>{syncMessage}</p>}
      <div className="lab-notebook-actions"><span>Notes stay on this device and are backed up to your Vester account when online.</span><Button type="submit" disabled={syncing || !measurement.trim() || !observation.trim() || !conclusion.trim()}>{syncing ? 'Saving…' : 'Record trial'} <Plus size={14} /></Button></div>
    </form>
    {notebookEntries.length > 0 && <div className="lab-notebook-entries">
      {notebookEntries.map((entry, index) => <article key={entry.id}><div className="lab-notebook-entry-heading"><strong>Trial {notebookEntries.length - index}</strong><time dateTime={entry.recordedAt}>{new Date(entry.recordedAt).toLocaleString()}</time><button type="button" aria-label={`Delete trial ${notebookEntries.length - index}`} onClick={() => void deleteEntry(entry)}><Trash2 size={14} /></button></div><p><b>Measurement:</b> {entry.measurement}</p><p><b>Observation:</b> {entry.observation}</p><p><b>Conclusion:</b> {entry.conclusion}</p></article>)}
      <div className="lab-notebook-actions"><span>Keep your practical record for revision or sharing with your teacher.</span><Button type="button" variant="secondary" onClick={downloadNotebook}>Download lab book <FileText size={14} /></Button></div>
    </div>}
  </section>
}

type CircuitDiagnosticAttempt = { choice: string; correct: boolean }
const circuitDiagnosisOptions = [
  { id: 'open-return', label: 'A return connection is open.' },
  { id: 'switch-open', label: 'The switch is open.' },
  { id: 'resistance-too-high', label: 'The resistance setting is too high.' },
]

function CircuitDiagram({ voltage, resistance, secondResistance, topology, switchClosed, current, returnLeadDisconnected = false }: {
  voltage: number; resistance: number; secondResistance: number; topology: 'single' | 'series' | 'parallel'; switchClosed: boolean; current: number; returnLeadDisconnected?: boolean
}) {
  const switchWire = switchClosed ? 'M330 60h24' : 'M330 60l21-12'
  return <div className="lab-circuit">
    <svg viewBox="0 0 430 170" role="img" aria-label={`${topology} circuit, ${voltage} volt source, ammeter reads ${current.toFixed(3)} amperes${returnLeadDisconnected ? ', visible gap in the return path' : ''}`}>
      <path className="lab-svg-wire" d={`M55 60H${topology === 'parallel' ? 115 : topology === 'series' ? 105 : 150} ${topology === 'single' ? 'H150' : ''}`} />
      {topology === 'single' && <><rect className="lab-svg-resistor" x="150" y="46" width="64" height="28" rx="4" /><text className="lab-svg-label" x="182" y="64" textAnchor="middle">{resistance.toFixed(1)} Ω</text><path className="lab-svg-wire" d="M214 60H306" /></>}
      {topology === 'series' && <><rect className="lab-svg-resistor" x="105" y="46" width="62" height="28" rx="4" /><text className="lab-svg-label" x="136" y="64" textAnchor="middle">{resistance.toFixed(1)} Ω</text><path className="lab-svg-wire" d="M167 60H205" /><rect className="lab-svg-resistor" x="205" y="46" width="62" height="28" rx="4" /><text className="lab-svg-label" x="236" y="64" textAnchor="middle">{secondResistance.toFixed(1)} Ω</text><path className="lab-svg-wire" d="M267 60H306" /></>}
      {topology === 'parallel' && <><path className="lab-svg-wire" d="M115 60H330M115 60V130M115 130H390V60M190 60V78M190 112V130M260 60V78M260 112V130" /><rect className="lab-svg-resistor lab-svg-resistor-vertical" x="172" y="78" width="36" height="34" rx="4" /><text className="lab-svg-label" x="190" y="99" textAnchor="middle">{resistance.toFixed(1)}Ω</text><rect className="lab-svg-resistor lab-svg-resistor-vertical" x="242" y="78" width="36" height="34" rx="4" /><text className="lab-svg-label" x="260" y="99" textAnchor="middle">{secondResistance.toFixed(1)}Ω</text></>}
      <path className="lab-svg-wire" d={`${topology === 'parallel' ? '' : 'M306 60H330'}${switchWire}M354 60H390V130`} />
      {returnLeadDisconnected
        ? <><path className="lab-svg-wire" d="M390 130H235" /><path className="lab-svg-wire" d="M220 130H55V92M55 60V70" /><circle className="lab-svg-open-terminal" cx="235" cy="130" r="3" /><circle className="lab-svg-open-terminal" cx="220" cy="130" r="3" /></>
        : <path className="lab-svg-wire" d="M390 130H55V92M55 60V70" />}
      <line className="lab-svg-battery" x1="42" y1="72" x2="68" y2="72" /><line className="lab-svg-battery" x1="48" y1="90" x2="62" y2="90" />
      <text className="lab-svg-label" x="20" y="112">{voltage.toFixed(1)} V</text>
      <circle className="lab-svg-switch-node" cx="330" cy="60" r="3" /><circle className="lab-svg-switch-node" cx="354" cy="60" r="3" />
      <text className="lab-svg-small" x="331" y="42">{switchClosed ? 'CLOSED' : 'OPEN'}</text>
      <circle className="lab-svg-meter" cx="390" cy="94" r="15" /><text className="lab-svg-meter-text" x="390" y="98" textAnchor="middle">A</text>
      <text className="lab-svg-small" x="390" y="157" textAnchor="middle">{current.toFixed(3)} A</text>
    </svg>
  </div>
}

function CircuitTroubleshootingPanel({ active, diagnosis, onDiagnosisChange, attempts, diagnosed, repaired, current, switchClosed, feedback, error, saving, saved, restricted, onStart, onSubmit, onRepair, onSave }: {
  active: boolean
  diagnosis: string
  onDiagnosisChange: (value: string) => void
  attempts: CircuitDiagnosticAttempt[]
  diagnosed: boolean
  repaired: boolean
  current: number
  switchClosed: boolean
  feedback: string
  error: string
  saving: boolean
  saved: boolean
  restricted: boolean
  onStart: () => void
  onSubmit: (event: FormEvent) => void
  onRepair: () => void
  onSave: () => void
}) {
  const incorrectCount = attempts.filter((attempt) => !attempt.correct).length
  return <section className="lab-troubleshooting panel" aria-labelledby="circuit-troubleshooting-title">
    <div className="lab-troubleshooting-heading">
      <div><span className="eyebrow">DIAGNOSE · TEST · REPAIR</span><h2 id="circuit-troubleshooting-title">Circuit troubleshooting</h2></div>
      <Button type="button" variant="secondary" onClick={onStart} disabled={restricted}>{active ? 'Restart challenge' : 'Start fault challenge'} <RotateCcw size={14} /></Button>
    </div>
    {restricted
      ? <p>Fault challenges and guided hints are unavailable during a controlled examination.</p>
      : !active
      ? <p>Investigate a controlled circuit fault. Your voltage, resistance and topology settings are preserved, and the completed diagnostic can be saved as simulated notebook evidence.</p>
      : <>
          <p className="lab-troubleshooting-symptom">{switchClosed ? 'The switch is closed, but' : 'The switch is open, and'} the ammeter reads <strong>{current.toFixed(3)} A</strong>. Inspect both circuit views, select a diagnosis, then test your repair.</p>
          <form className="lab-troubleshooting-form" onSubmit={onSubmit}>
            <label className="lab-text-field"><span>What best explains the evidence?</span><select value={diagnosis} onChange={(event) => onDiagnosisChange(event.target.value)} disabled={diagnosed || repaired}><option value="">Select a diagnosis</option>{circuitDiagnosisOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
            <Button type="submit" disabled={!diagnosis || diagnosed || repaired}>Check diagnosis <Check size={14} /></Button>
          </form>
          {diagnosed && !repaired && <Button type="button" onClick={onRepair}>Reconnect the return lead <Zap size={14} /></Button>}
          {repaired && <div className="lab-troubleshooting-result">
            <p>Return path restored. The live ammeter now reads <strong>{current.toFixed(3)} A</strong>{!switchClosed ? ' after closing the switch.' : '.'}</p>
            <Button type="button" variant="secondary" onClick={onSave} disabled={!switchClosed || current <= 0 || saving || saved}>{saving ? 'Saving evidence…' : saved ? 'Evidence saved' : 'Save diagnostic evidence to notebook'} <Save size={14} /></Button>
          </div>}
          {attempts.length > 0 && <p className="lab-troubleshooting-attempts" aria-label="Diagnostic attempt summary">Responses recorded: {attempts.length} · Reconsidered: {incorrectCount}</p>}
          {feedback && <p className="lab-guide-status" role="status">{feedback}</p>}
          {error && <p className="lab-inline-error" role="alert">{error}</p>}
        </>}
  </section>
}

function ElectronicsLaboratory({ onSaveReport, assistanceDisabled }: {
  onSaveReport: (entry: LabNotebookEntry) => Promise<void>
  assistanceDisabled: boolean
}) {
  const [voltage, setVoltage] = useState(12)
  const [resistance, setResistance] = useState(4)
  const [secondResistance, setSecondResistance] = useState(6)
  const [topology, setTopology] = useState<CircuitTopology>('single')
  const [switchClosed, setSwitchClosed] = useState(true)
  const [workspace, setWorkspace] = useState(false)
  const [circuitInput, setCircuitInput] = useState('')
  const [circuitEmbedUrl, setCircuitEmbedUrl] = useState('')
  const [circuitError, setCircuitError] = useState('')
  const [placedComponents, setPlacedComponents] = useState<string[]>([])
  const [apparatusLayout, setApparatusLayout] = useState<ApparatusLayout>()
  const [connections, setConnections] = useState<CircuitConnection[]>(() => createPresetCircuitConnections('single'))
  const [troubleshootingActive, setTroubleshootingActive] = useState(false)
  const [diagnosis, setDiagnosis] = useState('')
  const [diagnosticAttempts, setDiagnosticAttempts] = useState<CircuitDiagnosticAttempt[]>([])
  const [faultDiagnosed, setFaultDiagnosed] = useState(false)
  const [faultRepaired, setFaultRepaired] = useState(false)
  const [diagnosticFeedback, setDiagnosticFeedback] = useState('')
  const [diagnosticError, setDiagnosticError] = useState('')
  const [diagnosticReportId, setDiagnosticReportId] = useState('')
  const [diagnosticReportSaved, setDiagnosticReportSaved] = useState(false)
  const [diagnosticSaving, setDiagnosticSaving] = useState(false)
  useLaboratorySnapshot('electronics', () => ({
    voltage, resistance, secondResistance, topology, switchClosed, apparatusLayout, connections,
    troubleshootingActive, diagnosis, diagnosticAttempts, faultDiagnosed, faultRepaired,
    diagnosticReportId, diagnosticReportSaved,
  }), (snapshot) => {
    if (typeof snapshot.voltage === 'number') setVoltage(snapshot.voltage)
    if (typeof snapshot.resistance === 'number') setResistance(snapshot.resistance)
    if (typeof snapshot.secondResistance === 'number') setSecondResistance(snapshot.secondResistance)
    const restoredTopology = snapshot.topology === 'single' || snapshot.topology === 'series' || snapshot.topology === 'parallel'
      ? snapshot.topology
      : 'single'
    if (snapshot.topology === 'single' || snapshot.topology === 'series' || snapshot.topology === 'parallel') setTopology(restoredTopology)
    setConnections(isCircuitConnectionList(snapshot.connections)
      ? snapshot.connections
      : createPresetCircuitConnections(restoredTopology))
    if (typeof snapshot.switchClosed === 'boolean') setSwitchClosed(snapshot.switchClosed)
    if (isApparatusLayout(snapshot.apparatusLayout)) setApparatusLayout(snapshot.apparatusLayout)
    if (typeof snapshot.troubleshootingActive === 'boolean') setTroubleshootingActive(snapshot.troubleshootingActive)
    if (typeof snapshot.diagnosis === 'string' && circuitDiagnosisOptions.some((item) => item.id === snapshot.diagnosis)) setDiagnosis(snapshot.diagnosis)
    if (Array.isArray(snapshot.diagnosticAttempts) && snapshot.diagnosticAttempts.length <= 30
      && snapshot.diagnosticAttempts.every((item) => item && typeof item === 'object'
        && typeof (item as CircuitDiagnosticAttempt).choice === 'string'
        && circuitDiagnosisOptions.some((choice) => choice.id === (item as CircuitDiagnosticAttempt).choice)
        && typeof (item as CircuitDiagnosticAttempt).correct === 'boolean')) {
      setDiagnosticAttempts(snapshot.diagnosticAttempts as CircuitDiagnosticAttempt[])
    }
    if (typeof snapshot.faultDiagnosed === 'boolean') setFaultDiagnosed(snapshot.faultDiagnosed)
    if (typeof snapshot.faultRepaired === 'boolean') setFaultRepaired(snapshot.faultRepaired)
    if (typeof snapshot.diagnosticReportId === 'string' && snapshot.diagnosticReportId.length <= 100) setDiagnosticReportId(snapshot.diagnosticReportId)
    if (typeof snapshot.diagnosticReportSaved === 'boolean') setDiagnosticReportSaved(snapshot.diagnosticReportSaved)
  })
  const circuit = calculateCircuit(topology, voltage, resistance, secondResistance)
  const wiringStatus = circuitConnectionStatus(topology, connections)
  const wiringComplete = wiringStatus.complete
  const returnLeadDisconnected = troubleshootingActive && !faultRepaired
  const readings = measureCircuit(circuit, switchClosed && wiringComplete, returnLeadDisconnected)
  const equivalentResistance = readings.equivalentResistance
  const current = readings.current
  const power = readings.power
  const changeTopology = (nextTopology: CircuitTopology) => {
    setTopology(nextTopology)
    setConnections(createPresetCircuitConnections(nextTopology))
  }
  const connectTerminals = (from: CircuitTerminalId, to: CircuitTerminalId) => {
    try {
      const connection = createCircuitConnection(from, to)
      if (connections.some((existing) => existing.id === connection.id)) {
        return 'Those terminals are already connected.'
      }
      setConnections((current) => [...current, connection])
      return `Wire connected: ${labelCircuitTerminal(from)} to ${labelCircuitTerminal(to)}.`
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not connect those terminals.'
    }
  }
  useEffect(() => {
    if (!assistanceDisabled || !troubleshootingActive) return
    setTroubleshootingActive(false)
    setDiagnosis('')
    setDiagnosticAttempts([])
    setFaultDiagnosed(false)
    setFaultRepaired(false)
    setDiagnosticFeedback('')
    setDiagnosticReportId('')
    setDiagnosticReportSaved(false)
  }, [assistanceDisabled, troubleshootingActive])
  useLaboratoryAction('electronics', (parameters) => {
    if (typeof parameters.voltage === 'number' && parameters.voltage >= 1 && parameters.voltage <= 24) setVoltage(parameters.voltage)
    if (typeof parameters.resistance === 'number' && parameters.resistance >= 0.5 && parameters.resistance <= 20) setResistance(parameters.resistance)
  })
  useLaboratoryControl('electronics', (action) => {
    if (action === 'reset') {
      setVoltage(12)
      setResistance(4)
      setSecondResistance(6)
      changeTopology('single')
      setSwitchClosed(true)
      setPlacedComponents([])
      setApparatusLayout(undefined)
      setTroubleshootingActive(false)
      setDiagnosis('')
      setDiagnosticAttempts([])
      setFaultDiagnosed(false)
      setFaultRepaired(false)
      setDiagnosticFeedback('')
      setDiagnosticError('')
      setDiagnosticReportId('')
      setDiagnosticReportSaved(false)
    } else if (action === 'pause') {
      setSwitchClosed(false)
    } else if (action === 'resume') {
      setSwitchClosed(true)
    }
  })
  useEffect(() => {
    const handleComponentAdded = (event: Event) => {
      const detail = (event as CustomEvent<{ lab: LabId; component: string }>).detail
      if (detail?.lab === 'electronics' && detail.component) {
        setPlacedComponents((components) => components.includes(detail.component)
          ? components
          : [...components, detail.component])
      }
    }
    window.addEventListener('laboratory:component-added', handleComponentAdded)
    return () => window.removeEventListener('laboratory:component-added', handleComponentAdded)
  }, [])
  const startTroubleshooting = () => {
    if (!wiringComplete) {
      setDiagnosticFeedback('Complete one of the supported circuit layouts before starting the troubleshooting challenge.')
      return
    }
    setTroubleshootingActive(true)
    setSwitchClosed(true)
    setDiagnosis('')
    setDiagnosticAttempts([])
    setFaultDiagnosed(false)
    setFaultRepaired(false)
    setDiagnosticFeedback('Challenge started. The switch is closed, but the ammeter reports no current. Inspect the circuit and diagnose the fault.')
    setDiagnosticError('')
    setDiagnosticReportId(crypto.randomUUID())
    setDiagnosticReportSaved(false)
  }
  const submitDiagnosis = (event: FormEvent) => {
    event.preventDefault()
    if (!troubleshootingActive || !diagnosis || faultDiagnosed) return
    const correct = diagnosis === 'open-return'
    setDiagnosticAttempts((attempts) => [...attempts, { choice: diagnosis, correct }].slice(-30))
    if (correct) {
      setFaultDiagnosed(true)
      setDiagnosticFeedback('Diagnosis supported by the evidence. Reconnect the open return path, then verify the ammeter reading.')
      return
    }
    const misses = diagnosticAttempts.filter((attempt) => !attempt.correct).length + 1
    setDiagnosticFeedback(misses < 2
      ? 'That does not explain the evidence yet. Hint: a closed switch alone does not guarantee a complete circuit.'
      : 'Try tracing the entire path from the source, through the load, and back to the source.')
  }
  const repairReturnLead = () => {
    if (!faultDiagnosed || faultRepaired) return
    setFaultRepaired(true)
    setDiagnosticFeedback('Return path reconnected. Verify that the switch is closed and compare the calculated current with the pre-fault circuit value.')
    setDiagnosticError('')
  }
  const saveDiagnosticEvidence = async () => {
    if (!faultRepaired || !switchClosed || current <= 0 || !diagnosticReportId || diagnosticReportSaved || diagnosticSaving) return
    setDiagnosticSaving(true)
    setDiagnosticError('')
    const attemptSummary = diagnosticAttempts.map((attempt) => {
      const option = circuitDiagnosisOptions.find((item) => item.id === attempt.choice)
      return `${option?.label || 'Unknown response'} (${attempt.correct ? 'supported' : 'not supported'})`
    }).join('; ')
    try {
      await onSaveReport({
        id: diagnosticReportId,
        recordedAt: new Date().toISOString(),
        measurement: `Virtual calculated current after repair: ${current.toFixed(3)} A; diagnostic attempts: ${diagnosticAttempts.length}.`,
        observation: `Controlled troubleshooting challenge: an open return lead caused a zero-current reading. Diagnosis history: ${attemptSummary || 'correct on first response'}.`,
        conclusion: `Reconnect the return path to restore a complete circuit. With the switch closed, Ohm's law predicts ${circuit.current.toFixed(3)} A for the configured ${voltage.toFixed(1)} V supply and ${equivalentResistance.toFixed(2)} Ω equivalent resistance. This is simulated evidence, not a physical measurement.`,
      })
      setDiagnosticReportSaved(true)
      setDiagnosticFeedback('Troubleshooting evidence saved to your laboratory notebook.')
    } catch (reason) {
      setDiagnosticError(reason instanceof Error ? reason.message : 'Could not save troubleshooting evidence.')
    } finally {
      setDiagnosticSaving(false)
    }
  }
  const connectCircuit = (event: FormEvent) => {
    event.preventDefault()
    try {
      const url = new URL(circuitInput.trim())
      const match = url.pathname.match(/^\/embed\/([^/]+)/)
      if (!/^(www\.)?tinkercad\.com$/i.test(url.hostname) || !match) throw new Error('Paste a Tinkercad circuit embed link from the circuit share options.')
      setCircuitEmbedUrl(`https://www.tinkercad.com/embed/${match[1]}?editbtn=1`)
      setCircuitError('')
      setWorkspace(true)
    } catch (error) {
      setCircuitEmbedUrl('')
      setCircuitError(error instanceof Error ? error.message : 'That circuit link could not be opened.')
    }
  }
  return <>
    <section className="lab-overview-grid"><article className="lab-feature panel"><div className="lab-feature-heading"><span className="lab-icon"><Zap size={22} /></span><div><span className="eyebrow">ELECTRONICS LABORATORY · VIRTUAL BENCH</span><h2>Build a circuit and take readings</h2></div></div><p>Connect component terminals in the 3D bench, close the switch, and use the virtual meters to compare your predicted and measured current.</p><CircuitDiagram voltage={voltage} resistance={resistance} secondResistance={secondResistance} topology={topology} switchClosed={switchClosed} current={current} returnLeadDisconnected={returnLeadDisconnected} /><Suspense fallback={<LazyPageFallback label="Loading 3D circuit apparatus…" />}><SharedApparatus3D subject="electronics" practical={topology} measurements={{ current, voltage, resistance, secondResistance }} layout={apparatusLayout} onLayoutChange={setApparatusLayout} switchClosed={switchClosed} onSwitchChange={() => setSwitchClosed((closed) => !closed)} topology={topology} returnLeadDisconnected={returnLeadDisconnected} connections={connections} onConnectTerminals={connectTerminals} onRemoveConnection={(id) => setConnections((current) => current.filter((connection) => connection.id !== id))} onClearConnections={() => setConnections([])} /></Suspense>{placedComponents.length > 0 && <div className="lab-placed-components" aria-label="Components added to the circuit"><span>Placed components</span>{placedComponents.map((component) => <button type="button" key={component} onClick={() => setPlacedComponents((components) => components.filter((item) => item !== component))}>{component} <X size={11} /></button>)}</div>}<div className="lab-metrics"><div><span>Source</span><strong>{voltage.toFixed(1)} V</strong></div><div><span>Equivalent resistance</span><strong>{wiringComplete ? `${equivalentResistance.toFixed(2)} Ω` : 'Unavailable'}</strong></div><div><span>Ammeter reading</span><strong>{wiringComplete ? `${current.toFixed(3)} A` : 'Unavailable'}</strong></div><div><span>Total power</span><strong>{wiringComplete ? `${power.toFixed(2)} W` : 'Unavailable'}</strong></div></div><p className="lab-circuit-wiring-status" role="status">{wiringComplete ? 'Wiring matches the selected supported circuit; readings are available.' : `Wiring incomplete or unsupported (${wiringStatus.connectedCount}/${wiringStatus.requiredCount} required connections; ${wiringStatus.extraCount} unsupported). Measurements are unavailable until corrected.`}</p></article><aside className="lab-controls panel"><div className="panel-heading"><div><span className="eyebrow">VIRTUAL COMPONENTS</span><h3>Assemble the circuit</h3></div></div><label className="lab-text-field"><span>Connection layout</span><select value={topology} onChange={(event) => changeTopology(event.target.value as typeof topology)}><option value="single">One resistor</option><option value="series">Two resistors · series</option><option value="parallel">Two resistors · parallel</option></select></label><label className="lab-range"><span><b>Supply voltage</b><strong>{voltage.toFixed(1)} V</strong></span><input type="range" min="1" max="24" step="0.5" value={voltage} onChange={(event) => setVoltage(Number(event.target.value))} /></label><label className="lab-range"><span><b>R₁</b><strong>{resistance.toFixed(1)} Ω</strong></span><input type="range" min="0.5" max="20" step="0.5" value={resistance} onChange={(event) => setResistance(Number(event.target.value))} /></label>{topology !== 'single' && <label className="lab-range"><span><b>R₂</b><strong>{secondResistance.toFixed(1)} Ω</strong></span><input type="range" min="0.5" max="20" step="0.5" value={secondResistance} onChange={(event) => setSecondResistance(Number(event.target.value))} /></label>}<button className={`lab-switch-control ${switchClosed ? 'lab-switch-control-on' : ''}`} type="button" aria-pressed={switchClosed} onClick={() => setSwitchClosed((closed) => !closed)}><span className="lab-switch-control-icon"><i /></span><span>{switchClosed ? returnLeadDisconnected ? 'Switch closed · return path interrupted' : 'Switch closed · circuit complete' : 'Switch open · no current flows'}</span></button><div className="lab-formula"><span>Ohm’s law</span><strong>{!wiringComplete ? 'Incomplete wiring: readings unavailable' : !switchClosed ? 'Open circuit: I = 0 A' : returnLeadDisconnected ? 'Interrupted return: I = 0 A' : 'I = V / Rₑq'}</strong><p>{!wiringComplete ? 'Match the wire connections to the selected single, series, or parallel preset.' : returnLeadDisconnected ? 'The switch is closed, but an open return connection interrupts current flow.' : !switchClosed ? 'Close the switch to complete the circuit and take a reading.' : `${voltage.toFixed(1)} V ÷ ${equivalentResistance.toFixed(2)} Ω = ${current.toFixed(3)} A`}</p></div><div className="lab-examples"><span>Try a challenge</span><button type="button" onClick={() => { changeTopology('series'); setVoltage(12); setResistance(4); setSecondResistance(6); setSwitchClosed(true) }}>Series · predict current</button><button type="button" onClick={() => { changeTopology('parallel'); setVoltage(12); setResistance(6); setSecondResistance(6); setSwitchClosed(true) }}>Parallel · compare paths</button></div></aside></section>
    <CircuitTroubleshootingPanel
      active={troubleshootingActive}
      diagnosis={diagnosis}
      onDiagnosisChange={setDiagnosis}
      attempts={diagnosticAttempts}
      diagnosed={faultDiagnosed}
      repaired={faultRepaired}
      current={current}
      switchClosed={switchClosed}
      feedback={diagnosticFeedback}
      error={diagnosticError}
      saving={diagnosticSaving}
      saved={diagnosticReportSaved}
      restricted={assistanceDisabled}
      onStart={startTroubleshooting}
      onSubmit={submitDiagnosis}
      onRepair={repairReturnLead}
      onSave={() => void saveDiagnosticEvidence()}
    />
    {wiringComplete
      ? <ExperimentDesigner lab="electronics" practicalTitle={`${topology} circuit investigation`} measurements={[
          { key: 'source-voltage', label: 'Supply voltage', value: voltage, unit: 'V' },
          { key: 'resistance-1', label: 'Resistance R1', value: resistance, unit: 'Ω' },
          ...(topology === 'single' ? [] : [{ key: 'resistance-2', label: 'Resistance R2', value: secondResistance, unit: 'Ω' }]),
          { key: 'equivalent-resistance', label: 'Equivalent resistance', value: equivalentResistance, unit: 'Ω' },
          { key: 'current', label: 'Circuit current', value: current, unit: 'A' },
          { key: 'power', label: 'Circuit power', value: power, unit: 'W' },
        ]} onSaveReport={onSaveReport} />
      : <p className="lab-circuit-wiring-status" role="status">Complete a supported circuit connection set before recording measurements or saving experiment evidence.</p>}
    <section className="lab-tinkercad panel"><div className="lab-tinkercad-heading"><div><span className="eyebrow">CIRCUIT BUILDER</span><h2>Connect a Tinkercad circuit</h2><p>Open Tinkercad to create or sign in, then paste the circuit’s shareable embed link here. Private editor pages require your Tinkercad account.</p></div><a className="button-secondary" href="https://www.tinkercad.com/circuits" target="_blank" rel="noreferrer">Launch Tinkercad <ArrowRight size={14} /></a></div><form className="lab-tinkercad-connect" onSubmit={connectCircuit}><label className="lab-text-field"><span>Circuit embed link</span><input type="url" value={circuitInput} onChange={(event) => setCircuitInput(event.target.value)} placeholder="https://www.tinkercad.com/embed/..." required /></label><Button type="submit">Connect circuit <ArrowRight size={14} /></Button></form>{circuitError && <p className="lab-inline-error" role="alert">{circuitError}</p>}{workspace && circuitEmbedUrl && <div className="lab-tinkercad-frame-wrap"><iframe className="lab-tinkercad-frame" src={circuitEmbedUrl} title="Shared Tinkercad circuit" referrerPolicy="no-referrer-when-downgrade" allow="fullscreen" /><a className="button-secondary" href={circuitEmbedUrl} target="_blank" rel="noreferrer">Open circuit separately <ArrowRight size={14} /></a></div>}</section>
  </>
}

function ProgrammingLaboratory() {
  type Compiler = { name: string; language: string; version: string }
  const fallbackCompilers: Compiler[] = [
    { name: 'gcc-13.2.0-c', language: 'C', version: '13.2.0' }, { name: 'gcc-13.2.0', language: 'C++', version: '13.2.0' },
    { name: 'cpython-3.13.8', language: 'Python', version: '3.13.8' }, { name: 'nodejs-20.17.0', language: 'JavaScript', version: '20.17.0' },
    { name: 'typescript-5.6.2', language: 'TypeScript', version: '5.6.2' }, { name: 'openjdk-jdk-21+35', language: 'Java', version: '21' },
    { name: 'go-1.23.2', language: 'Go', version: '1.23.2' }, { name: 'rust-1.82.0', language: 'Rust', version: '1.82.0' },
    { name: 'php-8.3.12', language: 'PHP', version: '8.3.12' }, { name: 'ruby-3.4.9', language: 'Ruby', version: '3.4.9' },
    { name: 'mono-6.12.0.199', language: 'C#', version: '6.12.0' }, { name: 'swift-6.0.1', language: 'Swift', version: '6.0.1' },
    { name: 'r-4.4.1', language: 'R', version: '4.4.1' }, { name: 'bash', language: 'Bash script', version: '5.2' },
    { name: 'sqlite-3.46.1', language: 'SQL', version: '3.46.1' },
  ]
  const [compilers, setCompilers] = useState(fallbackCompilers)
  const [language, setLanguage] = useState('C')
  const [code, setCode] = useState('#include <stdio.h>\n\nint main(void) {\n    printf("Hello from C!\\n");\n    return 0;\n}\n')
  const [stdin, setStdin] = useState('')
  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)
  useLaboratorySnapshot('programming', () => ({ language, code, stdin }), (snapshot) => {
    if (typeof snapshot.language === 'string') setLanguage(snapshot.language)
    if (typeof snapshot.code === 'string') setCode(snapshot.code)
    if (typeof snapshot.stdin === 'string') setStdin(snapshot.stdin)
  })
  useLaboratoryAction('programming', (parameters) => {
    if (typeof parameters.language === 'string' && compilers.some((item) => item.language === parameters.language)) setLanguage(parameters.language)
    if (typeof parameters.code === 'string' && parameters.code.length <= 2000) setCode(parameters.code)
    setOutput('Guided step loaded. Run the program to see its output.')
  })
  useLaboratoryControl('programming', (action) => {
    if (action === 'reset') {
      setLanguage('C')
      setCode('#include <stdio.h>\n\nint main(void) {\n    printf("Hello from C!\\n");\n    return 0;\n}\n')
      setStdin('')
      setOutput('')
    }
  })
  useEffect(() => {
    let active = true
    fetch('https://wandbox.org/api/list.json').then((response) => {
      if (!response.ok) throw new Error('Compiler list unavailable')
      return response.json() as Promise<Compiler[]>
    }).then((items) => {
      if (!active || !Array.isArray(items)) return
      const stable = items.filter((item) => item?.name && item?.language && !/head|snapshot|git/i.test(item.name))
      const byLanguage = new Map<string, Compiler>()
      stable.forEach((item) => {
        const label = item.language === 'CPP' ? 'C++' : item.language === 'Bash script' ? 'Bash' : item.language
        if (!byLanguage.has(label)) byLanguage.set(label, { ...item, language: label })
      })
      const allCompilers = [...byLanguage.values()]
      if (allCompilers.some((item) => item.language === 'C')) setCompilers(allCompilers)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])
  const selectedCompiler = compilers.find((item) => item.language === language) || compilers[0]
  const starterFor = (selected: string) => ({
    C: '#include <stdio.h>\n\nint main(void) {\n    printf("Hello from C!\\n");\n    return 0;\n}\n',
    'C++': '#include <iostream>\n\nint main() {\n    std::cout << "Hello from C++!\\n";\n    return 0;\n}\n',
    Python: 'print("Hello from Python!")\n',
    JavaScript: 'console.log("Hello from JavaScript!");\n',
    TypeScript: 'const message: string = "Hello from TypeScript!";\nconsole.log(message);\n',
    Java: 'public class prog {\n    public static void main(String[] args) {\n        System.out.println("Hello from Java!");\n    }\n}\n',
    Go: 'package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello from Go!")\n}\n',
    Rust: 'fn main() {\n    println!("Hello from Rust!");\n}\n',
    PHP: '<?php\necho "Hello from PHP!\\n";\n',
    Ruby: 'puts "Hello from Ruby!"\n',
    'C#': 'using System;\n\nclass Program {\n    static void Main() { Console.WriteLine("Hello from C#!"); }\n}\n',
    Swift: 'print("Hello from Swift!")\n',
    R: 'cat("Hello from R!\\n")\n',
    Bash: 'printf "Hello from Bash!\\n"\n',
    SQL: 'SELECT "Hello from SQL!" AS message;\n',
  } as Record<string, string>)[selected] || ''
  const runCode = async () => {
    if (code.length > 20000 || stdin.length > 4000) {
      setOutput('Keep code under 20,000 characters and standard input under 4,000 characters.')
      return
    }
    setRunning(true)
    setOutput('Compiling and running in the Wandbox sandbox...')
    try {
      const response = await fetch('https://wandbox.org/api/compile.json', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ compiler: selectedCompiler.name, code, stdin, options: '', 'compiler-option-raw': '', 'runtime-option-raw': '' }),
      })
      if (!response.ok) throw new Error(`Compiler service returned HTTP ${response.status}.`)
      const result = await response.json() as { status?: string; compiler_message?: string; program_message?: string; program_error?: string; signal?: string }
      const lines = [result.compiler_message, result.program_message, result.program_error, result.signal ? `Signal: ${result.signal}` : ''].filter(Boolean)
      setOutput(lines.join('\n') || (result.status === '0' ? 'Program finished with no output.' : `Compiler status: ${result.status || 'unknown'}`))
    } catch (error) {
      setOutput(error instanceof Error ? `${error.message}\nCheck your connection and try again.` : 'Could not reach the compiler service.')
    } finally {
      setRunning(false)
    }
  }
  const fileExtension = ({ C: 'c', 'C++': 'cpp', Python: 'py', JavaScript: 'js', TypeScript: 'ts', Java: 'java', Go: 'go', Rust: 'rs', PHP: 'php', Ruby: 'rb', 'C#': 'cs', Swift: 'swift', R: 'r', Bash: 'sh', SQL: 'sql' } as Record<string, string>)[language] || 'txt'
  return <section className="lab-workbench panel"><div className="lab-workbench-heading"><div><span className="eyebrow">PROGRAMMING LABORATORY</span><h2>Write and run code</h2></div><Button onClick={runCode} disabled={running}>{running ? 'Running…' : 'Run code'} <Play size={14} /></Button></div><div className="lab-programming-toolbar"><label><span>Language</span><select value={language} onChange={(event) => { setLanguage(event.target.value); setCode(starterFor(event.target.value)); setOutput('') }}>{[...compilers].sort((a, b) => a.language === 'C' ? -1 : b.language === 'C' ? 1 : a.language.localeCompare(b.language)).map((item) => <option key={item.name} value={item.language}>{item.language} · {item.version}</option>)}</select></label><span className="lab-compiler-version">{selectedCompiler.name}</span></div><div className="lab-code-grid"><label><span>{language === 'Java' ? 'prog.java' : `main.${fileExtension}`}</span><textarea value={code} onChange={(event) => setCode(event.target.value)} spellCheck={false} maxLength={20000} /></label><div className="lab-terminal"><span>Program output and compiler diagnostics</span><pre aria-live="polite">{output || 'Ready. Edit the starter program, then run it.'}</pre></div></div><label className="lab-stdin"><span>Standard input (optional)</span><textarea value={stdin} onChange={(event) => setStdin(event.target.value)} maxLength={4000} rows={3} placeholder="Input read by your program" /></label><p className="lab-programming-notice">Code runs on Wandbox’s public compiler service. Do not submit passwords, API keys, or private code. <a href="https://wandbox.org/" target="_blank" rel="noreferrer">About Wandbox</a></p></section>
}

function StatisticsLaboratory() {
  const [raw, setRaw] = useState('12, 18, 15, 22, 18, 20, 18')
  useLaboratorySnapshot('statistics', () => ({ raw }), (snapshot) => {
    if (typeof snapshot.raw === 'string') setRaw(snapshot.raw)
  })
  useLaboratoryAction('statistics', (parameters) => {
    if (typeof parameters.data === 'string' && parameters.data.length <= 200) setRaw(parameters.data)
  })
  useLaboratoryControl('statistics', (action) => {
    if (action === 'reset') setRaw('12, 18, 15, 22, 18, 20, 18')
  })
  const values = raw.split(',').map((value) => Number(value.trim())).filter((value) => Number.isFinite(value))
  const statistics = calculateStatistics(values)
  const mean = statistics.mean
  const median = statistics.median
  const variance = statistics.variance
  const modes = statistics.modes
  const frequency = new Map<number, number>()
  values.forEach((value) => frequency.set(value, (frequency.get(value) || 0) + 1))
  const maxFrequency = Math.max(0, ...frequency.values())
  return <section className="lab-workbench panel"><div className="lab-workbench-heading"><div><span className="eyebrow">STATISTICS LABORATORY</span><h2>Dataset analysis</h2></div></div><label className="lab-text-field"><span>Comma-separated data</span><input value={raw} onChange={(event) => setRaw(event.target.value)} /></label><div className="lab-metrics"><div><span>Count</span><strong>{values.length}</strong></div><div><span>Mean</span><strong>{mean.toFixed(2)}</strong></div><div><span>Median</span><strong>{median.toFixed(2)}</strong></div><div><span>Mode</span><strong>{modes.length ? modes.join(', ') : 'No mode'}</strong></div><div><span>Std. deviation</span><strong>{Math.sqrt(variance).toFixed(2)}</strong></div></div><div className="lab-bars">{[...frequency].map(([value, count]) => <div key={value}><span>{value}</span><i style={{ height: `${Math.max(12, count / Math.max(1, maxFrequency) * 120)}px` }} /><b>{count}</b></div>)}</div></section>
}

function ChemistryLaboratory() {
  const reagents = [
    { name: 'Hydrochloric acid · HCl', kind: 'strong-acid', note: 'Strong acid' },
    { name: 'Nitric acid · HNO₃', kind: 'strong-acid', note: 'Strong acid' },
    { name: 'Sulfuric acid · H₂SO₄', kind: 'diprotic-acid', note: 'Diprotic acid (approx.)' },
    { name: 'Ethanoic acid · CH₃COOH', kind: 'weak-acid', note: 'Weak acid' },
    { name: 'Citric acid · C₆H₈O₇', kind: 'citric-acid', note: 'Weak, triprotic acid (first step)' },
    { name: 'Sodium hydroxide · NaOH', kind: 'strong-base', note: 'Strong base' },
    { name: 'Ammonia solution · NH₃', kind: 'weak-base', note: 'Weak base' },
    { name: 'Distilled water · H₂O', kind: 'neutral', note: 'Neutral reference' },
    { name: 'Sodium bicarbonate · NaHCO₃', kind: 'buffer', note: 'Weakly basic salt' },
  ]
  const apparatus = ['Safety goggles', 'Lab coat', 'Nitrile gloves', 'Clean beaker', 'Transfer pipette', 'Universal indicator', 'Rinsed pH meter']
  const [reagentIndex, setReagentIndex] = useState(0)
  const [concentration, setConcentration] = useState(0.01)
  const [checked, setChecked] = useState(apparatus.map(() => true))
  const [observation, setObservation] = useState<{ reagent: string; concentration: number; ph: number } | null>(null)
  useLaboratorySnapshot('chemistry', () => ({ reagentIndex, concentration, checked, observation }), (snapshot) => {
    if (typeof snapshot.reagentIndex === 'number') setReagentIndex(snapshot.reagentIndex)
    if (typeof snapshot.concentration === 'number') setConcentration(snapshot.concentration)
    if (Array.isArray(snapshot.checked)) setChecked(snapshot.checked as boolean[])
    if (snapshot.observation && typeof snapshot.observation === 'object') {
      setObservation(snapshot.observation as { reagent: string; concentration: number; ph: number })
    }
  })
  useLaboratoryAction('chemistry', (parameters) => {
    if (typeof parameters.reagentIndex === 'number' && Number.isInteger(parameters.reagentIndex) && parameters.reagentIndex >= 0 && parameters.reagentIndex < reagents.length) setReagentIndex(parameters.reagentIndex)
    if (typeof parameters.concentration === 'number' && [0.001, 0.01, 0.1].includes(parameters.concentration)) setConcentration(parameters.concentration)
    setObservation(null)
  })
  useLaboratoryControl('chemistry', (action) => {
    if (action === 'reset') {
      setReagentIndex(0)
      setConcentration(0.1)
      setChecked(apparatus.map(() => true))
      setObservation(null)
    }
  })
  const selected = reagents[reagentIndex]
  const measureSample = () => {
    const ka = selected.kind === 'weak-acid' ? 1.8e-5 : 7.4e-4
    const kb = 1.8e-5
    const concentrationValue = concentration
    const weakAcidHydrogen = (-ka + Math.sqrt(ka ** 2 + 4 * ka * concentrationValue)) / 2
    const weakBaseHydroxide = (-kb + Math.sqrt(kb ** 2 + 4 * kb * concentrationValue)) / 2
    const phValue = selected.kind === 'strong-acid' ? -Math.log10(concentrationValue)
      : selected.kind === 'diprotic-acid' ? -Math.log10(Math.min(1, concentrationValue * 1.7))
        : selected.kind === 'weak-acid' ? -Math.log10(weakAcidHydrogen)
          : selected.kind === 'citric-acid' ? -Math.log10(weakAcidHydrogen)
            : selected.kind === 'strong-base' ? 14 + Math.log10(concentrationValue)
              : selected.kind === 'weak-base' ? 14 + Math.log10(weakBaseHydroxide)
                : selected.kind === 'buffer' ? 8.3 : 7
    setObservation({ reagent: selected.name, concentration: concentrationValue, ph: Math.max(0, Math.min(14, phValue)) })
  }
  const indicatorColor = !observation ? 'var(--surface-soft)' : observation.ph < 3 ? '#d8483e' : observation.ph < 5 ? '#ec8145' : observation.ph < 7 ? '#e5c747' : observation.ph < 8 ? '#64aa6e' : observation.ph < 11 ? '#4295cc' : '#6554a4'
  return <>
    <section className="lab-workbench panel"><div className="lab-workbench-heading"><div><span className="eyebrow">CHEMISTRY LABORATORY · VIRTUAL PRACTICAL</span><h2>Acid-base investigation</h2></div><span className="lab-virtual-badge">SIMULATED REAGENTS ONLY</span></div><p className="lab-safety-note">This is a computer simulation. No chemicals are supplied or handled. Never use real acids or bases without a qualified teacher, approved lab, and its safety procedures.</p><div className="lab-chemistry-grid"><section className="lab-chemistry-side"><div className="lab-chemistry-section"><h3>Reagent cabinet</h3><p>Dilute solutions · choose a sample for measurement</p><label className="lab-text-field"><span>Virtual reagent</span><select value={reagentIndex} onChange={(event) => setReagentIndex(Number(event.target.value))}>{reagents.map((reagent, index) => <option key={reagent.name} value={index}>{reagent.name} · {reagent.note}</option>)}</select></label><label className="lab-text-field"><span>Concentration</span><select value={concentration} onChange={(event) => setConcentration(Number(event.target.value))}><option value={0.001}>0.001 mol/L · very dilute</option><option value={0.01}>0.010 mol/L · dilute</option><option value={0.1}>0.100 mol/L · dilute</option></select></label></div><div className="lab-chemistry-section"><h3>Apparatus & PPE</h3><p>Select the equipment in your virtual tray before measuring.</p><div className="lab-apparatus-list">{apparatus.map((item, index) => <label key={item}><input type="checkbox" checked={checked[index]} onChange={(event) => setChecked((items) => items.map((value, itemIndex) => itemIndex === index ? event.target.checked : value))} /><span>{item}</span></label>)}</div><Button onClick={measureSample} disabled={checked.some((item) => !item)}>Measure sample <ArrowRight size={14} /></Button></div></section><section className="lab-chemistry-observation"><div className="lab-chemistry-section"><h3>Observation bench</h3><p>Add indicator and read the virtual pH meter.</p><div className="lab-indicator-strip" aria-label={observation ? `Indicator colour for pH ${observation.ph.toFixed(2)}` : 'Universal indicator awaiting a measurement'}><i style={{ background: indicatorColor }} /><span>Universal indicator</span><strong>{observation ? `pH ${observation.ph.toFixed(2)}` : 'No reading'}</strong></div>{observation ? <div className="lab-observation-result" aria-live="polite"><span>{observation.reagent}</span><strong>{observation.ph < 7 ? 'Acidic' : observation.ph > 7 ? 'Alkaline' : 'Neutral'}</strong><p>{observation.concentration.toFixed(3)} mol/L · {observation.ph < 7 ? 'red/orange/yellow range' : observation.ph > 7 ? 'blue/purple range' : 'green range'} on universal indicator</p></div> : <div className="lab-observation-empty">Select a reagent and check the apparatus, then measure to record an observation.</div>}<div className="lab-ph-scale"><span>0 · acidic</span><i /><span>7 · neutral</span><i /><span>14 · alkaline</span></div></div><div className="lab-chemistry-section lab-method"><h3>Practical method</h3><ol><li>Put on eye protection, coat, and gloves.</li><li>Use a clean beaker and pipette for the selected dilute sample.</li><li>Add universal indicator; note its colour and read the pH.</li><li>Rinse the pH probe between samples in a real supervised laboratory.</li></ol></div></section></div></section>
    <TitrationPractical />
    <section className="lab-chemistry-simulation panel"><div><span className="eyebrow">INTERACTIVE SIMULATION</span><h2>Explore acid-base solutions</h2><p>Open PhET’s interactive model to compare strong and weak acids and bases, change concentration, and observe pH.</p><a className="button-secondary" href="https://phet.colorado.edu/en/simulations/acid-base-solutions" target="_blank" rel="noreferrer">Open PhET simulation <ArrowRight size={14} /></a></div><iframe src="https://phet.colorado.edu/sims/html/acid-base-solutions/latest/acid-base-solutions_en.html" title="PhET Acid-Base Solutions interactive simulation" allow="fullscreen" loading="lazy" /></section>
  </>
}

function TitrationPractical() {
  const samples = [
    { name: 'Unknown A', concentration: 0.075 },
    { name: 'Unknown B', concentration: 0.1 },
    { name: 'Unknown C', concentration: 0.125 },
  ]
  const baseConcentration = 0.1
  const acidVolume = 25
  const [sampleIndex, setSampleIndex] = useState(1)
  const [delivered, setDelivered] = useState(0)
  const [endpointVolume, setEndpointVolume] = useState<number | null>(null)
  const [calculatedConcentration, setCalculatedConcentration] = useState<number | null>(null)
  useLaboratorySnapshot('chemistry', () => ({ sampleIndex, delivered, endpointVolume, calculatedConcentration }), (snapshot) => {
    if (typeof snapshot.sampleIndex === 'number') setSampleIndex(snapshot.sampleIndex)
    if (typeof snapshot.delivered === 'number') setDelivered(snapshot.delivered)
    if (typeof snapshot.endpointVolume === 'number' || snapshot.endpointVolume === null) setEndpointVolume(snapshot.endpointVolume as number | null)
    if (typeof snapshot.calculatedConcentration === 'number' || snapshot.calculatedConcentration === null) setCalculatedConcentration(snapshot.calculatedConcentration as number | null)
  })
  const sample = samples[sampleIndex]
  const titrationPh = (volume: number) => {
    const acidMoles = sample.concentration * acidVolume / 1000
    const baseMoles = baseConcentration * volume / 1000
    const totalLitres = (acidVolume + volume) / 1000
    if (Math.abs(acidMoles - baseMoles) < 1e-10) return 7
    if (acidMoles > baseMoles) return -Math.log10((acidMoles - baseMoles) / totalLitres)
    return 14 + Math.log10((baseMoles - acidMoles) / totalLitres)
  }
  const ph = titrationPh(delivered)
  const indicatorPink = ph >= 8.2
  const overshot = ph > 10
  const graphPoints = Array.from({ length: 101 }, (_, index) => {
    const volume = index / 2
    const x = 36 + volume / 50 * 360
    const y = 18 + (14 - titrationPh(volume)) / 14 * 136
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  const recordEndpoint = () => {
    setEndpointVolume(delivered)
    setCalculatedConcentration(null)
  }
  const estimateConcentration = () => {
    if (endpointVolume === null) return
    setCalculatedConcentration(baseConcentration * endpointVolume / acidVolume)
  }
  const reset = () => {
    setDelivered(0)
    setEndpointVolume(null)
    setCalculatedConcentration(null)
  }
  return <section className="lab-titration panel" aria-label="Interactive acid-base titration practical">
    <div className="lab-workbench-heading"><div><span className="eyebrow">CHEMISTRY · VOLUMETRIC ANALYSIS</span><h2>Titrate an unknown acid on your phone</h2><p>Dispense standard sodium hydroxide into a measured monoprotic acid sample, watch the indicator and pH curve, then calculate the unknown concentration.</p></div><span className="lab-virtual-badge">SIMULATION · NOT REAL CHEMICALS</span></div>
    <div className="lab-titration-safety"><ShieldAlert size={16} /><span>Virtual experiment only. Real titration requires a teacher-supervised laboratory, appropriate PPE and approved chemical-handling procedures.</span></div>
    <div className="lab-titration-grid">
      <div className="lab-titration-apparatus">
        <div className="lab-titration-topline"><span>50 mL burette</span><label>Acid sample<select value={sampleIndex} onChange={(event) => { setSampleIndex(Number(event.target.value)); reset() }}>{samples.map((item, index) => <option key={item.name} value={index}>{item.name} · concentration unknown</option>)}</select></label></div>
        <div className="lab-glassware-scene">
          <div className="lab-burette"><span className="lab-burette-liquid" style={{ height: `${Math.max(3, (50 - delivered) / 50 * 100)}%` }} /><i className="lab-burette-meniscus" /><span className="lab-burette-reading">{delivered.toFixed(1)} mL delivered</span><i className="lab-burette-tap" /></div>
          <div className="lab-drip" aria-hidden="true">⋮</div>
          <div className={`lab-titration-flask ${indicatorPink ? 'lab-flask-pink' : ''}`} aria-label={`Flask indicator ${indicatorPink ? 'pink' : 'colourless'}`}><span className="lab-flask-solution" /><i className="lab-flask-swirl" /><strong>{indicatorPink ? 'PALE PINK' : 'COLOURLESS'}</strong></div>
        </div>
        <div className="lab-titration-controls">
          <div className="lab-titration-reading"><span>Current pH</span><strong>{ph.toFixed(2)}</strong><small>{indicatorPink ? (overshot ? 'Colour is too dark — endpoint overshot' : 'Indicator has reached its endpoint range') : 'Add titrant until a faint pink colour persists'}</small></div>
          <div className="lab-titration-volume"><label htmlFor="titration-volume">NaOH delivered <strong>{delivered.toFixed(1)} mL</strong></label><input id="titration-volume" type="range" min="0" max="50" step="0.1" value={delivered} onChange={(event) => { setDelivered(Number(event.target.value)); setEndpointVolume(null); setCalculatedConcentration(null) }} /><div><button type="button" onClick={() => { setDelivered((value) => Math.max(0, Number((value - 0.5).toFixed(1)))); setEndpointVolume(null); setCalculatedConcentration(null) }} disabled={delivered <= 0}>−0.5 mL</button><button type="button" onClick={() => { setDelivered((value) => Math.min(50, Number((value + (value < 15 ? 1 : 0.1)).toFixed(1)))); setEndpointVolume(null); setCalculatedConcentration(null) }}>Add {delivered < 15 ? '1.0' : '0.1'} mL</button></div></div>
        </div>
        <div className="lab-titration-actions"><Button type="button" variant="secondary" onClick={recordEndpoint} disabled={!indicatorPink || overshot}>Record first pale-pink endpoint</Button><Button type="button" variant="secondary" onClick={reset}>Reset burette <RotateCcw size={14} /></Button></div>
      </div>
      <div className="lab-titration-analysis">
        <div className="lab-titration-chart-heading"><div><strong>pH curve</strong><span>Strong acid + strong base · 25.0 mL acid · 0.100 mol/L NaOH</span></div><span>Watch for the sharp pH change</span></div>
        <svg className="lab-titration-chart" viewBox="0 0 420 184" role="img" aria-label={`Titration pH curve, current pH ${ph.toFixed(2)} at ${delivered.toFixed(1)} millilitres`}>
          {[0, 7, 14].map((tick) => <g key={tick}><line x1="36" x2="396" y1={18 + (14 - tick) / 14 * 136} y2={18 + (14 - tick) / 14 * 136} /><text x="5" y={22 + (14 - tick) / 14 * 136}>{tick}</text></g>)}
          <line className="lab-titration-axis" x1="36" x2="396" y1="154" y2="154" /><line className="lab-titration-axis" x1="36" x2="36" y1="18" y2="154" />
          <path d={graphPoints} />
          {endpointVolume !== null && <line className="lab-titration-equivalence" x1={36 + endpointVolume / 50 * 360} x2={36 + endpointVolume / 50 * 360} y1="18" y2="154" />}
          <circle cx={36 + delivered / 50 * 360} cy={18 + (14 - ph) / 14 * 136} r="5" />
          <text x="35" y="174">0</text><text x="210" y="174">25</text><text x="377" y="174">50 mL NaOH</text><text x="9" y="12">pH</text>
        </svg>
        <div className="lab-titration-equation"><span>Reaction</span><strong>HCl + NaOH → NaCl + H₂O</strong><small>At equivalence: n(acid) = n(base)</small></div>
        {endpointVolume !== null && <div className="lab-titration-result"><div><span>Recorded endpoint</span><strong>{endpointVolume.toFixed(1)} mL</strong></div><Button type="button" onClick={estimateConcentration}>Calculate unknown concentration <ArrowRight size={14} /></Button>{calculatedConcentration !== null && <p role="status">c(acid) = c(base) × V(base) ÷ V(acid) = <strong>{calculatedConcentration.toFixed(4)} mol/L</strong>. The simulated sample is {sample.concentration.toFixed(4)} mol/L.</p>}</div>}
      </div>
    </div>
    <p className="lab-titration-disclaimer">The simulator uses an ideal strong-acid/strong-base model and a simplified phenolphthalein transition. It omits measurement uncertainty, temperature effects and real glassware calibration.</p>
  </section>
}

function BiologyLaboratory() {
  const [activity, setActivity] = useState<'microscope' | 'genetics'>('microscope')
  const [first, setFirst] = useState<'BB' | 'Bb' | 'bb'>('Bb')
  const [second, setSecond] = useState<'BB' | 'Bb' | 'bb'>('Bb')
  useLaboratorySnapshot('biology', () => ({ activity, first, second }), (snapshot) => {
    if (snapshot.activity === 'microscope' || snapshot.activity === 'genetics') setActivity(snapshot.activity)
    if (snapshot.first === 'BB' || snapshot.first === 'Bb' || snapshot.first === 'bb') setFirst(snapshot.first)
    if (snapshot.second === 'BB' || snapshot.second === 'Bb' || snapshot.second === 'bb') setSecond(snapshot.second)
  })
  useLaboratoryAction('biology', (parameters) => {
    if (typeof parameters.first === 'string' && ['BB', 'Bb', 'bb'].includes(parameters.first)) setFirst(parameters.first as 'BB' | 'Bb' | 'bb')
    if (typeof parameters.second === 'string' && ['BB', 'Bb', 'bb'].includes(parameters.second)) setSecond(parameters.second as 'BB' | 'Bb' | 'bb')
  })
  useLaboratoryControl('biology', (action) => {
    if (action === 'reset') {
      setActivity('microscope')
      setFirst('Bb')
      setSecond('Bb')
    }
  })
  const combine = (a: string, b: string) => a === b ? a : [a, b].sort().join('')
  const alleles = [first[0], first[1]]
  const others = [second[0], second[1]]
  const punnett = calculatePunnett(first, second)
  const dominant = punnett.dominantPercent
  return <section className="lab-workbench panel"><div className="lab-workbench-heading"><div><span className="eyebrow">BIOLOGY LABORATORY · VIRTUAL BENCH</span><h2>Microscope & genetics practicals</h2><p>Explore prepared digital specimens or investigate inheritance.</p></div></div><div className="lab-activity-tabs" role="tablist" aria-label="Biology practical"><button type="button" role="tab" aria-selected={activity === 'microscope'} className={activity === 'microscope' ? 'active' : ''} onClick={() => setActivity('microscope')}>Virtual microscope</button><button type="button" role="tab" aria-selected={activity === 'genetics'} className={activity === 'genetics' ? 'active' : ''} onClick={() => setActivity('genetics')}>Genetics cross</button></div>  {activity === 'microscope' ? <MicroscopePractical /> : <><div className="lab-control-grid"><label><span>First genotype</span><select value={first} onChange={(event) => setFirst(event.target.value as 'BB' | 'Bb' | 'bb')}><option>BB</option><option>Bb</option><option>bb</option></select></label><label><span>Second genotype</span><select value={second} onChange={(event) => setSecond(event.target.value as 'BB' | 'Bb' | 'bb')}><option>BB</option><option>Bb</option><option>bb</option></select></label></div><div className="lab-punnett"><div /><b>{others[0]}</b><b>{others[1]}</b><b>{alleles[0]}</b><strong>{combine(alleles[0], others[0])}</strong><strong>{combine(alleles[0], others[1])}</strong><b>{alleles[1]}</b><strong>{combine(alleles[1], others[0])}</strong><strong>{combine(alleles[1], others[1])}</strong></div><div className="lab-formula"><span>Dominant phenotype</span><strong>{dominant.toFixed(0)}%</strong><p>Recessive phenotype: {(100 - dominant).toFixed(0)}%</p></div></>}</section>
}

function MicroscopePractical() {
  const specimens: Array<{ id: 'onion' | 'cheek' | 'leaf' | 'pond'; name: string; label: string; structures: string; colour: string }> = [
    { id: 'onion', name: 'Onion epidermis', label: 'Plant epidermal cells', structures: 'Cell walls and nuclei', colour: '#b7e5d0' },
    { id: 'cheek', name: 'Cheek cells', label: 'Animal epithelial cells', structures: 'Cell membranes, cytoplasm and nuclei', colour: '#f0b3c2' },
    { id: 'leaf', name: 'Leaf surface', label: 'Stomata and guard cells', structures: 'Guard cells around stomatal pores', colour: '#9bc99d' },
    { id: 'pond', name: 'Pond-water sample', label: 'Illustrative microorganisms', structures: 'Different forms and relative sizes', colour: '#8ec7df' },
  ]
  const [specimenId, setSpecimenId] = useState<(typeof specimens)[number]['id']>('onion')
  const [magnification, setMagnification] = useState<MicroscopeMagnification>(100)
  const [focus, setFocus] = useState(80)
  const [selectedFeature, setSelectedFeature] = useState('')
  useLaboratorySnapshot('biology', () => ({ specimenId, magnification, focus }), (snapshot) => {
    if (snapshot.specimenId === 'onion' || snapshot.specimenId === 'cheek' || snapshot.specimenId === 'leaf' || snapshot.specimenId === 'pond') setSpecimenId(snapshot.specimenId)
    if (snapshot.magnification === 40 || snapshot.magnification === 100 || snapshot.magnification === 400) setMagnification(snapshot.magnification)
    if (typeof snapshot.focus === 'number' && Number.isFinite(snapshot.focus)) setFocus(Math.max(0, Math.min(100, snapshot.focus)))
  })
  const specimen = specimens.find((item) => item.id === specimenId) || specimens[0]
  const cellCount = specimenId === 'leaf' ? magnification === 400 ? 3 : 6 : specimenId === 'pond' ? magnification === 400 ? 4 : 9 : magnification === 400 ? 4 : magnification === 100 ? 9 : 16
  const fieldOfView = calculateMicroscopeFieldOfView(magnification)
  return <div className="lab-microscope">
    <div className="lab-microscope-controls">
      <label className="lab-text-field"><span>Prepared slide</span><select value={specimenId} onChange={(event) => {
        const next = specimens.find((item) => item.id === event.target.value)
        if (next) setSpecimenId(next.id)
      }}>{specimens.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <div className="lab-magnification" aria-label="Total microscope magnification"><span>Total magnification</span>{([40, 100, 400] as MicroscopeMagnification[]).map((value) => <button key={value} type="button" aria-pressed={magnification === value} onClick={() => setMagnification(value)}>{value}×</button>)}</div>
      <label className="lab-focus-control"><span>Fine focus <strong>{focus}%</strong></span><input type="range" min="0" max="100" value={focus} onChange={(event) => setFocus(Number(event.target.value))} /></label>
      <div className="lab-microscope-note"><Microscope size={17} /><span>Use the focus control to improve specimen contrast. Higher magnification shows fewer modeled structures in the field of view.</span></div>
    </div>
    <div className="lab-microscope-view">
      <Suspense fallback={<LazyPageFallback label="Loading the 3D microscope…" />}>
        <BiologyMicroscope3D
          specimen={specimenId}
          magnification={magnification}
          count={cellCount}
          focus={focus}
          onFeatureSelect={setSelectedFeature}
        />
      </Suspense>
      <span className="lab-microscope-stamp">{magnification}× · {specimen.label}</span>
      <span className="lab-microscope-field">Modeled field: {fieldOfView.toFixed(2)} mm</span>
    </div>
    <div className="lab-microscope-readings"><div><span>Sample</span><strong>{specimen.name}</strong></div><div><span>Structures to identify</span><strong>{specimen.structures}</strong></div><div><span>Modeled structures</span><strong>~{cellCount} visible objects</strong></div></div>
    {selectedFeature && <p className="lab-microscope-selection" role="status">Selected 3D feature: <strong>{selectedFeature}</strong></p>}
    <ApparatusInspector id="microscope" />
    <p className="lab-microscope-disclaimer">Specimen objects are schematic 3D teaching models, not captured microscopy images or diagnostic data. Field-of-view values use an 18 mm eyepiece field number; visible object counts are illustrative.</p>
  </div>
}

function PhysicsLaboratory({ onSaveReport }: { onSaveReport: (entry: LabNotebookEntry) => Promise<void> }) {
  const [speed, setSpeed] = useState(20)
  const [angle, setAngle] = useState(45)
  const [elapsed, setElapsed] = useState(0)
  const [running, setRunning] = useState(false)
  const [activity, setActivity] = useState<'projectile' | 'mechanics' | 'optics'>('projectile')
  const [mass, setMass] = useState(2)
  const [force, setForce] = useState(10)
  const [friction, setFriction] = useState(0.2)
  const [focalLength, setFocalLength] = useState(20)
  const [objectDistance, setObjectDistance] = useState(50)
  const [apparatusLayout, setApparatusLayout] = useState<ApparatusLayout>()
  useEffect(() => {
    setObjectDistance((distance) => Math.max(focalLength + 1, distance))
  }, [focalLength])
  useLaboratorySnapshot('physics', () => ({ speed, angle, elapsed, running, activity, mass, force, friction, focalLength, objectDistance, apparatusLayout }), (snapshot) => {
    if (typeof snapshot.speed === 'number') setSpeed(snapshot.speed)
    if (typeof snapshot.angle === 'number') setAngle(snapshot.angle)
    if (typeof snapshot.elapsed === 'number') setElapsed(snapshot.elapsed)
    if (typeof snapshot.running === 'boolean') setRunning(snapshot.running)
    if (snapshot.activity === 'projectile' || snapshot.activity === 'mechanics' || snapshot.activity === 'optics') setActivity(snapshot.activity)
    if (typeof snapshot.mass === 'number') setMass(snapshot.mass)
    if (typeof snapshot.force === 'number') setForce(snapshot.force)
    if (typeof snapshot.friction === 'number') setFriction(snapshot.friction)
    if (typeof snapshot.focalLength === 'number') setFocalLength(snapshot.focalLength)
    if (typeof snapshot.objectDistance === 'number') setObjectDistance(snapshot.objectDistance)
    if (isApparatusLayout(snapshot.apparatusLayout)) setApparatusLayout(snapshot.apparatusLayout)
  })
  useLaboratoryAction('physics', (parameters) => {
    if (typeof parameters.speed === 'number' && parameters.speed >= 5 && parameters.speed <= 50) { setSpeed(parameters.speed); setElapsed(0); setRunning(false) }
    if (typeof parameters.angle === 'number' && parameters.angle >= 5 && parameters.angle <= 85) { setAngle(parameters.angle); setElapsed(0); setRunning(false) }
  })
  useLaboratoryControl('physics', (action) => {
    if (action === 'reset') {
      setSpeed(20)
      setAngle(45)
      setElapsed(0)
      setRunning(false)
      setActivity('projectile')
      setMass(2)
      setForce(10)
      setFriction(0.2)
      setFocalLength(20)
      setObjectDistance(50)
      setApparatusLayout(undefined)
    } else if (action === 'pause') {
      setRunning(false)
    } else if (action === 'resume') {
      setRunning(true)
    }
  })
  const projectile = calculateProjectile(speed, angle)
  const radians = projectile.radians
  const range = projectile.range
  const height = projectile.maximumHeight
  const time = projectile.time
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setElapsed((current) => Math.min(time, current + 0.05)), 50)
    return () => window.clearInterval(timer)
  }, [running, time])
  useEffect(() => {
    if (running && elapsed >= time) setRunning(false)
  }, [elapsed, running, time])
  const simulationTime = Math.min(elapsed, time)
  const projectileX = speed * Math.cos(radians) * simulationTime
  const projectileY = Math.max(0, speed * Math.sin(radians) * simulationTime - 0.5 * 9.81 * simulationTime ** 2)
  const trajectory = Array.from({ length: 51 }, (_, index) => {
    const sampleTime = time * index / 50
    const x = speed * Math.cos(radians) * sampleTime
    const y = Math.max(0, speed * Math.sin(radians) * sampleTime - 0.5 * 9.81 * sampleTime ** 2)
    return `${index === 0 ? 'M' : 'L'}${30 + x / range * 300},${145 - y / height * 112}`
  }).join(' ')
  const frictionForce = friction * mass * 9.81
  const acceleration = Math.max(0, (force - frictionForce) / mass)
  const imageDistance = 1 / (1 / focalLength - 1 / objectDistance)
  const magnification = -imageDistance / objectDistance
  const imageValid = imageDistance > 0
  const designMeasurements = activity === 'projectile'
    ? [
        { key: 'speed', label: 'Launch speed', value: speed, unit: 'm/s' },
        { key: 'angle', label: 'Launch angle', value: angle, unit: '°' },
        { key: 'range', label: 'Calculated range', value: range, unit: 'm' },
        { key: 'maximum-height', label: 'Calculated maximum height', value: height, unit: 'm' },
        { key: 'flight-time', label: 'Calculated flight time', value: time, unit: 's' },
        { key: 'elapsed-time', label: 'Elapsed time', value: simulationTime, unit: 's' },
      ]
    : activity === 'mechanics'
      ? [
          { key: 'mass', label: 'Mass', value: mass, unit: 'kg' },
          { key: 'force', label: 'Applied force', value: force, unit: 'N' },
          { key: 'friction', label: 'Coefficient of friction', value: friction, unit: '—' },
          { key: 'friction-force', label: 'Calculated friction force', value: frictionForce, unit: 'N' },
          { key: 'acceleration', label: 'Calculated acceleration', value: acceleration, unit: 'm/s²' },
        ]
      : [
          { key: 'focal-length', label: 'Focal length', value: focalLength, unit: 'cm' },
          { key: 'object-distance', label: 'Object distance', value: objectDistance, unit: 'cm' },
          { key: 'image-distance', label: 'Calculated image distance', value: imageDistance, unit: 'cm' },
          { key: 'magnification', label: 'Calculated magnification', value: magnification, unit: '×' },
        ]
  return <section className="lab-workbench panel">
    <div className="lab-workbench-heading"><div><span className="eyebrow">PHYSICS LABORATORY</span><h2>Motion, force and light investigations</h2></div></div>
    <Suspense fallback={<LazyPageFallback label="Loading 3D physics apparatus…" />}><SharedApparatus3D
      subject="physics"
      practical={activity}
      measurements={{ speed, angle, elapsed: simulationTime, range, height, projectileX, projectileY, mass, force, friction, frictionForce, acceleration, focalLength, objectDistance, imageDistance }}
      layout={apparatusLayout}
      onLayoutChange={setApparatusLayout}
    /></Suspense>
    <ExperimentDesigner lab="physics" practicalTitle={`${activity} investigation`} measurements={designMeasurements} onSaveReport={onSaveReport} />
    <div className="lab-activity-tabs" role="tablist" aria-label="Physics practical">
      <button type="button" role="tab" aria-selected={activity === 'projectile'} className={activity === 'projectile' ? 'active' : ''} onClick={() => setActivity('projectile')}>Projectile motion</button>
      <button type="button" role="tab" aria-selected={activity === 'mechanics'} className={activity === 'mechanics' ? 'active' : ''} onClick={() => setActivity('mechanics')}>Forces & friction</button>
      <button type="button" role="tab" aria-selected={activity === 'optics'} className={activity === 'optics' ? 'active' : ''} onClick={() => setActivity('optics')}>Convex lens</button>
    </div>
    {activity === 'projectile' ? <>
      <div className="lab-workbench-heading"><div><span className="eyebrow">MOTION TRACKING</span><h2>Launch, track and measure a projectile</h2><p>Run a launch or drag the time control to inspect the projectile’s position.</p></div><Button type="button" onClick={() => { setElapsed(0); setRunning(true) }} disabled={running}>{running ? 'In flight…' : 'Run launch'} <Play size={14} /></Button></div>
      <div className="lab-control-grid"><label><span>Initial speed (m/s)</span><input type="range" min="5" max="50" value={speed} onChange={(event) => { setSpeed(Number(event.target.value)); setElapsed(0); setRunning(false) }} /><strong>{speed} m/s</strong></label><label><span>Launch angle</span><input type="range" min="5" max="85" value={angle} onChange={(event) => { setAngle(Number(event.target.value)); setElapsed(0); setRunning(false) }} /><strong>{angle}°</strong></label></div>
      <div className="lab-projectile-scene"><svg viewBox="0 0 360 170" role="img" aria-label={`Projectile trajectory at ${speed} metres per second and ${angle} degrees, time ${simulationTime.toFixed(2)} seconds`}><line x1="30" x2="340" y1="145" y2="145" /><line x1="30" x2="30" y1="24" y2="145" /><path d={trajectory} /><circle cx={30 + projectileX / range * 300} cy={145 - projectileY / height * 112} r="7" /><text x="32" y="162">launch</text><text x="300" y="162">range</text><text x="4" y="19">height</text></svg><label className="lab-projectile-time"><span>Flight time <strong>{simulationTime.toFixed(2)} / {time.toFixed(2)} s</strong></span><input type="range" min="0" max={time} step="0.05" value={simulationTime} onChange={(event) => { setElapsed(Number(event.target.value)); setRunning(false) }} /></label><div className="lab-projectile-position"><span>Horizontal position <strong>{projectileX.toFixed(2)} m</strong></span><span>Vertical position <strong>{projectileY.toFixed(2)} m</strong></span></div></div>
      <div className="lab-metrics"><div><span>Maximum height</span><strong>{height.toFixed(2)} m</strong></div><div><span>Range</span><strong>{range.toFixed(2)} m</strong></div><div><span>Flight time</span><strong>{time.toFixed(2)} s</strong></div></div>
    </> : activity === 'mechanics' ? <>
      <div className="lab-control-grid"><label><span>Mass (kg)</span><input type="range" min="1" max="10" step="0.5" value={mass} onChange={(event) => setMass(Number(event.target.value))} /><strong>{mass.toFixed(1)} kg</strong></label><label><span>Applied force (N)</span><input type="range" min="0" max="100" step="1" value={force} onChange={(event) => setForce(Number(event.target.value))} /><strong>{force} N</strong></label><label><span>Coefficient of friction</span><input type="range" min="0" max="1" step="0.05" value={friction} onChange={(event) => setFriction(Number(event.target.value))} /><strong>{friction.toFixed(2)}</strong></label></div>
      <div className="lab-mechanics-track" aria-label="A block on a horizontal track"><span className="lab-mechanics-block" style={{ transform: `translateX(${Math.min(220, acceleration * 12)}px)` }}>{mass.toFixed(1)} kg</span><i /></div>
      <div className="lab-metrics"><div><span>Friction force</span><strong>{frictionForce.toFixed(2)} N</strong></div><div><span>Net force</span><strong>{Math.max(0, force - frictionForce).toFixed(2)} N</strong></div><div><span>Acceleration</span><strong>{acceleration.toFixed(2)} m/s²</strong></div></div>
    </> : <>
      <div className="lab-control-grid"><label><span>Focal length (cm)</span><input type="range" min="5" max="40" step="1" value={focalLength} onChange={(event) => setFocalLength(Number(event.target.value))} /><strong>{focalLength} cm</strong></label><label><span>Object distance (cm)</span><input type="range" min={focalLength + 1} max="150" step="1" value={objectDistance} onChange={(event) => setObjectDistance(Number(event.target.value))} /><strong>{objectDistance} cm</strong></label></div>
      <div className="lab-optics-bench" aria-label="Convex lens ray diagram"><svg viewBox="0 0 420 180" role="img"><line x1="20" x2="400" y1="120" y2="120" /><line className="lab-optics-lens" x1="210" x2="210" y1="35" y2="135" /><line x1="70" x2="210" y1="70" y2="70" /><line x1="210" x2={imageValid ? 210 + imageDistance * 1.2 : 390} y1="70" y2={imageValid ? 120 - 35 * Math.abs(magnification) : 120} /><rect x="60" y="70" width="8" height="50" /><circle cx={imageValid ? 210 + imageDistance * 1.2 : 390} cy={imageValid ? 120 - 35 * Math.abs(magnification) : 120} r="5" /></svg></div>
      <div className="lab-metrics"><div><span>Image distance</span><strong>{imageValid ? `${imageDistance.toFixed(2)} cm` : 'Virtual / far'}</strong></div><div><span>Magnification</span><strong>{magnification.toFixed(2)}×</strong></div><div><span>Image</span><strong>{imageValid ? 'Real and inverted' : 'Virtual'}</strong></div></div>
    </>}
  </section>
}

function MathematicsLaboratory() {
  const [a, setA] = useState(1)
  const [b, setB] = useState(-5)
  const [c, setC] = useState(6)
  useLaboratorySnapshot('mathematics', () => ({ a, b, c }), (snapshot) => {
    if (typeof snapshot.a === 'number') setA(snapshot.a)
    if (typeof snapshot.b === 'number') setB(snapshot.b)
    if (typeof snapshot.c === 'number') setC(snapshot.c)
  })
  useLaboratoryAction('mathematics', (parameters) => {
    if (typeof parameters.a === 'number' && parameters.a >= -10 && parameters.a <= 10 && parameters.a !== 0) setA(parameters.a)
    if (typeof parameters.b === 'number' && parameters.b >= -100 && parameters.b <= 100) setB(parameters.b)
    if (typeof parameters.c === 'number' && parameters.c >= -100 && parameters.c <= 100) setC(parameters.c)
  })
  useLaboratoryControl('mathematics', (action) => {
    if (action === 'reset') {
      setA(1)
      setB(-5)
      setC(6)
    }
  })
  const quadratic = calculateQuadratic(a, b, c)
  const discriminant = quadratic.discriminant
  const roots = quadratic.linear
    ? 'No quadratic roots'
    : quadratic.roots.length === 0
      ? 'No real roots'
      : quadratic.roots.length === 1
        ? `${quadratic.roots[0].toFixed(2)} (repeated)`
        : `${quadratic.roots.map((root) => root.toFixed(2)).join(', ')}`
  const plotLimit = Math.max(10, Math.abs(a) * 100 + Math.abs(b) * 10 + Math.abs(c))
  const plot = Array.from({ length: 61 }, (_, index) => {
    const xValue = -10 + index / 3
    const yValue = a * xValue ** 2 + b * xValue + c
    return `${index === 0 ? 'M' : 'L'}${20 + index * 5},${90 - yValue / plotLimit * 75}`
  }).join(' ')
  const rootPoints = quadratic.roots
  return <section className="lab-workbench panel"><div className="lab-workbench-heading"><div><span className="eyebrow">MATHEMATICS LABORATORY · GRAPHING</span><h2>Explore how coefficients shape a quadratic</h2><p>Change a, b or c and watch the parabola and real roots update.</p></div></div><div className="lab-control-grid"><label><span>Coefficient a</span><input type="number" value={a} onChange={(event) => setA(Number(event.target.value))} /></label><label><span>Coefficient b</span><input type="number" value={b} onChange={(event) => setB(Number(event.target.value))} /></label><label><span>Constant c</span><input type="number" value={c} onChange={(event) => setC(Number(event.target.value))} /></label></div><div className="lab-math-plot"><svg viewBox="0 0 340 190" role="img" aria-label={`Graph of ${a} x squared plus ${b} x plus ${c}; roots ${roots}`}><line x1="20" x2="320" y1="90" y2="90" /><line x1="170" x2="170" y1="15" y2="165" /><path d={plot} />{rootPoints.filter((root) => Math.abs(root) <= 10).map((root, index) => <circle key={`${root}-${index}`} cx={20 + (root + 10) * 15} cy="90" r="5" />)}<text x="316" y="104">x</text><text x="177" y="21">y</text><text x="20" y="183">−10</text><text x="306" y="183">10</text></svg></div><div className="lab-formula"><span>Equation</span><strong>{a}x² + ({b})x + ({c}) = 0</strong><p>Discriminant: {discriminant.toFixed(2)} · Roots: {a === 0 ? 'A must not be zero' : roots}</p></div></section>
}

function EngineeringLaboratory() {
  const [source, setSource] = useState(12)
  const [r1, setR1] = useState(100)
  const [r2, setR2] = useState(100)
  useLaboratorySnapshot('engineering', () => ({ source, r1, r2 }), (snapshot) => {
    if (typeof snapshot.source === 'number') setSource(snapshot.source)
    if (typeof snapshot.r1 === 'number') setR1(snapshot.r1)
    if (typeof snapshot.r2 === 'number') setR2(snapshot.r2)
  })
  useLaboratoryAction('engineering', (parameters) => {
    if (typeof parameters.source === 'number' && parameters.source >= 0 && parameters.source <= 24) setSource(parameters.source)
    if (typeof parameters.r1 === 'number' && parameters.r1 >= 1 && parameters.r1 <= 10000) setR1(parameters.r1)
    if (typeof parameters.r2 === 'number' && parameters.r2 >= 1 && parameters.r2 <= 10000) setR2(parameters.r2)
  })
  useLaboratoryControl('engineering', (action) => {
    if (action === 'reset') {
      setSource(12)
      setR1(100)
      setR2(100)
    }
  })
  const divider = calculateVoltageDivider(source, r1, r2)
  const output = divider.outputVoltage
  const current = divider.current
  const power = divider.power
  return <section className="lab-workbench panel"><div className="lab-workbench-heading"><div><span className="eyebrow">ENGINEERING LABORATORY</span><h2>Voltage-divider analysis</h2></div></div><div className="lab-control-grid"><label><span>Source voltage (V)</span><input type="number" min="0" value={source} onChange={(event) => setSource(Number(event.target.value))} /></label><label><span>R1 (Ω)</span><input type="number" min="1" value={r1} onChange={(event) => setR1(Number(event.target.value))} /></label><label><span>R2 (Ω)</span><input type="number" min="1" value={r2} onChange={(event) => setR2(Number(event.target.value))} /></label></div><div className="lab-metrics"><div><span>Output voltage</span><strong>{output.toFixed(2)} V</strong></div><div><span>Series current</span><strong>{(current * 1000).toFixed(2)} mA</strong></div><div><span>Source power</span><strong>{power.toFixed(3)} W</strong></div></div></section>
}

type StudyVideo = {
  id: string
  title: string
  description: string
  channelTitle: string
  thumbnailUrl: string
  publishedAt: string
}

function StudyVideosPage({ subjects, initialTopic = '' }: { subjects: Subject[]; initialTopic?: string }) {
  const [topic, setTopic] = useState(initialTopic)
  const [subjectId, setSubjectId] = useState('')
  const [videos, setVideos] = useState<StudyVideo[]>([])
  const [selectedVideo, setSelectedVideo] = useState<StudyVideo | null>(null)
  const [loading, setLoading] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [error, setError] = useState('')
  const selectedSubject = subjects.find((subject) => subject.id === subjectId)
  const searchVideos = async (event: FormEvent) => {
    event.preventDefault()
    const query = [topic.trim(), selectedSubject?.name].filter(Boolean).join(' ')
    if (!topic.trim()) {
      setError('Enter a topic to find study videos.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await API<{ videos: StudyVideo[] }>(`/videos/search?q=${encodeURIComponent(query)}`)
      setVideos(result.videos)
      setSelectedVideo(result.videos[0] || null)
      setHasSearched(true)
    } catch (reason) {
      setVideos([])
      setSelectedVideo(null)
      setError(reason instanceof Error ? reason.message : 'Video search is unavailable. Please try again.')
    } finally {
      setLoading(false)
    }
  }
  return <>
    <PageHeading eyebrow="LEARN WITH VIDEO" title="Study videos" description="Find a clear explanation for your topic and watch it right here in your learning space." />
    <section className="video-search-hero">
      <div className="video-search-copy">
        <span className="video-search-kicker"><Play size={14} /> YOUR NEXT “AHA” MOMENT</span>
        <h2>Make a tricky topic click.</h2>
        <p>Search educational videos and keep learning without leaving VESTER.</p>
        <form className="video-search-form" onSubmit={(event) => void searchVideos(event)}>
          <label className="sr-only" htmlFor="study-video-topic">Topic to study</label>
          <Search size={18} aria-hidden="true" />
          <input id="study-video-topic" value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Try “photosynthesis” or “derivatives”" maxLength={120} />
          {subjects.length > 0 && <label className="sr-only" htmlFor="study-video-subject">Subject</label>}
          {subjects.length > 0 && <select id="study-video-subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)} aria-label="Filter by subject">
            <option value="">All subjects</option>
            {subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}
          </select>}
          <Button type="submit" disabled={loading || !topic.trim()}>{loading ? 'Searching…' : 'Find videos'} <ArrowRight size={15} /></Button>
        </form>
        {error && <p className="video-search-error" role="alert">{error}</p>}
      </div>
      <div className="video-search-art" aria-hidden="true"><div className="video-art-orbit video-art-orbit-one" /><div className="video-art-orbit video-art-orbit-two" /><span className="video-art-play"><Play size={30} fill="currentColor" /></span><span className="video-art-spark video-art-spark-one"><GraduationCap size={20} /></span><span className="video-art-spark video-art-spark-two"><BookOpen size={22} /></span></div>
    </section>
    {selectedVideo && <section className="video-player-section">
      <div className="video-player-heading"><div><span className="eyebrow">NOW PLAYING</span><h2>{selectedVideo.title}</h2><p>{selectedVideo.channelTitle}</p></div><span className="video-embed-badge"><Play size={13} fill="currentColor" /> YouTube · in-page</span></div>
      <div className="video-player-frame"><iframe src={`https://www.youtube.com/embed/${encodeURIComponent(selectedVideo.id)}?rel=0`} title={selectedVideo.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /></div>
    </section>}
    {videos.length > 0 && <section className="video-results-section">
      <div className="video-results-heading"><div><span className="eyebrow">YOUR STUDY QUEUE</span><h2>{videos.length} helpful videos</h2></div><span>Choose a video to play here</span></div>
      <div className="video-results-grid">{videos.map((video) => <button key={video.id} className={`video-result-card ${selectedVideo?.id === video.id ? 'video-result-selected' : ''}`} onClick={() => setSelectedVideo(video)} aria-pressed={selectedVideo?.id === video.id}>
        <span className="video-thumbnail">{video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" loading="lazy" />}<span className="video-thumbnail-play"><Play size={17} fill="currentColor" /></span></span>
        <span className="video-result-copy"><strong>{video.title}</strong><small>{video.channelTitle}</small><span>{video.description}</span></span>
      </button>)}</div>
    </section>}
    {!videos.length && !loading && !error && <section className="video-empty-state panel"><span className="video-empty-icon"><Play size={21} /></span><h2>{hasSearched ? 'No videos found for that topic' : 'Your next lesson is a search away'}</h2><p>{hasSearched ? 'Try a broader search phrase or choose a different subject.' : 'Search for a course topic to find videos you can watch without leaving this page.'}</p></section>}
    <p className="video-search-note"><ShieldCheck size={14} /> Videos are provided by YouTube. Playback stays embedded in this page; availability depends on each creator’s embed settings.</p>
  </>
}

function FinancePage({ role, memberships, onError }: { role: Role; memberships: InstitutionMembership[]; onError: (message: string) => void }) {
  const [data, setData] = useState<{ summary: { payments: number; collected_minor: number; pending_minor: number; subscription_revenue_minor?: number }; outstanding: { outstanding_minor: number }; recent: Array<{ id: string; display_name: string; category_name: string; amount_minor: number; currency: string; status: string; payment_reference: string }> } | null>(null)
  const financeMemberships = memberships.filter((item) => institutionAdminRoles.includes(item.role as Role))
  const [institutionId, setInstitutionId] = useState(() => financeMemberships[0]?.institution_id || '')
  useEffect(() => {
    const firstFinanceMembership = memberships.find((item) => institutionAdminRoles.includes(item.role as Role))
    if (!institutionId && firstFinanceMembership) setInstitutionId(firstFinanceMembership.institution_id)
  }, [memberships, institutionId])
  useEffect(() => {
    if (!institutionId) return
    setData(null)
    API<typeof data>(`/finance/overview?institutionId=${encodeURIComponent(institutionId)}`)
      .then(setData)
      .catch((error) => onError(error instanceof Error ? error.message : 'Could not load finance data.'))
  }, [institutionId, onError])
  return <><PageHeading eyebrow="INSTITUTION FINANCE" title="Finance dashboard" description="Track collections, outstanding balances, reconciliation and verified payment activity." />
    {financeMemberships.length > 1 && <label className="billing-institution-select"><span>Institution finance account</span><select value={institutionId} onChange={(event) => setInstitutionId(event.target.value)}>{financeMemberships.map((membership) => <option key={membership.institution_id} value={membership.institution_id}>{membership.institution_name}</option>)}</select></label>}
    <div className="billing-summary"><MetricCard icon={<CreditCard size={17} />} label="Collected" value={money(data?.summary.collected_minor || 0)} note="Verified institution payments" tint="mint" /><MetricCard icon={<Clock3 size={17} />} label="Pending" value={money(data?.summary.pending_minor || 0)} note="Awaiting provider result" tint="amber" /><MetricCard icon={<TrendingUp size={17} />} label="Outstanding" value={money(data?.outstanding.outstanding_minor || 0)} note="Across student accounts" tint="rose" /><MetricCard icon={<FileText size={17} />} label="Transactions" value={data?.summary.payments || 0} note="Payment records" tint="violet" /></div><section className="panel billing-panel"><div className="panel-heading"><div><span className="eyebrow">RECONCILIATION</span><h3>Recent collections</h3></div></div><div className="billing-table">{data?.recent.map((payment) => <div className="billing-row" key={payment.id}><span><strong>{payment.display_name || 'Student'}</strong><small>{payment.category_name} · {payment.payment_reference}</small></span><span><strong>{money(payment.amount_minor, payment.currency)}</strong><small className={`payment-status status-${payment.status}`}>{payment.status}</small></span><span className="billing-state-action">{payment.status === 'successful' ? 'Reconciled' : 'Review'}</span></div>)}</div></section>{['administrator', 'finance_officer'].includes(role) && <RewardFinancePanel />}</>
}

function RewardFinancePanel() {
  type FinanceClass = { id: string; name: string; institution_name: string; available_coins: number; reserved_coins: number; ksh_per_coin_minor?: number }
  type Payout = { id: string; student_name: string; student_email: string; class_name: string; coin_units: number; amount_minor: number; phone_number: string; status: string; payment_reference: string; review_reason?: string; created_at: string }
  type FundActivity = { id: string; source_type: string; class_name: string; actor_name: string; actor_email: string; amount_minor: number; coin_units: number; status: string; payment_reference: string; created_at: string; failure_reason?: string }
  const [classes, setClasses] = useState<FinanceClass[]>([])
  const [payouts, setPayouts] = useState<Payout[]>([])
  const [fundActivity, setFundActivity] = useState<FundActivity[]>([])
  const [classId, setClassId] = useState('')
  const [amountKsh, setAmountKsh] = useState('')
  const [phone, setPhone] = useState('')
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const load = async () => {
    try {
      const result = await API<{ classes: FinanceClass[]; payouts: Payout[]; fundActivity: FundActivity[] }>('/rewards/payouts/review')
      setClasses(result.classes)
      setPayouts(result.payouts)
      setFundActivity(result.fundActivity)
      if (!classId && result.classes[0]) setClassId(result.classes[0].id)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load reward fund activity.') }
  }
  useEffect(() => { void load() }, [])
  const deposit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      await API(`/rewards/classes/${classId}/deposits`, request('POST', { amountKsh: Number(amountKsh), phoneNumber: phone, idempotencyKey: crypto.randomUUID() }))
      setMessage('M-PESA payment request sent. The class account is credited only after Safaricom confirms the deposit.')
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not start the class deposit.') }
    finally { setSaving(false) }
  }
  const review = async (payoutId: string, action: 'approve' | 'reject') => {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await API(`/rewards/payouts/${payoutId}/${action}`, request('POST', action === 'reject' ? { reason: rejectReasons[payoutId] } : {}))
      setRejectReasons((current) => ({ ...current, [payoutId]: '' }))
      setMessage(action === 'approve' ? 'Payout submitted to M-PESA. Final status will arrive through the verified Daraja callback.' : 'Withdrawal rejected; the student can request the still-payable awards again.')
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not review the withdrawal.') }
    finally { setSaving(false) }
  }
  return <section className="panel reward-panel">
    <div className="panel-heading"><div><span className="eyebrow">ACADEMIC AWARDS</span><h3>Class deposits & student withdrawals</h3><p>Deposits are credited after M-PESA confirmation. Review requests before approving a B2C transfer.</p></div><ShieldCheck size={18} /></div>
    {error && <div className="form-alert" role="alert">{error}</div>}
    {message && <div className="form-alert auth-success" role="status">{message}</div>}
    <form className="monthly-bill-form" onSubmit={(event) => void deposit(event)}>
      <label>Class<select required value={classId} onChange={(event) => setClassId(event.target.value)}><option value="">Select a class</option>{classes.map((item) => <option value={item.id} key={item.id}>{item.institution_name} · {item.name}</option>)}</select></label>
      <label>Deposit amount (KSh)<input type="number" min="1" max="150000" step="1" required value={amountKsh} onChange={(event) => setAmountKsh(event.target.value)} /></label>
      <label>Payer M-PESA number<input type="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712345678 or 0112345678" /></label>
      <Button type="submit" disabled={saving || !classId || !amountKsh || !phone}>Deposit to class <CreditCard size={14} /></Button>
    </form>
    <div className="reward-admin-settings">{classes.map((item) => <div key={item.id}><strong>{item.name} · {item.institution_name}</strong><small>{item.available_coins || 0} available · {item.reserved_coins || 0} reserved coins</small><em>{item.ksh_per_coin_minor ? `${item.ksh_per_coin_minor} KSh minor units per coin` : 'Conversion rate not configured'}</em></div>)}</div>
    <div className="panel-heading"><div><span className="eyebrow">DEPOSIT RECONCILIATION</span><h3>Recent class-fund payments</h3></div><Button variant="secondary" onClick={() => void load()} disabled={saving}>Refresh <Activity size={14} /></Button></div>
    {fundActivity.length ? <div className="reward-allocation-list">{fundActivity.map((item) => <article key={item.id}><div><strong>{item.class_name} · {item.source_type.replaceAll('_', ' ')}</strong><small>{item.actor_name || item.actor_email} · {item.payment_reference} · {formattedDate(item.created_at)}</small></div><b>{money(item.amount_minor)} · {item.coin_units} coins</b><span className={`reward-status reward-status-${item.status}`}>{item.status}</span><small>{item.failure_reason || ''}</small></article>)}</div> : <div className="empty-state">No M-PESA class deposits or student contributions yet.</div>}
    <div className="panel-heading"><div><span className="eyebrow">FINANCE REVIEW</span><h3>Student withdrawal requests</h3></div><Button variant="secondary" onClick={() => void load()} disabled={saving}>Refresh <Activity size={14} /></Button></div>
    {payouts.filter((item) => item.status === 'pending_review').map((payout) => <article className="reward-period-row" key={payout.id}><div><strong>{payout.student_name || payout.student_email} · {payout.class_name}</strong><small>{payout.coin_units} coins · {payout.phone_number} · {payout.payment_reference}</small></div><b>{money(payout.amount_minor)}</b><label>Reason if rejecting<input value={rejectReasons[payout.id] || ''} onChange={(event) => setRejectReasons((current) => ({ ...current, [payout.id]: event.target.value }))} /></label><Button onClick={() => void review(payout.id, 'approve')} disabled={saving}>Approve & send M-PESA</Button><Button variant="secondary" onClick={() => void review(payout.id, 'reject')} disabled={saving || !rejectReasons[payout.id]?.trim()}>Reject</Button></article>)}
    {!payouts.some((item) => item.status === 'pending_review') && <div className="empty-state">No student withdrawals are waiting for review.</div>}
    {payouts.some((item) => item.status !== 'pending_review') && <><div className="panel-heading"><div><span className="eyebrow">PAYOUT HISTORY</span><h3>Previous withdrawal requests</h3></div></div><div className="reward-allocation-list">{payouts.filter((item) => item.status !== 'pending_review').map((payout) => <article key={payout.id}><div><strong>{payout.student_name || payout.student_email} · {payout.class_name}</strong><small>{payout.phone_number} · {payout.payment_reference} · {formattedDate(payout.created_at)}</small></div><b>{money(payout.amount_minor)} · {payout.coin_units} coins</b><span className={`reward-status reward-status-${payout.status}`}>{payout.status.replaceAll('_', ' ')}</span><small>{payout.review_reason || ''}</small></article>)}</div></>}
  </section>
}

function MetricCard({ icon, label, value, note, tint, className = '' }: { icon: ReactNode; label: string; value: string | number; note: string; tint: string; className?: string }) {
  return <div className={`metric-card ${className}`}><span className={`metric-icon ${tint}`}>{icon}</span><div className="metric-label">{label}</div><strong className="metric-value">{value}</strong><span className="metric-note">{note}</span></div>
}
function ProgressChart({ attempts }: { attempts: Attempt[] }) {
  const data = attempts.slice().reverse().map((attempt, index) => ({ name: `#${index + 1}`, score: Math.round(attempt.score / attempt.total * 100) }))
  return <div className="chart-area"><ResponsiveContainer width="100%" height={185}><AreaChart data={data} margin={{ top: 10, right: 7, left: -20, bottom: 0 }}><defs><linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7570ed" stopOpacity={0.2} /><stop offset="95%" stopColor="#7570ed" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--line)" /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} dy={9} /><YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={(value: number) => `${value}%`} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--text)', boxShadow: 'var(--shadow)' }} formatter={(value) => [`${value}%`, 'Score']} /><Area type="monotone" dataKey="score" stroke="#6b68df" strokeWidth={2.5} fill="url(#scoreFill)" activeDot={{ r: 5, fill: '#6b68df', stroke: 'var(--surface)', strokeWidth: 3 }} /></AreaChart></ResponsiveContainer></div>
}
function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon">{icon}</span><strong>{title}</strong><p>{text}</p>{action}</div>
}

function TutorRobot({ small = false }: { small?: boolean }) {
  return <svg className={`robot-art ${small ? 'robot-art-small' : ''}`} viewBox="0 0 120 132" role="img" aria-label="Friendly robot tutor">
    <ellipse cx="60" cy="123" rx="35" ry="6" fill="currentColor" opacity=".12" />
    <path d="M60 13v9" stroke="#8887e9" strokeWidth="4" strokeLinecap="round" />
    <circle cx="60" cy="10" r="5" fill="#2f27ce" />
    <rect x="25" y="23" width="70" height="58" rx="22" fill="#f7f6ff" stroke="#7775df" strokeWidth="4" />
    <path d="M25 47h-7a8 8 0 0 0 0 16h7m70-16h7a8 8 0 0 1 0 16h-7" fill="#deddff" stroke="#7775df" strokeWidth="4" />
    <rect x="36" y="39" width="48" height="25" rx="12" fill="#252849" />
    <circle cx="48" cy="51" r="4" fill="#8df3d0" />
    <circle cx="72" cy="51" r="4" fill="#8df3d0" />
    <path d="M53 59q7 6 14 0" fill="none" stroke="#8df3d0" strokeWidth="2" strokeLinecap="round" />
    <path d="M42 84h36l13 31H29z" fill="#a5a2ff" stroke="#7775df" strokeWidth="4" strokeLinejoin="round" />
    <path d="M48 85v17m24-17v17" stroke="#7775df" strokeWidth="4" strokeLinecap="round" />
    <circle cx="60" cy="101" r="5" fill="#35155d" />
    <path d="M34 94l-9 12m61-12 9 12" stroke="#7775df" strokeWidth="5" strokeLinecap="round" />
    <circle cx="24" cy="108" r="6" fill="#8df3d0" />
    <circle cx="96" cy="108" r="6" fill="#8df3d0" />
  </svg>
}

function FloatingTutor({ user, onOpenTutor }: { user: User | null; onOpenTutor: () => void }) {
  const [position, setPosition] = useState(() => {
    try {
      const saved = localStorage.getItem('tutor-robot-position-v2')
      if (saved) {
        const parsed = JSON.parse(saved) as { right: number; bottom: number }
        if (Number.isFinite(parsed.right) && Number.isFinite(parsed.bottom)) return parsed
      }
    } catch { /* use the default position */ }
    return { right: 24, bottom: 24 }
  })
  const [open, setOpen] = useState(false)
  const [paused, setPaused] = useState(() => localStorage.getItem('tutor-robot-wandering-enabled') !== 'true')
  const [hidden, setHidden] = useState(() => localStorage.getItem('tutor-robot-hidden') === 'true')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [answering, setAnswering] = useState(false)
  const moved = useRef(false)
  const drag = useRef<{ x: number; y: number; right: number; bottom: number } | null>(null)

  useEffect(() => {
    localStorage.setItem('tutor-robot-position-v2', JSON.stringify(position))
  }, [position])
  useEffect(() => {
    localStorage.setItem('tutor-robot-wandering-enabled', String(!paused))
  }, [paused])
  useEffect(() => {
    localStorage.setItem('tutor-robot-hidden', String(hidden))
  }, [hidden])
  useEffect(() => {
    if (!user || paused || open || window.matchMedia('(max-width: 640px), (hover: none)').matches) return
    let timer = 0
    const roam = () => {
      timer = window.setTimeout(() => {
        if (!drag.current) {
          const maxRight = Math.max(16, window.innerWidth - 136)
          const maxBottom = Math.max(16, window.innerHeight - 148)
          setPosition({
            right: Math.round(16 + Math.random() * (maxRight - 16)),
            bottom: Math.round(16 + Math.random() * (maxBottom - 16)),
          })
        }
        roam()
      }, 1800 + Math.random() * 2600)
    }
    roam()
    return () => window.clearTimeout(timer)
  }, [user, paused, open])
  useEffect(() => {
    const keepOnScreen = () => setPosition((current) => ({
      right: Math.min(current.right, Math.max(16, window.innerWidth - 136)),
      bottom: Math.min(current.bottom, Math.max(16, window.innerHeight - 148)),
    }))
    window.addEventListener('resize', keepOnScreen)
    return () => window.removeEventListener('resize', keepOnScreen)
  }, [])

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    drag.current = { x: event.clientX, y: event.clientY, right: position.right, bottom: position.bottom }
    moved.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return
    const deltaX = event.clientX - drag.current.x
    const deltaY = event.clientY - drag.current.y
    if (Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4) moved.current = true
    if (!moved.current) return
    setOpen(false)
    setPosition({
      right: Math.max(16, Math.min(window.innerWidth - 136, drag.current.right - deltaX)),
      bottom: Math.max(16, Math.min(window.innerHeight - 148, drag.current.bottom - deltaY)),
    })
  }
  const handlePointerUp = () => { drag.current = null }
  const askTutor = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const text = question.trim()
    if (!text || answering) return
    setAnswering(true)
    setAnswer('')
    try {
      const response = await fetch('/api/companion/answer', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || `The tutor request failed (HTTP ${response.status}).`)
      if (typeof payload.answer !== 'string' || !payload.answer.trim()) throw new Error('The tutor returned an empty answer. Please try again.')
      setAnswer(payload.answer.trim())
      setQuestion('')
    } catch (error) {
      setAnswer(error instanceof Error ? error.message : 'Could not reach your tutor. Please try again.')
    } finally {
      setAnswering(false)
    }
  }

  if (!user) return null
  const name = user.tutorName || 'Alex'
  if (hidden) return <button className="floating-tutor-reopen" aria-label="Show tutor robot" onClick={() => setHidden(false)}><TutorRobot small /><span>Show tutor</span></button>
  return <div className="floating-tutor" style={{ right: position.right, bottom: position.bottom }}>
    {open && <div className="floating-tutor-card">
      <button className="icon-btn floating-tutor-close" aria-label="Close tutor card" onClick={() => setOpen(false)}><X size={15} /></button>
      <div className="floating-tutor-intro"><TutorRobot small /><span><strong>{name}</strong><small>{paused ? 'TAKING A LITTLE REST' : 'READY TO HELP'}</small></span></div>
      <p>Hi {user.displayName?.split(' ')[0] || 'there'}! Ask a study question or open a full tutoring session.</p>
      <form className="floating-tutor-form" onSubmit={askTutor}>
        <label className="sr-only" htmlFor="floating-tutor-question">Ask your tutor a question</label>
        <input id="floating-tutor-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={240} placeholder="Ask your tutor…" />
        <button className="floating-tutor-action" type="submit" disabled={answering || !question.trim()} aria-label="Send question">{answering ? 'Thinking…' : <Send size={15} />}</button>
      </form>
      {answer && <p className="floating-tutor-answer" role="status">{answer}</p>}
      <p className="floating-tutor-privacy">Only your own saved study data is used for personal questions. Your typed question and relevant study data may be sent to the configured AI provider. The robot cannot see your screen or listen in the background.</p>
      <button className="floating-tutor-action floating-tutor-full" onClick={() => { setOpen(false); onOpenTutor() }}>Open full tutor <ArrowRight size={14} /></button>
      <button className="floating-tutor-pause" onClick={() => setPaused((value) => !value)}>{paused ? <Play size={14} /> : <Pause size={14} />}{paused ? 'Let the robot wander' : 'Stop the robot here'}</button>
      <button className="floating-tutor-pause" onClick={() => { setOpen(false); setHidden(true) }}>Hide robot</button>
    </div>}
    <button className="floating-tutor-bubble" aria-label={`Drag or talk with ${name}`} title={`Drag or talk with ${name}`} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp} onClick={() => { if (moved.current) { moved.current = false; return } setOpen((value) => !value) }}>
      <TutorRobot />
    </button>
  </div>
}

function renderTutorInline(text: string): ReactNode[] {
  const tokens: ReactNode[] = []
  const pattern = /(!\[[^\]]*]\([^)]+\)|\[[^\]]+]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g
  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    if (match.index > cursor) tokens.push(text.slice(cursor, match.index))
    const token = match[0]
    if (token.startsWith('![')) {
      const end = token.indexOf('](')
      const alt = token.slice(2, end)
      const src = token.slice(end + 2, -1)
      try {
        const privateTutorImage = /^\/api\/tutor\/images\/[0-9a-f-]{36}$/i.test(src)
        if (privateTutorImage || new URL(src).protocol === 'https:') {
          tokens.push(<figure className="tutor-image-figure" key={`image-${match.index}`}><img src={src} alt={alt || 'Tutor illustration'} loading="lazy" onError={(event) => { event.currentTarget.hidden = true }} />{alt && <figcaption>{alt}</figcaption>}</figure>)
        } else tokens.push(alt || 'Image unavailable.')
      } catch { tokens.push(alt || 'Image unavailable.') }
    } else if (token.startsWith('[')) {
      const end = token.indexOf('](')
      const label = token.slice(1, end)
      const href = token.slice(end + 2, -1)
      try {
        if (new URL(href).protocol === 'https:') tokens.push(<a href={href} target="_blank" rel="noreferrer" key={`link-${match.index}`}>{label}</a>)
        else tokens.push(label)
      } catch { tokens.push(label) }
    } else if (token.startsWith('**')) tokens.push(<strong key={`strong-${match.index}`}>{token.slice(2, -2)}</strong>)
    else if (token.startsWith('`')) tokens.push(<code key={`code-${match.index}`}>{token.slice(1, -1)}</code>)
    else tokens.push(<em key={`em-${match.index}`}>{token.slice(1, -1)}</em>)
    cursor = match.index + token.length
  }
  if (cursor < text.length) tokens.push(text.slice(cursor))
  return tokens
}

function TutorResponse({ content }: { content: string }) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) { index += 1; continue }
    const fence = line.match(/^\s*```([\w-]*)/)
    if (fence) {
      const code: string[] = []
      index += 1
      while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++])
      if (index < lines.length) index += 1
      blocks.push(<pre className="tutor-code-block" key={`block-${index}`}><code data-language={fence[1] || undefined}>{code.join('\n')}</code></pre>)
      continue
    }
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/)
    if (heading) {
      const Heading = `h${heading[1].length + 2}` as 'h3' | 'h4' | 'h5'
      blocks.push(<Heading key={`block-${index}`}>{renderTutorInline(heading[2])}</Heading>)
      index += 1
      continue
    }
    const listItem = line.match(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/)
    if (listItem) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const items: ReactNode[] = []
      while (index < lines.length && /^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(lines[index])) {
        const item = lines[index].replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, '')
        items.push(<li key={`item-${index}`}>{renderTutorInline(item)}</li>)
        index += 1
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={`block-${index}`}>{items}</List>)
      continue
    }
    if (/^\s*>/.test(line)) {
      const quote: string[] = []
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ''))
      blocks.push(<blockquote key={`block-${index}`}>{renderTutorInline(quote.join(' '))}</blockquote>)
      continue
    }
    const paragraph = [line]
    index += 1
    while (index < lines.length && lines[index].trim()
      && !/^\s*(?:```|#{1,3}\s|>|[-*+]\s+|\d+[.)]\s+)/.test(lines[index])) paragraph.push(lines[index++])
    blocks.push(<p key={`block-${index}`}>{renderTutorInline(paragraph.join(' '))}</p>)
  }
  return <div className="tutor-response-content">{blocks}</div>
}

function TutorPage({ user, conversations, subjects, onRefresh, onError }: { user: User; conversations: Conversation[]; subjects: Subject[]; onRefresh: () => Promise<void>; onError: (message: string) => void }) {
  const [conversationId, setConversationId] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [subjectId, setSubjectId] = useState('')
  const [input, setInput] = useState('')
  const [attachedImage, setAttachedImage] = useState<string | null>(null)
  const [useUploadedNotes, setUseUploadedNotes] = useState(false)
  const [imageLoading, setImageLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [voiceMode, setVoiceMode] = useState(false)
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [showHistory, setShowHistory] = useState(() => window.matchMedia('(min-width: 641px)').matches)
  const messagesContainer = useRef<HTMLDivElement>(null)
  const shouldAutoScroll = useRef(true)
  const imageUploadInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const recognition = useRef<SpeechRecognitionInstance | null>(null)
  const voiceModeRef = useRef(voiceMode)
  voiceModeRef.current = voiceMode

  const openConversation = async (id: string) => {
    setConversationId(id)
    shouldAutoScroll.current = true
    try { const result = await API<{ messages: Message[] }>(`/conversations/${id}`); setMessages(result.messages) }
    catch (error) { onError((error as Error).message) }
  }
  const newConversation = async () => {
    try {
      const result = await API<{ conversation: Conversation }>('/conversations', request('POST', { subjectId: subjectId || undefined }))
      setConversationId(result.conversation.id)
      setMessages([])
      shouldAutoScroll.current = true
      await onRefresh()
    } catch (error) { onError((error as Error).message) }
  }
  const sendMessage = async (text = input) => {
    const content = text.trim()
    const imageDataUrl = attachedImage
    if ((!content && !imageDataUrl) || busy || imageLoading) return
    const prompt = content || 'Please help me understand this image.'
    setBusy(true)
    setInput('')
    setAttachedImage(null)
    shouldAutoScroll.current = true
    setMessages((old) => [...old, { id: `draft-${Date.now()}`, role: 'user', content: prompt, imageUrl: imageDataUrl || undefined }])
    let activeId = conversationId
    try {
      if (!activeId) {
        const created = await API<{ conversation: Conversation }>('/conversations', request('POST', { subjectId: subjectId || undefined }))
        activeId = created.conversation.id
        setConversationId(activeId)
      }
      const result = await API<{ userMessage: Message; assistantMessage: Message }>(`/conversations/${activeId}/messages`, request('POST', { content: prompt, imageDataUrl: imageDataUrl || undefined, useUploadedNotes }))
      setMessages((old) => [...old.filter((message) => !message.id.startsWith('draft-')), result.userMessage, result.assistantMessage])
      await onRefresh()
      if (voiceModeRef.current && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(result.assistantMessage.content)
        utterance.rate = 1
        utterance.onstart = () => setSpeaking(true)
        utterance.onend = () => setSpeaking(false)
        utterance.onerror = () => setSpeaking(false)
        window.speechSynthesis.speak(utterance)
      }
    } catch (error) {
      setMessages((old) => old.filter((message) => !message.id.startsWith('draft-')))
      setInput(content)
      setAttachedImage(imageDataUrl)
      onError((error as Error).message)
    } finally { setBusy(false) }
  }
  const chooseTutorImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImageLoading(true)
    try { setAttachedImage(await prepareImageDataUrl(file, 512 * 1024)) }
    catch (error) { onError((error as Error).message) }
    finally { setImageLoading(false) }
  }
  const toggleMic = () => {
    if (listening) { recognition.current?.stop(); setListening(false); return }
    const SpeechRecognition = (window as WindowWithSpeech).SpeechRecognition || (window as WindowWithSpeech).webkitSpeechRecognition
    if (!SpeechRecognition) { onError('Speech recognition is not available in this browser. You can still use the text input.'); return }
    const instance = new SpeechRecognition()
    recognition.current = instance
    instance.lang = navigator.language || 'en-US'
    instance.continuous = false
    instance.interimResults = false
    instance.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript
      if (transcript) { setInput(transcript); if (voiceModeRef.current) void sendMessage(transcript) }
    }
    instance.onerror = (event) => { setListening(false); if (event.error !== 'no-speech') onError(`Microphone issue: ${event.error}. Check browser permissions and try again.`) }
    instance.onend = () => setListening(false)
    try { instance.start(); setListening(true) } catch { onError('The microphone could not be started. Check browser permissions and try again.') }
  }
  useEffect(() => {
    const container = messagesContainer.current
    if (container && shouldAutoScroll.current) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' })
    }
  }, [messages, busy])
  useEffect(() => () => { recognition.current?.stop(); window.speechSynthesis?.cancel() }, [])

  return <div className="tutor-workspace">
    <aside className={`conversation-sidebar ${showHistory ? '' : 'history-hidden'}`}><div className="conversation-sidebar-head"><div><span className="eyebrow">YOUR CONVERSATIONS</span><h3>Learning history</h3></div><button className="icon-btn" onClick={() => setShowHistory(false)} aria-label="Hide history"><ChevronLeft size={17} /></button></div><Button onClick={() => void newConversation()} className="new-chat-button"><Plus size={15} /> New conversation</Button><div className="history-search"><Search size={14} /><span>Search your conversations</span></div><div className="conversation-list">{conversations.map((conversation) => <button key={conversation.id} className={`conversation-entry ${conversation.id === conversationId ? 'conversation-selected' : ''}`} onClick={() => void openConversation(conversation.id)}><MessageCircle size={15} /><span><strong>{conversation.title}</strong><small>{conversation.subject_name || formattedDate(conversation.updated_at)}</small></span><MoreHorizontal size={15} /></button>)}</div><div className="history-footer"><ShieldCheck size={14} /> Your conversations are private</div></aside>
    <section className="chat-section"><div className="chat-header">{!showHistory && <button className="icon-btn tutor-history-toggle" onClick={() => setShowHistory(true)} aria-label="Show conversation history" title="Show conversation history"><ChevronLeft size={17} /></button>}<span className="chat-tutor-avatar"><GraduationCap size={19} /></span><div className="chat-header-person"><strong>{user.tutorName || 'Alex'}</strong><span><i className="online-dot" /> Your personal tutor</span></div><div className="chat-header-tools"><label className="subject-chat-select"><BookOpen size={14} /><select aria-label="Tutor conversation subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}><option value="">All subjects</option>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select><ChevronDown size={13} /></label><button className={`voice-toggle ${voiceMode ? 'voice-toggle-on' : ''}`} aria-pressed={voiceMode} onClick={() => { setVoiceMode((value) => !value); if (voiceMode) { window.speechSynthesis?.cancel(); setSpeaking(false) } }}><Headphones size={15} /><span>Voice mode</span>{voiceMode && <span className="voice-live-dot" />}</button></div></div>
      <div
        className="chat-messages"
        ref={messagesContainer}
        onScroll={(event) => {
          const element = event.currentTarget
          shouldAutoScroll.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72
        }}
      >
        {!messages.length ? <div className="chat-welcome"><div className="chat-welcome-orb"><GraduationCap size={26} /></div><span className="eyebrow">A SPACE TO THINK OUT LOUD</span><h2>Hello{user.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}.<br />I’m {user.tutorName || 'Alex'}.</h2><p>I’m your personal tutor. Call me {user.tutorName || 'Alex'} — what shall we learn together today?</p><div className="prompt-suggestions"><button onClick={() => setInput(`Hi ${user.tutorName || 'Alex'}, could you explain one of the hardest concepts in my course, step by step?`)}><span className="suggestion-icon violet"><Brain size={15} /></span><span><strong>Untangle a tough idea</strong><small>We can work through it together</small></span><ArrowUpRight size={14} /></button><button onClick={() => setInput(`Hi ${user.tutorName || 'Alex'}, can you quiz me on a topic and help me learn from my answers?`)}><span className="suggestion-icon mint"><Target size={15} /></span><span><strong>Practice with a quick quiz</strong><small>One question at a time</small></span><ArrowUpRight size={14} /></button><button onClick={() => setInput(`Hi ${user.tutorName || 'Alex'}, help me plan a focused study session for today.`)}><span className="suggestion-icon amber"><CalendarDays size={15} /></span><span><strong>Plan a study session</strong><small>Make the most of your time</small></span><ArrowUpRight size={14} /></button></div><div className="chat-safety"><ShieldCheck size={13} /> Thoughtful explanations, grounded in your questions</div></div> :
          <div className="message-list">{messages.map((message) => <div key={message.id} className={`message-row ${message.role === 'user' ? 'message-user' : ''}`}><span className={`message-avatar ${message.role === 'user' ? 'user-message-avatar' : ''}`}>{message.role === 'user' ? initials(user.displayName || user.email) : <GraduationCap size={15} />}</span>          <div className="message-main"><span className="message-author">{message.role === 'user' ? user.displayName || 'You' : user.tutorName || 'Your tutor'} <small>{message.role === 'assistant' ? '· YOUR TUTOR' : ''}</small></span><div className="message-bubble">{message.role === 'assistant' ? <TutorResponse content={message.content} /> : message.content}{message.imageUrl && <img className="message-attachment" src={message.imageUrl} alt="Image attached to the tutoring question" />}</div>{message.role === 'assistant' && <div className="message-actions"><button title="Read aloud" onClick={() => { if (!('speechSynthesis' in window)) { onError('Text-to-speech is not supported in this browser.'); return } window.speechSynthesis.cancel(); const speech = new SpeechSynthesisUtterance(message.content); speech.onstart = () => setSpeaking(true); speech.onend = () => setSpeaking(false); window.speechSynthesis.speak(speech) }}><Volume2 size={13} /> Read aloud</button><button title="Save response to your notes" onClick={async () => { try { const title = message.content.split(/\s+/).slice(0, 8).join(' ').slice(0, 60) || 'Tutor explanation'; await API('/notes', request('POST', { title, content: message.content, subjectId: subjectId || undefined })); onError('Tutor explanation saved to your notes.') } catch (error) { onError((error as Error).message) } }}><Bookmark size={13} /> Save for notes</button></div>}</div></div>)}{busy && <div className="message-row"><span className="message-avatar"><GraduationCap size={15} /></span><div className="message-main"><span className="message-author">{user.tutorName || 'Your tutor'} <small>· THINKING</small></span><div className="typing-bubble"><i /><i /><i /></div></div></div>}</div>}
      </div>
      {voiceMode && <div className={`voice-strip ${listening ? 'voice-strip-listening' : speaking ? 'voice-strip-speaking' : ''}`}><span className="voice-wave"><i /><i /><i /><i /><i /><i /><i /></span><span>{listening ? 'Listening to you…' : speaking ? `${user.tutorName} is speaking…` : 'Voice mode is on · speak whenever you’re ready'}</span>{speaking && <button onClick={() => { window.speechSynthesis.cancel(); setSpeaking(false) }}>Interrupt</button>}<span className="voice-tip">{listening ? 'Tap microphone to stop' : 'Tap the mic below to speak'}</span></div>}
      <form className="composer-wrap" onSubmit={(event) => { event.preventDefault(); void sendMessage() }}><div className="composer">
        {attachedImage && <div className="composer-attachment"><img src={attachedImage} alt="Selected image preview" /><span>Image ready to send</span><button type="button" onClick={() => setAttachedImage(null)} aria-label="Remove attached image"><X size={14} /></button></div>}
        <textarea aria-label="Message your tutor" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage() } }} placeholder={`Message ${user.tutorName || 'your tutor'}…`} rows={1} />
        <div className="composer-tools"><div className="composer-left">
          <div className="composer-attach-tools">
            <input ref={imageUploadInput} type="file" accept="image/*" hidden onChange={(event) => void chooseTutorImage(event)} />
            <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(event) => void chooseTutorImage(event)} />
            <button type="button" onClick={() => imageUploadInput.current?.click()} disabled={imageLoading || busy} title="Upload an image from this device" aria-label="Upload an image"><ImagePlus size={17} /></button>
            <button type="button" onClick={() => cameraInput.current?.click()} disabled={imageLoading || busy} title="Take a photo with your camera" aria-label="Take a photo"><Camera size={17} /></button>
          </div>
          {imageLoading && <span className="composer-hint composer-preparing" role="status">Preparing image…</span>}
          <label className="research-mode-toggle"><input type="checkbox" checked={useUploadedNotes} onChange={(event) => setUseUploadedNotes(event.target.checked)} />Use my uploaded notes</label>
          {voiceMode && <span className="voice-ready-label"><span /> Voice ready</span>}<span className="composer-hint">Shift + Enter for a new line</span>
        </div><div className="composer-right"><button type="button" className={`mic-button ${listening ? 'mic-listening' : ''}`} onClick={toggleMic} title={listening ? 'Stop listening' : 'Use voice input'} aria-label={listening ? 'Stop microphone input' : 'Use microphone input'} aria-pressed={listening}><Mic size={17} /></button><button className="send-button" type="submit" disabled={(!input.trim() && !attachedImage) || busy || imageLoading} aria-label="Send message" title="Send message"><Send size={16} /></button></div></div></div><div className="composer-disclaimer"><span><ShieldCheck size={12} /> Your conversations are private</span><span>Images are sent securely to the configured AI provider for analysis.</span></div></form>
      {speaking && <span className="sr-only">Text-to-speech is active.</span>}
    </section>
  </div>
}

function SubjectsPage({ subjects, onAdd, onDelete }: { subjects: Subject[]; onAdd: () => void; onDelete: (id: string) => Promise<void> }) {
  return <><PageHeading eyebrow="YOUR ACADEMIC HOME" title="My subjects" description="Build a learning space that feels like yours. Add the courses you're focusing on right now." action={<Button onClick={onAdd}><Plus size={16} /> Add a subject</Button>} />{subjects.length ? <div className="course-grid">{subjects.map((subject, i) => <article className="course-card" key={subject.id}><div className="course-card-top"><span className="course-icon" style={{ '--subject-color': subject.color || subjectColors[i % subjectColors.length] } as React.CSSProperties}><BookOpen size={20} /></span><button className="icon-btn course-more" onClick={() => { if (window.confirm(`Remove ${subject.name} from your subjects?`)) void onDelete(subject.id) }} title="Remove subject"><Trash2 size={15} /></button></div><div className="course-code">{subject.code || 'YOUR COURSE'}</div><h3>{subject.name}</h3><p>Your personalized learning space for everything you want to understand.</p><div className="course-divider" /><div className="course-card-foot"><span><span className="course-status-dot" /> Active subject</span><ArrowUpRight size={16} /></div></article>)}</div> : <EmptyState icon={<BookOpen size={20} />} title="Your learning, organized your way" text="Add a subject to make room for lessons, notes, practice and meaningful progress." action={<Button onClick={onAdd}><Plus size={15} /> Add your first subject</Button>} />}</>
}

function ExamsPage({ subjects, assessments, onGenerate, onRefresh, onError }: { subjects: Subject[]; assessments: Assessment[]; onGenerate: () => void; onRefresh: () => Promise<void>; onError: (message: string) => void }) {
  const [selected, setSelected] = useState<Assessment | null>(null)
  const [questions, setQuestions] = useState<Array<{ prompt: string; options: string[] }>>([])
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const answerSaveQueue = useRef<Promise<void>>(Promise.resolve())
  const [attemptId, setAttemptId] = useState('')
  const [current, setCurrent] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [result, setResult] = useState<{ score: number; total: number; percent: number; submissionReason?: 'manual' | 'time_expired'; review: Array<{ prompt: string; options: string[]; selected: number | null; answer: number; explanation: string; correct: boolean }> } | null>(null)
  const [starting, setStarting] = useState(false)
  const saveAnswers = useCallback((nextAnswers: Record<number, number>) => {
    const operation = answerSaveQueue.current.catch(() => undefined).then(async () => {
      await API(`/attempts/${attemptId}`, request('PATCH', { answers: nextAnswers }))
    })
    answerSaveQueue.current = operation
    return operation
  }, [attemptId])
  const start = async (assessment: Assessment) => {
    setStarting(true)
    try {
      const attemptData = await API<{ attempt: { id: string; answers: Record<number, number>; expires_at: string; questions: Array<{ prompt: string; options: string[] }> } }>(
        `/assessments/${assessment.id}/attempts`,
        request('POST'),
      )
      answerSaveQueue.current = Promise.resolve()
      setSelected(assessment)
      setQuestions(attemptData.attempt.questions)
      setAnswers(attemptData.attempt.answers)
      setAttemptId(attemptData.attempt.id)
      setCurrent(0)
      setResult(null)
      setSeconds(Math.max(0, Math.ceil((Date.parse(attemptData.attempt.expires_at) - Date.now()) / 1000)))
    } catch (error) { onError((error as Error).message) } finally { setStarting(false) }
  }
  const submit = useCallback(async (timerExpired = false) => {
    if (!attemptId || result) return
    try {
      if (timerExpired) {
        await answerSaveQueue.current.catch(() => undefined)
      } else {
        try {
          await saveAnswers(answers)
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 409)) throw error
        }
      }
      const submitted = await API<NonNullable<typeof result>>(`/attempts/${attemptId}/submit`, request('POST'))
      setResult(submitted)
      await onRefresh()
    } catch (error) { onError((error as Error).message) }
  }, [attemptId, answers, result, onRefresh, onError, saveAnswers])
  useEffect(() => {
    if (!selected || result) return
    const timer = window.setInterval(() => setSeconds((value) => {
      if (value <= 1) { window.clearInterval(timer); void submit(true); return 0 }
      return value - 1
    }), 1000)
    return () => window.clearInterval(timer)
  }, [selected, result, submit])
  if (selected) {
    const question = questions[current]
    return <><div className="quiz-top"><button className="back-link" onClick={() => { if (result || window.confirm('Leave this practice? Your saved answers will be available when you resume.')) setSelected(null) }}><ArrowLeft size={15} /> Exit practice</button><div><span className="quiz-topic">{selected.subject_name || 'PRACTICE'} <i>·</i> {selected.difficulty}</span><h2>{selected.title}</h2></div><div className={`quiz-timer ${seconds < 60 ? 'timer-low' : ''}`}><Clock3 size={16} />{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</div></div>
      {result ? <section className="result-card"><div className={`result-ring ${result.percent >= 70 ? 'result-good' : 'result-revise'}`}><strong>{result.percent}%</strong><span>{result.score} of {result.total} correct</span></div><span className="eyebrow">{result.percent >= 70 ? 'A SOLID STEP FORWARD' : 'EVERY ANSWER IS A CLUE'}</span><h2>{result.percent >= 70 ? 'Look at you go.' : 'You’re learning as you go.'}</h2><p>{result.percent >= 70 ? 'You’re building a strong foundation. Keep that understanding growing.' : 'Take a moment with the concepts that felt tricky. Understanding grows with practice.'}</p>{result.submissionReason === 'time_expired' && <p className="grading-note">Time ended; your saved answers were submitted automatically.</p>}<p className="grading-note"><ShieldCheck size={14} /> Automatically scored against the practice answer key.</p><div className="answer-review">{result.review.map((item, index) => <article className={`answer-review-item ${item.correct ? 'review-correct' : 'review-incorrect'}`} key={index}><strong>{index + 1}. {item.prompt}</strong><span>{item.correct ? 'Correct' : `Correct answer: ${item.options[item.answer]}`}</span><p>{item.explanation}</p></article>)}</div><div className="result-actions"><Button variant="secondary" onClick={() => setSelected(null)}>Back to assessments</Button><Button onClick={() => void start(selected)}>Try again <ArrowRight size={15} /></Button></div></section> :
      <div className="quiz-layout"><div className="quiz-progress-wrap"><div className="quiz-progress-meta"><span>Question {current + 1} <i>of</i> {questions.length}</span><span>{Object.keys(answers).length} answered</span></div><div className="quiz-progress"><span style={{ width: `${(current + 1) / questions.length * 100}%` }} /></div><div className="quiz-card"><div className="question-count">QUESTION {String(current + 1).padStart(2, '0')}</div><h3>{question?.prompt}</h3><div className="answer-list">{question?.options.map((option, index) => <button key={`${current}-${index}`} className={`answer-option ${answers[current] === index ? 'answer-selected' : ''}`} onClick={() => { const updated = { ...answers, [current]: index }; setAnswers(updated); void saveAnswers(updated).catch((error) => onError((error as Error).message)) }}><span className="answer-letter">{String.fromCharCode(65 + index)}</span>{option}{answers[current] === index && <Check size={16} />}</button>)}</div></div><div className="quiz-navigation"><button className="button-secondary" disabled={current === 0} onClick={() => setCurrent((value) => value - 1)}><ChevronLeft size={15} /> Previous</button>{current < questions.length - 1 ? <Button onClick={() => setCurrent((value) => value + 1)}>Next question <ChevronRight size={15} /></Button> : <Button onClick={() => void submit()}>Finish practice <Check size={15} /></Button>}</div></div><aside className="quiz-side"><span className="eyebrow">YOUR QUESTIONS</span><div className="question-map">{questions.map((_, index) => <button key={index} className={`${index === current ? 'question-current' : ''} ${answers[index] !== undefined ? 'question-answered' : ''}`} onClick={() => setCurrent(index)}>{index + 1}</button>)}</div><p>Take your time. You can move between questions before you finish.</p><div className="practice-privacy"><ShieldCheck size={15} /><span>Your answers save as you go. Answers stay hidden until you finish.</span></div><Button variant="secondary" className="submit-practice" onClick={() => void submit()}>Submit assessment <ArrowRight size={15} /></Button></aside></div>}
    </>
  }
  return <><PageHeading eyebrow="PRACTICE THAT MAKES PROGRESS" title="Exams & CATs" description="Try a practice assessment, get a clear result, and turn the hard bits into your next breakthrough." action={<Button onClick={onGenerate} disabled={!subjects.length}><ClipboardCheck size={15} /> Create a practice assessment</Button>} />{!subjects.length && <div className="inline-notice"><BookOpen size={17} /><span>Add a subject before you create an assessment.</span></div>}{assessments.length ? <div className="assessment-grid">{assessments.map((assessment) => <article className="assessment-card" key={assessment.id}><div className="assessment-card-top"><span className="assessment-icon"><Target size={18} /></span><span className={`difficulty-chip ${assessment.difficulty.toLowerCase()}`}>{assessment.difficulty}</span></div><span className="assessment-course">{assessment.subject_name || 'PRACTICE'}</span><h3>{assessment.title}</h3><p>{assessment.topic}</p><div className="assessment-meta"><span><Clock3 size={14} /> {assessment.duration_minutes} min</span><span><Brain size={14} /> AI-generated</span></div><Button variant="secondary" className="take-practice" onClick={() => void start(assessment)} disabled={starting}>{assessment.has_active_attempt ? 'Resume practice' : 'Start practice'} <ArrowRight size={15} /></Button></article>)}</div> : <EmptyState icon={<Target size={20} />} title="Practice is where confidence grows" text="Build a fresh, AI-generated practice set based on one of your subjects and a topic you want to explore." action={subjects.length ? <Button onClick={onGenerate}><ClipboardCheck size={15} /> Create an assessment</Button> : <span>Add a subject to get started.</span>} />}</>
}

function AcademicRewardsStudent() {
  const [data, setData] = useState<{
    periods: Array<{ id: string; class_id: string; class_name: string; institution_name: string; period_start: string; period_end: string; status: string; targets_met?: number; report_json: string; total_score?: number; indicators_json?: string; previous_score?: number; improvement_score?: number; excellence_score?: number }>
    allocations: Array<{ id: string; class_id: string; class_name: string; institution_id: string; institution_name: string; ksh_per_coin_minor?: number; award_type: string; coin_units: number; status: string; period_status: string; period_start: string; period_end: string }>
    payouts: Array<{ id: string; class_id: string; amount_minor: number; coin_units: number; phone_number: string; status: string; payment_reference: string; created_at: string; review_reason?: string }>
    contributions: Array<{ id: string; class_name: string; amount_minor: number; coin_units: number; status: string; payment_reference: string; created_at: string }>
  } | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [appealPeriod, setAppealPeriod] = useState('')
  const [appealType, setAppealType] = useState('attendance')
  const [appealReason, setAppealReason] = useState('')
  const [phone, setPhone] = useState('')
  const [contributionAmount, setContributionAmount] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const load = async () => {
    try { setData(await API<typeof data>('/rewards/student')); setError('') } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load rewards.') }
  }
  useEffect(() => { void load() }, [])
  const openAppeal = async (event: FormEvent) => {
    event.preventDefault()
    if (!appealPeriod || !appealReason.trim()) return
    try {
      await API(`/rewards/periods/${appealPeriod}/appeal`, request('POST', { appealType, reason: appealReason }))
      setAppealPeriod(''); setAppealReason(''); setError('Appeal submitted for teacher review.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not submit appeal.') }
  }
  const contribute = async (event: FormEvent, classId: string) => {
    event.preventDefault()
    setSubmitting(true)
    try {
      await API(`/rewards/classes/${classId}/contributions`, request('POST', { amountKsh: Number(contributionAmount), phoneNumber: phone, idempotencyKey: crypto.randomUUID() }))
      setSuccess('M-PESA payment request sent. Your class account is credited after Safaricom confirms payment.')
      setError('')
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not start the contribution.'); setSuccess('') }
    finally { setSubmitting(false) }
  }
  const withdrawableByClass = (data?.allocations || []).filter((item) => item.status === 'payable').reduce<Record<string, { classId: string; className: string; institutionName: string; rate: number; coins: number }>>((groups, allocation) => {
    const group = groups[allocation.class_id] || {
      classId: allocation.class_id,
      className: allocation.class_name,
      institutionName: allocation.institution_name,
      rate: allocation.ksh_per_coin_minor || 0,
      coins: 0,
    }
    group.coins += allocation.coin_units
    groups[allocation.class_id] = group
    return groups
  }, {})
  const requestWithdrawal = async (classId: string) => {
    setSubmitting(true)
    try {
      await API(`/rewards/classes/${classId}/withdrawals`, request('POST', { phoneNumber: phone, idempotencyKey: crypto.randomUUID() }))
      setSuccess('Withdrawal request sent to your institution finance office for review.')
      setError('')
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not request the withdrawal.'); setSuccess('') }
    finally { setSubmitting(false) }
  }
  return <><PageHeading eyebrow="MY ACADEMIC RECOGNITION" title="My Academic Rewards" description="See your evidence, academic improvement, contribution status, class targets and reward history." />
    {error && <div className="form-alert" role="alert">{error}</div>}
    {success && <div className="form-alert auth-success" role="status">{success}</div>}
    <div className="reward-metrics"><MetricCard icon={<Target size={17} />} label="Recent academic score" value={data?.periods.find((period) => period.total_score !== null)?.total_score !== undefined ? `${data.periods.find((period) => period.total_score !== null)?.total_score}%` : 'Pending'} note="Based on verified evidence" tint="violet" /><MetricCard icon={<TrendingUp size={17} />} label="Measured improvement" value={data?.periods.find((period) => period.improvement_score !== null)?.improvement_score !== undefined ? `${data.periods.find((period) => period.improvement_score !== null)?.improvement_score}%` : 'Pending'} note="Compared with previous period" tint="mint" /><MetricCard icon={<CreditCard size={17} />} label="Reward allocations" value={`${data?.allocations.reduce((sum, item) => sum + item.coin_units, 0) || 0} coins`} note="Recorded for this account" tint="amber" /></div>
    {data?.periods.length ? <section className="panel reward-panel"><div className="panel-heading"><div><span className="eyebrow">WEEKLY REPORTS</span><h3>Your class periods</h3></div><CalendarDays size={18} /></div><div className="reward-period-list">{data.periods.map((period) => <article className="reward-period-row" key={period.id}><div><strong>{period.class_name} · {period.institution_name}</strong><small>{formattedDate(period.period_start)} – {formattedDate(period.period_end)} · {period.status}</small></div><div><span className="reward-status">{period.targets_met === 1 ? 'Class targets achieved' : period.targets_met === 0 ? 'Class targets not achieved' : 'Targets awaiting analysis'}</span><strong>{period.total_score === null || period.total_score === undefined ? 'Score pending' : `${period.total_score}/100`}</strong></div><Button variant="secondary" onClick={() => setAppealPeriod(period.id)}>Appeal record <ShieldAlert size={14} /></Button></article>)}</div></section> : <div className="empty-state">No reward periods are available for your enrolled classes yet.</div>}
    {appealPeriod && <form className="panel reward-appeal-form" onSubmit={openAppeal}><div className="panel-heading"><div><span className="eyebrow">TRANSPARENT APPEAL</span><h3>Report an incorrect record</h3></div><ShieldCheck size={18} /></div><label>Record type<select value={appealType} onChange={(event) => setAppealType(event.target.value)}><option value="attendance">Attendance</option><option value="reading">Reading activity</option><option value="assessment">Assessment</option><option value="participation">Participation</option><option value="other">Other</option></select></label><label>Reason<textarea required maxLength={1000} value={appealReason} onChange={(event) => setAppealReason(event.target.value)} placeholder="Explain what appears inaccurate and provide source details." /></label><div className="reward-actions"><Button variant="secondary" type="button" onClick={() => setAppealPeriod('')}>Cancel</Button><Button type="submit">Submit appeal <Send size={14} /></Button></div></form>}
    {data?.periods.some((period) => period.status === 'collecting') && <section className="panel reward-panel"><div className="panel-heading"><div><span className="eyebrow">VOLUNTARY CLASS SUPPORT</span><h3>Contribute to your class reward fund</h3><p>Contributions are voluntary and are credited only after Safaricom confirms the M-PESA payment.</p></div><CreditCard size={18} /></div><div className="reward-allocation-list">{[...new Map(data.periods.filter((period) => period.status === 'collecting').map((period) => [period.class_id, period])).values()].map((period) => <form key={period.class_id} className="reward-period-row" onSubmit={(event) => void contribute(event, period.class_id)}><div><strong>{period.class_name} · {period.institution_name}</strong><small>Open reward period · KES via M-PESA STK</small></div><label>Amount (KSh)<input type="number" min="1" max="150000" step="1" required value={contributionAmount} onChange={(event) => setContributionAmount(event.target.value)} /></label><label>M-PESA number<input type="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712345678" /></label><Button type="submit" disabled={submitting || !contributionAmount || !phone}>Contribute <ArrowRight size={14} /></Button></form>)}</div></section>}
    {data?.contributions.length ? <section className="panel reward-panel"><div className="panel-heading"><div><span className="eyebrow">CLASS DEPOSIT ACTIVITY</span><h3>Your contributions</h3></div><CreditCard size={18} /></div><div className="reward-allocation-list">{data.contributions.map((contribution) => <article key={contribution.id}><div><strong>{contribution.class_name}</strong><small>{contribution.payment_reference} · {formattedDate(contribution.created_at)}</small></div><b>{money(contribution.amount_minor)} · {contribution.coin_units} coins</b><span className={`reward-status reward-status-${contribution.status}`}>{contribution.status}</span></article>)}</div></section> : null}
    <section className="panel reward-panel"><div className="panel-heading"><div><span className="eyebrow">COINS & AWARDS</span><h3>Reward history</h3></div><CreditCard size={18} /></div>{data?.allocations.length ? <div className="reward-allocation-list">{data.allocations.map((allocation) => <article key={allocation.id}><div><strong>{allocation.award_type.replaceAll('_', ' ')}</strong><small>{allocation.class_name} · {formattedDate(allocation.period_start)} – {formattedDate(allocation.period_end)}</small></div><b>{allocation.coin_units} coins</b><span className={`reward-status reward-status-${allocation.status}`}>{allocation.status}</span></article>)}</div> : <div className="empty-state">No coin allocations have been approved yet.</div>}
      {Object.values(withdrawableByClass).length > 0 && <div className="reward-payout-request"><h4>Withdraw approved awards</h4><p>VesterAI analysis is reviewed by your teacher first. Enter a valid M-PESA number; finance must review each request before it is sent.</p><label>M-PESA number<input type="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712345678" /></label>{Object.values(withdrawableByClass).map((group) => <div className="reward-period-row" key={group.classId}><div><strong>{group.className} · {group.institutionName}</strong><small>{group.coins} payable coins</small></div><b>{group.rate ? money(group.coins * group.rate) : 'Rate unavailable'}</b><Button onClick={() => void requestWithdrawal(group.classId)} disabled={submitting || !phone || !group.rate}>Request withdrawal <ArrowRight size={14} /></Button></div>)}</div>}
      {data?.payouts.length ? <div className="reward-payout-history"><h4>Withdrawal requests</h4>{data.payouts.map((payout) => <article key={payout.id}><span>{payout.payment_reference}</span><b>{money(payout.amount_minor)}</b><span className={`reward-status reward-status-${payout.status}`}>{payout.status.replaceAll('_', ' ')}</span><small>{payout.review_reason || payout.phone_number}</small></article>)}</div> : null}
    </section>
  </>
}

function AcademicRewardsTeacher() {
  const [classes, setClasses] = useState<InstitutionClass[]>([])
  const [classId, setClassId] = useState('')
  const [periods, setPeriods] = useState<Array<any>>([])
  const [appeals, setAppeals] = useState<Array<any>>([])
  const [selectedPeriod, setSelectedPeriod] = useState('')
  const [targets, setTargets] = useState({ attendancePct: 85, lessonCompletionPct: 80, revisionCompletionPct: 75, assessmentParticipationPct: 90, classImprovementPct: 5 })
  const [excellenceWinnerCount, setExcellenceWinnerCount] = useState(1)
  const [progressWinnerCount, setProgressWinnerCount] = useState(1)
  const [weekStartDay, setWeekStartDay] = useState(1)
  const [evidenceStudent, setEvidenceStudent] = useState('')
  const [evidenceType, setEvidenceType] = useState('attendance_present')
  const [evidenceValue, setEvidenceValue] = useState('1')
  const [evidenceSource, setEvidenceSource] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const load = async () => {
    try {
      const result = await API<{ classes: InstitutionClass[] }>('/teacher/classes')
      setClasses(result.classes)
      if (!classId && result.classes[0]) setClassId(result.classes[0].id)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load classes.') }
  }
  useEffect(() => { void load() }, [])
  useEffect(() => {
    if (!classId) return
    setSelectedPeriod('')
    setEvidenceStudent('')
    setEvidenceSource('')
    void Promise.all([
      API<{ program: any }>('/rewards/classes/' + classId + '/program'),
      API<{ periods: Array<any> }>('/rewards/teacher/periods'),
      API<{ appeals: Array<any> }>('/rewards/teacher/appeals'),
    ]).then(([programResult, periodResult, appealsResult]) => {
      void programResult.program
      setPeriods(periodResult.periods.filter((period) => period.class_id === classId))
      setAppeals(appealsResult.appeals)
      if (programResult.program) {
        const saved = JSON.parse(programResult.program.targets_json || '{}')
        setTargets({
          attendancePct: Number(saved.attendancePct ?? 85), lessonCompletionPct: Number(saved.lessonCompletionPct ?? 80), revisionCompletionPct: Number(saved.revisionCompletionPct ?? 75), assessmentParticipationPct: Number(saved.assessmentParticipationPct ?? 90), classImprovementPct: Number(saved.classImprovementPct ?? 5),
        })
        setWeekStartDay(programResult.program.week_start_day)
        setExcellenceWinnerCount(programResult.program.excellence_winner_count)
        setProgressWinnerCount(programResult.program.progress_winner_count)
      }
    }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load reward settings.'))
  }, [classId])
  const selectedClass = classes.find((item) => item.id === classId)
  const saveProgram = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await API(`/rewards/classes/${classId}/program`, request('PUT', { targets, weekStartDay, excellenceWinnerCount, progressWinnerCount }))
      setSuccess('Weekly reward targets saved.')
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save targets.') }
  }
  const openPeriod = async () => {
    try {
      const result = await API<{ period: any }>(`/rewards/classes/${classId}/periods`, request('POST'))
      setSuccess('Current weekly reward period is ready.')
      setError('')
      const periodResult = await API<{ periods: Array<any> }>('/rewards/teacher/periods')
      setPeriods(periodResult.periods.filter((period) => period.class_id === classId))
      setSelectedPeriod(result.period.id)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not open reward period.') }
  }
  const calculatePeriod = async (periodId: string) => {
    try {
      const result = await API<any>(`/rewards/periods/${periodId}/calculate`, request('POST'))
      setSuccess(`Proposal calculated: ${result.targetChecks?.filter((check: any) => check.met).length || 0} targets met; ${result.distribution?.allocatedCoins || 0} coins proposed, ${result.distribution?.retainedCoins || 0} retained.`)
      setError('')
      const periodResult = await API<{ periods: Array<any> }>('/rewards/teacher/periods')
      setPeriods(periodResult.periods.filter((period) => period.class_id === classId))
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not calculate reward proposal.') }
  }
  const reviewPeriod = async (periodId: string, action: 'approve' | 'reject') => {
    if (action === 'reject') {
      const reason = window.prompt('Rejection reason')
      if (!reason?.trim()) return
      try { await API(`/rewards/periods/${periodId}/${action}`, request('POST', { reason })); setSuccess('Distribution rejected. Funds remain in the class account.'); setError(''); const periodResult = await API<{ periods: Array<any> }>('/rewards/teacher/periods'); setPeriods(periodResult.periods.filter((period) => period.class_id === classId)) }
      catch (reasonError) { setError(reasonError instanceof Error ? reasonError.message : 'Could not reject distribution.') }
    } else {
      if (!window.confirm('Approve this proposed distribution? Approved awards become payable to students, and any withdrawal request still requires finance review before M-PESA payout.')) return
      try { await API(`/rewards/periods/${periodId}/approve`, request('POST')); setSuccess('Distribution approved. Awards are now payable; students may request withdrawals for finance review.'); setError(''); const periodResult = await API<{ periods: Array<any> }>('/rewards/teacher/periods'); setPeriods(periodResult.periods.filter((period) => period.class_id === classId)) }
      catch (reasonError) { setError(reasonError instanceof Error ? reasonError.message : 'Could not approve distribution.') }
    }
  }
  const reviewAppeal = async (appealId: string, status: 'under_review' | 'resolved' | 'declined') => {
    const resolution = status === 'under_review' ? '' : window.prompt(status === 'resolved' ? 'Resolution summary' : 'Reason for declining')?.trim()
    if (status !== 'under_review' && !resolution) return
    try {
      await API(`/rewards/appeals/${appealId}`, request('POST', { status, resolution }))
      setSuccess(status === 'under_review' ? 'Appeal marked as under review.' : `Appeal ${status}.`)
      setError('')
      const result = await API<{ appeals: Array<any> }>('/rewards/teacher/appeals')
      setAppeals(result.appeals)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update appeal.') }
  }
  const addEvidence = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedPeriod || !evidenceStudent || !evidenceSource.trim()) return
    try {
      await API(`/rewards/periods/${selectedPeriod}/evidence`, request('POST', { studentUserId: evidenceStudent, evidenceType, value: Number(evidenceValue), sourceRef: evidenceSource }))
      setSuccess('Verified evidence recorded against the source reference.')
      setEvidenceSource('')
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not record evidence.') }
  }
  const students = selectedClass?.students || []
  const classAppeals = appeals.filter((appeal) => appeal.class_id === classId)
  const awaitingApprovalCount = periods.filter((period) => period.status === 'awaiting_approval').length
  const openAppealCount = classAppeals.filter((appeal) => ['open', 'under_review'].includes(appeal.status)).length
  const accountPeriod = periods[0]
  const trendData = periods.slice(0, 8).reverse().map((period) => {
    const report = period.report_json ? JSON.parse(period.report_json) : null
    const scores = Array.isArray(report?.indicators) ? report.indicators.map((item: any) => item.score).filter(Number.isFinite) : []
    return {
      week: new Date(period.period_start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      score: scores.length ? Math.round(scores.reduce((sum: number, score: number) => sum + score, 0) / scores.length) : null,
    }
  })
  const latestReportPeriod = periods.find((period) => period.report_json)
  const latestReport = latestReportPeriod ? JSON.parse(latestReportPeriod.report_json) : null
  const targetLabels: Record<string, string> = {
    attendancePct: 'Attendance',
    lessonCompletionPct: 'Lessons',
    revisionCompletionPct: 'Revision',
    assessmentParticipationPct: 'Assessments',
  }
  const targetChartData = (latestReport?.targetChecks || [])
    .filter((check: any) => targetLabels[check.key] && Number.isFinite(check.actual))
    .map((check: any) => ({ name: targetLabels[check.key], target: check.target, actual: Math.round(check.actual) }))
  const reviewCount = periods.filter((period) => ['awaiting_approval', 'approved'].includes(period.status)).length
  return <div className="teacher-rewards-dashboard">
    <PageHeading eyebrow="CLASS REWARD MANAGEMENT" title="Academic rewards" description="Set clear goals, recognize academic growth and keep every award transparent." />
    {error && <div className="form-alert" role="alert">{error}</div>}
    {success && <div className="form-alert auth-success" role="status">{success}</div>}

    <section className="reward-welcome">
      <div className="reward-welcome-copy">
        <span className="reward-welcome-kicker"><Award size={14} /> CLASSROOM RECOGNITION</span>
        <h2>Celebrate progress, every week.</h2>
        <p>Track learning goals, review award proposals and make student achievements visible.</p>
      </div>
      <div className="reward-welcome-art" aria-hidden="true"><span /><span /><span /></div>
      <div className="reward-welcome-count"><strong>{selectedClass?.student_count || students.length}</strong><span>students in {selectedClass?.name || 'your class'}</span></div>
    </section>

    <section className="reward-summary-grid" aria-label="Class reward summary">
      <article className="reward-summary-card reward-summary-violet">
        <span className="reward-summary-icon"><CalendarDays size={18} /></span>
        <div><small>Reward periods</small><strong>{periods.length}</strong><span>{periods.filter((period) => period.status === 'collecting').length} collecting now</span></div>
      </article>
      <article className="reward-summary-card reward-summary-amber">
        <span className="reward-summary-icon"><ShieldCheck size={18} /></span>
        <div><small>Awaiting approval</small><strong>{awaitingApprovalCount}</strong><span>{reviewCount} proposals reviewed or ready</span></div>
      </article>
      <article className="reward-summary-card reward-summary-rose">
        <span className="reward-summary-icon"><ShieldAlert size={18} /></span>
        <div><small>Student appeals</small><strong>{openAppealCount}</strong><span>Need teacher attention</span></div>
      </article>
      <article className="reward-summary-card reward-summary-mint">
        <span className="reward-summary-icon"><CreditCard size={18} /></span>
        <div><small>Available class coins</small><strong>{Number(accountPeriod?.available_coins || 0).toLocaleString()}</strong><span>{Number(accountPeriod?.reserved_coins || 0).toLocaleString()} reserved</span></div>
      </article>
    </section>

    <div className="reward-chart-grid">
      <section className="panel reward-panel reward-chart-panel">
        <div className="panel-heading"><div><span className="eyebrow">ACADEMIC MOMENTUM</span><h3>Class score trend</h3></div><span className="reward-heading-icon reward-heading-violet"><TrendingUp size={17} /></span></div>
        {trendData.some((item) => item.score !== null) ? <div className="reward-chart"><ResponsiveContainer width="100%" height={230}><AreaChart data={trendData} margin={{ top: 14, right: 12, left: -18, bottom: 0 }}>
          <defs><linearGradient id="teacherRewardScore" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7768ef" stopOpacity={0.28} /><stop offset="95%" stopColor="#7768ef" stopOpacity={0.02} /></linearGradient></defs>
          <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--line)" />
          <XAxis dataKey="week" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} dy={8} />
          <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={(value: number) => `${value}%`} />
          <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--text)', boxShadow: 'var(--shadow)' }} formatter={(value) => [`${value}%`, 'Average score']} />
          <Area type="monotone" dataKey="score" stroke="#7768ef" strokeWidth={3} fill="url(#teacherRewardScore)" connectNulls activeDot={{ r: 5, fill: '#7768ef', stroke: 'var(--surface)', strokeWidth: 3 }} />
        </AreaChart></ResponsiveContainer></div> : <div className="reward-chart-empty"><TrendingUp size={22} /><strong>Your class trend will appear here</strong><span>Complete a reward period to see verified scores.</span></div>}
      </section>
      <section className="panel reward-panel reward-chart-panel">
        <div className="panel-heading"><div><span className="eyebrow">TARGET CHECK-IN</span><h3>Latest class targets</h3></div><span className="reward-heading-icon reward-heading-mint"><Target size={17} /></span></div>
        {targetChartData.length ? <div className="reward-chart"><ResponsiveContainer width="100%" height={230}><BarChart data={targetChartData} margin={{ top: 12, right: 4, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--line)" />
          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 10 }} dy={8} />
          <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={(value: number) => `${value}%`} />
          <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--text)', boxShadow: 'var(--shadow)' }} formatter={(value) => [`${value}%`]} />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
          <Bar dataKey="actual" name="Actual" fill="#30b995" radius={[5, 5, 0, 0]} maxBarSize={24} />
          <Bar dataKey="target" name="Target" fill="#111d4a" radius={[5, 5, 0, 0]} maxBarSize={24} />
        </BarChart></ResponsiveContainer></div> : <div className="reward-chart-empty"><Target size={22} /><strong>No target results yet</strong><span>Results appear after the first period is calculated.</span></div>}
      </section>
    </div>

    {latestReport?.indicators?.length > 0 && <section className="panel reward-panel">
      <div className="panel-heading"><div><span className="eyebrow">LEARNER ACTIVITY OVERVIEW</span><h3>Evidence for this coin proposal</h3><p>AI-generated activity summaries and verified system activity are available for teacher review.</p></div><span className="reward-heading-icon reward-heading-mint"><Activity size={17} /></span></div>
      <p className="billing-help">Chat and tutor message counts do not measure fluency, and chat content is not analyzed. Usage counts and AI summaries are context only; coin amounts are calculated from the published verified indicators and require teacher approval.</p>
      <div className="reward-period-list">{latestReport.indicators.map((item: any) => {
        const activity = item.activityEvidence || {}
        const byType = activity.activitiesByType || {}
        return <article className="reward-period-row" key={item.studentId}>
          <div className="reward-period-copy"><strong>{item.displayName}</strong><small>{activity.verifiedActivityCount || 0} verified learning activities · {activity.trackedActivityCount || 0} tracked activities</small><small>Class CATs: {byType.class_cat || 0} · AI practice CATs: {byType.practice_assessment || 0} · online classes: {byType.online_class_attendance || 0}</small><small>Chat messages: {activity.classChatMessages || 0} · tutor questions: {activity.tutorQuestions || 0} · tutor replies: {activity.tutorReplies || 0}</small>{activity.aiOverview && <small>AI activity note: {activity.aiOverview}</small>}</div>
          <span className="reward-status">{item.score ?? '—'}/100</span>
        </article>
      })}</div>
    </section>}

    <section className="panel reward-panel reward-program-panel">
      <div className="panel-heading"><div><span className="eyebrow">CLASS & TARGETS</span><h3>Weekly reward programme</h3><p>Choose your class, set measurable goals and decide how many learners can win each award.</p></div><span className="reward-heading-icon reward-heading-amber"><Target size={17} /></span></div>
      {classes.length ? <>
        <label className="reward-class-select">Class<select value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.institution_name}</option>)}</select></label>
        <form className="reward-target-form" onSubmit={saveProgram}>
          <label>Attendance target (%)<input type="number" min="0" max="100" value={targets.attendancePct} onChange={(event) => setTargets({ ...targets, attendancePct: Number(event.target.value) })} /></label>
          <label>Lesson completion (%)<input type="number" min="0" max="100" value={targets.lessonCompletionPct} onChange={(event) => setTargets({ ...targets, lessonCompletionPct: Number(event.target.value) })} /></label>
          <label>Revision completion (%)<input type="number" min="0" max="100" value={targets.revisionCompletionPct} onChange={(event) => setTargets({ ...targets, revisionCompletionPct: Number(event.target.value) })} /></label>
          <label>Assessment participation (%)<input type="number" min="0" max="100" value={targets.assessmentParticipationPct} onChange={(event) => setTargets({ ...targets, assessmentParticipationPct: Number(event.target.value) })} /></label>
          <label>Class improvement (%)<input type="number" min="-100" max="100" value={targets.classImprovementPct} onChange={(event) => setTargets({ ...targets, classImprovementPct: Number(event.target.value) })} /></label>
          <label>Week starts on<select value={weekStartDay} onChange={(event) => setWeekStartDay(Number(event.target.value))}>{[['1','Monday'],['2','Tuesday'],['3','Wednesday'],['4','Thursday'],['5','Friday'],['6','Saturday'],['7','Sunday']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Excellence winners<input type="number" min="1" max="20" value={excellenceWinnerCount} onChange={(event) => setExcellenceWinnerCount(Number(event.target.value))} /></label>
          <label>Progress winners<input type="number" min="1" max="20" value={progressWinnerCount} onChange={(event) => setProgressWinnerCount(Number(event.target.value))} /></label>
          <div className="reward-program-actions"><Button type="submit">Save targets <Check size={14} /></Button><Button variant="secondary" type="button" onClick={openPeriod}>Open current weekly period <Plus size={14} /></Button></div>
        </form>
      </> : <div className="connection-hint">Assign this account to a class first.</div>}
    </section>

    <section className="panel reward-panel reward-list-panel">
      <div className="panel-heading"><div><span className="eyebrow">PERIOD WORKSPACE</span><h3>Weekly proposals</h3><p>Calculate completed periods, then review the proposed coin distribution.</p></div><span className="reward-heading-icon reward-heading-violet"><Activity size={17} /></span></div>
      {periods.length ? <div className="reward-period-list">{periods.map((period) => {
        const calculationReady = period.status === 'collecting' && new Date(period.period_end).getTime() <= Date.now()
        return <article className="reward-period-row" key={period.id}>
          <div className="reward-period-copy"><strong>{period.class_name} · {formattedDate(period.period_start)} – {formattedDate(period.period_end)}</strong><small>{period.status} · {period.coin_total || 0} coins · Pools {period.equal_pool_coins || 0} / {period.excellence_pool_coins || 0} / {period.progress_pool_coins || 0}</small></div>
          <span className={`reward-status reward-status-${period.status}`}>{period.status.replaceAll('_', ' ')}</span>
          <div className="reward-actions">{period.status === 'collecting' && <Button variant="secondary" disabled={!calculationReady} onClick={() => void calculatePeriod(period.id)}>{calculationReady ? 'Calculate proposal' : 'Awaiting period end'} <Activity size={14} /></Button>}{period.status === 'awaiting_approval' && <><Button onClick={() => void reviewPeriod(period.id, 'approve')}>Approve <Check size={14} /></Button><Button variant="secondary" onClick={() => void reviewPeriod(period.id, 'reject')}>Reject <X size={14} /></Button></>}</div>
        </article>
      })}</div> : <div className="empty-state">No reward periods exist for this class yet. Open the current period to get started.</div>}
    </section>

    <div className="reward-workflow-grid">
      <section className="panel reward-panel reward-appeals-panel">
        <div className="panel-heading"><div><span className="eyebrow">STUDENT APPEALS</span><h3>Record reviews</h3><p>Keep student questions visible and close the loop with a clear decision.</p></div><span className="reward-heading-icon reward-heading-rose"><ShieldAlert size={17} /></span></div>
        {classAppeals.length ? <div className="reward-period-list">{classAppeals.map((appeal) => <article className="reward-appeal-row" key={appeal.id}>
          <div className="reward-appeal-content"><div className="reward-appeal-title"><strong>{appeal.student_name || appeal.student_email}</strong><span className={`reward-status reward-status-${appeal.status}`}>{appeal.status.replaceAll('_', ' ')}</span></div><small>{appeal.appeal_type} · {formattedDate(appeal.created_at)}</small><p>{appeal.reason}</p>{appeal.resolution && <small className="reward-resolution">Resolution: {appeal.resolution}</small>}</div>
          <div className="reward-actions">{appeal.status === 'open' && <Button variant="secondary" onClick={() => void reviewAppeal(appeal.id, 'under_review')}>Review <ShieldCheck size={14} /></Button>}{['open', 'under_review'].includes(appeal.status) && <><Button onClick={() => void reviewAppeal(appeal.id, 'resolved')}>Resolve <Check size={14} /></Button><Button variant="secondary" onClick={() => void reviewAppeal(appeal.id, 'declined')}>Decline <X size={14} /></Button></>}</div>
        </article>)}</div> : <div className="reward-chart-empty"><ShieldCheck size={22} /><strong>All caught up</strong><span>No student appeals for this class.</span></div>}
      </section>

      <form className="panel reward-evidence-form" onSubmit={addEvidence}>
        <div className="panel-heading"><div><span className="eyebrow">VERIFIED EVIDENCE</span><h3>Add a source-backed record</h3><p>Every entry should point to a real attendance, lesson or assessment record.</p></div><span className="reward-heading-icon reward-heading-mint"><ClipboardCheck size={17} /></span></div>
        <label>Period<select value={selectedPeriod} onChange={(event) => setSelectedPeriod(event.target.value)}><option value="">Select period</option>{periods.filter((period) => period.status === 'collecting').map((period) => <option key={period.id} value={period.id}>{formattedDate(period.period_start)} · collecting</option>)}</select></label>
        <label>Student<select value={evidenceStudent} onChange={(event) => setEvidenceStudent(event.target.value)}><option value="">Select student</option>{students.map((student) => <option key={student.student_user_id} value={student.student_user_id}>{student.display_name || student.email}</option>)}</select></label>
        <label>Evidence type<select value={evidenceType} onChange={(event) => setEvidenceType(event.target.value)}><option value="attendance_present">Attendance present</option><option value="attendance_absent">Attendance absent</option><option value="active_reading_seconds">Active reading seconds</option><option value="lesson_complete">Lesson complete</option><option value="revision_complete">Revision complete</option><option value="participation_review">Participation quality score</option></select></label>
        <div className="reward-evidence-inline"><label>Value<input type="number" min="0" step="1" value={evidenceValue} onChange={(event) => setEvidenceValue(event.target.value)} /></label><label>Source reference<input required maxLength={200} value={evidenceSource} onChange={(event) => setEvidenceSource(event.target.value)} placeholder="Assessment ID, attendance ID, lesson ID..." /></label></div>
        <Button type="submit" disabled={!selectedPeriod || !evidenceStudent}>Record verified evidence <Check size={14} /></Button>
      </form>
    </div>
  </div>
}

function NotesPage({ notes, documents, search, onCreate, onRefresh, onError }: { notes: Note[]; documents: AcademicDocument[]; search: string; onCreate: () => void; onRefresh: () => Promise<void>; onError: (message: string) => void }) {
  const [active, setActive] = useState<Note | null>(null)
  const filtered = notes.filter((note) => `${note.title} ${note.content} ${note.subject_name || ''}`.toLowerCase().includes(search.toLowerCase()))
  const save = async () => {
    if (!active) return
    try { await API(`/notes/${active.id}`, request('PATCH', { title: active.title, content: active.content })); await onRefresh(); onError('Note saved.') }
    catch (error) { onError((error as Error).message) }
  }
  return <><PageHeading eyebrow="YOUR IDEAS, KEPT CLOSE" title="My notes" description="Collect what clicks, keep track of the little insights, and give your future self a head start." action={<Button onClick={() => { setActive(null); onCreate() }}><Plus size={15} /> New note</Button>} /><DocumentLibrary documents={documents} onRefresh={onRefresh} onError={onError} /><div className="notes-layout"><div className="notes-list"><div className="notes-list-heading"><span>ALL NOTES <i>{filtered.length}</i></span><Search size={15} /></div>{filtered.length ? filtered.map((note) => <button key={note.id} className={`note-list-item ${active?.id === note.id ? 'note-item-active' : ''}`} onClick={() => setActive(note)}><span className="note-list-icon"><FileText size={16} /></span><span><strong>{note.title}</strong><small>{note.subject_name || 'Personal note'} · {formattedDate(note.updated_at)}</small><p>{note.content || 'An empty page, ready for your ideas.'}</p></span></button>) : <div className="notes-empty-small">{search ? 'Nothing matches that search.' : 'Your notes will find a home here.'}</div>}</div><div className="note-editor">{active ? <><div className="note-editor-head"><div><span className="eyebrow">{active.subject_name || 'PERSONAL NOTE'}</span><input aria-label="Note title" value={active.title} onChange={(event) => setActive({ ...active, title: event.target.value })} /></div><button className="icon-btn" title="Delete note" onClick={async () => { if (window.confirm('Delete this note permanently?')) { try { await API(`/notes/${active.id}`, request('DELETE')); setActive(null); await onRefresh() } catch (error) { onError((error as Error).message) } } }}><Trash2 size={15} /></button></div><textarea className="note-content-editor" value={active.content} onChange={(event) => setActive({ ...active, content: event.target.value })} placeholder="Start collecting your thoughts…" /><div className="notes-visual-resources"><VisualResourceBrowser api={API} buttonLabel="Add source to note" onSelect={(resource) => setActive((current) => current ? { ...current, content: `${current.content}${current.content ? '\n\n' : ''}${visualResourceCitation(resource)}` } : current)} /></div><div className="note-content-preview"><strong>Note preview</strong><p><LinkifiedText text={active.content || 'Your note preview will appear here.'} /></p></div><div className="note-editor-footer"><span>Saved notes stay private in your workspace.</span><Button variant="secondary" onClick={() => void save()}>Save changes <Check size={14} /></Button></div></> : <EmptyState icon={<FileText size={20} />} title="A good place for a fresh thought" text="Choose a note from the list, or start a new one and keep your learning close." action={<Button variant="secondary" onClick={onCreate}><Plus size={14} /> Start a note</Button>} />}</div></div></>
}

function TaskSyncPanel({ online, queue, receipts, error, onRetry, onResolve }: {
  online: boolean
  queue: TaskSyncOperation[]
  receipts: TaskSyncReceipt[]
  error: string
  onRetry: () => void
  onResolve: (syncId: string, resolution: 'keep_local' | 'use_server') => void
}) {
  const attentionCount = queue.filter((operation) => operation.status === 'conflict' || operation.status === 'rejected').length
  return <section className="task-sync-panel panel" aria-labelledby="task-sync-heading">
    <div className="task-sync-panel-heading">
      <div className="task-sync-icon">{online ? <Activity size={17} /> : <RotateCcw size={17} />}</div>
      <div><span className="eyebrow">STUDY TASK SYNC</span><h3 id="task-sync-heading">{online ? 'Connected' : 'Offline'}</h3></div>
      <span className={`task-sync-connection ${online ? 'task-sync-connected' : 'task-sync-disconnected'}`}>{online ? 'Online' : 'Offline'}</span>
    </div>
    <p className="task-sync-explanation">Only study-task completion is queued for offline sync. Exams, payments and other account changes remain online-only.</p>
    {error && <p className="task-sync-error" role="alert">{error}</p>}
    {queue.length > 0 && <div className="task-sync-operations">
      {queue.map((operation) => <article className="task-sync-operation" key={operation.syncId}>
        <div className="task-sync-operation-copy">
          <strong>{operation.payload.completed ? 'Complete' : 'Reopen'}: {operation.taskTitle || 'Study task'}</strong>
          <span>{operation.status === 'syncing' ? 'Sending to your account…' : operation.status === 'conflict' ? 'Resolve this version conflict' : operation.status === 'rejected' ? 'Server could not apply this change' : operation.error || 'Waiting to sync'}</span>
          {operation.conflict?.message && <small>{operation.conflict.message}</small>}
        </div>
        {operation.status === 'conflict' && operation.conflict?.current
          ? <div className="task-sync-resolution">
            <Button variant="secondary" onClick={() => onResolve(operation.syncId, 'keep_local')}>Keep my change</Button>
            <Button variant="secondary" onClick={() => onResolve(operation.syncId, 'use_server')}>Use server version</Button>
          </div>
          : operation.status === 'rejected'
            ? <Button variant="secondary" onClick={() => onResolve(operation.syncId, 'use_server')}>Dismiss</Button>
            : null}
      </article>)}
      <div className="task-sync-actions">
        <span>{attentionCount ? `${attentionCount} need${attentionCount === 1 ? 's' : ''} your attention` : `${queue.length} ${queue.length === 1 ? 'change' : 'changes'} queued`}</span>
        <Button variant="secondary" onClick={onRetry} disabled={!online || queue.some((operation) => operation.status === 'conflict' || operation.status === 'rejected' || operation.status === 'syncing')}>
          <RotateCcw size={14} /> Sync now
        </Button>
      </div>
    </div>}
    {queue.length === 0 && <div className="task-sync-empty"><CheckCircle2 size={15} /><span>{online ? 'No study-task changes are waiting.' : 'Changes will sync when your connection returns.'}</span></div>}
    {receipts.length > 0 && <div className="task-sync-history">
      <strong>Recent server status</strong>
      {receipts.slice(0, 4).map((receipt) => <div key={receipt.syncId}>
        <span>{receipt.entityType === 'task' ? 'Study task' : receipt.entityType}</span>
        <small className={`sync-status-${receipt.status}`}>{receipt.status}{receipt.serverRevision ? ` · revision ${receipt.serverRevision}` : ''}</small>
      </div>)}
    </div>}
  </section>
}

function PlannerPage({ tasks, subjects, onCreate, onRefresh, onError, onToggleTask, pendingTaskIds, syncOnline, syncQueue, syncReceipts, syncError, onRetrySync, onResolveSync }: {
  tasks: Task[]
  subjects: Subject[]
  onCreate: () => void
  onRefresh: () => Promise<void>
  onError: (message: string) => void
  onToggleTask: (task: Task) => Promise<void>
  pendingTaskIds: string[]
  syncOnline: boolean
  syncQueue: TaskSyncOperation[]
  syncReceipts: TaskSyncReceipt[]
  syncError: string
  onRetrySync: () => void
  onResolveSync: (syncId: string, resolution: 'keep_local' | 'use_server') => void
}) {
  const completed = tasks.filter((task) => task.completed).length
  const pending = tasks.filter((task) => !task.completed)
  const mark = async (task: Task) => {
    await onToggleTask(task)
  }
  return <>
    <PageHeading eyebrow="MAKE TIME FOR WHAT MATTERS" title="Study planner" description="A few thoughtful study blocks can go a long way. Plan something achievable, then make it yours." action={<Button onClick={onCreate}><Plus size={15} /> Add to my plan</Button>} />
    <TaskSyncPanel online={syncOnline} queue={syncQueue} receipts={syncReceipts} error={syncError} onRetry={onRetrySync} onResolve={onResolveSync} />
    <div className="planner-summary"><div className="planner-summary-icon"><CalendarDays size={20} /></div><div><strong>{pending.length ? `${pending.length} little ${pending.length === 1 ? 'step' : 'steps'} ahead` : 'A fresh page, full of possibility'}</strong><span>{pending.length ? `${completed} completed so far · one thing at a time` : 'Add a study session, assignment or a reminder.'}</span></div><div className="planner-summary-progress"><div className="mini-progress"><span style={{ width: `${tasks.length ? completed / tasks.length * 100 : 0}%` }} /></div><small>{completed} of {tasks.length} done</small></div></div>
    <div className="planner-columns"><section className="panel planner-day-panel"><div className="panel-heading"><div><span className="eyebrow">WHAT'S ON YOUR MIND</span><h3>Your plan</h3></div><span className="today-pill">{formatEastAfricaDate(new Date(), { weekday: 'long', month: 'short', day: 'numeric' })} · EAT</span></div>{tasks.length ? <><div className="planner-task-list">{tasks.map((task) => <div className={`planner-task ${task.completed ? 'task-completed' : ''}`} key={task.id}><button className={`task-check ${task.completed ? 'task-check-done' : ''}`} disabled={pendingTaskIds.includes(task.id)} onClick={() => void mark(task)} aria-label={task.completed ? 'Mark incomplete' : 'Mark completed'} title={pendingTaskIds.includes(task.id) ? 'This task has a change waiting to sync' : undefined}>{task.completed && <Check size={13} />}</button><div className="task-main"><strong>{task.title}</strong><span>{task.subject_name || task.task_type}</span></div><span className="task-kind">{task.task_type}</span>{task.due_date && <time>{friendlyDate(task.due_date)}</time>}<button className="icon-btn delete-task" aria-label="Remove task" onClick={async () => { try { await API(`/tasks/${task.id}`, request('DELETE')); await onRefresh() } catch (error) { onError((error as Error).message) } }}><X size={14} /></button></div>)}</div><button className="add-task-inline" onClick={onCreate}><Plus size={15} /> Add another step</button></> : <EmptyState icon={<CalendarDays size={20} />} title="Let's make a plan that fits you" text="Add a study session, jot down a deadline, or make space for the subject on your mind." action={<Button variant="secondary" onClick={onCreate}>Add to my plan <Plus size={14} /></Button>} />}</section><aside className="planner-side"><section className="panel planner-tip-card"><span className="tip-icon"><CalendarDays size={17} /></span><span className="eyebrow">A GENTLE REMINDER</span><h3>Small plans are still plans.</h3><p>A focused 25-minute session is a lovely place to begin. You can always build from there.</p><button className="subtle-link" onClick={onCreate}>Add a study block <ArrowRight size={14} /></button></section><section className="panel planner-subject-card"><span className="eyebrow">YOUR SUBJECTS</span><h3>Keep your courses close.</h3>{subjects.slice(0, 4).map((subject, index) => <div className="planner-subject" key={subject.id}><span style={{ background: subject.color || subjectColors[index % subjectColors.length] }} /><span>{subject.name}</span><ChevronRight size={13} /></div>)}{!subjects.length && <p className="planner-empty-text">Add a subject to bring your learning into focus.</p>}</section></aside></div>
  </>
}

function TimetablePage({ entries, remindersEnabled, onRemindersChange, onAdd, onDelete }: { entries: TimetableEntry[]; remindersEnabled: boolean; onRemindersChange: () => Promise<void>; onAdd: () => void; onDelete: (id: string) => Promise<void> }) {
  const nextEntry = entries.map((entry) => {
    const now = eastAfricaClock()
    const daysUntil = (entry.weekday - now.getUTCDay() + 7) % 7
    const [hour, minute] = entry.start_time.split(':').map(Number)
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntil, hour, minute))
    if (date <= now) date.setUTCDate(date.getUTCDate() + 7)
    return { entry, date: new Date(date.getTime() - EAST_AFRICA_OFFSET_MS) }
  }).sort((a, b) => a.date.getTime() - b.date.getTime())[0]
  return <>
    <PageHeading eyebrow="YOUR WEEK, AT A GLANCE" title="My timetable" description="Keep your classes and rest time together. Your weekly schedule is saved to your account." action={<Button onClick={onAdd}><Plus size={15} /> Add to timetable</Button>} />
    <section className="timetable-controls panel">
      <div className={`timetable-reminder-icon ${remindersEnabled ? 'reminders-active' : ''}`}><Bell size={19} /></div>
      <div className="timetable-reminder-copy"><strong>{remindersEnabled ? 'Your reminders are on' : 'A gentle nudge, right on time'}</strong><span>Reminders work while this app is open. Browser notifications can be managed in your site settings.</span></div>
      <Button variant={remindersEnabled ? 'secondary' : 'primary'} onClick={() => void onRemindersChange()}>{remindersEnabled ? 'Pause reminders' : 'Turn on reminders'}</Button>
    </section>
    {nextEntry && <section className="timetable-next panel"><span className="eyebrow">UP NEXT</span><div className={`timetable-entry-symbol ${nextEntry.entry.entry_type === 'rest' ? 'rest-symbol' : ''}`}>{nextEntry.entry.entry_type === 'rest' ? <Coffee size={18} /> : <GraduationCap size={18} />}</div><div className="timetable-next-copy"><strong>{nextEntry.entry.title}</strong><span>{nextEntry.entry.subject_name || (nextEntry.entry.entry_type === 'rest' ? 'Rest time' : 'Class')} · {formatEastAfricaDate(nextEntry.date, { weekday: 'long', month: 'short', day: 'numeric' })} at {nextEntry.entry.start_time} EAT</span></div><div className="timetable-next-time"><Clock3 size={15} /> {nextEntry.entry.end_time}</div></section>}
    <section className="timetable-week">
      {weekdays.map((day, weekday) => {
        const dayEntries = entries.filter((entry) => entry.weekday === weekday)
        const isToday = weekday === eastAfricaClock().getUTCDay()
        return <article className={`timetable-day panel ${isToday ? 'timetable-today' : ''}`} key={day}>
          <div className="timetable-day-heading"><span className="timetable-day-name">{shortWeekdays[weekday]}</span>{isToday && <span className="today-pill">Today</span>}<small>{dayEntries.length} {dayEntries.length === 1 ? 'event' : 'events'}</small></div>
          {dayEntries.length ? <div className="timetable-day-list">{dayEntries.map((entry) => <div className={`timetable-entry ${entry.entry_type === 'rest' ? 'timetable-entry-rest' : ''}`} key={entry.id}><div className="timetable-entry-time">{entry.start_time}<span>{entry.end_time}</span></div><div className="timetable-entry-details"><strong>{entry.title}</strong><span>{entry.subject_name || (entry.entry_type === 'rest' ? 'Rest time' : 'Class')}</span></div><button className="icon-btn timetable-delete" aria-label={`Remove ${entry.title}`} title="Remove from timetable" onClick={() => { if (window.confirm(`Remove ${entry.title} from your timetable?`)) void onDelete(entry.id) }}><Trash2 size={14} /></button></div>)}</div> : <p className="timetable-empty-day">A little space in your week.</p>}
        </article>
      })}
    </section>
    {!entries.length && <div className="timetable-empty-callout"><EmptyState icon={<CalendarDays size={20} />} title="Give your week a little shape" text="Add a class or a rest period to start building your personal timetable." action={<Button variant="secondary" onClick={onAdd}><Plus size={15} /> Add your first event</Button>} /></div>}
    <section className="timetable-tip"><ShieldCheck size={15} /><span>Your timetable is private to your account. Browser reminders require this app to stay open.</span></section>
  </>
}

function DocumentLibrary({ documents, onRefresh, onError }: { documents: AcademicDocument[]; onRefresh: () => Promise<void>; onError: (message: string) => void }) {
  const [query, setQuery] = useState('')
  const [question, setQuestion] = useState('')
  const [results, setResults] = useState<Array<{ title: string; original_name: string; content: string; chunk_index: number }>>([])
  const [answer, setAnswer] = useState<{ answer: string; grounded: boolean; sources: Array<{ title: string; fileName: string; chunkIndex: number }> } | null>(null)
  const [viewer, setViewer] = useState<{ document: AcademicDocument; passages: Array<{ id: string; chunk_index: number; content: string; page_number: number | null }> } | null>(null)
  const [selectedDocumentId, setSelectedDocumentId] = useState('')
  const [studyTool, setStudyTool] = useState<'flashcards' | 'summary' | 'practice' | 'concept-map'>('flashcards')
  const [studyMaterial, setStudyMaterial] = useState<StudyMaterialResult | null>(null)
  const [generating, setGenerating] = useState(false)
  const [flippedCards, setFlippedCards] = useState<Record<number, boolean>>({})
  const [cardIndex, setCardIndex] = useState(0)
  const [cardsKnown, setCardsKnown] = useState<number[]>([])
  const [cardsReviewed, setCardsReviewed] = useState<number[]>([])
  const [cardSessionFinished, setCardSessionFinished] = useState(false)
  const [revisionReviewed, setRevisionReviewed] = useState(false)
  const [practiceAnswers, setPracticeAnswers] = useState<Record<number, string>>({})
  const [practiceSubmitted, setPracticeSubmitted] = useState(false)
  const [practiceScore, setPracticeScore] = useState<number | null>(null)
  const [materialStartedAt, setMaterialStartedAt] = useState(0)
  const [savingMaterial, setSavingMaterial] = useState(false)
  const [uploading, setUploading] = useState(false)
  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const response = await fetch('/api/documents', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type, 'X-File-Name': file.name }, body: file })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Could not upload this document.')
      await onRefresh()
      onError(`${file.name} uploaded and queued for processing.`)
    } catch (error) { onError((error as Error).message) } finally { setUploading(false) }
  }
  const searchDocuments = async (event: FormEvent) => {
    event.preventDefault()
    if (!query.trim()) return
    try { const params = new URLSearchParams({ q: query }); if (selectedDocumentId) params.set('documentId', selectedDocumentId); const result = await API<{ results: typeof results }>(`/documents/search?${params}`); setResults(result.results) } catch (error) { onError((error as Error).message) }
  }
  const askDocuments = async (event: FormEvent) => {
    event.preventDefault()
    if (!question.trim()) return
    try { setAnswer(await API<typeof answer>('/documents/ask', request('POST', { question, documentId: selectedDocumentId || undefined }))) } catch (error) { onError((error as Error).message) }
  }
  const openViewer = async (document: AcademicDocument) => {
    setSelectedDocumentId(document.id)
    try { setViewer(await API<typeof viewer>(`/documents/${document.id}/passages`)) } catch (error) { onError((error as Error).message) }
  }
  const generateStudyMaterial = async () => {
    if (!selectedDocumentId) { onError('Select a processed document first.'); return }
    setGenerating(true)
    setStudyMaterial(null)
    setFlippedCards({})
    setCardIndex(0)
    setCardsKnown([])
    setCardsReviewed([])
    setCardSessionFinished(false)
    setRevisionReviewed(false)
    setPracticeAnswers({})
    setPracticeSubmitted(false)
    setPracticeScore(null)
    setMaterialStartedAt(Date.now())
    try {
      const result = await API<StudyMaterialResult>('/documents/generate', request('POST', { documentId: selectedDocumentId, tool: studyTool }))
      setStudyMaterial(result)
    } catch (error) { onError((error as Error).message) } finally { setGenerating(false) }
  }
  const recordStudyActivity = async (activityType: string, score?: number, maxScore?: number, itemCount?: number) => {
    try {
      await API('/progress/activities', request('POST', {
        activityType,
        title: studyMaterial?.material.title || studyMaterial?.document.title || 'Study activity',
        score,
        maxScore,
        itemCount,
        durationSeconds: Math.max(0, Math.round((Date.now() - materialStartedAt) / 1000)),
        completed: true,
      }))
      onError('Your study session was added to progress as learner-reported activity.')
    } catch (error) { onError((error as Error).message) }
  }
  const reviewCurrentCard = (known: boolean) => {
    if (!studyMaterial?.material.cards || cardSessionFinished) return
    const updatedReviewed = [...new Set([...cardsReviewed, cardIndex])]
    const updatedKnown = known ? [...new Set([...cardsKnown, cardIndex])] : cardsKnown.filter((index) => index !== cardIndex)
    setCardsReviewed(updatedReviewed)
    setCardsKnown(updatedKnown)
    if (cardIndex + 1 >= studyMaterial.material.cards.length) {
      setCardSessionFinished(true)
      void recordStudyActivity('flashcard_review', updatedKnown.length, studyMaterial.material.cards.length, studyMaterial.material.cards.length)
    } else {
      setCardIndex((current) => current + 1)
      setFlippedCards((current) => ({ ...current, [cardIndex + 1]: false }))
    }
  }
  const submitPracticeAnswers = () => {
    const questions = studyMaterial?.material.questions || []
    if (!questions.length) return
    if (questions.some((_, index) => !practiceAnswers[index]?.trim())) {
      onError('Answer each question before checking your practice test.')
      return
    }
    const normalize = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    const score = questions.reduce((total, question, index) => {
      const answerIndex = /^[a-d]$/i.test(question.answer) ? question.answer.toUpperCase().charCodeAt(0) - 65 : Number(question.answer)
      const expected = question.options && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < question.options.length
        ? question.options[answerIndex]
        : question.answer
      return total + (normalize(practiceAnswers[index]) === normalize(expected) ? 1 : 0)
    }, 0)
    setPracticeScore(score)
    setPracticeSubmitted(true)
    void recordStudyActivity('study_practice', score, questions.length, questions.length)
  }
  const saveGeneratedMaterial = async () => {
    if (!studyMaterial) return
    const material = studyMaterial.material
    const sections = [`# ${material.title || studyMaterial.document.title}`, `Source: ${studyMaterial.document.title}`]
    if (studyMaterial.tool === 'flashcards') {
      sections.push(...(material.cards || []).map((card, index) => `## Card ${index + 1}\nQ: ${card.question}\nA: ${card.answer}${card.source ? `\nSource: ${card.source}` : ''}`))
    } else if (studyMaterial.tool === 'summary') {
      sections.push('## Key points', ...(material.keyPoints || []).map((point) => `- ${point}`))
      sections.push(...(material.sections || []).map((section) => `## ${section.heading}\n${section.text}${section.source ? `\nSource: ${section.source}` : ''}`))
      if (material.takeaways?.length) sections.push('## Takeaways', ...material.takeaways.map((item) => `- ${item}`))
    } else if (studyMaterial.tool === 'practice') {
      sections.push(...(material.questions || []).map((question, index) => `## Question ${index + 1}\n${question.question}${question.options?.length ? `\n${question.options.map((option) => `- ${option}`).join('\n')}` : ''}\nAnswer: ${question.answer}${question.explanation ? `\nExplanation: ${question.explanation}` : ''}`))
    } else {
      sections.push('## Concepts', ...(material.nodes || []).map((node) => `- ${node.label} (${node.group || 'concept'})`))
      sections.push('## Relationships', ...(material.links || []).map((link) => `- ${link.from} → ${link.label} → ${link.to}`))
    }
    setSavingMaterial(true)
    try {
      await API('/notes', request('POST', { title: (material.title || `${studyMaterial.document.title} study material`).slice(0, 180), content: sections.join('\n\n') }))
      await onRefresh()
      onError('Study material saved to your notes.')
    } catch (error) { onError((error as Error).message) }
    finally { setSavingMaterial(false) }
  }
  return <section className="document-library">
    <div className="document-library-head"><div><span className="eyebrow">ACADEMIC DOCUMENTS</span><h3>Search and learn from your uploaded notes</h3><p>{documents.length} document{documents.length === 1 ? '' : 's'} in your private library.</p></div><label className="button-secondary upload-button"><Upload size={15} />{uploading ? 'Uploading…' : 'Upload notes'}<input type="file" accept=".pdf,.docx,.pptx,.txt,.md" onChange={(event) => void upload(event)} disabled={uploading} /></label></div>
    <div className="document-browse-list"><label>Browse uploaded notes<select value={selectedDocumentId} onChange={(event) => { setSelectedDocumentId(event.target.value); setAnswer(null); if (event.target.value) { const document = documents.find((item) => item.id === event.target.value); if (document) void openViewer(document) } }}><option value="">All processed notes</option>{documents.map((document) => <option key={document.id} value={document.id} disabled={document.status !== 'ready'}>{document.title} · {document.status}</option>)}</select></label><div className="document-chips">{documents.slice(0, 6).map((document) => <button className={`document-chip status-${document.status} ${selectedDocumentId === document.id ? 'selected' : ''}`} key={document.id} onClick={() => void openViewer(document)}><FileText size={13} />{document.title} · {document.status}</button>)}</div></div>
    <form className="document-tool-row" onSubmit={(event) => void searchDocuments(event)}><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={selectedDocumentId ? 'Search this note' : 'Search all uploaded notes'} /><button type="submit">Search notes</button></form>
    <form className="document-tool-row document-ask-row" onSubmit={(event) => void askDocuments(event)}><BookOpen size={15} /><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={selectedDocumentId ? 'Ask about the selected note' : 'Ask a question across your uploaded notes'} /><button type="submit">Ask notes</button></form>
    <section className="study-tools">
      <div className="study-tools-heading"><div><span className="eyebrow">AI STUDY MATERIALS</span><h3>Turn this document into study tools</h3><p>Choose an uploaded note, then select what you want to make.</p></div><Button onClick={() => void generateStudyMaterial()} disabled={generating || !selectedDocumentId}>{generating ? 'Generating…' : 'Generate'} <Brain size={14} /></Button></div>
      <label className="study-document-picker">Source document<select value={selectedDocumentId} onChange={(event) => setSelectedDocumentId(event.target.value)}><option value="">Choose a processed document</option>{documents.map((document) => <option key={document.id} value={document.id} disabled={document.status !== 'ready'}>{document.title} · {document.status}</option>)}</select></label>
      <div className="study-tool-tabs">{([['flashcards', 'Flashcards'], ['summary', 'Revision guide'], ['practice', 'Practice test'], ['concept-map', 'Concept map']] as const).map(([id, label]) => <button type="button" key={id} className={studyTool === id ? 'active' : ''} onClick={() => setStudyTool(id)}>{label}</button>)}</div>
      {!selectedDocumentId && <p className="study-tools-empty">Select a document above to generate grounded study materials.</p>}
      {studyMaterial && <div className="study-material"><span className="eyebrow">{studyMaterial.document.title} · {studyMaterial.tool}</span>
        <div className="study-material-actions"><Button variant="secondary" onClick={() => void saveGeneratedMaterial()} disabled={savingMaterial}>{savingMaterial ? 'Saving…' : <><Bookmark size={14} /> Save to notes</>}</Button></div>
        {studyMaterial.tool === 'flashcards' && (() => {
          const cards = studyMaterial.material.cards || []
          if (!cards.length) return <p className="study-tools-empty">No flashcards were generated for this document.</p>
          if (cardSessionFinished) return <div className="study-session-result"><strong>Flashcard session complete</strong><span>You marked {cardsKnown.length} of {cards.length} cards as known. This is learner-reported practice, not a mastery score.</span></div>
          const card = cards[cardIndex]
          return <div className="flashcard-session">
            <span className="flashcard-count">Card {cardIndex + 1} of {cards.length} · {cardsKnown.length} known</span>
            <button type="button" className={`flashcard ${flippedCards[cardIndex] ? 'flipped' : ''}`} onClick={() => setFlippedCards((current) => ({ ...current, [cardIndex]: !current[cardIndex] }))}>
              <small>{flippedCards[cardIndex] ? 'Answer · click to flip back' : 'Question · click to reveal answer'}</small>
              <strong>{flippedCards[cardIndex] ? card.answer : card.question}</strong>
              {flippedCards[cardIndex] && card.source && <em>{card.source}</em>}
            </button>
            {flippedCards[cardIndex] && <div className="flashcard-review-actions"><Button variant="secondary" onClick={() => reviewCurrentCard(false)}>Review again</Button><Button onClick={() => reviewCurrentCard(true)}>I know this <Check size={14} /></Button></div>}
          </div>
        })()}
        {studyMaterial.tool === 'summary' && <><div className="revision-summary"><h4>{studyMaterial.material.title}</h4><ul>{(studyMaterial.material.keyPoints || []).map((point, index) => <li key={index}>{point}</li>)}</ul></div><div className="revision-sections">{(studyMaterial.material.sections || []).map((section, index) => <article key={index}><h4>{section.heading}</h4><p>{section.text}</p><small>{section.source}</small></article>)}</div><Button variant="secondary" disabled={revisionReviewed} onClick={() => { setRevisionReviewed(true); void recordStudyActivity('revision_review', undefined, undefined, studyMaterial.material.keyPoints?.length || 0) }}>{revisionReviewed ? 'Review recorded' : 'Mark revision guide reviewed'}</Button></>}
        {studyMaterial.tool === 'practice' && <div className="practice-list">
          {(studyMaterial.material.questions || []).map((question, index) => <article key={index}>
            <span>{index + 1} · {question.type}</span><h4>{question.question}</h4>
            {question.options && question.options.length > 0
              ? <div className="study-practice-options">
                  {question.options.map((option, optionIndex) => (
                    <label key={optionIndex}>
                      <input
                        type="radio"
                        name={`study-question-${index}`}
                        value={option}
                        checked={practiceAnswers[index] === option}
                        onChange={() => setPracticeAnswers((current) => ({ ...current, [index]: option }))}
                        disabled={practiceSubmitted}
                      />
                      {option}
                    </label>
                  ))}
                </div>
              : <input
                  className="study-practice-answer"
                  value={practiceAnswers[index] || ''}
                  onChange={(event) => setPracticeAnswers((current) => ({ ...current, [index]: event.target.value }))}
                  placeholder="Your answer"
                  disabled={practiceSubmitted}
                />}
            {practiceSubmitted && <div className="study-practice-feedback"><strong>Answer: {question.answer}</strong>{question.explanation && <small>{question.explanation}</small>}</div>}
          </article>)}
          {practiceSubmitted ? <div className="study-session-result"><strong>Your score: {practiceScore} / {studyMaterial.material.questions?.length || 0}</strong><span>Saved as learner-reported practice; it does not change official grades or awards.</span></div> : <Button onClick={submitPracticeAnswers} disabled={!studyMaterial.material.questions?.length}>Check answers</Button>}
        </div>}
        {studyMaterial.tool === 'concept-map' && <div className="concept-map"><div className="concept-nodes">{(studyMaterial.material.nodes || []).map((node) => <span className={`concept-node ${node.group || ''}`} key={node.id}>{node.label}</span>)}</div><div className="concept-links">{(studyMaterial.material.links || []).map((link, index) => <small key={index}><b>{link.from}</b> → {link.label} → <b>{link.to}</b></small>)}</div></div>}
      </div>}
    </section>
    {results.length > 0 && <div className="document-results">{results.map((result, index) => <article key={`${result.original_name}-${result.chunk_index}-${index}`}><strong>{result.title}</strong><small>{result.original_name} · passage {result.chunk_index + 1}</small><p>{result.content}</p></article>)}</div>}
    {answer && <div className="document-answer"><span className="eyebrow">{answer.grounded ? 'GROUNDED IN YOUR NOTES' : 'NOT ENOUGH SOURCE MATERIAL'}</span><p>{answer.answer}</p>{answer.sources.map((source) => <small key={`${source.fileName}-${source.chunkIndex}`}>Source: {source.title} · {source.fileName} · passage {source.chunkIndex + 1}</small>)}</div>}
    {viewer && <div className="document-viewer"><div className="document-viewer-head"><div><span className="eyebrow">DOCUMENT VIEWER</span><h4>{viewer.document.title}</h4><small>{viewer.document.original_name} · {viewer.document.status}</small></div><button className="icon-btn" onClick={() => setViewer(null)} aria-label="Close document viewer"><X size={15} /></button></div>{viewer.passages.length ? viewer.passages.map((passage) => <article className="viewer-passage" key={passage.id}><span>Passage {passage.chunk_index + 1}{passage.page_number ? ` · Page ${passage.page_number}` : ''}</span><p>{passage.content}</p></article>) : <p className="viewer-empty">This document has no extracted passages yet. It may still be processing or require OCR.</p>}</div>}
  </section>
}

function ActivityOverviewPanel({ activities }: { activities: ActivityOverview[] }) {
  return <section className="panel activity-overview-panel">
    <div className="panel-heading">
      <div><span className="eyebrow">LEARNING ACTIVITY</span><h3>Recent activity and AI overviews</h3></div>
      <span className="activity-advisory"><ShieldCheck size={13} /> Advisory only</span>
    </div>
    <p className="activity-overview-note">Scores and attendance come from recorded evidence. AI summaries are estimates to support learning; they do not change grades or award decisions.</p>
    {activities.length ? <div className="activity-overview-list">{activities.map((activity) => (
      <article className="activity-overview-item" key={activity.id}>
        <div className="activity-overview-head">
          <div><strong>{activity.title}</strong><small>{activity.activity_type.replace(/_/g, ' ')} · {formattedDate(activity.created_at)}</small></div>
          <div className="activity-overview-badges">
            {activity.score !== null && activity.max_score !== null && activity.max_score > 0 && <span>{activity.score} / {activity.max_score}</span>}
            <span className={activity.verification_status === 'verified' ? 'activity-verified' : 'activity-recorded'}>{activity.verification_status === 'verified' ? 'Verified evidence' : 'Learner-reported'}</span>
          </div>
        </div>
        {activity.overview_status === 'ready' && <>
          <p className="activity-overview-summary">{activity.overview_text}</p>
          {(activity.strengths.length > 0 || activity.focusAreas.length > 0 || activity.nextSteps.length > 0) && <div className="activity-insights-grid">
            {activity.strengths.length > 0 && <div><strong>What went well</strong><ul>{activity.strengths.map((item, index) => <li key={`${activity.id}-strength-${index}`}>{item}</li>)}</ul></div>}
            {activity.focusAreas.length > 0 && <div><strong>Worth revisiting</strong><ul>{activity.focusAreas.map((item, index) => <li key={`${activity.id}-focus-${index}`}>{item}</li>)}</ul></div>}
            {activity.nextSteps.length > 0 && <div><strong>Next steps</strong><ul>{activity.nextSteps.map((item, index) => <li key={`${activity.id}-next-${index}`}>{item}</li>)}</ul></div>}
          </div>}
        </>}
        {['pending', 'processing'].includes(activity.overview_status) && <p className="activity-overview-pending">Your overview is being prepared from this activity.</p>}
        {activity.overview_status === 'failed' && <p className="activity-overview-pending">AI overview unavailable{activity.failure_reason ? `: ${activity.failure_reason}` : '.'} Your recorded activity is still available above.</p>}
      </article>
    ))}</div> : <EmptyState icon={<Activity size={18} />} title="Your learning activity will appear here" text="Completed assessments, class attendance, assignments, and study-tool sessions will be summarized here." />}
  </section>
}

function LearnerIntelligencePanel() {
  const [profile, setProfile] = useState<{ memory: LearnerMemoryRecord[]; evidence: LearnerEvidenceRecord[] } | null>(null)
  const [memoryType, setMemoryType] = useState('preference')
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyMemoryId, setBusyMemoryId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadProfile = async () => {
    setLoading(true)
    setError('')
    try {
      const result = await API<{ memory: LearnerMemoryRecord[]; evidence: LearnerEvidenceRecord[] }>('/intelligence/profile')
      setProfile({ memory: result.memory || [], evidence: result.evidence || [] })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load your learner profile.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void loadProfile() }, [])

  const saveMemory = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = content.trim()
    if (!trimmed) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await API<{ memory: LearnerMemoryRecord }>('/intelligence/memory', request('POST', {
        memoryType,
        content: trimmed,
        sourceType: 'learner_saved',
        confidence: 1,
      }))
      setProfile((current) => current ? { ...current, memory: [result.memory, ...current.memory] } : current)
      setContent('')
      setNotice('Saved. Your tutor can use this as a personal learning hint.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this learning memory.')
    } finally {
      setSaving(false)
    }
  }

  const deactivateMemory = async (id: string) => {
    setBusyMemoryId(id)
    setError('')
    setNotice('')
    try {
      await API(`/intelligence/memory/${encodeURIComponent(id)}`, request('DELETE'))
      setProfile((current) => current ? { ...current, memory: current.memory.filter((item) => item.id !== id) } : current)
      setNotice('This memory is no longer used by your tutor.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not deactivate this memory.')
    } finally {
      setBusyMemoryId('')
    }
  }

  return <section className="panel learner-intelligence-panel">
    <div className="panel-heading"><div><span className="eyebrow">PERSONAL LEARNING CONTEXT</span><h3>Help your tutor remember</h3></div><Brain size={18} /></div>
    <p className="learner-intelligence-note">Save a learning goal, preference, or topic to revisit. Active notes may personalize AI tutoring; they are unverified hints, not grades or official results. You control what remains active.</p>
    {error && <p className="lab-inline-error" role="alert">{error}</p>}
    {notice && <p className="learner-intelligence-notice" role="status">{notice}</p>}
    <form className="learner-memory-form" onSubmit={(event) => void saveMemory(event)}>
      <label><span>Memory type</span><select value={memoryType} onChange={(event) => setMemoryType(event.target.value)}><option value="preference">Learning preference</option><option value="goal">Learning goal</option><option value="misconception">Topic to clarify</option><option value="lesson">Lesson note</option><option value="assessment">Assessment reflection</option><option value="project">Project context</option><option value="context">Other context</option></select></label>
      <label><span>What should your tutor keep in mind?</span><textarea value={content} onChange={(event) => setContent(event.target.value)} maxLength={4000} rows={2} placeholder="For example: I prefer a worked example before independent practice." /></label>
      <Button type="submit" disabled={saving || !content.trim()}>{saving ? 'Saving…' : 'Save learning note'} <Plus size={14} /></Button>
    </form>
    {loading ? <p className="learner-intelligence-loading">Loading your learning profile…</p> : <>
      <div className="learner-intelligence-subheading"><h4>Active tutor memories</h4><span>{profile?.memory.length || 0}</span></div>
      {profile?.memory.length ? <div className="learner-intelligence-list">{profile.memory.map((item) => <article key={item.id}><div><strong>{item.memory_type.replaceAll('_', ' ')}</strong><p>{item.content}</p><small>Saved {formattedDate(item.created_at)}</small></div><Button variant="secondary" disabled={busyMemoryId === item.id} onClick={() => void deactivateMemory(item.id)}>{busyMemoryId === item.id ? 'Updating…' : 'Stop using'}</Button></article>)}</div> : <EmptyState icon={<Brain size={18} />} title="No active learning memories yet" text="Add a note above when you want your tutor to keep a learning preference or goal in mind." />}
      <div className="learner-intelligence-subheading"><h4>Recorded learning evidence</h4><span>{profile?.evidence.length || 0}</span></div>
      {profile?.evidence.length ? <div className="learner-intelligence-list">{profile.evidence.slice(0, 5).map((item) => <article key={item.id}><div><strong>{item.title}</strong><p>{item.summary || item.outcome_title || item.competency_name || item.evidence_type.replaceAll('_', ' ')}</p><small>{item.evidence_type.replaceAll('_', ' ')} · {formattedDate(item.created_at)}</small></div><span className="learner-evidence-status">Recorded</span></article>)}</div> : <p className="learner-intelligence-empty">Learning evidence will appear here as your activities and practical work are recorded.</p>}
      <p className="learner-intelligence-footnote"><ShieldCheck size={14} /> Recorded evidence is learning context, not an official grade or verified competency.</p>
    </>}
  </section>
}

function LearningGapPanel() {
  const [patterns, setPatterns] = useState<LearningGapPattern[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const loadPatterns = async () => {
    setError('')
    try {
      const result = await API<{ patterns: LearningGapPattern[]; advisoryOnly: boolean }>('/learning/gaps')
      setPatterns(result.patterns)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load repeated practice signals.')
    } finally { setLoading(false) }
  }
  useEffect(() => { void loadPatterns() }, [])
  const review = async (pattern: LearningGapPattern, outcome: 'disputed' | 'resolved') => {
    setBusyId(pattern.id)
    setError('')
    setNotice('')
    try {
      await API(`/learning/gaps/${encodeURIComponent(pattern.id)}/review`, request('POST', { outcome }))
      setPatterns((current) => current.filter((item) => item.id !== pattern.id))
      setNotice(outcome === 'disputed' ? 'Signal disputed. It will no longer be shown as an active gap.' : 'Signal marked resolved.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this learning signal.')
    } finally { setBusyId('') }
  }
  return <section className="panel learning-gap-panel">
    <div className="panel-heading"><div><span className="eyebrow">PRACTICE REVIEW</span><h3>Repeated errors to revisit</h3></div><Target size={18} /></div>
    <p className="learning-gap-note">These private signals come only from the same question being answered incorrectly more than once. They are practice hints, not a diagnosis, grade, or measure of ability.</p>
    {error && <p className="lab-inline-error" role="alert">{error}</p>}
    {notice && <p className="learner-intelligence-notice" role="status">{notice}</p>}
    {loading ? <p className="learner-intelligence-loading">Checking your submitted practice…</p> : patterns.length ? <div className="learning-gap-list">{patterns.map((pattern) => <article key={pattern.id}>
      <div><strong>{pattern.topic || 'Practice question'}{pattern.subject_name ? ` · ${pattern.subject_name}` : ''}</strong><p>{pattern.question_text}</p><small>Missed {pattern.wrong_count} times · last seen {formattedDate(pattern.last_seen_at)}</small></div>
      <div className="learning-gap-actions"><Button variant="quiet" disabled={busyId === pattern.id} onClick={() => void review(pattern, 'disputed')}>Dispute</Button><Button variant="secondary" disabled={busyId === pattern.id} onClick={() => void review(pattern, 'resolved')}>Mark resolved</Button></div>
    </article>)}</div> : <p className="learner-intelligence-empty">No repeated-question signals from your submitted practice right now.</p>}
  </section>
}

function ProgressPage({ attempts, mastery, subjects, metrics, activities }: { attempts: Attempt[]; mastery: Mastery[]; subjects: Subject[]; metrics?: Dashboard['metrics']; activities: ActivityOverview[] }) {
  const total = attempts.length
  const best = total ? Math.max(...attempts.map((attempt) => Math.round(attempt.score / attempt.total * 100))) : 0
  return <>
    <PageHeading eyebrow="YOUR GROWTH, IN YOUR OWN TIME" title="Your progress" description="No comparisons, no pressure. Just a clear picture of what you're learning and how far you've come." />
    <div className="progress-stats">
      <MetricCard icon={<Target size={17} />} label="Average practice" value={`${metrics?.averageScore || 0}%`} note="Across all completed practice" tint="violet" />
      <MetricCard icon={<CheckCircle2 size={17} />} label="Assessments" value={total} note="Completed and recorded" tint="mint" />
      <MetricCard icon={<TrendingUp size={17} />} label="Personal best" value={`${best}%`} note="Your highest practice score" tint="amber" />
      <MetricCard icon={<BookOpen size={17} />} label="Learning subjects" value={subjects.length} note="Courses in your workspace" tint="rose" />
    </div>
    <ActivityOverviewPanel activities={activities} />
    <LearningGapPanel />
    <LearnerIntelligencePanel />
    {mastery.length > 0 && <section className="panel mastery-panel"><div className="panel-heading"><div><span className="eyebrow">ADAPTIVE LEARNING PLAN</span><h3>Topics to strengthen next</h3></div><span className="history-count">{mastery.filter((item) => item.mastery_score >= 70).length} strong</span></div><div className="mastery-grid">{mastery.slice(0, 8).map((item) => <article className="mastery-item" key={item.id}><div className="mastery-item-head"><div><strong>{item.topic}</strong><small>{item.subject_name}</small></div><b>{Math.round(item.mastery_score)}%</b></div><div className="mastery-bar"><span style={{ width: `${item.mastery_score}%` }} /></div><p>{item.mastery_score < 40 ? 'Revisit the foundations before advancing.' : item.mastery_score < 70 ? 'Practise this topic to strengthen retention.' : 'Strong foundation. Keep applying it.'}</p></article>)}</div></section>}
    <div className="progress-detail-grid"><section className="panel progress-chart-panel"><div className="panel-heading"><div><span className="eyebrow">ONE PRACTICE AT A TIME</span><h3>Your practice scores</h3></div><span className="history-count">{total} {total === 1 ? 'result' : 'results'}</span></div>{attempts.length ? <ProgressChart attempts={attempts.slice(0, 10).reverse()} /> : <EmptyState icon={<TrendingUp size={19} />} title="There's no single path to progress" text="Your practice scores will gather here as you complete assessments." />}</section><section className="panel growth-note"><div className="growth-icon"><Brain size={19} /></div><span className="eyebrow">A NOTE ON MASTERY</span><h3>Progress is a practice, not a finish line.</h3><p>Finishing an assessment shows you've practiced. Understanding grows over time through revisiting ideas, asking questions, and seeing concepts in new ways.</p><div className="growth-separator" /><span className="growth-caption"><ShieldCheck size={14} /> Your history only includes practice you completed.</span></section></div>
    <section className="panel history-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR LEARNING HISTORY</span><h3>Practice you've completed</h3></div></div>{attempts.length ? attempts.map((attempt) => <div className="history-row" key={attempt.id}><span className="history-row-icon"><CheckCircle2 size={16} /></span><div><strong>{attempt.title}</strong><small>{attempt.subject_name || attempt.topic} · {formattedDate(attempt.submitted_at)}</small></div><span className="history-score">{attempt.score} / {attempt.total}</span><span className={`history-percent ${attempt.score / attempt.total >= 0.7 ? 'score-positive' : 'score-neutral'}`}>{Math.round(attempt.score / attempt.total * 100)}%</span></div>) : <div className="history-empty">Your completed practice will be easy to find here.</div>}</section>
  </>
}

function SettingsPage({ user, role, aiConfigured, onAiConfiguredChange, onSave, onError }: { user: User; role: Role; aiConfigured: boolean; onAiConfiguredChange: (configured: boolean) => void; onSave: (updates: Partial<User>) => Promise<void>; onError: (message: string) => void }) {
  const [form, setForm] = useState(user)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [updatingAi, setUpdatingAi] = useState(false)
  const [resendingVerification, setResendingVerification] = useState(false)
  const [profilePhotoBusy, setProfilePhotoBusy] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)
  const [accessibility, setAccessibility] = useState({ high_contrast: false, reduced_motion: false, large_text: false, screen_reader_mode: false, captions_required: false })
  useEffect(() => {
    API<{ preferences: typeof accessibility }>('/accessibility/preferences')
      .then(({ preferences }) => setAccessibility({
        high_contrast: Boolean(preferences.high_contrast), reduced_motion: Boolean(preferences.reduced_motion),
        large_text: Boolean(preferences.large_text), screen_reader_mode: Boolean(preferences.screen_reader_mode),
        captions_required: Boolean(preferences.captions_required),
      }))
      .catch((error) => onError(error instanceof Error ? error.message : 'Could not load accessibility preferences.'))
  }, [onError])
  useEffect(() => {
    document.documentElement.dataset.highContrast = accessibility.high_contrast ? 'true' : 'false'
    document.documentElement.dataset.largeText = accessibility.large_text ? 'true' : 'false'
  }, [accessibility.high_contrast, accessibility.large_text])
  const saveAccessibility = async () => {
    try {
      await API('/accessibility/preferences', request('PUT', accessibility))
      onError('Accessibility preferences saved.')
    } catch (error) { onError(error instanceof Error ? error.message : 'Could not save accessibility preferences.') }
  }
  const desktopKeyControls = Boolean(window.desktopTutor?.saveOpenAiApiKey && window.desktopTutor.disconnectOpenAiApiKey)
  const update = (key: keyof User, value: string) => { setForm((old) => ({ ...old, [key]: value })); setDirty(true) }
  const save = async () => {
    setSaving(true)
    try {
      await onSave({
        displayName: form.displayName,
        university: form.university,
        programme: form.programme,
        yearOfStudy: form.yearOfStudy,
        educationSector: form.educationSector,
        institutionType: form.institutionType,
        academicLevel: form.academicLevel,
        tutorName: form.tutorName,
        personality: form.personality,
        teachingMode: form.teachingMode,
      })
      setDirty(false)
    } catch (error) {
      onError((error as Error).message)
    } finally { setSaving(false) }
  }
  const connectAi = async () => {
    const saveKey = window.desktopTutor?.saveOpenAiApiKey
    if (!saveKey) return onError('AI key management is only available in the desktop app.')
    if (!apiKey.trim()) return onError('Enter your OpenAI API key first.')
    setUpdatingAi(true)
    try {
      await saveKey(apiKey)
      setApiKey('')
      onAiConfiguredChange(true)
      onError('Your AI key is encrypted on this computer and connected.')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not save the AI key.')
    } finally {
      setUpdatingAi(false)
    }
  }
  const disconnectAi = async () => {
    const disconnectKey = window.desktopTutor?.disconnectOpenAiApiKey
    if (!disconnectKey) return onError('AI key management is only available in the desktop app.')
    if (!window.confirm('Remove this app’s saved AI key? This does not revoke the key at OpenAI.')) return
    setUpdatingAi(true)
    try {
      await disconnectKey()
      setApiKey('')
      onAiConfiguredChange(false)
      onError('The AI key was removed from this app. Revoke it from your OpenAI account if you no longer need it.')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not remove the AI key.')
    } finally {
      setUpdatingAi(false)
    }
  }
  const resendVerification = async () => {
    setResendingVerification(true)
    try {
      const result = await API<{ sent: boolean; alreadyVerified?: boolean }>('/auth/verify-email/resend', request('POST'))
      onError(result.alreadyVerified ? 'Your email is already verified.' : 'A new verification email has been sent.')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not resend the verification email.')
    } finally {
      setResendingVerification(false)
    }
  }
    const updateProfilePhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      setProfilePhotoBusy(true)
      try {
        const profileImageData = await prepareImageDataUrl(file, 350 * 1024)
        await onSave({ profileImageData })
      } catch (error) {
        onError((error as Error).message)
      } finally { setProfilePhotoBusy(false) }
    }
    const removeProfilePhoto = async () => {
      setProfilePhotoBusy(true)
      try { await onSave({ profileImageData: '' }) }
      catch (error) { onError((error as Error).message) }
      finally { setProfilePhotoBusy(false) }
    }
    const changePassword = async (event: FormEvent) => {
      event.preventDefault()
      if (newPassword.length < MIN_PASSWORD_LENGTH) { onError(`Use a new password with at least ${MIN_PASSWORD_LENGTH} characters.`); return }
      if (newPassword !== confirmPassword) { onError('The new passwords do not match.'); return }
      setChangingPassword(true)
      try {
        await API('/auth/password/change', request('POST', { currentPassword, newPassword }))
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        onError('Password changed. Other active sessions have been signed out.')
      } catch (error) {
        onError((error as Error).message)
      } finally { setChangingPassword(false) }
    }
  const exportPrivacyData = async () => {
    try {
      const result = await API<{ exportedAt: string; data: unknown }>('/privacy/export')
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `vester-data-export-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      onError('Your private data export was downloaded.')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not export your private data.')
    }
  }
  const deletePrivacyAccount = async () => {
    if (!window.confirm('Delete your Vester account and personal learning records? This cannot be undone.')) return
    const confirmation = window.prompt('Type DELETE MY ACCOUNT to confirm permanent account deletion.')
    if (confirmation !== 'DELETE MY ACCOUNT') return
    try {
      await API('/privacy/delete-account', request('POST', { confirmation }))
      window.location.reload()
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not delete your account.')
    }
  }
  return <>
    <PageHeading eyebrow="MAKE IT FEEL LIKE YOURS" title="Settings" description="Shape your learning space, choose how your tutor teaches, and set preferences that work for you." action={<Button onClick={() => void save()} disabled={!dirty || saving}>{saving ? <span className="button-spinner" /> : <><Check size={15} /> Save preferences</>}</Button>} />
    <div className="settings-layout">
      <div className="settings-content">
        <section className="panel settings-section">
          <div className="settings-section-head"><span className="settings-section-icon violet"><GraduationCap size={18} /></span><div><h3>About you</h3><p>A little context helps your tutor make lessons more personal.</p></div></div>
          <div className="settings-fields">
            <label>What should we call you?<input value={form.displayName} onChange={(e) => update('displayName', e.target.value)} placeholder="Your name" /></label>
            <label>Education level<select value={form.educationSector} onChange={(e) => update('educationSector', e.target.value)}>{educationLevelOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            <label>Institution type<select value={form.institutionType} onChange={(e) => update('institutionType', e.target.value)}>{institutionTypeOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            <label>School, college or institution<input value={form.university} onChange={(e) => update('university', e.target.value)} placeholder="Name of your learning institution" /></label>
            <label>Programme, class or pathway<input value={form.programme} onChange={(e) => update('programme', e.target.value)} placeholder="e.g. Grade 6, Form 3, Computer Science, Plumbing" /></label>
            <label>Class, year or academic level<input value={form.academicLevel} onChange={(e) => update('academicLevel', e.target.value)} placeholder="e.g. Class 4, Form 2, Year 1, Level 5" /></label>
            <label>Year of study<select value={form.yearOfStudy} onChange={(e) => update('yearOfStudy', e.target.value)}><option value="">Not applicable</option>{['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5 or above'].map((year) => <option key={year}>{year}</option>)}</select></label>
          </div>
        </section>
        <section className="panel settings-section">
          <div className="settings-section-head"><span className="settings-section-icon mint"><GraduationCap size={18} /></span><div><h3>Meet your tutor</h3><p>Choose a name and a style that makes learning feel natural.</p></div></div>
          <div className="settings-fields">
            <label>Your tutor's name<input value={form.tutorName} onChange={(e) => update('tutorName', e.target.value)} placeholder="Alex" /></label>
            <label>Teaching personality<select value={form.personality} onChange={(e) => update('personality', e.target.value)}>{['Encouraging', 'Patient and calm', 'Curious and Socratic', 'Direct and concise', 'Playful and friendly'].map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="field-full">Preferred teaching mode<select value={form.teachingMode} onChange={(e) => update('teachingMode', e.target.value)}>{['University lecturer', 'Beginner foundations', 'Exam revision', 'Practical exercises', 'Interactive questions', 'Socratic exploration', 'Quick learning'].map((item) => <option key={item}>{item}</option>)}</select></label>
          </div>
        </section>
        <section className="panel settings-section">
          <div className="settings-section-head"><span className="settings-section-icon violet"><ShieldCheck size={18} /></span><div><h3>Accessibility</h3><p>Choose display and support settings that make Vester easier to use.</p></div></div>
          <div className="settings-accessibility-list">
            {[['high_contrast','Higher contrast'],['reduced_motion','Reduced motion'],['large_text','Large text'],['screen_reader_mode','Screen-reader focused mode'],['captions_required','Prefer captions']].map(([field,label]) => <label key={field} className="settings-toggle"><span><strong>{label}</strong></span><input type="checkbox" checked={Boolean(accessibility[field as keyof typeof accessibility])} onChange={(event) => setAccessibility((current) => ({ ...current, [field]: event.target.checked }))} /></label>)}
          </div>
          <Button variant="secondary" onClick={() => void saveAccessibility()}>Save accessibility <Check size={14} /></Button>
        </section>
        <section className="panel settings-section account-settings">
          <div className="settings-section-head"><span className="settings-section-icon amber"><ShieldCheck size={18} /></span><div><h3>Your account</h3><p>We keep your account details in your personal learning space.</p></div></div>
          <div className="settings-profile-photo">
            <div className={`avatar ${user.profileImageData ? 'avatar-photo' : ''}`}>{user.profileImageData ? <img src={user.profileImageData} alt="" /> : initials(user.displayName || user.email)}</div>
            <div><strong>Profile picture</strong><small>Shown in your dashboard. JPEG, PNG, or WebP images only.</small><div className="settings-profile-actions">
              <label><ImagePlus size={14} />{profilePhotoBusy ? 'Updating…' : 'Upload picture'}<input type="file" accept="image/*" onChange={(event) => void updateProfilePhoto(event)} disabled={profilePhotoBusy} /></label>
              {user.profileImageData && <Button variant="secondary" onClick={() => void removeProfilePhoto()} disabled={profilePhotoBusy}>Remove</Button>}
            </div></div>
          </div>
          <label>Email address<input value={user.email} disabled /></label>
          {!user.emailVerified && <div className="account-security">
            <span><ShieldAlert size={15} /></span>
            <div><strong>Email not verified</strong><small>Verify your email to activate full learning access.</small></div>
            <Button variant="secondary" onClick={() => void resendVerification()} disabled={resendingVerification}>
              {resendingVerification ? 'Sending…' : 'Resend email'}
            </Button>
          </div>}
          <div className="account-security"><span><ShieldCheck size={15} /></span><div><strong>Your account is yours.</strong><small>Your profile and learning records are private to your account.</small></div></div>
          <form className="settings-password-form" onSubmit={(event) => void changePassword(event)}>
            <div><strong>Change password</strong><small>Use your current password to confirm this change. Other active sessions will be revoked.</small></div>
            <label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
            <label>New password<input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></label>
            <label>Confirm new password<input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></label>
            <Button variant="secondary" type="submit" disabled={changingPassword}>{changingPassword ? 'Changing…' : 'Update password'}</Button>
          </form>
          <div className="account-security"><span><ShieldCheck size={15} /></span><div><strong>Privacy controls</strong><small>Export a copy or permanently delete your personal account and records.</small><div style={{ display: 'flex', gap: 8, marginTop: 8 }}><Button variant="secondary" onClick={() => void exportPrivacyData()}>Export data</Button><Button variant="secondary" onClick={() => void deletePrivacyAccount()}><Trash2 size={14} /> Delete account</Button></div></div></div>
          {role === 'super_admin' && <div className="account-security"><span><ShieldCheck size={15} /></span><div><strong>Super admin access</strong><small>You can configure and oversee every education level, institution type, programme and learning workspace.</small></div></div>}
        </section>
      </div>
      <aside className="settings-aside">
        <section className="panel settings-aside-card">
          <span className="settings-section-icon violet"><GraduationCap size={18} /></span><span className="eyebrow">YOUR TUTOR</span>
          <h3>{form.tutorName || 'Alex'} is ready to learn with you.</h3>
          <p>Your tutor uses your name, study programme, and preferred teaching style in AI conversations.</p>
          <div className="tutor-preview-line"><span className="preview-avatar"><GraduationCap size={17} /></span><span><strong>{form.tutorName || 'Alex'}</strong><small>{form.personality} · {form.teachingMode}</small></span><span className="preview-status"><i /> Ready</span></div>
        </section>
        <section className="panel integration-card">
          <span className="eyebrow">AI CONNECTION</span>
          <div className="integration-status">
            <span className={aiConfigured ? 'integration-ok' : 'integration-missing'}>{aiConfigured ? <CheckCircle2 size={17} /> : <CircleHelp size={17} />}</span>
            <span><strong>{aiConfigured ? 'AI key configured' : 'AI tutor needs setup'}</strong><small>{aiConfigured ? 'Ready for questions the local tutor cannot answer.' : 'Configure an API key to enable AI fallback.'}</small></span>
          </div>
          {desktopKeyControls ? <>
            <label className="ai-key-label">OpenAI API key<input className="ai-key-input" type="password" autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Paste your API key" /></label>
            <div className="ai-key-actions">
              <Button onClick={() => void connectAi()} disabled={updatingAi || !apiKey.trim()}>{updatingAi ? <span className="button-spinner" /> : 'Connect key'}</Button>
              {aiConfigured && <Button variant="secondary" onClick={() => void disconnectAi()} disabled={updatingAi}>Disconnect</Button>}
            </div>
            <p>Encrypted on this computer. The question and your tutor profile are sent to OpenAI only when saved data cannot answer. Disconnect removes this app’s copy; revoke the key at OpenAI separately.</p>
          </> : <p>AI provider keys are kept on the server and never sent to your browser. Add OPENAI_API_KEY to the server environment.</p>}
        </section>
        <div className="settings-footer-note"><ShieldCheck size={14} /> Your choices help make each lesson a little more you.</div>
      </aside>
    </div>
  </>
}

function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => { const handle = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }; window.addEventListener('keydown', handle); return () => window.removeEventListener('keydown', handle) }, [onClose])
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><div className="modal-card">{children}</div></div>
}
function CreateForm({ kind, subjects, onCancel, onSave }: { kind: 'subject' | 'note' | 'task' | 'exam' | 'timetable'; subjects: Subject[]; onCancel: () => void; onSave: (data: Record<string, unknown>) => Promise<void> }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [type, setType] = useState('Study session')
  const [dueDate, setDueDate] = useState('')
  const [topic, setTopic] = useState('')
  const [difficulty, setDifficulty] = useState('Intermediate')
  const [count, setCount] = useState(5)
  const [duration, setDuration] = useState(20)
  const [entryType, setEntryType] = useState<'class' | 'rest'>('class')
  const [weekday, setWeekday] = useState(eastAfricaClock().getUTCDay())
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('10:00')
  const [reminderMinutes, setReminderMinutes] = useState(10)
  const [busy, setBusy] = useState(false)
  const config = {
    subject: { eyebrow: 'A NEW LEARNING SPACE', title: 'Add a subject', text: 'Make room for a course you want to explore.' },
    note: { eyebrow: 'SAVE A LITTLE INSIGHT', title: 'Create a note', text: 'Capture the idea while it’s fresh.' },
    task: { eyebrow: 'MAKE A LITTLE TIME', title: 'Add to your plan', text: 'Give your next learning step a place in your day.' },
    exam: { eyebrow: 'PRACTICE, MADE PERSONAL', title: 'Create practice', text: 'Generate original questions for a subject you’re learning.' },
    timetable: { eyebrow: 'MAKE SPACE FOR YOUR WEEK', title: 'Add to your timetable', text: 'Add a weekly class or make time for a well-earned rest.' },
  }[kind]
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const data = kind === 'subject' ? { name, code, color: subjectColors[Math.floor(Math.random() * subjectColors.length)] } :
      kind === 'note' ? { title, content, subjectId: subjectId || undefined } :
      kind === 'task' ? { title, subjectId: subjectId || undefined, type, dueDate: dueDate || undefined } :
      kind === 'exam' ? { subjectId, topic, difficulty, count, duration } :
      { title, type: entryType, weekday, startTime, endTime, reminderMinutes, subjectId: entryType === 'class' ? subjectId || undefined : undefined }
    try { await onSave(data) } finally { setBusy(false) }
  }
  return <form className="create-form" onSubmit={(event) => { void submit(event) }}><button type="button" className="icon-btn modal-close" onClick={onCancel}><X size={18} /></button><div className="modal-icon">{kind === 'subject' ? <BookOpen size={19} /> : kind === 'note' ? <FileText size={19} /> : kind === 'task' || kind === 'timetable' ? <CalendarDays size={19} /> : <Target size={19} />}</div><span className="eyebrow">{config.eyebrow}</span><h2>{config.title}</h2><p>{config.text}</p>
    {kind === 'subject' && <><label>Subject name<input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Data structures & algorithms" /></label><label>Course code <span className="optional">(optional)</span><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. CSC 204" /></label></>}
    {kind === 'note' && <><label>Note title<input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A thought worth keeping" /></label><label>Related subject<select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">Personal note</option>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select></label><label>Your note<textarea className="modal-textarea" value={content} onChange={(e) => setContent(e.target.value)} placeholder="What would you like to remember?" /></label></>}
    {kind === 'task' && <><label>What's your next step?<input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Review lecture notes, practice a topic…" /></label><div className="form-two-col"><label>Type<select value={type} onChange={(e) => setType(e.target.value)}>{['Study session', 'Assignment', 'Revision', 'Lecture', 'Exam'].map((item) => <option key={item}>{item}</option>)}</select></label><label>When?<input type="date" min={eastAfricaClock().toISOString().slice(0, 10)} value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label></div><label>Related subject<select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">Choose later</option>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select></label></>}
    {kind === 'timetable' && <><label>What is this for?<input required autoFocus maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={entryType === 'class' ? 'e.g. Biology lecture' : 'e.g. Lunch break'} /></label><div className="form-two-col"><label>Event type<select value={entryType} onChange={(e) => setEntryType(e.target.value === 'rest' ? 'rest' : 'class')}><option value="class">Class</option><option value="rest">Rest period</option></select></label><label>Day of the week<select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>{weekdays.map((day, index) => <option value={index} key={day}>{day}</option>)}</select></label></div><div className="form-two-col"><label>Starts<input required type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></label><label>Ends<input required type="time" min={startTime} value={endTime} onChange={(e) => setEndTime(e.target.value)} /></label></div>{entryType === 'class' && <label>Related subject <span className="optional">(optional)</span><select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">No subject linked</option>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select></label>}<label>Remind me<select value={reminderMinutes} onChange={(e) => setReminderMinutes(Number(e.target.value))}>{[0, 5, 10, 15, 30, 45, 60].map((minutes) => <option value={minutes} key={minutes}>{minutes === 0 ? 'At the start' : `${minutes} minutes before`}</option>)}</select></label></>}
    {kind === 'exam' && <><label>Subject<select required value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">Choose a subject</option>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select></label><label>What would you like to practice?<input required autoFocus value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Binary trees, hypothesis testing" /></label><div className="form-two-col"><label>Difficulty<select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>{['Foundational', 'Intermediate', 'Advanced'].map((item) => <option key={item}>{item}</option>)}</select></label><label>Questions<select value={count} onChange={(e) => setCount(Number(e.target.value))}>{[3, 5, 8, 10].map((item) => <option value={item} key={item}>{item} questions</option>)}</select></label></div><label>Time to practice<select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>{[10, 15, 20, 30, 45, 60].map((item) => <option value={item} key={item}>{item} minutes</option>)}</select></label><div className="ai-generate-notice"><Brain size={15} /><span>Original questions are generated by your configured AI provider. Answers stay hidden until you submit.</span></div></>}
    <div className="modal-actions"><Button variant="secondary" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? <span className="button-spinner" /> : <>{kind === 'exam' ? <><ClipboardCheck size={15} /> Create practice</> : <>{kind === 'subject' ? 'Add subject' : kind === 'note' ? 'Save note' : kind === 'timetable' ? 'Save to timetable' : 'Add to plan'} <ArrowRight size={15} /></>}</>}</Button></div>
  </form>
}

export default App
