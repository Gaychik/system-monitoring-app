import { randomBytes, randomInt } from "node:crypto";
import { WORKSTATION_SPEC_PROFILES } from "@/config/workstations";
import {
  deriveRoomColor,
  deriveWorkstationStatus,
  isTicketOpen,
} from "@/lib/domain/status";
import { ApiError } from "@/lib/server/errors";
import type {
  AuthTokenRecord,
  ConfirmAuthOutcome,
  ConfirmAuthRecord,
  CreateAuthTokenRecord,
  CreateTicketRecord,
  MockDatabase,
  StoredRoom,
  StoredTicket,
  StoredWorkstation,
} from "@/lib/server/db/types";
import type {
  Repository,
  TicketListFilters,
  UserProfileUpdate,
} from "@/lib/server/db/repository";
import { readDb, writeDb } from "@/lib/server/db/store";
import type {
  AdminPeriodStat,
  AdminRoomStat,
  AdminStats,
  Attachment,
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
  WorkstationSpecs,
  WorkstationStatus,
  WorkstationUpdateInput,
} from "@/lib/types";

function openTickets(db: MockDatabase, roomId?: number): StoredTicket[] {
  return db.tickets.filter(
    (ticket) =>
      isTicketOpen(ticket.status) &&
      (roomId === undefined || ticket.room_id === roomId),
  );
}

function workstationsForRoom(db: MockDatabase, roomId: number): StoredWorkstation[] {
  return db.workstations.filter((station) => station.room_id === roomId);
}

function buildWorkstation(record: StoredWorkstation): Workstation {
  return {
    id: record.id,
    room_id: record.room_id,
    label: record.label,
    pos_x: record.pos_x,
    pos_y: record.pos_y,
    status: record.status,
    qr_token: record.qr_token,
    api_url: record.api_url,
    specs: structuredClone(record.specs),
  };
}

function buildRoomSummary(db: MockDatabase, room: StoredRoom): RoomSummary {
  const tickets = openTickets(db, room.id);
  const stations = workstationsForRoom(db, room.id);
  const problemStations = stations.filter((station) => station.status !== "ok").length;
  const rules = db.settings.room_color;
  return {
    id: room.id,
    number: room.number,
    title: room.title,
    floor: room.floor,
    icon: room.icon,
    specs_profile: room.specs_profile,
    brand_color_1: room.brand_color_1,
    brand_color_2: room.brand_color_2,
    svg_coords: { ...room.svg_coords },
    yellow_threshold: room.yellow_threshold,
    red_threshold: room.red_threshold,
    status_color: deriveRoomColor({
      has_open_tickets: tickets.length > 0,
      has_critical_open_ticket: tickets.some(
        (ticket) => ticket.priority === "critical",
      ),
      affected_workstations: problemStations,
      yellow_threshold: room.yellow_threshold ?? rules.yellow_threshold,
      red_threshold: room.red_threshold ?? rules.red_threshold,
      critical_forces_red: rules.critical_forces_red,
    }),
    open_tickets_count: tickets.length,
    affected_workstations_count: problemStations,
    total_workstations: stations.length,
  };
}

function buildAttachment(record: MockDatabase["attachments"][number]): Attachment {
  return {
    id: record.id,
    file_url: record.file_url,
    file_type: record.file_type,
    file_name: record.file_name,
    mime_type: record.mime_type,
    size_bytes: record.size_bytes,
  };
}

