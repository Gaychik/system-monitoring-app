import type {
  AdminStats,
  PreventedTicketRecord,
  RoomDetail,
  RoomInput,
  RoomSummary,
  SystemSettings,
  Ticket,
  TicketDeleteResult,
  TicketPriority,
  TicketStats,
  TicketStatus,
  TicketStatusUpdate,
  User,
  UserDeleteResult,
  UserRole,
  Workstation,
  WorkstationCreateInput,
  WorkstationLayoutUpdate,
  WorkstationUpdateInput,
} from "@/lib/types";
import type {
  ConfirmAuthOutcome,
  ConfirmAuthRecord,
  CreateAuthTokenRecord,
  CreateTicketRecord,
} from "@/lib/server/db/types";

export interface TicketListFilters {
  author_id?: number;
  statuses?: TicketStatus[];
  room_id?: number;
  priority?: TicketPriority;
  search?: string;
}

export interface UserProfileUpdate {
  first_name: string;
  last_name: string;
  role: "student" | "teacher";
  group_name: string | null;
}

export interface WorkstationQrLookup {
  workstation: Workstation;
  room: RoomSummary;
}

export interface RecordPreventedInput {
  author_id: number;
  room_id: number;
  workstation_ids: number[];
  ai_summary: string | null;
  now: Date;
}

/**
 * Единственный контракт между API и хранилищем.
 * Для PostgreSQL нужно реализовать этот интерфейс и заменить экспорт
 * в lib/server/db/index.ts — остальной код менять не придётся.
 *
 * Важно: реализация updateTicketStatus должна в той же транзакции
 * пересчитать workstations.status затронутых заявкой ПК и rooms.status_color
 * по настройкам порогов.
 */
export interface Repository {
  createAuthToken(input: CreateAuthTokenRecord): Promise<{ token: string; code: string; provider: "telegram" | "max"; expires_at: string }>;
  getAuthTokenByToken(token: string): Promise<{
    token: string;
    code: string;
    user_id: number | null;
    provider: "telegram" | "max";
    status: "pending" | "confirmed";
    expires_at: string;
    created_at: string;
    confirmed_at: string | null;
  } | null>;
  confirmAuth(input: ConfirmAuthRecord): Promise<ConfirmAuthOutcome>;
  /** Делает старый pending-токен недействительным (повторная отправка кода). */
  invalidateAuthToken(token: string): Promise<void>;

  getUserById(id: number): Promise<User | null>;
  findUserByMessengerId(provider: "telegram" | "max", messengerId: string): Promise<User | null>;
  updateUserProfile(userId: number, input: UserProfileUpdate): Promise<User>;
  listUsers(): Promise<User[]>;
  updateUserRole(userId: number, role: UserRole): Promise<User>;
  /**
   * Удаляет пользователя и каскадно его заявки, вложения, prevented-записи и
   * auth_tokens. Возвращает URL вложений, чтобы сервис удалил файлы с диска.
   * Удаление последнего администратора запрещено (раздел 6 ТЗ).
   */
  deleteUser(userId: number): Promise<UserDeleteResult>;

  listRooms(): Promise<RoomSummary[]>;
  getRoom(roomId: number): Promise<RoomDetail | null>;
  createRoom(input: RoomInput): Promise<RoomSummary>;
  updateRoom(roomId: number, input: RoomInput): Promise<RoomSummary>;
  deleteRoom(roomId: number): Promise<{ id: number }>;
  getWorkstation(workstationId: number): Promise<Workstation | null>;
  createWorkstation(roomId: number, input: WorkstationCreateInput): Promise<Workstation>;
  updateWorkstation(
    workstationId: number,
    input: WorkstationUpdateInput,
  ): Promise<Workstation>;
  /** Атомарно сохраняет позиции и подписи ПК из режима расстановки. */
  updateWorkstationLayout(
    updates: WorkstationLayoutUpdate[],
  ): Promise<Workstation[]>;
  deleteWorkstation(workstationId: number): Promise<{ id: number }>;
  findWorkstationByQrToken(qrToken: string): Promise<WorkstationQrLookup | null>;
  getSettings(): Promise<SystemSettings>;
  updateSettings(settings: SystemSettings): Promise<SystemSettings>;
  getAdminStats(days: number): Promise<AdminStats>;

  listTickets(filters: TicketListFilters): Promise<{ tickets: Ticket[]; meta: TicketStats }>;
  getTicket(ticketId: number): Promise<Ticket | null>;
  createTicket(input: CreateTicketRecord): Promise<Ticket>;
  updateTicketStatus(ticketId: number, status: TicketStatus): Promise<TicketStatusUpdate>;
  deleteTicket(ticketId: number): Promise<TicketDeleteResult>;
  recordPrevented(input: RecordPreventedInput): Promise<PreventedTicketRecord>;
}
