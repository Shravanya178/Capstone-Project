/**
 * Dedicated API Service Layer for Breast Cancer CDSS.
 * Communicates with the FastAPI backend and maps errors gracefully.
 */

import { AssessmentBundle, SampleCaseMeta } from "../types/cdss";
import { readSession, saveSession, type Session } from "../lib/session";

export interface IncomingReport {
  id: string; received_at: string; case_id: string; date_of_birth: string;
  category: string; name: string; text: string; sent_by: string;
}
export interface Activity { at: string; who: string; action: string; case_id: string }

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  details?: string;

  constructor(status: number, message: string, details?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const token = readSession()?.token;
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });

    // An expired or forged session goes back to the sign-in page.
    if (res.status === 401 && token) {
      saveSession(null);
      window.location.assign("/login");
    }

    if (!res.ok) {
      let errorMsg = `Server responded with status ${res.status}`;
      try {
        const errorJson = await res.json();
        errorMsg = errorJson.detail || errorJson.message || errorMsg;
      } catch {
        // ignore parse error
      }
      throw new ApiError(res.status, errorMsg);
    }

    return (await res.json()) as T;
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(0, `The engine is not reachable at ${API_BASE_URL}. Start the FastAPI server and try again.`, err.message);
  }
}

export const CdssApi = {
  async health(): Promise<{ status: string; default_password?: boolean }> {
    return request("/health");
  },

  async getCapabilities(): Promise<any> {
    return request("/api/v1/capabilities");
  },

  async listSampleCases(): Promise<SampleCaseMeta[]> {
    return request<SampleCaseMeta[]>("/api/v1/sample-cases");
  },

  async getSampleAssessment(caseId: string): Promise<AssessmentBundle> {
    return request<AssessmentBundle>(`/api/v1/sample-cases/${caseId}`);
  },

  async assessText(text: string, patientId?: string): Promise<AssessmentBundle> {
    return request<AssessmentBundle>("/api/v1/assessments/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, patient_id: patientId || undefined }),
    });
  },

  async assessProfile(profile: unknown): Promise<AssessmentBundle> {
    return request<AssessmentBundle>("/api/v1/assessments/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patient_profile: profile }),
    });
  },

  async classify(text: string): Promise<{ findings: Array<{ concept: string; raw_value: string; value: string; label: string; confidence: number; agrees: boolean }> }> {
    return request("/api/v1/nlp/classify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  },

  async uploadFile(file: File, record?: string): Promise<AssessmentBundle> {
    const body = new FormData();
    body.append("file", file);
    if (record) body.append("record", record);
    return request("/api/v1/assessments/upload", { method: "POST", body });
  },

  async parseDicomSR(file: File): Promise<any> {
    const body = new FormData();
    body.append("file", file);
    return request("/api/v1/dicom-sr/parse", { method: "POST", body });
  },

  async signIn(username: string, password: string): Promise<Session> {
    return request("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
  },

  /** Available to every signed-in user. The reply is only a receipt. */
  async sendReport(body: FormData): Promise<{ receipt: string; received_at: string }> {
    return request("/api/v1/uploads", { method: "POST", body });
  },

  async incomingReports(): Promise<IncomingReport[]> {
    return request("/api/v1/uploads");
  },

  async clearReport(id: string, caseId = ""): Promise<void> {
    await request(`/api/v1/uploads/${id}?case_id=${encodeURIComponent(caseId)}`, { method: "DELETE" });
  },

  /** Notes a clinical action in the activity log. */
  async logAction(action: string, caseId: string): Promise<void> {
    await request("/api/v1/audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, case_id: caseId }) });
  },

  async activity(): Promise<Activity[]> {
    return request("/api/v1/audit");
  },
};
