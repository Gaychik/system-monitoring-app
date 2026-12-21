import { sleep } from "@/lib/utils";
import { getAiMockDelayMs, getAiMockMode } from "@/lib/server/env";
import type { AiAnalysis, AiTicketDraft, TicketPriority } from "@/lib/types";
import type { AiAnalysisInput } from "@/lib/ai/types";

function pcPrefix(input: AiAnalysisInput): string {
  const labels = input.workstations.map((station) => station.label);
  if (labels.length === 0) {
    return `Аудитория ${input.room.number}, рабочее место не указано`;
  }
  return `Аудитория ${input.room.number}, ПК ${labels.join(", ")}`;
}

function createTicket(
  title: string,
  summary: string,
  priority: TicketPriority,
): AiAnalysis {
  return {
    action: "create_ticket",
    advice_title: title,
    advice_steps: [],
    formatted_ticket: { summary, priority },
  };
}

function selfFix(
  title: string,
  steps: string[],
  summary: string,
): AiAnalysis {
  return {
    action: "self_fix",
    advice_title: title,
    advice_steps: steps.slice(0, 3),
    formatted_ticket: { summary, priority: "normal" },
  };
}

function diskSummary(input: AiAnalysisInput): AiTicketDraft["summary"] {
  const specs = input.workstations[0]?.specs;
  const systemDisk = specs?.disks.find((disk) => disk.drive.toLowerCase().startsWith("c"));
  const dataDisk = specs?.disks.find((disk) => disk.drive.toLowerCase().startsWith("d"));
  const parts = [pcPrefix(input)];
  if (systemDisk) {
    parts.push(
      `системный диск ${systemDisk.drive} переполнен (свободно ${systemDisk.free_gb} ГБ из ${systemDisk.capacity_gb} ГБ)`,
    );
  } else {
    parts.push("недостаточно свободного места на системном диске");
  }
  if (dataDisk) {
    parts.push(`диск ${dataDisk.drive} доступен для сохранения проектов`);
  }
  parts.push("приложение не может сохранить файлы");
  return `${parts.join("; ")}.`;
}

/**
 * Заглушка ИИ-помощника. Детерминированно подбирает сценарий по ключевым словам
 * и паспорту ПК, чтобы фронтенд мог проверить оба ветвления ТЗ без Qwen.
 */
