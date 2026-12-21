import type { RoomIcon, SpecsProfileId, SvgCoords } from "@/lib/types";

export type FloorIcon = RoomIcon;
export type { SpecsProfileId };

export const ROOM_ICONS: readonly FloorIcon[] = ["code", "terminal", "network", "cpu"];

export interface RoomLayout {
  /** ID должен совпадать с rooms.id в БД / сиде. */
  id: number;
  /** Внутренний номер (1–16) для сопоставления; в интерфейсе не показывается. */
  number: string;
  title: string;
  floor: number;
  icon: FloorIcon;
  specs_profile: SpecsProfileId;
  /** Фирменные цвета плашки аудитории: второй цвет можно не задавать (сплошная заливка). */
  brand_color_1: string;
  brand_color_2: string | null;
  /** Сколько ПК создаётся в сиде локальной мок-БД. */
  workstation_count: number;
  /** Геометрия комнаты в процентах от области схемы (0–100). */
  svg_coords: SvgCoords;
}

export type FloorZoneKind =
  | "corridor"
  | "toilet"
  | "entrance"
  | "stairs"
  | "service";

export interface FloorZone {
  id: string;
  kind: FloorZoneKind;
  label: string;
  svg_coords: SvgCoords;
}

export interface FloorLayout {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  /** CSS aspect-ratio области схемы. */
  aspect_ratio: string;
  /** Неинтерактивные зоны этажа: коридоры, туалеты, вход/выход, лестницы. */
  zones: FloorZone[];
  rooms: RoomLayout[];
}

export interface FloorPlanConfig {
  building: string;
  subtitle: string;
  floors: FloorLayout[];
}

/**
 * Реальная схема 3-го этажа (по плану эвакуации колледжа).
 *
 * Геометрия повторяет план: два коридора, туалеты слева и справа,
 * вход/выход справа на уровне коридора, лестницы справа внизу.
 * Нижний ряд намеренно сделан компактнее (высота ≈ 38% вместо 45.5%
 * при более широкой карте), чтобы узкие аудитории не выглядели полосами.
 * Зазоры 0.6% между плашками сохраняют читаемую сетку.
 */
