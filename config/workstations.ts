import type { SpecsProfileId } from "@/config/floorplan";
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

/** Сетка 4 × 3: координаты — центры карточек ПК в процентах (0–100). */
export const WORKSTATION_GRID = [
  { x: 15, y: 35 },
  { x: 38.5, y: 35 },
  { x: 61.5, y: 35 },
  { x: 85, y: 35 },
  { x: 15, y: 60 },
  { x: 38.5, y: 60 },
  { x: 61.5, y: 60 },
  { x: 85, y: 60 },
  { x: 15, y: 85 },
  { x: 38.5, y: 85 },
  { x: 61.5, y: 85 },
  { x: 85, y: 85 },
] as const;

const QR_TOKENS: Record<number, string[]> = {
  1: [
    "6ecf955274da6872",
    "4528021aed2738a7",
    "16ac462a7ddbc121",
    "4812a6f35649cadc",
    "53018d8196afa17d",
    "4ba2190abfb206c4",
    "4eb2b771d3b7c445",
    "72aa7fb1cd448aed",
    "4871de7dcf3dbb6c",
    "9ee5d9046bb989fe",
    "1deaeb1c63be0c54",
    "0a1736059f57f904",
  ],
  2: [
    "a9e724d2b1fc1aa1",
    "87885c1958d36655",
    "0b69ecc0075c1db4",
    "3f36a8a16c0fe474",
    "ad7aa3c4a3bf0a04",
    "8ab35f956ab00a26",
    "e27d452049fab0ad",
    "1fcc09b56db341a7",
    "0c9eaeae77cc5582",
    "d3598a8097480273",
    "0037619b9e4ec379",
    "47a30f52527ee020",
  ],
  3: [
    "fdc51e8d5da19eb4",
    "8b0fe53f6f2b119e",
    "ba1ffcb3700f6079",
    "288c794e49923541",
    "8157c8fadd2a8b02",
    "a2a820a4269ef649",
    "7a1351d7dd2d5110",
    "00302f5d6ba14bbc",
    "fd1da638d19b7504",
    "dd54c2f5b05f5a18",
    "51497ebace55d89b",
    "47208dd8c58509c7",
  ],
  4: [
    "b8b2a095ef89319b",
    "fc07ef8d5ad14277",
    "41fee4318fc60f72",
    "d7160e3b4f524a69",
    "8f2fc47d521429b0",
    "f2d9cf5a5a0c37d0",
    "ccff769f6f188eb4",
    "3a2fc5b92a70a121",
    "1592ee9ecf723dc8",
    "879b5255aa28a4b9",
    "ff53dcb806bd33df",
    "942b780e52ae3db1",
  ],
};

const ROOM_SPEC_PROFILE: Record<number, SpecsProfileId> = {
  1: "informatics",
  2: "programming",
  3: "networks",
  4: "robotics",
};

const WORKSTATION_API_BASE = "http://192.168.10.";

/**
 * Сид-набор ПК для мок-режима. В реальном проекте ПК приходят из PostgreSQL
 * (workstations + specs), а этот файл нужен только для локального запуска.
 */
export const WORKSTATION_SEEDS: WorkstationSeed[] = Array.from({ length: 4 }, (_, roomIndex) => {
  const roomId = roomIndex + 1;
  return WORKSTATION_GRID.map((position, pcIndex) => {
    const index = pcIndex + 1;
    return {
      id: roomIndex * 12 + index,
      room_id: roomId,
      label: `PC-${String(index).padStart(2, "0")}`,
      pos_x: position.x,
      pos_y: position.y,
      qr_token: QR_TOKENS[roomId]?.[pcIndex] ?? `${roomId}-${index}`,
      specs_profile: ROOM_SPEC_PROFILE[roomId] ?? "informatics",
      api_url: `${WORKSTATION_API_BASE}${10 + roomIndex * 12 + index}:9100`,
    };
  });
}).flat();
