export type DailyMotivationTask = {
  title?: string
  task_type?: string
  due_date?: string
  completed?: number | boolean
}

export type DailyMotivationAttempt = {
  score: number
  total: number
  submitted_at: string
}

export function hasUpcomingAssessment(tasks: DailyMotivationTask[], now?: Date): boolean

export function chooseDailyMotivation(input?: {
  displayName?: string
  language?: 'en' | 'sw'
  now?: Date
  returning?: boolean
  tasks?: DailyMotivationTask[]
  attempts?: DailyMotivationAttempt[]
}): {
  text: string
  context: 'exam' | 'achievement' | 'activity' | 'returning' | 'daily'
  period: 'morning' | 'afternoon' | 'evening'
}

export function shouldAutoPlayMotivation(input: {
  enabled: boolean
  ready: boolean
  visible: boolean
  canPlay: boolean
  alreadyAttempted: boolean
  otherAudioActive: boolean
}): boolean
