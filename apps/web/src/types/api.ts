export type UserRole = 'EMPLOYEE' | 'MANAGER';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  teamId: string;
  teamName: string;
}

export interface AuthProfileResponse {
  user: AuthUser;
}

export type ActiveAttendanceState = 'IDLE' | 'WORKING' | 'ON_BREAK';

export interface ActiveBreak {
  id: string;
  start: string;
}

export interface ActiveAttendanceResponse {
  state: ActiveAttendanceState;
  sessionId: string | null;
  originalStart: string | null;
  currentStart: string | null;
  activeBreak: ActiveBreak | null;
  completedBreakMinutes: number;
  completedBreakMilliseconds: number;
  asOf: string;
  provisionalElapsedMinutes: number;
  provisionalElapsedMilliseconds: number;
  provisionalNetMinutes: number;
  provisionalNetMilliseconds: number;
  missingClockOutWarning: boolean;
}

export interface ClockOutResponse {
  sessionId: string;
  originalStart: string;
  originalEnd: string;
  currentStart: string;
  currentEnd: string;
  version: number;
  breakMinutes: number;
  workedMinutes: number;
  state: 'IDLE';
}

export type AttendanceStatus = 'ACTIVE' | 'OVERDUE' | 'COMPLETED';
export type AttendanceStatusFilter = 'ALL' | AttendanceStatus;
export type CorrectionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type CorrectionStatusFilter = 'ALL' | 'NONE' | CorrectionStatus;

export interface AttendanceHistoryItem {
  id: string;
  localDate: string;
  status: AttendanceStatus;
  originalStart: string;
  originalEnd: string | null;
  currentStart: string;
  currentEnd: string | null;
  version: number;
  breakMinutes: number;
  workedMinutes: number | null;
  correctionStatus: CorrectionStatus | null;
}

export interface AttendanceHistoryResponse {
  timezone: string;
  page: number;
  pageSize: number;
  total: number;
  items: AttendanceHistoryItem[];
}

export interface AttendanceHistoryQuery {
  from?: string;
  to?: string;
  timezone?: string;
  status?: AttendanceStatusFilter;
  correctionStatus?: CorrectionStatusFilter;
  page?: number;
  pageSize?: number;
}

export interface CorrectionEmployeeSummary {
  id: string;
  name: string;
  email: string;
  teamId: string;
  teamName: string;
}

export interface CorrectionReviewerSummary {
  id: string;
  name: string;
  email: string;
}

export interface CorrectionItem {
  id: string;
  sessionId: string;
  employee: CorrectionEmployeeSummary;
  originalStart: string;
  originalEnd: string | null;
  beforeStart: string;
  beforeEnd: string | null;
  proposedStart: string;
  proposedEnd: string;
  originalMinutes: number | null;
  beforeMinutes: number | null;
  proposedMinutes: number;
  adjustmentMinutes: number | null;
  reason: string;
  status: CorrectionStatus;
  createdAt: string;
  baseVersion: number;
  currentVersion: number;
  isStale: boolean;
  reviewer: CorrectionReviewerSummary | null;
  reviewNote: string | null;
  reviewedAt: string | null;
}

export interface CorrectionListResponse {
  page: number;
  pageSize: number;
  total: number;
  items: CorrectionItem[];
}

export interface ListCorrectionsQuery {
  status?: 'ALL' | CorrectionStatus;
  from?: string;
  to?: string;
  timezone?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateCorrectionRequest {
  sessionId: string;
  proposedStart?: string;
  proposedEnd?: string;
  reason: string;
}

export interface AuditActor {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuditEventItem {
  id: string;
  action: string;
  createdAt: string;
  sessionId: string;
  correctionId: string | null;
  actor: AuditActor;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface AttendanceAuditResponse {
  sessionId: string;
  events: AuditEventItem[];
}

export interface CanonicalReportRow {
  id: string;
  employeeId: string;
  employeeName: string;
  teamId: string;
  teamName: string;
  localDate: string;
  timezone: string;
  originalStart: string;
  originalEnd: string | null;
  currentStart: string;
  currentEnd: string | null;
  originalLocalStart: string;
  originalLocalEnd: string | null;
  effectiveLocalStart: string;
  effectiveLocalEnd: string | null;
  version: number;
  breakMinutes: number;
  workedMinutes: number | null;
  status: AttendanceStatus;
  isIncomplete: boolean;
  isOverdue: boolean;
  missingOriginalClockOut: boolean;
  correctionStatus: CorrectionStatus | null;
  hasApprovedCorrection: boolean;
}

export interface DailyEmployeeTotal {
  localDate: string;
  employeeId: string;
  employeeName: string;
  sessionCount: number;
  completedCount: number;
  incompleteCount: number;
  breakMinutes: number;
  workedMinutes: number | null;
}

export interface ReportSummaryTotals {
  totalRecords: number;
  completedCount: number;
  activeCount: number;
  overdueCount: number;
  incompleteCount: number;
  totalWorkedMinutes: number | null;
  totalBreakMinutes: number;
  pendingCorrectionCount: number;
  approvedCorrectedSessionCount: number;
}

export interface TeamMemberOption {
  id: string;
  name: string;
}

export interface TeamAttendanceReportResponse {
  teamId: string;
  teamName: string;
  teamMembers: TeamMemberOption[];
  timezone: string;
  asOf: string;
  page: number;
  pageSize: number;
  total: number;
  summary: ReportSummaryTotals;
  dailyTotals: DailyEmployeeTotal[];
  items: CanonicalReportRow[];
}

export interface TeamAttendanceQuery extends AttendanceHistoryQuery {
  employeeId?: string;
}

export interface ApproveCorrectionRequest {
  reviewNote?: string;
}

export interface RejectCorrectionRequest {
  reviewNote: string;
}
