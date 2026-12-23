import type {
  ActiveAttendanceResponse,
  ApproveCorrectionRequest,
  AttendanceAuditResponse,
  AttendanceHistoryQuery,
  AttendanceHistoryResponse,
  AuthProfileResponse,
  ClockOutResponse,
  CorrectionItem,
  CorrectionListResponse,
  CreateCorrectionRequest,
  ListCorrectionsQuery,
  RejectCorrectionRequest,
  TeamAttendanceQuery,
  TeamAttendanceReportResponse,
} from '@/types/api';

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfterSeconds?: number;

  constructor(options: {
    status: number;
    message: string;
    code?: string;
    retryAfterSeconds?: number;
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  skipUnauthorizedHandler?: boolean;
}

function buildQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  const retryHeader = res.headers.get('Retry-After');
  const parsedRetryHeader = retryHeader ? Number.parseInt(retryHeader, 10) : NaN;

  let code: string | undefined;
  let message =
    res.status >= 500
      ? 'An unexpected server error occurred. Please try again.'
      : res.statusText || 'Request failed';
  let retryAfterSeconds: number | undefined = Number.isFinite(parsedRetryHeader)
    ? parsedRetryHeader
    : undefined;

  try {
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const payload = (await res.json()) as {
        message?: string | string[];
        code?: string;
        retryAfterSeconds?: number;
      };
      if (typeof payload.code === 'string') {
        code = payload.code;
      }
      if (typeof payload.retryAfterSeconds === 'number') {
        retryAfterSeconds = payload.retryAfterSeconds;
      }
      if (res.status < 500) {
        if (Array.isArray(payload.message) && payload.message.length > 0) {
          message = payload.message.join('. ');
        } else if (typeof payload.message === 'string' && payload.message.trim().length > 0) {
          message = payload.message;
        }
      }
    }
  } catch {
    // Keep safe fallback message when response body cannot be parsed as JSON
  }

  if (res.status === 429 && retryAfterSeconds !== undefined) {
    message = `${message} Retry in ${retryAfterSeconds}s.`;
  }

  return new ApiError({
    status: res.status,
    code,
    message,
    retryAfterSeconds,
  });
}

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (!res.ok) {
    const err = await parseErrorResponse(res);
    if (res.status === 401 && !options.skipUnauthorizedHandler && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw err;
  }

  return (await res.json()) as T;
}

function extractFilename(contentDisposition: string | null, fallback: string): string {
  if (!contentDisposition) return fallback;
  const quotedMatch = /filename="([^"]+)"/i.exec(contentDisposition);
  if (quotedMatch?.[1]) {
    return quotedMatch[1].replace(/[/\\]/g, '_');
  }
  const plainMatch = /filename=([^;\s]+)/i.exec(contentDisposition);
  if (plainMatch?.[1]) {
    return plainMatch[1].replace(/[/\\]/g, '_');
  }
  return fallback;
}