function buildTicket(db: MockDatabase, stored: StoredTicket): Ticket {
  const room = db.rooms.find((item) => item.id === stored.room_id);
  const author = db.users.find((user) => user.id === stored.author_id);
  const workstations = stored.workstation_ids
    .map((stationId) => db.workstations.find((item) => item.id === stationId))
    .filter((station): station is StoredWorkstation => Boolean(station))
    .map((station) => ({
      id: station.id,
      label: station.label,
      pos_x: station.pos_x,
      pos_y: station.pos_y,
      status: station.status,
      api_url: station.api_url,
    }));

  return {
    id: stored.id,
    author_id: stored.author_id,
    room_id: stored.room_id,
    description: stored.description,
    status: stored.status,
    priority: stored.priority,
    ai_summary: stored.ai_summary,
    ai_advice_shown: stored.ai_advice_shown,
    created_at: stored.created_at,
    updated_at: stored.updated_at,
    author: author
      ? {
          id: author.id,
          first_name: author.first_name,
          last_name: author.last_name,
          role: author.role,
          group_name: author.group_name,
          username: author.username,
        }
      : {
          id: stored.author_id,
          first_name: "Удалённый",
          last_name: "пользователь",
          role: "student",
          group_name: null,
          username: null,
        },
    room: {
      id: stored.room_id,
      number: room?.number ?? String(stored.room_id),
      title: room?.title ?? `Аудитория ${stored.room_id}`,
      floor: room?.floor ?? 0,
    },
    workstations,
    attachments: db.attachments
      .filter((attachment) => attachment.ticket_id === stored.id)
      .sort((a, b) => a.id - b.id)
      .map(buildAttachment),
  };
}

function assertWorkstationsBelongToRoom(
  db: MockDatabase,
  roomId: number,
  workstationIds: number[],
): void {
  const allowed = new Set(workstationsForRoom(db, roomId).map((station) => station.id));
  for (const id of workstationIds) {
    if (!allowed.has(id)) {
      throw new ApiError(
        400,
        "WORKSTATION_NOT_FOUND",
        `Компьютер #${id} не относится к выбранной аудитории.`,
      );
    }
  }
}

/** Пересчитывает статусы указанных ПК по открытым заявкам (после создания/смены/удаления заявки). */
function recomputeWorkstationStatuses(
  db: MockDatabase,
  workstationIds: number[],
): void {
  if (workstationIds.length === 0) return;
  const ids = new Set(workstationIds);
  const priorities = new Map<number, TicketPriority[]>();
  for (const ticket of db.tickets) {
    if (!isTicketOpen(ticket.status)) continue;
    for (const workstationId of ticket.workstation_ids) {
      if (!ids.has(workstationId)) continue;
      const list = priorities.get(workstationId) ?? [];
      list.push(ticket.priority);
      priorities.set(workstationId, list);
    }
  }
  for (const station of db.workstations) {
    if (!ids.has(station.id)) continue;
    station.status = deriveWorkstationStatus(priorities.get(station.id) ?? []);
  }
}

function statsFor(db: MockDatabase, authorId?: number): TicketStats {
  const tickets = authorId
    ? db.tickets.filter((ticket) => ticket.author_id === authorId)
    : db.tickets;
  const prevented = authorId
    ? db.prevented_tickets.filter((record) => record.author_id === authorId).length
    : db.prevented_tickets.length;
  return {
    total: tickets.length,
    new: tickets.filter((ticket) => ticket.status === "new").length,
    in_progress: tickets.filter((ticket) => ticket.status === "in_progress").length,
    resolved: tickets.filter((ticket) => ticket.status === "resolved").length,
    prevented,
  };
}

function assertRoomNumberAvailable(
  db: MockDatabase,
  number: string,
  exceptId?: number,
): void {
  const normalized = number.trim().toLowerCase();
  const duplicate = db.rooms.find(
    (room) =>
      room.id !== exceptId && room.number.trim().toLowerCase() === normalized,
  );
  if (duplicate) {
    throw new ApiError(
      409,
      "CONFLICT",
      `Аудитория с номером ${number} уже существует.`,
    );
  }
}

function assertWorkstationLabelAvailable(
  db: MockDatabase,
  roomId: number,
  label: string,
  exceptId?: number,
): void {
  const normalized = label.trim().toLowerCase();
  const duplicate = db.workstations.find(
    (station) =>
      station.room_id === roomId &&
      station.id !== exceptId &&
      station.label.trim().toLowerCase() === normalized,
  );
  if (duplicate) {
    throw new ApiError(
      409,
      "CONFLICT",
      `В аудитории уже есть компьютер «${label}».`,
    );
  }
}

