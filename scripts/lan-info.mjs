#!/usr/bin/env node
/**
 * Показывает адреса, по которым сервис доступен с других компьютеров
 * в локальной сети. Не является заменой HTTPS-настройке для PWA и камеры.
 */

import os from "node:os";

const port = process.env.PORT?.trim() || "3000";
const scheme = process.env.LAN_SCHEME?.trim() || "http";
const interfaces = os.networkInterfaces();

const privatePrefixes = [
  "10.",
  "192.168.",
  ...Array.from({ length: 16 }, (_, index) => `172.${16 + index}.`),
];

const addresses = Object.entries(interfaces)
  .flatMap(([name, items]) =>
    (items ?? [])
      .filter(
        (item) =>
          item &&
          (item.family === "IPv4" || item.family === 4) &&
          !item.internal,
      )
      .map((item) => ({ address: item.address, name })),
  )
  .sort((left, right) => {
    const leftPrivate = privatePrefixes.some((prefix) => left.address.startsWith(prefix));
    const rightPrivate = privatePrefixes.some((prefix) => right.address.startsWith(prefix));
    return Number(rightPrivate) - Number(leftPrivate);
  });

console.log(`\nЛокальные адреса этого компьютера (${scheme}, порт ${port}):\n`);

if (addresses.length === 0) {
  console.log("  Не найдено ни одного активного IPv4-интерфейса.");
} else {
  for (const item of addresses) {
    console.log(`  • ${item.name}: ${scheme}://${item.address}:${port}`);
  }
}

console.log(`
Проверка с другого компьютера:
  ${scheme}://<адрес-выше>:${port}/api/health

Важно:
  • localhost работает только на этом же компьютере.
  • Для камеры и PWA на других ПК нужен HTTPS: обычный http://<IP> браузер
    не считает защищённым контекстом.
  • Подробности — в docs/LAN.md.
`);
