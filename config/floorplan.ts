import type { RoomIcon, SpecsProfileId, SvgCoords } from "@/lib/types";

export type FloorIcon = RoomIcon;
export type { SpecsProfileId };

export const ROOM_ICONS: readonly FloorIcon[] = ["code", "terminal", "network", "cpu"];

export interface RoomLayout {
  /** ID должен совпадать с rooms.id в БД / сиде. */
  id: number;
  number: string;
  title: string;
  floor: number;
  icon: FloorIcon;
  specs_profile: SpecsProfileId;
  /** Геометрия комнаты в процентах от области схемы (0–100). */
  svg_coords: SvgCoords;
}

export interface FloorLayout {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  /** CSS aspect-ratio области схемы. */
  aspect_ratio: string;
  rooms: RoomLayout[];
}

export interface FloorPlanConfig {
  building: string;
  subtitle: string;
  floors: FloorLayout[];
}

/**
 * Чтобы подставить реальную схему этажа:
 *   1. Поправьте координаты/количество комнат ниже.
 *   2. При необходимости синхронизируйте config/workstations.ts.
 *   3. Компоненты карты менять не нужно — они читают этот конфиг.
 *   4. Это только сид/дефолт: после первого запуска комнаты живут в БД
 *      (в локальном режиме — .data/mock-db.json) и редактируются админом.
 *
 * Координаты — доли в процентах. Комнаты с одинаковым floor
 * автоматически попадают на один этаж.
 */
export const FLOORPLAN: FloorPlanConfig = {
  building: "Главный корпус",
  subtitle: "Учебные классы и лаборатории",
  floors: [
    {
      id: "floor-2",
      number: 2,
      title: "2 этаж",
      subtitle: "Учебный этаж",
      aspect_ratio: "1000 / 720",
      rooms: [
        {
          id: 1,
          number: "201",
          title: "Информатика",
          floor: 2,
          icon: "code",
          specs_profile: "informatics",
          svg_coords: { x: 3, y: 5, w: 43, h: 35 },
        },
        {
          id: 2,
          number: "202",
          title: "Программирование",
          floor: 2,
          icon: "terminal",
          specs_profile: "programming",
          svg_coords: { x: 54, y: 5, w: 43, h: 35 },
        },
        {
          id: 3,
          number: "203",
          title: "Сети и системы",
          floor: 2,
          icon: "network",
          specs_profile: "networks",
          svg_coords: { x: 3, y: 56, w: 43, h: 38 },
        },
        {
          id: 4,
          number: "204",
          title: "Робототехника",
          floor: 2,
          icon: "cpu",
          specs_profile: "robotics",
          svg_coords: { x: 54, y: 56, w: 43, h: 38 },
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