function nextQrToken(db: MockDatabase): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const token = randomBytes(8).toString("hex");
    if (!db.workstations.some((station) => station.qr_token === token)) {
      return token;
    }
  }
  throw new ApiError(500, "INTERNAL_ERROR", "Не удалось сгенерировать QR-токен.");
}

function specsForRoom(room: StoredRoom): WorkstationSpecs {
  return structuredClone(
    WORKSTATION_SPEC_PROFILES[room.specs_profile] ??
      WORKSTATION_SPEC_PROFILES.informatics,
  );
}

export class MockRepository implements Repository {
  async createAuthToken(
    input: CreateAuthTokenRecord,
  ): Promise<{ token: string; code: string; provider: "telegram" | "max"; expires_at: string }> {
    return writeDb(async (db) => {
      let code = "";
      let attempt = 0;
      do {
        code = String(randomInt(0, 1_000_000)).padStart(6, "0");
        attempt += 1;
      } while (
        attempt < 100 &&
        db.auth_tokens.some(
          (record) =>
            record.code === code &&
            record.status === "pending" &&
            new Date(record.expires_at).getTime() > input.now.getTime(),
        )
      );
      const record: AuthTokenRecord = {
        token: input.token,
        code,
        user_id: null,
        provider: input.provider,
        status: "pending",
        expires_at: input.expires_at,
        created_at: input.created_at,
        confirmed_at: null,
      };
      db.auth_tokens.push(record);
      return {
        token: record.token,
        code: record.code,
        provider: record.provider,
        expires_at: record.expires_at,
      };
    });
  }

  async invalidateAuthToken(token: string): Promise<void> {
    return writeDb((db) => {
      db.auth_tokens = db.auth_tokens.filter((item) => item.token !== token);
    });
  }

  async getAuthTokenByToken(token: string) {
    return readDb((db) => {
      const record = db.auth_tokens.find((item) => item.token === token);
      if (!record) return null;
      return {
        token: record.token,
        code: record.code,
        user_id: record.user_id,
        provider: record.provider,
        status: record.status,
        expires_at: record.expires_at,
        created_at: record.created_at,
        confirmed_at: record.confirmed_at,
      };
    });
  }

  async confirmAuth(input: ConfirmAuthRecord): Promise<ConfirmAuthOutcome> {
    return writeDb((db) => {
      let record = db.auth_tokens.find((item) => item.token === input.token);
      if (record && record.provider !== input.provider) {
        throw new ApiError(400, "PROVIDER_MISMATCH", "Токен выдан для другого мессенджера.");
      }
      if (!record) {
        record = db.auth_tokens.find(
          (item) =>
            item.code === input.token &&
            item.provider === input.provider &&
            item.status === "pending",
        );
      }
      if (!record) {
        throw new ApiError(400, "TOKEN_INVALID", "Токен авторизации не найден.");
      }
      if (record.status === "confirmed") {
        throw new ApiError(400, "TOKEN_ALREADY_USED", "Токен авторизации уже использован.");
      }
      if (new Date(record.expires_at).getTime() <= input.now.getTime()) {
        throw new ApiError(400, "TOKEN_EXPIRED", "Срок действия токена авторизации истёк.");
      }
      if (record.provider !== input.provider) {
        throw new ApiError(400, "PROVIDER_MISMATCH", "Токен выдан для другого мессенджера.");
      }

      const existing = db.users.find((user) =>
        input.provider === "telegram"
          ? user.telegram_id === input.messenger_user_id
          : user.max_id === input.messenger_user_id,
      );
      let user: User;
      let isNewUser = false;

      if (existing) {
        user = existing;
        if (!user.username && input.username) user.username = input.username;
      } else {
        isNewUser = true;
        user = {
          id: Math.max(0, ...db.users.map((item) => item.id)) + 1,
          first_name: input.first_name?.trim() ?? "",
          last_name: input.last_name?.trim() ?? "",
          role: input.new_user_role,
          group_name: null,
          telegram_id: input.provider === "telegram" ? input.messenger_user_id : null,
          max_id: input.provider === "max" ? input.messenger_user_id : null,
          username: input.username,
          created_at: input.now.toISOString(),
        };
        db.users.push(user);
      }

      record.status = "confirmed";
      record.user_id = user.id;
      record.confirmed_at = input.now.toISOString();

      return { user: structuredClone(user), is_new_user: isNewUser };
    });
  }

