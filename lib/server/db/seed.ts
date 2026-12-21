import { ROOM_LAYOUTS } from "@/config/floorplan";
import {
  WORKSTATION_SPEC_PROFILES,
  WORKSTATION_SEEDS,
} from "@/config/workstations";
import { DEFAULT_SYSTEM_SETTINGS } from "@/lib/domain/settings";
import { deriveWorkstationStatus, isTicketOpen } from "@/lib/domain/status";
import type {
  StoredRoom,
  StoredTicket,
  StoredWorkstation,
  MockDatabase,
} from "@/lib/server/db/types";

/**
 * Локальные демо-пользователи. Используются мок-ботом на экране входа,
 * чтобы можно было проверить и обычного пользователя, и админ-панель.
 */
export const DEMO_MESSENGER_IDS = {
  admin: {
    telegram: "demo-admin-telegram",
    max: "demo-admin-max",
  },
  user: {
    telegram: "demo-user-telegram",
    max: "demo-user-max",
  },
} as const;

export function buildSeedRooms(now = new Date()): StoredRoom[] {
  const iso = now.toISOString();
  return ROOM_LAYOUTS.map((layout) => ({
    id: layout.id,
    number: layout.number,
    title: layout.title,
    floor: layout.floor,
    icon: layout.icon,
    specs_profile: layout.specs_profile,
    brand_color_1: layout.brand_color_1,
    brand_color_2: layout.brand_color_2,
    svg_coords: { ...layout.svg_coords },
    yellow_threshold: null,
    red_threshold: null,
    created_at: iso,
    updated_at: iso,
  }));
}

export function buildSeedDatabase(now = new Date()): MockDatabase {
  const iso = (daysAgo = 0, hoursAgo = 0, minutesAgo = 0) =>
    new Date(
      now.getTime() - daysAgo * 86400000 - hoursAgo * 3600000 - minutesAgo * 60000,
    ).toISOString();

  const tickets: StoredTicket[] = [
    {
      id: 1,
      author_id: 2,
      room_id: 1,
      description: "Не сохранялся проект в Visual Studio Code после перезапуска.",
      status: "resolved",
      priority: "normal",
      ai_summary: "Переполнен системный диск C:, проект не сохраняется.",
      ai_advice_shown: true,
      created_at: iso(7, 2),
      updated_at: iso(5, 4),
      workstation_ids: [2],
    },
    {
      id: 2,
      author_id: 3,
      room_id: 4,
      description:
        "После входа в систему не открывается Visual Studio 2022 — окно появляется и сразу закрывается.",
      status: "new",
      priority: "normal",
      ai_summary:
        "Дизайн, PC-01: Visual Studio 2022 завершается сразу после запуска. Требуется проверка журнала событий и целостности установки.",
      ai_advice_shown: false,
      created_at: iso(0, 3),
      updated_at: iso(0, 3),
      workstation_ids: [10],
    },
    {
      id: 3,
      author_id: 2,
      room_id: 5,
      description:
        "После отключения электричества не включаются мониторы на трёх рабочих местах, системные блоки работают.",
      status: "new",
      priority: "critical",
      ai_summary:
        "RoboLab, PC-01, PC-02, PC-03: мониторы не включаются после перепада питания. Требуется диагностика питания и кабелей.",
      ai_advice_shown: false,
      created_at: iso(0, 1),
      updated_at: iso(0, 1),
      workstation_ids: [28, 29, 30],
    },
    {
      id: 4,
      author_id: 3,
      room_id: 6,
      description:
        "Arduino IDE при открытии бесконечно показывает загрузку и не даёт создать новый скетч.",
      status: "in_progress",
      priority: "normal",
      ai_summary:
        "ItGrade, PC-01: Arduino IDE зависает на этапе запуска. Вероятно повреждены пользовательские настройки.",
      ai_advice_shown: false,
      created_at: iso(2, 1),
      updated_at: iso(1, 2),
      workstation_ids: [46],
    },
  ];

  const rooms = buildSeedRooms(now);
  const workstations: StoredWorkstation[] = WORKSTATION_SEEDS.map((seed) => {
    const priorities = tickets
      .filter(
        (ticket) =>
          isTicketOpen(ticket.status) && ticket.workstation_ids.includes(seed.id),
      )
      .map((ticket) => ticket.priority);
    const specs = structuredClone(WORKSTATION_SPEC_PROFILES[seed.specs_profile]);
    // В Конференц-зале и Переговорной нет отдельного преподавательского ПК:
    // не оставляем и упоминание о нём в паспорте железа.
    if (seed.room_id === 10 || seed.room_id === 14) {
      specs.notes = "Конференц-зал, проектор подключён к системе.";
    }
    return {
      id: seed.id,
      room_id: seed.room_id,
      label: seed.label,
      pos_x: seed.pos_x,
      pos_y: seed.pos_y,
      status: deriveWorkstationStatus(priorities),
      qr_token: seed.qr_token,
      api_url: seed.api_url,
      specs,
      created_at: iso(60),
      updated_at: iso(0, 0, 1),
    };
  });

  return {
    schema_version: 3,
    seed_version: 7,
    created_at: now.toISOString(),
    users: [
      {
        id: 1,
        first_name: "Мария",
        last_name: "Орлова",
        role: "admin",
        group_name: null,
        telegram_id: DEMO_MESSENGER_IDS.admin.telegram,
        max_id: DEMO_MESSENGER_IDS.admin.max,
        username: "admin",
        created_at: iso(60),
      },
      {
        id: 2,
        first_name: "Алексей",
        last_name: "Смирнов",
        role: "student",
        group_name: "ИС-21",
        telegram_id: "100200301",
        max_id: null,
        username: "alex_smirnov",
        created_at: iso(45),
      },
      {
        id: 3,
        first_name: "Елена",
        last_name: "Кузнецова",
        role: "teacher",
        group_name: null,
        telegram_id: "100200302",
        max_id: null,
        username: "elena_kuznetsova",
        created_at: iso(44),
      },
    ],
    auth_tokens: [],
    rooms,
    workstations,
    tickets,
    attachments: [],
    prevented_tickets: [
      {
        id: 1,
        author_id: 2,
        room_id: 1,
        workstation_ids: [1],
        ai_summary: "Очистка системного диска C: — проблема решена без заявки.",
        created_at: iso(12),
      },
      {
        id: 2,
        author_id: 3,
        room_id: 2,
        workstation_ids: [5],
        ai_summary: "Перезапуск Visual Studio с очисткой кэша.",
        created_at: iso(11),
      },
      {
        id: 3,
        author_id: 2,
        room_id: 5,
        workstation_ids: [28],
        ai_summary: "Проверка кабеля Ethernet и переподключение адаптера.",
        created_at: iso(9),
      },
      {
        id: 4,
        author_id: 3,
        room_id: 6,
        workstation_ids: [46],
        ai_summary: "Смена источника сигнала на мониторе.",
        created_at: iso(8),
      },
      {
        id: 5,
        author_id: 2,
        room_id: 1,
        workstation_ids: [3],
        ai_summary: "Освобождение места на диске D:.",
        created_at: iso(6),
      },
    ],
    settings: structuredClone(DEFAULT_SYSTEM_SETTINGS),
  };
}