export async function analyzeTicketWithMock(input: AiAnalysisInput): Promise<AiAnalysis> {
  const delay = getAiMockDelayMs();
  if (delay > 0) await sleep(delay);
  if (getAiMockMode() === "error") {
    throw new Error("AI_MOCK_MODE=error");
  }

  const text = input.raw_description.toLowerCase().replaceAll("ё", "е");
  const specs = input.workstations[0]?.specs;
  const prefix = pcPrefix(input);
  const monitor = specs?.monitor;
  const primaryDisk = specs?.disks.find((disk) => disk.drive.toLowerCase().startsWith("d"));
  const systemDisk = specs?.disks.find((disk) => disk.drive.toLowerCase().startsWith("c"));

  // 1. Нехватка места на диске / сохранение файлов.
  if (/(мест|диск|сохран|переполн|storage|disk)/.test(text)) {
    const free = systemDisk ? `${systemDisk.free_gb} ГБ` : "мало";
    const steps: string[] = [];
    if (systemDisk) {
      steps.push(
        `Системный диск ${systemDisk.drive} заполнен: свободно ${free} из ${systemDisk.capacity_gb} ГБ. Очистите корзину и папку «Загрузки».`,
      );
    } else {
      steps.push("Очистите корзину и папку «Загрузки», затем перезапустите программу.");
    }
    if (primaryDisk) {
      steps.push(
        `Сохраните проект в папку ${primaryDisk.drive}\\Projects — на этом ПК свободно ${primaryDisk.free_gb} ГБ.`,
      );
    } else {
      steps.push("Перенесите рабочие файлы на свободный диск или флешку и повторите сохранение.");
    }
    steps.push("Перезапустите программу и попробуйте сохранить проект ещё раз.");
    return selfFix(
      "Системному диску не хватает места",
      steps,
      diskSummary(input),
    );
  }

  // 2. Монитор / чёрный экран.
  if (/(черн(ый|ое) экран|монитор|экран|изображени)/.test(text)) {
    const mouseAlive = /(мыш|светит|подсвет|работает системный блок)/.test(text);
    const noPower = /(не включается|не включ|нет питания|не горит|не реагирует)/.test(text);
    if (noPower && !mouseAlive) {
      return createTicket(
        "Нужна помощь системного администратора",
        `${prefix}: ${monitor ?? "монитор"} не включается. Системный блок работает, требуется диагностика питания и кабеля.`,
        "critical",
      );
    }
    const steps = monitor
      ? [
          `Проверьте кнопку питания на нижней грани монитора ${monitor} — она должна светиться.`,
          "Проверьте, плотно ли вставлен кабель DisplayPort/HDMI с обеих сторон, и переподключите его.",
          "Нажмите кнопку выбора источника на мониторе и выберите DisplayPort или HDMI.",
        ]
      : [
          "Проверьте кнопку питания монитора и индикатор на корпусе.",
          "Переподключите кабель video с обеих сторон.",
          "Переключите источник сигнала на мониторе.",
        ];
    return selfFix(
      "Проверьте питание и кабель монитора",
      steps,
      `${prefix}: нет изображения, системный блок работает. Проверены питание и кабель монитора — проблема сохраняется.`,
    );
  }

  // 3. Сеть.
  if (/(интернет|сет[иь]|wi-?fi|вайфай|ethernet|кабель|подключени)/.test(text)) {
    const roomWide = /(всей аудитории|всех|у всех|всем класс|коммутатор|роутер)/.test(text);
    if (roomWide) {
      return createTicket(
        "Нужна помощь системного администратора",
        `${prefix}: отсутствует сеть у нескольких рабочих мест. Требуется проверка коммутатора, кабельной трассы и DHCP.`,
        "critical",
      );
    }
    return selfFix(
      "Проверьте сетевое подключение",
      [
        "Проверьте, плотно ли вставлен кабель Ethernet в системный блок и в розетку/коммутатор.",
        "В трее нажмите на значок сети и выполните «Диагностика неполадок».",
        "Отключите и снова включите Wi-Fi или сетевой адаптер, затем обновите страницу.",
      ],
      `${prefix}: пропало сетевое подключение на одном рабочем месте. Переподключение кабеля и адаптера не помогло.`,
    );
  }

  // 4. Приложения и ПО.
  if (/(visual studio|vs code|vs 2022|program|приложен|office|arduino|chrome|браузер|программ|вылета|закрывается|зависа|не запуска|не открыва)/.test(text)) {
    const hardCrash = /(вылета|закрывается|не запуска|ошибк|лиценз|поврежд|обновлен)/.test(text);
    const appName = /visual studio/.test(text)
      ? "Visual Studio"
      : /arduino/.test(text)
        ? "Arduino IDE"
        : /chrome|браузер/.test(text)
          ? "браузер"
          : "приложение";
    if (hardCrash) {
      return createTicket(
        "Нужна помощь системного администратора",
        `${prefix}: ${appName} ${/не запуска/.test(text) ? "не запускается" : "завершается с ошибкой сразу после старта"}. Требуется проверка журнала событий и целостности установки.`,
        "normal",
      );
    }
    return selfFix(
      `Перезапустите ${appName} с чистыми настройками`,
      [
        "Полностью закройте приложение, включая фоновые процессы в диспетчере задач.",
        "Запустите его от имени администратора или сбросьте пользовательские настройки приложения.",
        "Проверьте свободное место на диске C: и перезапустите компьютер.",
      ],
      `${prefix}: ${appName} запускается с задержкой или зависает. Перезапуск и сброс настроек не помогли.`,
    );
  }

  // 5. Периферия.
  if (/(мыш|клавиатур|гарнитур|наушник|микрофон)/.test(text)) {
    return selfFix(
      "Проверьте подключение устройства",
      [
        "Отключите устройство и подключите его в соседний USB-порт на задней панели системного блока.",
        "Если устройство беспроводное — замените батарейки или зарядите аккумулятор, затем переподключите приёмник.",
        "Перезагрузите компьютер и проверьте устройство ещё раз.",
      ],
      `${prefix}: периферийное устройство не работает. Переподключение в другой USB-порт и замена питания не помогли.`,
    );
  }

  // 6. Явная аппаратная проблема.
  if (/(не включается|не включ|нет питания|не заряжается|искр|дым|запах|разбит|трещин|залит|сгорел|проектор|принтер|3d-принтер)/.test(text)) {
    const critical = /(не включается|не включ|нет питания|искр|дым|запах|сгорел|залит)/.test(text);
    return createTicket(
      "Нужна помощь системного администратора",
      `${prefix}: ${critical ? "оборудование не включается или имеет признаки повреждения" : "обнаружена неисправность оборудования"}. Требуется физический осмотр и диагностика.`,
      critical ? "critical" : "normal",
    );
  }

  // 7. Неизвестный сценарий — безопаснее передать администратору.
  return createTicket(
    "Нужна помощь системного администратора",
    `${prefix}: ${input.raw_description.trim().replace(/[.!?]+$/, "")}. Требуется диагностика на месте.`,
    "normal",
  );
}
