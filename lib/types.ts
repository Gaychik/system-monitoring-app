/**
 * Доменные типы, общие для сервера и клиента.
 * Имена полей намеренно совпадают с таблицами из ТЗ (snake_case),
 * чтобы API и будущий PostgreSQL-репозиторий говорили на одном языке.
 */

export type Provider = "telegram" | "max";
export type UserRole = "student" | "teacher" | "admin";
export type RoomColor = "green" | "yellow" | "red";
export type RoomIcon = "code" | "terminal" | "network" | "cpu";
export type SpecsProfileId = "informatics" | "programming" | "networks" | "robotics";
export type WorkstationStatus = "ok" | "warning" | "broken";
export type TicketStatus = "new" | "in_progress" | "resolved";
export type TicketPriority = "normal" | "critical";
export type AttachmentType = "image" | "video";

export interface SvgCoords {
  /** Координаты в процентах от ширины/высоты схемы (0–100). */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface User {
  id: number;
  first_name: string;
  last_name: string;
  role: UserRole;
  group_name: string | null;
  telegram_id: string | null;
  max_id: string | null;
  username: string | null;
  created_at: string;
}

/** Безопасное представление пользователя для браузера. */
export interface SessionUser {
  id: number;
  first_name: string;
  last_name: string;
  role: UserRole;
  group_name: string | null;
  username: string | null;
  telegram_id: string | null;
  max_id: string | null;
  display_name: string;
  initials: string;
  is_profile_complete: boolean;
  created_at: string;
}

export interface DiskSpec {
  drive: string;
  model: string;
  capacity_gb: number;
  free_gb: number;
}

export interface WorkstationSpecs {
  os: string;
  cpu: string;
  ram_gb: number;
  disks: DiskSpec[];
  monitor: string;
  software: string[];
  notes?: string;
}

export interface Workstation {
  id: number;
  room_id: number;
  label: string;
  pos_x: number;
  pos_y: number;
  status: WorkstationStatus;
  qr_token: string;
  specs: WorkstationSpecs;
  /** Статический адрес API/агента мониторинга; задаётся администратором. */
  api_url: string | null;
}

export interface RoomSummary {
  id: number;
  /** Внутренний номер (1–16) для сопоставления; в интерфейсе показывается title. */
  number: string;
  title: string;
  floor: number;
  icon: RoomIcon;
  specs_profile: SpecsProfileId;
  /** Фирменные цвета плашки аудитории (не связаны со статусом). */
  brand_color_1: string;
  brand_color_2: string | null;
  svg_coords: SvgCoords;
  /** Индивидуальные пороги цвета; null — используются глобальные настройки. */
  yellow_threshold: number | null;
  red_threshold: number | null;
  status_color: RoomColor;
  open_tickets_count: number;
  affected_workstations_count: number;
  total_workstations: number;
}

export interface RoomDetail extends RoomSummary {
  workstations: Workstation[];
}

export interface RoomsMeta {
  total: number;
  green: number;
  yellow: number;
  red: number;
  open_tickets: number;
}

export interface RoomsResponseData {
  rooms: RoomSummary[];
  meta: RoomsMeta;
}

export interface RoomInput {
  number: string;
  title: string;
  floor: number;
  icon: RoomIcon;
  specs_profile: SpecsProfileId;
  brand_color_1: string;
  brand_color_2: string | null;
  svg_coords: SvgCoords;
  yellow_threshold: number | null;
  red_threshold: number | null;
}

export interface WorkstationCreateInput {
  room_id: number;
  label: string;
  pos_x: number;
  pos_y: number;
  status: WorkstationStatus;
  api_url: string | null;
}

export interface WorkstationUpdateInput {
  label?: string;
  pos_x?: number;
  pos_y?: number;
  status?: WorkstationStatus;
  api_url?: string | null;
}

/** Пакетное сохранение расстановки и подписей ПК из режима drag’n’drop. */
export interface WorkstationLayoutUpdate {
  id: number;
  label?: string;
  pos_x?: number;
  pos_y?: number;
}

export interface UserDeleteResult {
  user_id: number;
  deleted_tickets: number;
  deleted_attachments: string[];
  deleted_prevented: number;
  deleted_auth_tokens: number;
}

export interface TicketAuthor {
  id: number;
  first_name: string;
  last_name: string;
  role: UserRole;
  group_name: string | null;
  username: string | null;
}

export interface TicketWorkstation {
  id: number;
  label: string;
  pos_x: number;
  pos_y: number;
  status: WorkstationStatus;
  api_url: string | null;
}

export interface Attachment {
  id: number;
  file_url: string;
  file_type: AttachmentType;
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

export interface Ticket {
  id: number;
  author_id: number;
  room_id: number;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  ai_summary: string | null;
  ai_advice_shown: boolean;
  created_at: string;
  updated_at: string;
  author: TicketAuthor;
  room: {
    id: number;
    number: string;
    title: string;
    floor: number;
  };
  workstations: TicketWorkstation[];
  attachments: Attachment[];
}

export interface TicketStats {
  total: number;
  new: number;
  in_progress: number;
  resolved: number;
  prevented: number;
}

export interface TicketsResponseData {
  tickets: Ticket[];
  meta: TicketStats;
}

/** Ответ Qwen / AI-заглушки. Строго по контракту из ТЗ. */
export interface AiTicketDraft {
  summary: string;
  priority: TicketPriority;
}

export interface AiAnalysis {
  action: "self_fix" | "create_ticket";
  advice_title: string;
  advice_steps: string[];
  formatted_ticket: AiTicketDraft;
}

export interface TicketStatusUpdate {
  ticket_id: number;
  status: TicketStatus;
  room_status_color: RoomColor;
  updated_at: string;
  workstations: Array<{ id: number; status: WorkstationStatus }>;
  ticket: Ticket;
}

export interface TicketCreateResult {
  ticket: Ticket;
  room_status_color: RoomColor;
}

export interface PreventedTicketRecord {
  id: number;
  author_id: number;
  room_id: number;
  workstation_ids: number[];
  ai_summary: string | null;
  created_at: string;
}

export interface TicketDeleteResult {
  ticket_id: number;
  room_id: number;
  room_status_color: RoomColor;
  deleted_attachments: string[];
}

export interface RoomColorRules {
  /** Сколько проблемных ПК достаточно для жёлтого статуса аудитории. */
  yellow_threshold: number;
  /** Сколько проблемных ПК достаточно для красного статуса аудитории. */
  red_threshold: number;
  /** Открытая critical-заявка сразу делает аудиторию красной. */
  critical_forces_red: boolean;
}

export interface SystemSettings {
  room_color: RoomColorRules;
  /** Базовые параметры: мониторинг ИИ и период автообновления карты. */
  ai_analysis_enabled: boolean;
  map_refresh_seconds: number;
}

export interface AdminSystemInfo {
  project_name: string;
  storage: "mock" | "postgresql";
  api_url: string | null;
  mock_auth_enabled: boolean;
  ai_mode: "mock" | "qwen";
}

export interface AdminSettingsData {
  settings: SystemSettings;
  system: AdminSystemInfo;
}

export interface AdminRoomStat {
  room_id: number;
  number: string;
  title: string;
  status_color: RoomColor;
  total_tickets: number;
  open_tickets: number;
  resolved_tickets: number;
  prevented: number;
  problem_workstations: number;
  total_workstations: number;
}

export interface AdminPeriodStat {
  date: string;
  tickets: number;
  prevented: number;
}

export interface AdminStats {
  days: number;
  totals: {
    tickets: number;
    new: number;
    in_progress: number;
    resolved: number;
    prevented: number;
    users: number;
    rooms: number;
    workstations: number;
    problem_workstations: number;
    open_tickets: number;
  };
  by_room: AdminRoomStat[];
  period: AdminPeriodStat[];
}

/** Внутреннее представление auth_token (используется только сервером). */
export interface AuthTokenRecordBase {
  token: string;
  code: string;
  user_id: number | null;
  provider: Provider;
  status: "pending" | "confirmed";
  expires_at: string;
  created_at: string;
  confirmed_at: string | null;
}

/** Ответы авторизации. */
export interface AuthInitData {
  token: string;
  code: string;
  provider: Provider;
  expires_at: string;
  expires_in: number;
  deep_link: string | null;
  mock_auth_enabled: boolean;
}

export interface AuthStatusData {
  status: "pending" | "confirmed" | "expired";
  user?: SessionUser;
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INVALID_API_KEY"
  | "TOKEN_INVALID"
  | "TOKEN_EXPIRED"
  | "TOKEN_ALREADY_USED"
  | "PROVIDER_MISMATCH"
  | "ROOM_NOT_FOUND"
  | "WORKSTATION_NOT_FOUND"
  | "QR_NOT_FOUND"
  | "TICKET_NOT_FOUND"
  | "NOT_AN_ADMIN"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "FILE_TYPE_NOT_ALLOWED"
  | "FILE_TOO_LARGE"
  | "TOO_MANY_FILES"
  | "AI_UNAVAILABLE"
  | "RATE_LIMITED"
  | "CONFIG_ERROR"
  | "INTERNAL_ERROR";
