import { ROOM_LAYOUTS, type SpecsProfileId } from "@/config/floorplan";
import type { WorkstationSpecs } from "@/lib/types";

/**
 * Паспорта ПК. В реальной БД это workstations.specs (JSONB).
 * Заглушка ИИ использует эти данные, чтобы советы были привязаны к железу.
 */
export const WORKSTATION_SPEC_PROFILES: Record<SpecsProfileId, WorkstationSpecs> = {
  informatics: {
    os: "Windows 11 Pro 23H2",
    cpu: "Intel Core i5-12400",
    ram_gb: 16,
    disks: [
      { drive: "C:", model: "NVMe SSD", capacity_gb: 256, free_gb: 9 },
      { drive: "D:", model: "HDD", capacity_gb: 500, free_gb: 312 },
    ],
    monitor: "Dell P2422H",
    software: [
      "Microsoft Office 2021",
      "Visual Studio Code",
      "Python 3.12",
      "Google Chrome",
      "7-Zip",
    ],
    notes: "Учебный класс, проектор подключён к ПК преподавателя.",
  },
  programming: {
    os: "Windows 11 Pro 23H2",
    cpu: "Intel Core i5-13400",
    ram_gb: 32,
    disks: [
      { drive: "C:", model: "NVMe SSD", capacity_gb: 512, free_gb: 86 },
      { drive: "D:", model: "NVMe SSD", capacity_gb: 1024, free_gb: 640 },
    ],
    monitor: "Dell U2722D",
    software: [
      "Visual Studio 2022",
      "JetBrains Rider",
      "Node.js 22",
      "Git",
      "Docker Desktop",
      "Postman",
    ],
    notes: "Лаборатория разработки, доступ к локальному Docker registry.",
  },
  networks: {
    os: "Windows 10 Pro 22H2",
    cpu: "AMD Ryzen 5 5600",
    ram_gb: 16,
    disks: [
      { drive: "C:", model: "SATA SSD", capacity_gb: 480, free_gb: 54 },
      { drive: "D:", model: "HDD", capacity_gb: 1000, free_gb: 480 },
    ],
    monitor: "LG 24MP60G",
    software: [
      "Cisco Packet Tracer",
      "Wireshark",
      "PuTTY",
      "WinBox",
      "VirtualBox",
    ],
    notes: "Класс сетевых технологий, коммутатор стенда в шкафу у входа.",
  },
  robotics: {
    os: "Windows 11 Pro 23H2",
    cpu: "Intel Core i7-12700",
    ram_gb: 32,
    disks: [
      { drive: "C:", model: "NVMe SSD", capacity_gb: 512, free_gb: 160 },
      { drive: "D:", model: "NVMe SSD", capacity_gb: 1024, free_gb: 720 },
    ],
    monitor: "Samsung ViewFinity S6",
    software: [
      "Arduino IDE",
      "ROS 2 (WSL)",
      "Fusion 360",
      "Python 3.12",
      "Cura",
    ],
    notes: "Лаборатория робототехники, рядом 3D-принтер и зарядная станция.",
  },
};

export const SPECS_PROFILE_IDS: readonly SpecsProfileId[] = Object.keys(
  WORKSTATION_SPEC_PROFILES,
) as SpecsProfileId[];

export interface WorkstationSeed {
  id: number;
  room_id: number;
  label: string;
  pos_x: number;
  pos_y: number;
  qr_token: string;
  specs_profile: SpecsProfileId;
  /** Сидовый адрес агента/API; дальше редактируется через админ-панель. */
  api_url: string | null;
}

interface SeedGrid {
  columns: number;
  rows: number;
}

/**
 * Сетка ПК под количество рабочих мест в аудитории.
 * Максимум 5 колонок и 5 рядов — карточки не накладываются друг на друга,
 * верхняя часть поля остаётся свободной под доску/преподавателя.
 */
function seedGrid(count: number): SeedGrid {
  if (count <= 0) return { columns: 0, rows: 0 };
  if (count === 1) return { columns: 1, rows: 1 };
  if (count === 2) return { columns: 2, rows: 1 };
  if (count === 3) return { columns: 3, rows: 1 };
  if (count === 4) return { columns: 2, rows: 2 };
  if (count <= 6) return { columns: 3, rows: 2 };
  if (count <= 9) return { columns: 3, rows: 3 };
  if (count <= 12) return { columns: 4, rows: 3 };
  if (count <= 16) return { columns: 4, rows: 4 };
  if (count <= 20) return { columns: 5, rows: 4 };
  return { columns: 5, rows: 5 };
}

function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

function seedPosition(index: number, grid: SeedGrid): { x: number; y: number } {
  const { columns, rows } = grid;
  const row = Math.floor(index / columns);
  const column = index % columns;
  const x =
    columns <= 1
      ? 50
      : 10 + (column / (columns - 1)) * 80;
  let y: number;
  if (rows <= 1) {
    y = 54;
  } else if (rows === 2) {
    y = row === 0 ? 40 : 68;
  } else {
    y = 24 + (row / (rows - 1)) * 60;
  }
  return { x: roundPercent(x), y: roundPercent(y) };
}

/** Детерминированный 16-символьный QR-токен без серверных зависимостей. */
function seedQrToken(roomId: number, pcNumber: number): string {
  const text = `system-vizor-top:${roomId}:${pcNumber}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ code, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

/**
 * Сид-набор ПК для мок-режима: 16 аудиторий 3-го этажа, всего 211 ПК.
 * В реальном проекте ПК приходят из PostgreSQL (workstations + specs),
 * а этот файл нужен только для локального запуска и первичного сида.
 */
export const WORKSTATION_SEEDS: WorkstationSeed[] = (() => {
  const seeds: WorkstationSeed[] = [];
  let globalIndex = 0;
  for (const room of ROOM_LAYOUTS) {
    const count = room.workstation_count;
    const grid = seedGrid(count);
    for (let index = 0; index < count; index += 1) {
      globalIndex += 1;
      const position = seedPosition(index, grid);
      seeds.push({
        id: globalIndex,
        room_id: room.id,
        label: `PC-${String(index + 1).padStart(2, "0")}`,
        pos_x: position.x,
        pos_y: position.y,
        qr_token: seedQrToken(room.id, index + 1),
        specs_profile: room.specs_profile,
        api_url: `http://pc-${globalIndex}.academy.local:9100`,
      });
    }
  }
  return seeds;
})();

export const WORKSTATION_SEED_TOTAL = WORKSTATION_SEEDS.length;