  async getUserById(id: number): Promise<User | null> {
    return readDb((db) => {
      const user = db.users.find((item) => item.id === id);
      return user ? structuredClone(user) : null;
    });
  }

  async findUserByMessengerId(
    provider: "telegram" | "max",
    messengerId: string,
  ): Promise<User | null> {
    return readDb((db) => {
      const user = db.users.find((item) =>
        provider === "telegram"
          ? item.telegram_id === messengerId
          : item.max_id === messengerId,
      );
      return user ? structuredClone(user) : null;
    });
  }

  async updateUserProfile(userId: number, input: UserProfileUpdate): Promise<User> {
    return writeDb((db) => {
      const user = db.users.find((item) => item.id === userId);
      if (!user) throw new ApiError(404, "NOT_FOUND", "Пользователь не найден.");
      user.first_name = input.first_name;
      user.last_name = input.last_name;
      user.role = input.role;
      user.group_name = input.group_name;
      return structuredClone(user);
    });
  }

  async listUsers(): Promise<User[]> {
    return readDb((db) =>
      db.users
        .slice()
        .sort((a, b) => a.id - b.id)
        .map((user) => structuredClone(user)),
    );
  }

  async updateUserRole(userId: number, role: UserRole): Promise<User> {
    return writeDb((db) => {
      const user = db.users.find((item) => item.id === userId);
      if (!user) throw new ApiError(404, "NOT_FOUND", "Пользователь не найден.");
      if (user.role === "admin" && role !== "admin") {
        const admins = db.users.filter((item) => item.role === "admin").length;
        if (admins <= 1) {
          throw new ApiError(
            409,
            "CONFLICT",
            "Нельзя снять роль у последнего администратора.",
          );
        }
      }
      user.role = role;
      return structuredClone(user);
    });
  }

  async deleteUser(userId: number): Promise<UserDeleteResult> {
    return writeDb((db) => {
      const user = db.users.find((item) => item.id === userId);
      if (!user) throw new ApiError(404, "NOT_FOUND", "Пользователь не найден.");
      if (user.role === "admin") {
        const admins = db.users.filter((item) => item.role === "admin").length;
        if (admins <= 1) {
          throw new ApiError(
            409,
            "CONFLICT",
            "Нельзя удалить последнего администратора — иначе в системе не останется ни одного админа.",
          );
        }
      }

      const ownTickets = db.tickets.filter((ticket) => ticket.author_id === userId);
      const ticketIds = new Set(ownTickets.map((ticket) => ticket.id));
      const deletedAttachments = db.attachments
        .filter((attachment) => ticketIds.has(attachment.ticket_id))
        .map((attachment) => attachment.file_url);
      const affectedWorkstations = ownTickets.flatMap(
        (ticket) => ticket.workstation_ids,
      );
      const deletedPrevented = db.prevented_tickets.filter(
        (record) => record.author_id === userId,
      ).length;
      const deletedAuthTokens = db.auth_tokens.filter(
        (record) => record.user_id === userId,
      ).length;

      db.tickets = db.tickets.filter((ticket) => ticket.author_id !== userId);
      db.attachments = db.attachments.filter(
        (attachment) => !ticketIds.has(attachment.ticket_id),
      );
      db.prevented_tickets = db.prevented_tickets.filter(
        (record) => record.author_id !== userId,
      );
      db.auth_tokens = db.auth_tokens.filter((record) => record.user_id !== userId);
      db.users = db.users.filter((item) => item.id !== userId);
      recomputeWorkstationStatuses(db, affectedWorkstations);

      return {
        user_id: userId,
        deleted_tickets: ticketIds.size,
        deleted_attachments: deletedAttachments,
        deleted_prevented: deletedPrevented,
        deleted_auth_tokens: deletedAuthTokens,
      };
    });
  }