export const FLOORPLAN: FloorPlanConfig = {
  building: "Главный корпус",
  subtitle: "Учебные классы и лаборатории",
  floors: [
    {
      id: "floor-3",
      number: 3,
      title: "3 этаж",
      subtitle: "Учебный этаж",
      aspect_ratio: "1000 / 420",
      zones: [
        {
          id: "corridor-upper",
          kind: "corridor",
          label: "КОРИДОР",
          svg_coords: { x: 3.5, y: 33.2, w: 85, h: 8 },
        },
        {
          id: "corridor-lower",
          kind: "corridor",
          label: "КОРИДОР",
          svg_coords: { x: 10.2, y: 42.4, w: 18.6, h: 8 },
        },
        {
          id: "toilets-left",
          kind: "toilet",
          label: "Туалеты",
          svg_coords: { x: 3.5, y: 42.4, w: 6.1, h: 8 },
        },
        {
          id: "toilets-right",
          kind: "toilet",
          label: "Туалеты",
          svg_coords: { x: 89.2, y: 5, w: 7.3, h: 27 },
        },
        {
          id: "entrance",
          kind: "entrance",
          label: "Вход / Выход",
          svg_coords: { x: 89.2, y: 33.2, w: 7.3, h: 8 },
        },
        {
          id: "stairs",
          kind: "stairs",
          label: "Лестницы",
          svg_coords: { x: 89.2, y: 42.4, w: 7.3, h: 16 },
        },
      ],
      rooms: [
        {
          id: 1,
          number: "1",
          title: "Учебка",
          floor: 3,
          icon: "code",
          specs_profile: "informatics",
          brand_color_1: "#f2f2ef",
          brand_color_2: null,
          workstation_count: 4,
          svg_coords: { x: 89.2, y: 59.6, w: 7.3, h: 20.9 },
        },
        {
          id: 2,
          number: "2",
          title: "Приёмная",
          floor: 3,
          icon: "network",
          specs_profile: "informatics",
          brand_color_1: "#1b1c1f",
          brand_color_2: "#f2f2ef",
          workstation_count: 3,
          svg_coords: { x: 77.2, y: 5, w: 11.3, h: 27 },
        },
        {
          id: 3,
          number: "3",
          title: "Учебная часть",
          floor: 3,
          icon: "network",
          specs_profile: "informatics",
          brand_color_1: "#f2f2ef",
          brand_color_2: null,
          workstation_count: 2,
          svg_coords: { x: 79.4, y: 42.4, w: 8.5, h: 38.1 },
        },
        {
          id: 4,
          number: "4",
          title: "Дизайн",
          floor: 3,
          icon: "code",
          specs_profile: "programming",
          brand_color_1: "#e9a6b8",
          brand_color_2: "#f2f2ef",
          workstation_count: 18,
          svg_coords: { x: 61.1, y: 5, w: 15.5, h: 27 },
        },
        {
          id: 5,
          number: "5",
          title: "RoboLab",
          floor: 3,
          icon: "cpu",
          specs_profile: "robotics",
          brand_color_1: "#3f8f5f",
          brand_color_2: "#1b1c1f",
          workstation_count: 18,
          svg_coords: { x: 68.2, y: 42.4, w: 10.6, h: 38.1 },
        },
        {
          id: 6,
          number: "6",
          title: "ItGrade",
          floor: 3,
          icon: "terminal",
          specs_profile: "programming",
          brand_color_1: "#6f4e37",
          brand_color_2: "#1b1c1f",
          workstation_count: 18,
          svg_coords: { x: 47.9, y: 5, w: 12.6, h: 27 },
        },
        {
          id: 7,
          number: "7",
          title: "WhisperArts",
          floor: 3,
          icon: "code",
          specs_profile: "programming",
          brand_color_1: "#3f6fa8",
          brand_color_2: "#1b1c1f",
          workstation_count: 18,
          svg_coords: { x: 59.1, y: 42.4, w: 8.5, h: 38.1 },
        },
        {
          id: 8,
          number: "8",
          title: "Kyberhub",
          floor: 3,
          icon: "network",
          specs_profile: "networks",
          brand_color_1: "#9aa0aa",
          brand_color_2: "#c0504d",
          workstation_count: 23,
          svg_coords: { x: 34.7, y: 5, w: 12.6, h: 27 },
        },
        {
          id: 9,
          number: "9",
          title: "WebCanape",
          floor: 3,
          icon: "code",
          specs_profile: "programming",
          brand_color_1: "#e2bd45",
          brand_color_2: "#c0504d",
          workstation_count: 17,
          svg_coords: { x: 49.5, y: 42.4, w: 9, h: 38.1 },
        },
        {
          id: 10,
          number: "10",
          title: "Конференц Зал",
          floor: 3,
          icon: "network",
          specs_profile: "informatics",
          brand_color_1: "#f2f2ef",
          brand_color_2: "#c0504d",
          workstation_count: 1,
          svg_coords: { x: 18.6, y: 5, w: 15.5, h: 27 },
        },
        {
          id: 11,
          number: "11",
          title: "Цифра",
          floor: 3,
          icon: "terminal",
          specs_profile: "informatics",
          brand_color_1: "#f2f2ef",
          brand_color_2: "#3f8f5f",
          workstation_count: 17,
          svg_coords: { x: 39.9, y: 42.4, w: 9, h: 38.1 },
        },
        {
          id: 12,
          number: "12",
          title: "BrandLab",
          floor: 3,
          icon: "code",
          specs_profile: "programming",
          brand_color_1: "#c0504d",
          brand_color_2: "#f2f2ef",
          workstation_count: 17,
          svg_coords: { x: 3.5, y: 5, w: 14.5, h: 14 },
        },
        {
          id: 13,
          number: "13",
          title: "Ediweb",
          floor: 3,
          icon: "code",
          specs_profile: "programming",
          brand_color_1: "#83c5df",
          brand_color_2: "#9aa0aa",
          workstation_count: 17,
          svg_coords: { x: 3.5, y: 19.6, w: 14.5, h: 12.4 },
        },
        {
          id: 14,
          number: "14",
          title: "Переговорная",
          floor: 3,
          icon: "network",
          specs_profile: "informatics",
          brand_color_1: "#e6e1d8",
          brand_color_2: "#cfc9bd",
          workstation_count: 0,
          svg_coords: { x: 29.8, y: 42.4, w: 9.5, h: 38.1 },
        },
        {
          id: 15,
          number: "15",
          title: "Coala",
          floor: 3,
          icon: "code",
          specs_profile: "programming",
          brand_color_1: "#f2f2ef",
          brand_color_2: null,
          workstation_count: 19,
          svg_coords: { x: 17.7, y: 51.6, w: 11.5, h: 28.9 },
        },
        {
          id: 16,
          number: "16",
          title: "Top",
          floor: 3,
          icon: "terminal",
          specs_profile: "programming",
          brand_color_1: "#f2f2ef",
          brand_color_2: "#e28a3d",
          workstation_count: 19,
          svg_coords: { x: 3.5, y: 51.6, w: 13.6, h: 28.9 },
        },
      ],
    },
  ],
};

export const FLOOR_BY_ROOM_NUMBER = new Map(
  FLOORPLAN.floors.flatMap((floor) =>
    floor.rooms.map((room) => [room.number, { floor, room }] as const),
  ),
);

export const ROOM_LAYOUTS = FLOORPLAN.floors.flatMap((floor) => floor.rooms);

export const FLOOR_ZONES = FLOORPLAN.floors.flatMap((floor) => floor.zones);
