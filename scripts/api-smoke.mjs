#!/usr/bin/env node
/**
 * Локальный smoke-тест API.
 *
 * Запуск: npm run smoke (сервер должен быть запущен, MOCK_AUTH_ENABLED=true).
 * Скрипт использует локальный мок-бот и МЕНЯЕТ данные .data/mock-db.json:
 * создаёт пользователя и две заявки в аудитории 1, затем закрывает их.
 * Не запускайте его против реальной БД.
 */

import assert from "node:assert/strict";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

function log(message) {
  console.log(`  ✓ ${message}`);
}

function section(title) {
  console.log(`\n${title}`);
}

function sessionCookie(response) {
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie") ?? ""];
  const cookie = cookies.find((value) => value.startsWith("academy_session="));
  return cookie ? cookie.split(";")[0] : "";
}

async function request(path, init = {}) {
  let response;
  try {
    response = await fetch(`${BASE}${path}`, init);
  } catch (error) {
    throw new Error(
      `Не удалось подключиться к ${BASE}. Сначала запустите сервер (npm run dev или npm run start). ${error instanceof Error ? error.message : ""}`,
    );
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { response, json, text };
}

function asJson(body, cookie) {
  return {
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  };
}

function expectError(result, status, code) {
  assert.equal(result.response.status, status, `expected HTTP ${status}`);
  assert.equal(result.json?.success, false, "expected success:false");
  assert.equal(result.json?.error?.code, code, "unexpected error code");
}

async function loginAsUser() {
  const init = await request("/api/auth/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "telegram" }),
  });
  assert.equal(init.response.status, 200);
  assert.equal(init.json?.success, true);
  const token = init.json.data.token;
  assert.match(init.json.data.code, /^\d{6}$/);
  return { token, provider: "telegram" };
}

async function confirmWithMockBot(auth, asAdmin = false) {
  const confirmed = await request("/api/dev/auth/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: auth.token, as_admin: asAdmin }),
  });
  if (confirmed.response.status === 404) {
    throw new Error(
      "Локальный мок-бот выключен. Включите MOCK_AUTH_ENABLED=true в .env.local и перезапустите сервер.",
    );
  }
  assert.equal(confirmed.response.status, 200, "mock confirm failed");

  const status = await request(
    `/api/auth/status?token=${encodeURIComponent(auth.token)}`,
  );
  assert.equal(status.response.status, 200);
  assert.equal(status.json?.data?.status, "confirmed");
  const cookie = sessionCookie(status.response);
  assert.ok(cookie, "session cookie was not issued");
  return { cookie, user: status.json.data.user };
}

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function makeTicketForm({ roomId, workstationIds, description, priority = "normal", aiSummary = null, adviceShown = false }) {
  const form = new FormData();
  form.append("room_id", String(roomId));
  form.append("workstation_ids", JSON.stringify(workstationIds));
  form.append("description", description);
  form.append("priority", priority);
  form.append("ai_advice_shown", String(adviceShown));
  if (aiSummary) form.append("ai_summary", aiSummary);
  form.append(
    "photos",
    new File([Buffer.from(PNG_1X1, "base64")], "photo.png", { type: "image/png" }),
  );
  return form;
}

async function createTicket(cookie, form) {
  return request("/api/tickets", {
    method: "POST",
    headers: cookie ? { Cookie: cookie } : {},
    body: form,
  });
}

