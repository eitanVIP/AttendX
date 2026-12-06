export const ATTENDANCE_STATUSES = ['present', 'late', 'absent', 'excused']

export const GRADES = ['ט', 'י', 'יא', 'יב']

// Falls back to a week when a team has no streakResetDays of its own yet
// (older teams, and the student-side settings mirror before it's re-synced -
// see PRODUCT_SETTINGS_FIELDS in actions.js).
export const DEFAULT_STREAK_RESET_DAYS = 7

// How long a team's system-log entries (see logChange in actions.js) stick
// around before purgeOldLogEntries clears them - a team's own
// logRetentionDays setting overrides this.
export const DEFAULT_LOG_RETENTION_DAYS = 30
