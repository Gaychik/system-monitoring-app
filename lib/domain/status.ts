import type {
  RoomColor,
  TicketPriority,
  WorkstationStatus,
} from "@/lib/types";

/** С порога в 3 неисправных ПК аудитория становится красной (по ТЗ). */
export const ROOM_RED_WORKSTATION_THRESHOLD = 3;
export const ROOM_YELLOW_WORKSTATION_THRESHOLD = 1;

export interface RoomColorInput {
  has_open_tickets: boolean;
  has_critical_open_ticket: boolean;
  affected_workstations: number;
  yellow_threshold?: number;
  red_threshold?: number;
  critical_forces_red?: boolean;
}

/**
 * Единая бизнес-правила цвета аудитории:
 *   зелёный  — открытых заявок нет;
 *   жёлтый   — есть открытые заявки или проблемные ПК от yellow_threshold;
 *   красный  — critical-заявка (если включено) или red_threshold+ проблемных ПК.
 *
 * Пороги по умолчанию — из ТЗ: 1 проблемный ПК → жёлтый, 3 → красный.
 * Администратор может менять их глобально и отдельно для аудитории.
 */
export function deriveRoomColor(input: RoomColorInput): RoomColor {
  const yellowThreshold = Math.max(1, Math.floor(input.yellow_threshold ?? ROOM_YELLOW_WORKSTATION_THRESHOLD));
  const redThreshold = Math.max(yellowThreshold, Math.floor(input.red_threshold ?? ROOM_RED_WORKSTATION_THRESHOLD));
  const criticalForcesRed = input.critical_forces_red ?? true;
  if (!input.has_open_tickets && input.affected_workstations < yellowThreshold) {
    return "green";
  }
  if (
    (criticalForcesRed && input.has_critical_open_ticket) ||
    input.affected_workstations >= redThreshold
  ) {
    return "red";
  }
  return "yellow";
}

/**
 * Статус ПК вычисляется из открытых заявок:
 *   critical → broken, любая открытая → warning, иначе ok.
 */
export function deriveWorkstationStatus(
  openTicketPriorities: TicketPriority[],
): WorkstationStatus {
  if (openTicketPriorities.length === 0) return "ok";
  if (openTicketPriorities.includes("critical")) return "broken";
  return "warning";
}

export function isTicketOpen(status: string): boolean {
  return status === "new" || status === "in_progress";
}

export function roomColorLabel(color: RoomColor): string {
  switch (color) {
    case "green":
      return "Всё исправно";
    case "yellow":
      return "Есть заявки";
    case "red":
      return "Нужна помощь";
  }
}

export function workstationsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "ПК";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "ПК";
  return "ПК";
}
