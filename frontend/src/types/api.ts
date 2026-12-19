export type GenderType = "male" | "female";
export type ActivityType = "sedentary" | "light" | "moderate" | "active";
export type GoalType = "fat_loss" | "muscle_gain" | "sugar_control" | "balanced";
export type RiskLevel = "green" | "yellow" | "red";
export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

export interface UserPublic {
  id: number;
  username: string;
  nickname: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserPublic;
}

export interface HealthProfile {
  gender: GenderType;
  age: number;
  height_cm: number;
  weight_kg: number;
  activity_level: ActivityType;
  goal: GoalType;
  allergens: string[];
  dietary_restrictions: string[];
  bmr_kcal: number;
  tdee_kcal: number;
  target_calories: number;
  target_protein_g: number;
  target_carbs_g: number;
  target_fat_g: number;
}

export interface CitationItem {
  doc_id: string;
  title: string;
  category: string;
  source: string;
  snippet: string;
  score: number;
}

export interface AllergenAlert {
  allergen: string;
  matched_term: string;
  source_item: string;
  severity: "high" | "medium";
  message: string;
}

export interface MacroTotals {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sodium_mg: number;
}

export interface AnalyzedMealItem {
  name: string;
  visual_evidence?: string;
  table_grams?: number;
  is_shared?: boolean;
  grams: number;
  kcal_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  fiber_per_100g: number;
  sodium_mg_per_100g: number;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sodium_mg: number;
  cooking_method: string;
  ingredients_guessed: string[];
  rag_matched_food?: string | null;
  confidence: number;
}

export interface MealAnalysisResponse {
  scan_id: number;
  meal_title: string;
  meal_slot: MealSlot;
  image_count?: number;
  detected_diners?: number;
  diners_count?: number;
  diners_reasoning?: string;
  risk_level: RiskLevel;
  risk_summary: string;
  items: AnalyzedMealItem[];
  totals: MacroTotals;
  daily_share_pct: number;
  allergen_alerts: AllergenAlert[];
  visual_notes: string;
  dietary_advice: string[];
  citations: CitationItem[];
  image_thumbnail: string;
}

export interface AdditiveFinding {
  name: string;
  category: string;
  risk_level: RiskLevel;
  gb_code: string;
  explanation: string;
  source: string;
}

export interface LabelAnalysisResponse {
  scan_id: number;
  product_name: string;
  image_count?: number;
  net_weight_g: number;
  portion_g: number;
  risk_level: RiskLevel;
  risk_score: number;
  risk_summary: string;
  ingredients_raw: string[];
  per_100g_macros: MacroTotals;
  portion_macros: MacroTotals;
  energy_conversion_note: string;
  flags: string[];
  additive_findings: AdditiveFinding[];
  allergen_alerts: AllergenAlert[];
  summary_advice: string[];
  citations: CitationItem[];
  image_thumbnail: string;
}

export interface MealLog {
  id: number;
  title: string;
  source_type: string;
  meal_slot: MealSlot;
  log_date: string;
  total_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sodium_mg: number;
  risk_level: RiskLevel;
  items: Array<Record<string, unknown>>;
  notes: string;
  image_thumbnail: string;
  created_at: string;
}

export interface TodayDashboard {
  date: string;
  profile: HealthProfile;
  consumed: MacroTotals;
  remaining_calories: number;
  progress_pct: number;
  slot_breakdown: Record<MealSlot, number>;
  logs: MealLog[];
}

export interface TrendPoint {
  date: string;
  label: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  target_calories: number;
}

export interface ScanHistoryItem {
  id: number;
  scan_type: "meal" | "label";
  title: string;
  risk_level: RiskLevel;
  image_thumbnail: string;
  created_at: string;
  result: MealAnalysisResponse | LabelAnalysisResponse;
}

export interface ChatMessage {
  id?: number;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
  citations?: CitationItem[];
}

export interface KnowledgeStats {
  total_documents: number;
  additives_count: number;
  foods_count: number;
  guidelines_count: number;
  vector_store: string;
  lexical_index: string;
  fusion: string;
  embedding_mode: string;
}

export interface HealthStatus {
  status: string;
  app: string;
  model: string;
  vision_model?: string;
  llm_configured: boolean;
  rag: KnowledgeStats;
}