export const apiClient = {
  auth: {
    login(email: string, password: string): Promise<AuthProfileResponse> {
      return apiRequest<AuthProfileResponse>('/auth/login', {
        method: 'POST',
        body: { email, password },
        skipUnauthorizedHandler: true,
      });
    },
    logout(): Promise<{ message: string }> {
      return apiRequest<{ message: string }>('/auth/logout', {
        method: 'POST',
        skipUnauthorizedHandler: true,
      });
    },
    me(signal?: AbortSignal): Promise<AuthProfileResponse> {
      return apiRequest<AuthProfileResponse>('/auth/me', {
        method: 'GET',
        signal,
        skipUnauthorizedHandler: true,
      });
    },
  },

  attendance: {
    getActive(signal?: AbortSignal): Promise<ActiveAttendanceResponse> {
      return apiRequest<ActiveAttendanceResponse>('/attendance/active', { signal });
    },
    clockIn(): Promise<ActiveAttendanceResponse> {
      return apiRequest<ActiveAttendanceResponse>('/attendance/clock-in', {
        method: 'POST',
        body: {},
      });
    },
    breakStart(): Promise<ActiveAttendanceResponse> {
      return apiRequest<ActiveAttendanceResponse>('/attendance/break-start', {
        method: 'POST',
        body: {},
      });
    },
    breakEnd(): Promise<ActiveAttendanceResponse> {
      return apiRequest<ActiveAttendanceResponse>('/attendance/break-end', {
        method: 'POST',
        body: {},
      });
    },
    clockOut(): Promise<ClockOutResponse> {
      return apiRequest<ClockOutResponse>('/attendance/clock-out', {
        method: 'POST',
        body: {},
      });
    },
    getHistory(
      query: AttendanceHistoryQuery,
      signal?: AbortSignal,
    ): Promise<AttendanceHistoryResponse> {
      const qs = buildQueryString({
        from: query.from,
        to: query.to,
        timezone: query.timezone,
        status: query.status,
        correctionStatus: query.correctionStatus,
        page: query.page,
        pageSize: query.pageSize,
      });
      return apiRequest<AttendanceHistoryResponse>(`/attendance/history${qs}`, { signal });
    },
    getTeamReport(
      query: TeamAttendanceQuery,
      signal?: AbortSignal,
    ): Promise<TeamAttendanceReportResponse> {
      const qs = buildQueryString({
        from: query.from,
        to: query.to,
        timezone: query.timezone,
        status: query.status,
        correctionStatus: query.correctionStatus,
        employeeId: query.employeeId,
        page: query.page,
        pageSize: query.pageSize,
      });
      return apiRequest<TeamAttendanceReportResponse>(`/attendance/team${qs}`, { signal });
    },
    async exportCsv(
      query: Omit<TeamAttendanceQuery, 'page' | 'pageSize'>,
      signal?: AbortSignal,
    ): Promise<{ blob: Blob; filename: string }> {
      const qs = buildQueryString({
        from: query.from,
        to: query.to,
        timezone: query.timezone,
        status: query.status,
        correctionStatus: query.correctionStatus,
        employeeId: query.employeeId,
      });
      const res = await fetch(`${API_BASE_URL}/attendance/export${qs}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'text/csv' },
        signal,
      });

      if (!res.ok) {
        const err = await parseErrorResponse(res);
        if (res.status === 401 && unauthorizedHandler) {
          unauthorizedHandler();
        }
        throw err;
      }

      const blob = await res.blob();
      const filename = extractFilename(
        res.headers.get('Content-Disposition'),
        'chronosync-attendance-export.csv',
      );
      return { blob, filename };
    },
    getAudit(sessionId: string, signal?: AbortSignal): Promise<AttendanceAuditResponse> {
      return apiRequest<AttendanceAuditResponse>(`/attendance/${sessionId}/audit`, { signal });
    },
  },

  corrections: {
    list(query: ListCorrectionsQuery, signal?: AbortSignal): Promise<CorrectionListResponse> {
      const qs = buildQueryString({
        status: query.status,
        from: query.from,
        to: query.to,
        timezone: query.timezone,
        page: query.page,
        pageSize: query.pageSize,
      });
      return apiRequest<CorrectionListResponse>(`/corrections${qs}`, { signal });
    },
    getById(id: string, signal?: AbortSignal): Promise<CorrectionItem> {
      return apiRequest<CorrectionItem>(`/corrections/${id}`, { signal });
    },
    create(payload: CreateCorrectionRequest): Promise<CorrectionItem> {
      return apiRequest<CorrectionItem>('/corrections', {
        method: 'POST',
        body: payload,
      });
    },
    approve(id: string, payload: ApproveCorrectionRequest = {}): Promise<CorrectionItem> {
      return apiRequest<CorrectionItem>(`/corrections/${id}/approve`, {
        method: 'POST',
        body: payload,
      });
    },
    reject(id: string, payload: RejectCorrectionRequest): Promise<CorrectionItem> {
      return apiRequest<CorrectionItem>(`/corrections/${id}/reject`, {
        method: 'POST',
        body: payload,
      });
    },
  },
};