  async listRooms(): Promise<RoomSummary[]> {
    return readDb((db) =>
      db.rooms
        .slice()
        .sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number, "ru"))
        .map((room) => buildRoomSummary(db, room)),
    );
  }

  async getRoom(roomId: number): Promise<RoomDetail | null> {
    return readDb((db) => {
      const room = db.rooms.find((item) => item.id === roomId);
      if (!room) return null;
      return {
        ...buildRoomSummary(db, room),
        workstations: workstationsForRoom(db, room.id)
          .slice()
          .sort((a, b) => a.id - b.id)
          .map(buildWorkstation),
      };
    });
  }

  async createRoom(input: RoomInput): Promise<RoomSummary> {
    return writeDb((db) => {
      assertRoomNumberAvailable(db, input.number);
      const now = new Date().toISOString();
      const room: StoredRoom = {
        id: Math.max(0, ...db.rooms.map((item) => item.id)) + 1,
        number: input.number,
        title: input.title,
        floor: input.floor,
        icon: input.icon,
        specs_profile: input.specs_profile,
        brand_color_1: input.brand_color_1,
        brand_color_2: input.brand_color_2,
        svg_coords: { ...input.svg_coords },
        yellow_threshold: input.yellow_threshold,
        red_threshold: input.red_threshold,
        created_at: now,
        updated_at: now,
      };
      db.rooms.push(room);
      return buildRoomSummary(db, room);
    });
  }

  async updateRoom(roomId: number, input: RoomInput): Promise<RoomSummary> {
    return writeDb((db) => {
      const room = db.rooms.find((item) => item.id === roomId);
      if (!room) throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
      assertRoomNumberAvailable(db, input.number, roomId);
      room.number = input.number;
      room.title = input.title;
      room.floor = input.floor;
      room.icon = input.icon;
      room.specs_profile = input.specs_profile;
      room.brand_color_1 = input.brand_color_1;
      room.brand_color_2 = input.brand_color_2;
      room.svg_coords = { ...input.svg_coords };
      room.yellow_threshold = input.yellow_threshold;
      room.red_threshold = input.red_threshold;
      room.updated_at = new Date().toISOString();
      return buildRoomSummary(db, room);
    });
  }

  async deleteRoom(roomId: number): Promise<{ id: number }> {
    return writeDb((db) => {
      const room = db.rooms.find((item) => item.id === roomId);
      if (!room) throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
      if (db.tickets.some((ticket) => ticket.room_id === roomId)) {
        throw new ApiError(
          409,
          "CONFLICT",
          "В аудитории есть заявки — удаление запрещено, чтобы не потерять историю.",
        );
      }
      if (db.prevented_tickets.some((record) => record.room_id === roomId)) {
        throw new ApiError(
          409,
          "CONFLICT",
          "С аудиторией связана статистика предотвращённых заявок — удаление запрещено.",
        );
      }
      db.workstations = db.workstations.filter((station) => station.room_id !== roomId);
      db.rooms = db.rooms.filter((item) => item.id !== roomId);
      return { id: roomId };
    });
  }

  async getWorkstation(workstationId: number): Promise<Workstation | null> {
    return readDb((db) => {
      const station = db.workstations.find((item) => item.id === workstationId);
      return station ? buildWorkstation(station) : null;
    });
  }

  async createWorkstation(
    roomId: number,
    input: WorkstationCreateInput,
  ): Promise<Workstation> {
    return writeDb((db) => {
      const room = db.rooms.find((item) => item.id === roomId);
      if (!room) throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
      assertWorkstationLabelAvailable(db, roomId, input.label);
      const now = new Date().toISOString();
      const station: StoredWorkstation = {
        id: Math.max(0, ...db.workstations.map((item) => item.id)) + 1,
        room_id: roomId,
        label: input.label,
        pos_x: input.pos_x,
        pos_y: input.pos_y,
        status: input.status,
        qr_token: nextQrToken(db),
        api_url: input.api_url,
        specs: specsForRoom(room),
        created_at: now,
        updated_at: now,
      };
      db.workstations.push(station);
      return buildWorkstation(station);
    });
  }

  async updateWorkstation(
    workstationId: number,
    input: WorkstationUpdateInput,
  ): Promise<Workstation> {
    return writeDb((db) => {
      const station = db.workstations.find((item) => item.id === workstationId);
      if (!station) {
        throw new ApiError(404, "WORKSTATION_NOT_FOUND", "Компьютер не найден.");
      }
      if (input.label !== undefined) {
        assertWorkstationLabelAvailable(db, station.room_id, input.label, workstationId);
        station.label = input.label;
      }
      if (input.pos_x !== undefined) station.pos_x = input.pos_x;
      if (input.pos_y !== undefined) station.pos_y = input.pos_y;
      if (input.status !== undefined) station.status = input.status;
      if (input.api_url !== undefined) station.api_url = input.api_url;
      station.updated_at = new Date().toISOString();
      return buildWorkstation(station);
    });
  }

  async updateWorkstationLayout(
    updates: WorkstationLayoutUpdate[],
  ): Promise<Workstation[]> {
    return writeDb((db) => {
      const now = new Date().toISOString();
      const results: Workstation[] = [];
      for (const update of updates) {
        const station = db.workstations.find((item) => item.id === update.id);
        if (!station) {
          throw new ApiError(404, "WORKSTATION_NOT_FOUND", "Компьютер не найден.");
        }
        if (update.label !== undefined) {
          assertWorkstationLabelAvailable(db, station.room_id, update.label, station.id);
          station.label = update.label;
        }
        if (update.pos_x !== undefined) station.pos_x = update.pos_x;
        if (update.pos_y !== undefined) station.pos_y = update.pos_y;
        station.updated_at = now;
        results.push(buildWorkstation(station));
      }
      return results;
    });
  }

  async deleteWorkstation(workstationId: number): Promise<{ id: number }> {    return writeDb((db) => {
      const station = db.workstations.find((item) => item.id === workstationId);
      if (!station) {
        throw new ApiError(404, "WORKSTATION_NOT_FOUND", "Компьютер не найден.");
      }
      if (db.tickets.some((ticket) => ticket.workstation_ids.includes(workstationId))) {
        throw new ApiError(
          409,
          "CONFLICT",
          "У компьютера есть заявки — удаление запрещено, чтобы не потерять историю.",
        );
      }
      if (
        db.prevented_tickets.some((record) =>
          record.workstation_ids.includes(workstationId),
        )
      ) {
        throw new ApiError(
          409,
          "CONFLICT",
          "С компьютером связана статистика предотвращённых заявок — удаление запрещено.",
        );
      }
      db.workstations = db.workstations.filter((item) => item.id !== workstationId);
      return { id: workstationId };
    });
  }

  async findWorkstationByQrToken(qrToken: string) {
    return readDb((db) => {
      const station = db.workstations.find((item) => item.qr_token === qrToken);
      if (!station) return null;
      const room = db.rooms.find((item) => item.id === station.room_id);
      if (!room) return null;
      return {
        workstation: buildWorkstation(station),
        room: buildRoomSummary(db, room),
      };
    });
  }

  async getSettings(): Promise<SystemSettings> {
    return readDb((db) => structuredClone(db.settings));
  }

  async updateSettings(settings: SystemSettings): Promise<SystemSettings> {
    return writeDb((db) => {
      db.settings = structuredClone(settings);
      return structuredClone(db.settings);
    });
  }

  async getAdminStats(days: number): Promise<AdminStats> {
    return readDb((db) => {
      const safeDays = Math.min(90, Math.max(1, Math.floor(days)));
      const totalTickets = db.tickets.length;
      const newTickets = db.tickets.filter((ticket) => ticket.status === "new").length;
      const inProgress = db.tickets.filter(
        (ticket) => ticket.status === "in_progress",
      ).length;
      const resolved = db.tickets.filter(
        (ticket) => ticket.status === "resolved",
      ).length;
      const openCount = db.tickets.filter((ticket) => isTicketOpen(ticket.status)).length;
      const problemWorkstations = db.workstations.filter(
        (station) => station.status !== "ok",
      ).length;

      const byRoom: AdminRoomStat[] = db.rooms
        .slice()
        .sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number, "ru"))
        .map((room) => {
          const roomTickets = db.tickets.filter((ticket) => ticket.room_id === room.id);
          const summary = buildRoomSummary(db, room);
          return {
            room_id: room.id,
            number: room.number,
            title: room.title,
            status_color: summary.status_color,
            total_tickets: roomTickets.length,
            open_tickets: roomTickets.filter((ticket) => isTicketOpen(ticket.status))
              .length,
            resolved_tickets: roomTickets.filter(
              (ticket) => ticket.status === "resolved",
            ).length,
            prevented: db.prevented_tickets.filter((record) => record.room_id === room.id)
              .length,
            problem_workstations: workstationsForRoom(db, room.id).filter(
              (station) => station.status !== "ok",
            ).length,
            total_workstations: workstationsForRoom(db, room.id).length,
          };
        });

      const period: AdminPeriodStat[] = [];
      const today = Date.now();
      const ticketsByDay = new Map<string, number>();
      const preventedByDay = new Map<string, number>();
      for (const ticket of db.tickets) {
        const key = ticket.created_at.slice(0, 10);
        ticketsByDay.set(key, (ticketsByDay.get(key) ?? 0) + 1);
      }
      for (const record of db.prevented_tickets) {
        const key = record.created_at.slice(0, 10);
        preventedByDay.set(key, (preventedByDay.get(key) ?? 0) + 1);
      }
      for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
        const date = new Date(today - offset * 86400000).toISOString().slice(0, 10);
        period.push({
          date,
          tickets: ticketsByDay.get(date) ?? 0,
          prevented: preventedByDay.get(date) ?? 0,
        });
      }

      return {
        days: safeDays,
        totals: {
          tickets: totalTickets,
          new: newTickets,
          in_progress: inProgress,
          resolved,
          prevented: db.prevented_tickets.length,
          users: db.users.length,
          rooms: db.rooms.length,
          workstations: db.workstations.length,
          problem_workstations: problemWorkstations,
          open_tickets: openCount,
        },
        by_room: byRoom,
        period,
      };
    });
  }

  async listTickets(filters: TicketListFilters): Promise<{ tickets: Ticket[]; meta: TicketStats }> {
    return readDb((db) => {
      const accessible = filters.author_id
        ? db.tickets.filter((ticket) => ticket.author_id === filters.author_id)
        : db.tickets;
      const search = filters.search?.trim().toLowerCase();
      const filtered = accessible
        .filter((ticket) => !filters.statuses?.length || filters.statuses.includes(ticket.status))
        .filter((ticket) => filters.room_id === undefined || ticket.room_id === filters.room_id)
        .filter((ticket) => !filters.priority || ticket.priority === filters.priority)
        .filter((ticket) => {
          if (!search) return true;
          const author = db.users.find((user) => user.id === ticket.author_id);
          const room = db.rooms.find((layout) => layout.id === ticket.room_id);
          const haystack = [
            String(ticket.id),
            `#${ticket.id}`,
            ticket.description,
            ticket.ai_summary ?? "",
            room?.number ?? "",
            author?.first_name ?? "",
            author?.last_name ?? "",
            author?.group_name ?? "",
          ]
            .join(" ")
            .toLowerCase();
          return haystack.includes(search);
        })
        .slice()
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .map((ticket) => buildTicket(db, ticket));

      return {
        tickets: filtered,
        meta: statsFor(db, filters.author_id),
      };
    });
  }

  async getTicket(ticketId: number): Promise<Ticket | null> {
    return readDb((db) => {
      const ticket = db.tickets.find((item) => item.id === ticketId);
      return ticket ? buildTicket(db, ticket) : null;
    });
  }

  async createTicket(input: CreateTicketRecord): Promise<Ticket> {
    return writeDb((db) => {
      if (!db.rooms.some((room) => room.id === input.room_id)) {
        throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
      }
      if (!db.users.some((user) => user.id === input.author_id)) {
        throw new ApiError(401, "UNAUTHORIZED", "Автор заявки не найден.");
      }
      const workstationIds = [...new Set(input.workstation_ids)];
      assertWorkstationsBelongToRoom(db, input.room_id, workstationIds);

      const now = input.now.toISOString();
      const ticketId = Math.max(0, ...db.tickets.map((ticket) => ticket.id)) + 1;
      let attachmentId = Math.max(0, ...db.attachments.map((attachment) => attachment.id));
      const stored: StoredTicket = {
        id: ticketId,
        author_id: input.author_id,
        room_id: input.room_id,
        description: input.description,
        status: "new",
        priority: input.priority,
        ai_summary: input.ai_summary,
        ai_advice_shown: input.ai_advice_shown,
        created_at: now,
        updated_at: now,
        workstation_ids: workstationIds,
      };
      db.tickets.push(stored);
      for (const attachment of input.attachments) {
        attachmentId += 1;
        db.attachments.push({
          id: attachmentId,
          ticket_id: ticketId,
          file_url: attachment.file_url,
          file_type: attachment.file_type,
          file_name: attachment.file_name,
          mime_type: attachment.mime_type,
          size_bytes: attachment.size_bytes,
          created_at: now,
        });
      }
      recomputeWorkstationStatuses(db, workstationIds);
      return buildTicket(db, stored);
    });
  }

  async updateTicketStatus(
    ticketId: number,
    status: TicketStatus,
  ): Promise<TicketStatusUpdate> {
    return writeDb((db) => {
      const ticket = db.tickets.find((item) => item.id === ticketId);
      if (!ticket) {
        throw new ApiError(404, "TICKET_NOT_FOUND", "Заявка не найдена.");
      }
      const now = new Date().toISOString();
      ticket.status = status;
      ticket.updated_at = now;
      recomputeWorkstationStatuses(db, ticket.workstation_ids);
      const room = db.rooms.find((item) => item.id === ticket.room_id);
      if (!room) throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
      const summary = buildRoomSummary(db, room);
      const workstations = workstationsForRoom(db, room.id)
        .slice()
        .sort((a, b) => a.id - b.id)
        .map((station) => ({ id: station.id, status: station.status }));
      return {
        ticket_id: ticket.id,
        status: ticket.status,
        room_status_color: summary.status_color,
        updated_at: now,
        workstations,
        ticket: buildTicket(db, ticket),
      };
    });
  }

  async deleteTicket(ticketId: number): Promise<TicketDeleteResult> {
    return writeDb((db) => {
      const ticket = db.tickets.find((item) => item.id === ticketId);
      if (!ticket) {
        throw new ApiError(404, "TICKET_NOT_FOUND", "Заявка не найдена.");
      }
      const deletedAttachments = db.attachments
        .filter((attachment) => attachment.ticket_id === ticketId)
        .map((attachment) => attachment.file_url);
      db.tickets = db.tickets.filter((item) => item.id !== ticketId);
      db.attachments = db.attachments.filter(
        (attachment) => attachment.ticket_id !== ticketId,
      );
      recomputeWorkstationStatuses(db, ticket.workstation_ids);
      const room = db.rooms.find((item) => item.id === ticket.room_id);
      const roomColor = room ? buildRoomSummary(db, room).status_color : "green";
      return {
        ticket_id: ticket.id,
        room_id: ticket.room_id,
        room_status_color: roomColor,
        deleted_attachments: deletedAttachments,
      };
    });
  }

  async recordPrevented(input: {
    author_id: number;
    room_id: number;
    workstation_ids: number[];
    ai_summary: string | null;
    now: Date;
  }): Promise<PreventedTicketRecord> {
    return writeDb((db) => {
      if (!db.rooms.some((room) => room.id === input.room_id)) {
        throw new ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена.");
      }
      const workstationIds = [...new Set(input.workstation_ids)];
      assertWorkstationsBelongToRoom(db, input.room_id, workstationIds);
      const record: PreventedTicketRecord = {
        id: Math.max(0, ...db.prevented_tickets.map((item) => item.id)) + 1,
        author_id: input.author_id,
        room_id: input.room_id,
        workstation_ids: workstationIds,
        ai_summary: input.ai_summary,
        created_at: input.now.toISOString(),
      };
      db.prevented_tickets.push(record);
      return structuredClone(record);
    });
  }
}
