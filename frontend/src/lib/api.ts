import type {
  AnalyzedMealItem,
  AuthResponse,
  ChatMessage,
  CitationItem,
  HealthProfile,
  HealthStatus,
  LabelAnalysisResponse,
  MacroTotals,
  MealAnalysisResponse,
  MealLog,
  MealSlot,
  RiskLevel,
  ScanHistoryItem,
  TodayDashboard,
  TrendPoint,
  UserPublic,
} from "../types/api";

const TOKEN_KEY = "nutrilens_jwt_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { ...init, headers });
  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `请求失败 (HTTP ${res.status})`;
    if (res.status === 401 && path !== "/api/auth/login") {
      setStoredToken(null);
    }
    throw new Error(detail);
  }

  return data as T;
}

export const api = {
  health: () => request<HealthStatus>("/api/health"),

  register: (username: string, password: string, nickname: string) =>
    request<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password, nickname }),
    }),

  login: (username: string, password: string) =>
    request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  me: () => request<UserPublic>("/api/auth/me"),

  getProfile: () => request<HealthProfile>("/api/profile"),

  updateProfile: (profile: Omit<HealthProfile, "bmr_kcal" | "tdee_kcal" | "target_calories" | "target_protein_g" | "target_carbs_g" | "target_fat_g">) =>
    request<HealthProfile>("/api/profile", {
      method: "PUT",
      body: JSON.stringify(profile),
    }),

  analyzeMeal: (files: File[], note: string, diners?: number | null) => {
    const fd = new FormData();
    for (const file of files) {
      fd.append("files", file);
    }
    fd.append("note", note);
    if (diners && diners >= 1) {
      fd.append("diners", String(diners));
    }
    return request<MealAnalysisResponse>("/api/analyze/meal", {
      method: "POST",
      body: fd,
    });
  },

  analyzeLabel: (files: File[], portionG?: number) => {
    const fd = new FormData();
    for (const file of files) {
      fd.append("files", file);
    }
    if (portionG && portionG > 0) {
      fd.append("portion_g", String(portionG));
    }
    return request<LabelAnalysisResponse>("/api/analyze/label", {
      method: "POST",
      body: fd,
    });
  },

  recalculateMeal: (
    items: AnalyzedMealItem[],
    dinersCount: number,
    options: { recomputeFromDiners?: boolean; recalibrateNames?: boolean } = {}
  ) =>
    request<{
      diners_count: number;
      items: AnalyzedMealItem[];
      totals: MacroTotals;
      daily_share_pct: number;
      risk_level: RiskLevel;
      risk_summary: string;
      allergen_alerts: MealAnalysisResponse["allergen_alerts"];
    }>("/api/analyze/recalculate/meal", {
      method: "POST",
      body: JSON.stringify({
        items,
        diners_count: dinersCount,
        recompute_from_diners: Boolean(options.recomputeFromDiners),
        recalibrate_names: Boolean(options.recalibrateNames),
      }),
    }),

  recalculateLabel: (portionG: number, per100g: MacroTotals) =>
    request<{
      portion_g: number;
      portion_macros: MacroTotals;
      daily_share_pct: number;
    }>("/api/analyze/recalculate/label", {
      method: "POST",
      body: JSON.stringify({ portion_g: portionG, per_100g_macros: per100g }),
    }),

  listScanHistory: (limit = 16) =>
    request<ScanHistoryItem[]>(`/api/analyze/history?limit=${limit}`),

  deleteScanRecord: (scanId: number) =>
    request<void>(`/api/analyze/history/${scanId}`, { method: "DELETE" }),

  getTodayDashboard: () => request<TodayDashboard>("/api/logs/today"),

  getTrend: (days = 7) => request<TrendPoint[]>(`/api/logs/trend?days=${days}`),

  createMealLog: (payload: {
    title: string;
    source_type: "meal" | "label" | "manual";
    meal_slot: MealSlot;
    total_calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fiber_g: number;
    sodium_mg: number;
    risk_level: RiskLevel;
    items: Array<Record<string, unknown>>;
    notes: string;
    image_thumbnail?: string;
  }) =>
    request<MealLog>("/api/logs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteMealLog: (logId: number) =>
    request<void>(`/api/logs/${logId}`, { method: "DELETE" }),

  getChatHistory: () => request<ChatMessage[]>("/api/chat/history"),

  clearChatHistory: () => request<{ cleared: boolean }>("/api/chat/history", { method: "DELETE" }),

  async streamChat(
    message: string,
    latestScanId: number | null,
    handlers: {
      onCitations?: (citations: CitationItem[]) => void;
      onDelta: (chunk: string) => void;
      onDone: () => void;
      onError: (msg: string) => void;
    }
  ): Promise<void> {
    const token = getStoredToken();
    const res = await fetch("/api/chat/stream", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message, latest_scan_id: latestScanId }),
    });

    if (!res.ok || !res.body) {
      let msg = `请求失败 (HTTP ${res.status})`;
      try {
        const j = await res.json();
        if (j?.detail) msg = String(j.detail);
      } catch {
        // ignore
      }
      handlers.onError(msg);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";

      for (const rawBlock of parts) {
        const line = rawBlock
          .split("\n")
          .find((l) => l.startsWith("data:"));
        if (!line) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const evt = JSON.parse(jsonStr);
          if (evt.type === "citations" && Array.isArray(evt.citations)) {
            handlers.onCitations?.(evt.citations);
          } else if (evt.type === "delta" && typeof evt.content === "string") {
            handlers.onDelta(evt.content);
          } else if (evt.type === "error") {
            handlers.onError(String(evt.message || "流式响应错误"));
            return;
          } else if (evt.type === "done") {
            handlers.onDone();
            return;
          }
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
    handlers.onDone();
  },
};