async function main() {
  section("Проверка доступности");
  const health = await request("/api/health");
  assert.equal(health.response.status, 200);
  assert.equal(health.json?.success, true);
  log("GET /api/health");

  const rooms = await request("/api/rooms");
  assert.equal(rooms.response.status, 200);
  assert.ok(rooms.json?.data?.rooms?.length >= 4);
  log("GET /api/rooms — карта доступна");

  const room = await request("/api/rooms/1");
  assert.equal(room.response.status, 200);
  const workstations = room.json.data.workstations;
  assert.ok(workstations.length >= 3);
  const first = workstations[0];
  const qr = await request(
    `/api/workstations/by-qr/${encodeURIComponent(first.qr_token)}`,
  );
  assert.equal(qr.response.status, 200);
  assert.equal(qr.json.data.workstation.id, first.id);
  log("GET /api/rooms/:id и GET /api/workstations/by-qr/:token");

  section("Защита эндпоинтов");
  const unauthTicket = await request("/api/tickets", {
    method: "POST",
    body: new FormData(),
  });
  expectError(unauthTicket, 401, "UNAUTHORIZED");
  log("POST /api/tickets без сессии → 401 Unauthorized");

  const unauthAi = await request("/api/ai/analyze-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room_id: 1, workstation_ids: [first.id], raw_description: "тест" }),
  });
  expectError(unauthAi, 401, "UNAUTHORIZED");
  log("POST /api/ai/analyze-ticket без сессии → 401");

  const initProbe = await request("/api/auth/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "telegram" }),
  });
  const tokens = initProbe.json.data.token;
  const internalProbe = await request("/api/auth/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: tokens,
      provider: "telegram",
      messenger_user_id: "smoke-internal-probe",
    }),
  });
  expectError(internalProbe, 401, "INVALID_API_KEY");
  log("POST /api/auth/confirm без X-Internal-Api-Key → 401");

  section("Авторизация обычного пользователя");
  const auth = await loginAsUser();
  const userSession = await confirmWithMockBot(auth);
  log("init → mock-confirm → статус confirmed + HttpOnly JWT-cookie");

  const profile = await request("/api/users/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: userSession.cookie },
    body: JSON.stringify({
      first_name: "Смоук",
      last_name: "Тестов",
      role: "student",
      group_name: "ТЕСТ-01",
    }),
  });
  assert.equal(profile.response.status, 200);
  log("PATCH /api/users/me — профиль сохранён");

  const me = await request("/api/users/me", {
    headers: { Cookie: userSession.cookie },
  });
  assert.equal(me.response.status, 200);
  assert.equal(me.json.data.id, userSession.user.id);
  assert.equal(me.json.data.role, "student");
  assert.equal(me.json.data.telegram_id, "demo-user-telegram");
  assert.equal(me.json.data.max_id, null);
  log("GET /api/users/me — свой профиль и привязка мессенджеров");

  const forbiddenAdminUsers = await request("/api/admin/users", {
    headers: { Cookie: userSession.cookie },
  });
  expectError(forbiddenAdminUsers, 403, "FORBIDDEN");
  const forbiddenRoomCreate = await request("/api/admin/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: userSession.cookie },
    body: JSON.stringify({
      number: "FORBIDDEN",
      title: "Недоступно",
      floor: 9,
      icon: "code",
      specs_profile: "informatics",
      svg_coords: { x: 3, y: 5, w: 20, h: 20 },
    }),
  });
  expectError(forbiddenRoomCreate, 403, "FORBIDDEN");
  log("админские эндпоинты недоступны обычному пользователю → 403");

  section("AI-заглушка");
  const selfFix = await request("/api/ai/analyze-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: userSession.cookie },
    body: JSON.stringify({
      room_id: 1,
      workstation_ids: [first.id],
      raw_description: "Чёрный экран, мышка светится",
    }),
  });
  assert.equal(selfFix.response.status, 200);
  assert.equal(selfFix.json.action, "self_fix");
  assert.ok(selfFix.json.advice_title);
  assert.ok(selfFix.json.advice_steps.length >= 2);
  assert.ok(selfFix.json.formatted_ticket.summary);
  assert.equal(selfFix.json.success, undefined);
  log("self_fix: ответ — чистый JSON-контракт Qwen");

  const createTicketAi = await request("/api/ai/analyze-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: userSession.cookie },
    body: JSON.stringify({
      room_id: 1,
      workstation_ids: [first.id],
      raw_description: "Не включается монитор",
    }),
  });
  assert.equal(createTicketAi.response.status, 200);
  assert.equal(createTicketAi.json.action, "create_ticket");
  assert.equal(createTicketAi.json.formatted_ticket.priority, "critical");
  log("create_ticket: action и critical priority");

  section("Администратор");
  const adminAuth = await loginAsUser();
  const adminSession = await confirmWithMockBot(adminAuth, true);
  assert.equal(adminSession.user.role, "admin");
  log("мок-вход администратора");

  const adminUsers = await request("/api/admin/users", {
    headers: { Cookie: adminSession.cookie },
  });
  assert.equal(adminUsers.response.status, 200);
  assert.ok(adminUsers.json.data.users.length >= 3);
  log("GET /api/admin/users — список пользователей");

  const roleUpdate = await request(`/api/admin/users/${userSession.user.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
    body: JSON.stringify({ role: "teacher" }),
  });
  assert.equal(roleUpdate.response.status, 200);
  assert.equal(roleUpdate.json.data.role, "teacher");
  await request(`/api/admin/users/${userSession.user.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
    body: JSON.stringify({ role: "student" }),
  });
  log("PATCH /api/admin/users/:id — смена роли");

  const publicSettings = await request("/api/settings/public");
  assert.equal(publicSettings.response.status, 200);
  assert.equal(typeof publicSettings.json.data.room_color.yellow_threshold, "number");
  assert.equal(typeof publicSettings.json.data.room_color.red_threshold, "number");
  const adminSettings = await request("/api/admin/settings", {
    headers: { Cookie: adminSession.cookie },
  });
  assert.equal(adminSettings.response.status, 200);
  assert.equal(adminSettings.json.data.system.project_name, "System Vizor Top");
  const originalSettings = adminSettings.json.data.settings;
  log("настройки: публичные пороги и системная информация");

  const adminStats = await request("/api/admin/stats?days=14", {
    headers: { Cookie: adminSession.cookie },
  });
  assert.equal(adminStats.response.status, 200);
  assert.equal(adminStats.json.data.period.length, 14);
  assert.ok(Array.isArray(adminStats.json.data.by_room));
  log("GET /api/admin/stats — сводка по корпусу и периодам");

  section("Админ CRUD аудиторий и ПК");
  const smokeRoomNumber = `SMOKE-${Date.now().toString().slice(-6)}`;
  const createdRoom = await request("/api/admin/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
    body: JSON.stringify({
      number: smokeRoomNumber,
      title: "Проверочная аудитория",
      floor: 9,
      icon: "code",
      specs_profile: "informatics",
      svg_coords: { x: 3, y: 5, w: 20, h: 20 },
      yellow_threshold: null,
      red_threshold: null,
    }),
  });
  assert.equal(createdRoom.response.status, 201, createdRoom.text);
  const smokeRoomId = createdRoom.json.data.id;
  assert.equal(createdRoom.json.data.title, "Проверочная аудитория");
  log("POST /api/admin/rooms — новая аудитория");

  const smokeStations = [];
  for (let index = 1; index <= 3; index += 1) {
    const createdStation = await request("/api/admin/workstations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
      body: JSON.stringify({
        room_id: smokeRoomId,
        label: `PC-0${index}`,
        pos_x: 20 * index,
        pos_y: 40,
        status: "ok",
        api_url: `192.168.99.${10 + index}:9100`,
      }),
    });
    assert.equal(createdStation.response.status, 201, createdStation.text);
    assert.equal(createdStation.json.data.api_url, `192.168.99.${10 + index}:9100`);
    smokeStations.push(createdStation.json.data);
    const patched = await request(`/api/admin/workstations/${createdStation.json.data.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
      body: JSON.stringify({
        status: "broken",
        api_url: `http://192.168.99.${10 + index}:9100`,
      }),
    });
    assert.equal(patched.response.status, 200, patched.text);
    assert.equal(patched.json.data.status, "broken");
    assert.equal(patched.json.data.api_url, `http://192.168.99.${10 + index}:9100`);
  }
  await request("/api/admin/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
    body: JSON.stringify({
      room_color: {
        yellow_threshold: 1,
        red_threshold: 3,
        critical_forces_red: true,
      },
    }),
  });
  const smokeRoom = await request(`/api/rooms/${smokeRoomId}`);
  assert.equal(smokeRoom.response.status, 200);
  assert.equal(smokeRoom.json.data.workstations.length, 3);
  assert.equal(smokeRoom.json.data.status_color, "red");
  log("POST/PATCH /api/admin/workstations — api_url, статусы и красный цвет аудитории");

  const thresholdUpdate = await request("/api/admin/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
    body: JSON.stringify({
      room_color: {
        yellow_threshold: 1,
        red_threshold: 5,
        critical_forces_red: true,
      },
    }),
  });
  assert.equal(thresholdUpdate.response.status, 200);
  const roomWithThreshold = await request(`/api/rooms/${smokeRoomId}`);
  assert.equal(roomWithThreshold.json.data.status_color, "yellow");
  await request("/api/admin/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
    body: JSON.stringify({
      room_color: originalSettings.room_color,
      ai_analysis_enabled: originalSettings.ai_analysis_enabled,
      map_refresh_seconds: originalSettings.map_refresh_seconds,
    }),
  });
  log("PATCH /api/admin/settings — пороги цветов влияют на карту");

  const removedStation = await request(`/api/admin/workstations/${smokeStations[0].id}`, {
    method: "DELETE",
    headers: { Cookie: adminSession.cookie },
  });
  assert.equal(removedStation.response.status, 200);

  const deleteRoomWithStations = await request(`/api/admin/rooms/${smokeRoomId}`, {
    method: "DELETE",
    headers: { Cookie: adminSession.cookie },
  });
  assert.equal(deleteRoomWithStations.response.status, 200);
  assert.equal(deleteRoomWithStations.json.data.id, smokeRoomId);
  const removedRoom = await request(`/api/rooms/${smokeRoomId}`);
  expectError(removedRoom, 404, "ROOM_NOT_FOUND");
  log("DELETE /api/admin/rooms и /api/admin/workstations — очистка");

  // Приводим аудиторию 1 в исходное зелёное состояние, чтобы проверить
  // пересчёт цвета детерминированно (только локальная мок-БД!).
  const allTickets = await request("/api/tickets", {
    headers: { Cookie: adminSession.cookie },
  });
  assert.equal(allTickets.response.status, 200);
  for (const ticket of allTickets.json.data.tickets) {
    if (ticket.room_id === 1 && ticket.status !== "resolved") {
      const resolved = await request(`/api/tickets/${ticket.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
        body: JSON.stringify({ status: "resolved" }),
      });
      assert.equal(resolved.response.status, 200);
    }
  }
  const cleanRoom = await request("/api/rooms/1");
  assert.equal(cleanRoom.json.data.status_color, "green");
  log("аудитория 1 подготовлена: green");

  section("Заявки, файлы и пересчёт статусов");
  const ticketA = await createTicket(
    userSession.cookie,
    makeTicketForm({
      roomId: 1,
      workstationIds: [first.id],
      description: "Проверка: не сохраняется проект, нет места на диске C:.",
      aiSummary: "Проверочная заявка A",
    }),
  );
  assert.equal(ticketA.response.status, 201, ticketA.text);
  assert.equal(ticketA.json.data.room_status_color, "yellow");
  assert.equal(ticketA.json.data.ticket.attachments.length, 1);
  assert.equal(ticketA.json.data.ticket.status, "new");
  log("POST /api/tickets — multipart, фото сохранено, аудитория yellow");

  const multiPc = workstations.slice(0, 3).map((station) => station.id);
  const formB = makeTicketForm({
    roomId: 1,
    workstationIds: multiPc,
    description: "Проверка порога: не работают три компьютера подряд.",
  });
  formB.delete("photos");
  const ticketB = await createTicket(userSession.cookie, formB);
  assert.equal(ticketB.response.status, 201, ticketB.text);
  assert.equal(ticketB.json.data.room_status_color, "red");
  log("вторая заявка на 3 ПК → аудитория red");

  const invalidFile = await createTicket(
    userSession.cookie,
    (() => {
      const form = makeTicketForm({
        roomId: 1,
        workstationIds: [first.id],
        description: "Проверка валидации типа файла.",
      });
      form.delete("photos");
      form.append(
        "photos",
        new File(["not an image"], "notes.txt", { type: "text/plain" }),
      );
      return form;
    })(),
  );
  expectError(invalidFile, 415, "FILE_TYPE_NOT_ALLOWED");
  log("серверная валидация типа файла → 415");

  const nonAdminPatch = await request(`/api/tickets/${ticketA.json.data.ticket.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: userSession.cookie },
    body: JSON.stringify({ status: "in_progress" }),
  });
  expectError(nonAdminPatch, 403, "FORBIDDEN");
  log("PATCH /api/tickets/:id студентом → 403");

  const nonAdminDelete = await request(`/api/tickets/${ticketA.json.data.ticket.id}`, {
    method: "DELETE",
    headers: { Cookie: userSession.cookie },
  });
  expectError(nonAdminDelete, 403, "FORBIDDEN");
  log("DELETE /api/tickets/:id студентом → 403");

  const myTickets = await request("/api/tickets?scope=mine", {
    headers: { Cookie: userSession.cookie },
  });
  assert.equal(myTickets.response.status, 200);
  assert.ok(
    myTickets.json.data.tickets.some((ticket) => ticket.id === ticketA.json.data.ticket.id),
  );
  assert.ok(
    myTickets.json.data.tickets.every(
      (ticket) => ticket.author_id === userSession.user.id,
    ),
  );
  log("GET /api/tickets?scope=mine — только свои заявки");

  const resolveB = await request(`/api/tickets/${ticketB.json.data.ticket.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
    body: JSON.stringify({ status: "resolved" }),
  });
  assert.equal(resolveB.response.status, 200);
  assert.equal(resolveB.json.data.room_status_color, "yellow");
  log("PATCH → resolved: 3 ПК закрыты, аудитория yellow");

  const resolveA = await request(`/api/tickets/${ticketA.json.data.ticket.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminSession.cookie },
    body: JSON.stringify({ status: "resolved" }),
  });
  assert.equal(resolveA.response.status, 200);
  assert.equal(resolveA.json.data.room_status_color, "green");
  assert.equal(resolveA.json.data.ticket.status, "resolved");
  log("PATCH → resolved: аудитория снова green");

  const removedTicket = await request(`/api/tickets/${ticketA.json.data.ticket.id}`, {
    method: "DELETE",
    headers: { Cookie: adminSession.cookie },
  });
  assert.equal(removedTicket.response.status, 200, removedTicket.text);
  assert.equal(removedTicket.json.data.ticket_id, ticketA.json.data.ticket.id);
  const deletedTicket = await request(`/api/tickets/${ticketA.json.data.ticket.id}`, {
    headers: { Cookie: adminSession.cookie },
  });
  expectError(deletedTicket, 404, "TICKET_NOT_FOUND");
  log("DELETE /api/tickets/:id — удаление заявки и её вложений");

  const missing = await request("/api/workstations/by-qr/does-not-exist");
  expectError(missing, 404, "QR_NOT_FOUND");
  log("неизвестный QR → 404");

  section("Готово");
  console.log("  Smoke-тест API пройден. Локальные данные изменены — при необходимости удалите .data и перезапустите сервер.");
}

main().catch((error) => {
  console.error("\n✗ Smoke-тест не пройден:");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
