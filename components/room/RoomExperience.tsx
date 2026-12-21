"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { AiAdviceModal } from "@/components/room/AiAdviceModal";
import { FileAttachments } from "@/components/room/FileAttachments";
import { RoomPlan } from "@/components/room/RoomPlan";
import { SolvedPanel, TicketSuccessPanel } from "@/components/room/TicketOutcome";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { ApiClientError, apiRaw, apiRequest } from "@/lib/client/api";
import { uploadTicket } from "@/lib/client/upload";
import { useTicketFiles } from "@/lib/client/useTicketFiles";
import { roomColorLabel } from "@/lib/domain/status";
import type {
  AiAnalysis,
  RoomDetail,
  RoomColor,
  SystemSettings,
  TicketCreateResult,
} from "@/lib/types";
import { cn, plural } from "@/lib/utils";

interface RoomExperienceProps {
  roomId: number;
  initialWorkstationId: number | null;
}

type Phase = "idle" | "analyzing" | "submitting" | "success" | "solved";

const QUICK_EXAMPLES = [
  "Чёрный экран, мышка светится",
  "Не сохраняется проект, пишет что нет места",
  "Не запускается Arduino IDE",
  "Не включается монитор",
];

const STATUS_PILL: Record<RoomColor, string> = {
  green: "bg-green-soft text-green",
  yellow: "bg-amber-soft text-amber",
  red: "bg-red-soft text-red",
};

function RoomSkeleton() {
  return (
    <main className="container-app pb-12 pt-6">
      <div className="skeleton h-4 w-24" />
      <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="skeleton h-3 w-24" />
          <div className="mt-3 skeleton h-12 w-72 max-w-[80vw]" />
          <div className="mt-3 skeleton h-4 w-56" />
        </div>
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,0.92fr)]">
        <div className="panel p-5">
          <div className="skeleton h-6 w-40" />
          <div className="skeleton mt-4 aspect-[5/4] w-full rounded-lg" />
          <div className="skeleton mt-4 h-14 w-full" />
        </div>
        <div className="panel p-6">
          <div className="skeleton h-3 w-20" />
          <div className="skeleton mt-3 h-8 w-56" />
          <div className="skeleton mt-6 h-12 w-full" />
          <div className="skeleton mt-5 h-28 w-full" />
          <div className="skeleton mt-5 h-24 w-full" />
          <div className="skeleton mt-6 h-[52px] w-full" />
        </div>
      </div>
    </main>
  );
}

export function RoomExperience({ roomId, initialWorkstationId }: RoomExperienceProps) {
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aiEnabled, setAiEnabled] = useState(true);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [roomWide, setRoomWide] = useState(false);
  const [qrPickedLabel, setQrPickedLabel] = useState<string | null>(null);
  const initialAppliedRef = useRef(false);

  const [description, setDescription] = useState("");
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);

  const files = useTicketFiles();

  const [phase, setPhase] = useState<Phase>("idle");
  const [ai, setAi] = useState<AiAnalysis | null>(null);
  const [adviceOpen, setAdviceOpen] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [result, setResult] = useState<TicketCreateResult | null>(null);

  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const planRef = useRef<HTMLDivElement>(null);
  const analysisLockRef = useRef(false);
  const submitLockRef = useRef(false);

  const loadRoom = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const nextRoom = await apiRequest<RoomDetail>(`/api/rooms/${roomId}`, {
          cache: "no-store",
        });
        setRoom(nextRoom);
        setSelectedIds((current) =>
          current.filter((id) =>
            nextRoom.workstations.some((station) => station.id === id),
          ),
        );
        if (!initialAppliedRef.current) {
          initialAppliedRef.current = true;
          if (initialWorkstationId) {
            const found = nextRoom.workstations.find(
              (station) => station.id === initialWorkstationId,
            );
            if (found) {
              setSelectedIds([found.id]);
              setRoomWide(false);
              setQrPickedLabel(found.label);
            }
          }
        }
        setLoadError(null);
      } catch (error) {
        if (!silent) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Не удалось загрузить аудиторию.",
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [roomId, initialWorkstationId],
  );

  useEffect(() => {
    void loadRoom();
  }, [loadRoom]);

  useEffect(() => {
    void apiRequest<SystemSettings>("/api/settings/public", { cache: "no-store" })
      .then((settings) => setAiEnabled(settings.ai_analysis_enabled))
      .catch(() => undefined);
  }, []);

  const planLocked =
    phase === "analyzing" ||
    phase === "submitting" ||
    phase === "success" ||
    phase === "solved" ||
    adviceOpen;
  const formLocked = phase !== "idle" || adviceOpen;

  const selectedStations =
    room?.workstations.filter((station) => selectedIds.includes(station.id)) ?? [];
  const canSubmit =
    description.trim().length >= 5 && (roomWide || selectedIds.length > 0);
  const planInfo =
    phase === "analyzing"
      ? "ИИ проверяет описание…"
      : phase === "submitting"
        ? "Отправляем заявку администратору…"
        : phase === "success"
          ? "Заявка создана. Для новой заявки нажмите «Новая заявка»."
          : phase === "solved"
            ? "Проблема решена без заявки."
            : adviceOpen
              ? "Выберите действие в карточке совета ИИ."
              : roomWide
                ? "Заявка будет создана на всю аудиторию."
                : selectedIds.length > 0
                  ? `Выбрано: ${selectedIds.length} ${plural(selectedIds.length, "компьютер", "компьютера", "компьютеров")}.`
                  : "ПК не выбран. Можно описать проблему всей аудитории.";

  const changeDescription = (value: string) => {
    setDescription(value);
    if (descriptionError) setDescriptionError(null);
    if (submitError) setSubmitError(null);
    if (analysisError) setAnalysisError(null);
  };

  const toggleWorkstation = (workstationId: number) => {
    if (planLocked) return;
    setRoomWide(false);
    setSelectionError(null);
    setSubmitError(null);
    setQrPickedLabel(null);
    setSelectedIds((current) =>
      current.includes(workstationId)
        ? current.filter((id) => id !== workstationId)
        : [...current, workstationId],
    );
  };

  const clearSelection = () => {
    if (planLocked) return;
    setSelectedIds([]);
    setRoomWide(false);
    setSelectionError(null);
    setSubmitError(null);
    setQrPickedLabel(null);
  };

  const toggleRoomWide = () => {
    if (planLocked) return;
    const next = !roomWide;
    setRoomWide(next);
    if (next) setSelectedIds([]);
    setSelectionError(null);
    setSubmitError(null);
    setQrPickedLabel(null);
  };

  const applyDescriptionExample = (value: string) => {
    changeDescription(value);
    descriptionRef.current?.focus();
  };

  const handleSuccess = (data: TicketCreateResult) => {
    setResult(data);
    setPhase("success");
    setAdviceOpen(false);
    setAi(null);
    setUploadProgress(null);
    setSubmitError(null);
    setAnalysisError(null);
    setDescriptionError(null);
    setSelectionError(null);
    files.clearFiles();
    setDescription("");
    setSelectedIds([]);
    setRoomWide(false);
    setQrPickedLabel(null);
    void loadRoom(true);
  };

  const buildFormData = (analysis: AiAnalysis | null, adviceShown: boolean) => {
    if (!room) return null;
    const formData = new FormData();
    formData.append("room_id", String(room.id));
    formData.append(
      "workstation_ids",
      JSON.stringify(roomWide ? [] : selectedIds),
    );
    formData.append("description", description.trim());
    formData.append("priority", analysis?.formatted_ticket.priority ?? "normal");
    if (analysis) {
      formData.append("ai_summary", analysis.formatted_ticket.summary);
    }
    formData.append("ai_advice_shown", String(adviceShown));
    files.photos.forEach((photo) => {
      formData.append("photos", photo.file, photo.file.name);
    });
    if (files.video) {
      formData.append("video", files.video.file, files.video.file.name);
    }
    return formData;
  };

  const submitTicket = async (
    analysis: AiAnalysis | null,
    adviceShown: boolean,
    origin: "form" | "advice",
  ) => {
    if (submitLockRef.current || !room) return;
    const formData = buildFormData(analysis, adviceShown);
    if (!formData) return;
    submitLockRef.current = true;
    setPhase("submitting");
    setSubmitError(null);
    setUploadProgress(0);
    try {
      const data = await uploadTicket(formData, (percent) => {
        setUploadProgress(percent);
      });
      submitLockRef.current = false;
      handleSuccess(data);
    } catch (error) {
      submitLockRef.current = false;
      setUploadProgress(null);
      setPhase("idle");
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Не удалось отправить заявку. Попробуйте ещё раз.",
      );
      if (origin === "form" && analysis) {
        setAi(null);
      }
    }
  };

  const submitWithoutAi = async () => {
    await submitTicket(null, false, "form");
  };

  const runAnalysis = async () => {
    if (analysisLockRef.current || !room) return;
    analysisLockRef.current = true;
    setPhase("analyzing");
    setAnalysisError(null);
    setSubmitError(null);
    setDescriptionError(null);
    setSelectionError(null);
    try {
      const analysis = await apiRaw<AiAnalysis>("/api/ai/analyze-ticket", {
        method: "POST",
        body: JSON.stringify({
          room_id: room.id,
          workstation_ids: roomWide ? [] : selectedIds,
          raw_description: description.trim(),
        }),
      });
      setAi(analysis);
      if (analysis.action === "self_fix") {
        setPhase("idle");
        setAdviceOpen(true);
      } else {
        await submitTicket(analysis, false, "form");
      }
    } catch (error) {
      setPhase("idle");
      setAnalysisError(
        error instanceof ApiClientError && error.code === "UNAUTHORIZED"
          ? "Сессия истекла. Обновите страницу и войдите снова — черновик сохранится в форме."
          : error instanceof Error
            ? error.message
            : "ИИ-помощник временно недоступен.",
      );
    } finally {
      analysisLockRef.current = false;
    }
  };

  const validateAndContinue = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (formLocked) return;
    let valid = true;
    if (description.trim().length < 5) {
      setDescriptionError("Опишите проблему хотя бы в паре слов (минимум 5 символов).");
      valid = false;
    }
    if (!roomWide && selectedIds.length === 0) {
      setSelectionError("Выберите хотя бы один ПК на схеме или отметьте «проблема не с конкретным ПК».");
      planRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      valid = false;
    }
    if (!valid) {
      if (description.trim().length < 5) descriptionRef.current?.focus();
      return;
    }
    if (!aiEnabled || analysisError) {
      void submitWithoutAi();
    } else {
      void runAnalysis();
    }
  };

  const handleSolved = () => {
    if (!room || !ai || phase === "submitting") return;
    const workstationIds = roomWide ? [] : selectedIds;
    const summary = ai.formatted_ticket.summary;
    setAdviceOpen(false);
    setPhase("solved");
    setAi(null);
    setUploadProgress(null);
    setSubmitError(null);
    setAnalysisError(null);
    files.clearFiles();
    setDescription("");
    setSelectedIds([]);
    setRoomWide(false);
    setQrPickedLabel(null);
    setDescriptionError(null);
    setSelectionError(null);
    void apiRequest("/api/tickets/prevented", {
      method: "POST",
      body: JSON.stringify({
        room_id: room.id,
        workstation_ids: workstationIds,
        ai_summary: summary,
      }),
    }).catch(() => undefined);
  };

  const closeAdvice = () => {
    if (phase === "submitting") return;
    setAdviceOpen(false);
    setAi(null);
    setSubmitError(null);
  };

  const startNew = () => {
    setPhase("idle");
    setResult(null);
    setAi(null);
    setAdviceOpen(false);
    setAnalysisError(null);
    setSubmitError(null);
    setDescriptionError(null);
    setSelectionError(null);
    setUploadProgress(null);
    setDescription("");
    setSelectedIds([]);
    setRoomWide(false);
    setQrPickedLabel(null);
    files.clearFiles();
    void loadRoom(true);
  };

  if (loading && !room) return <RoomSkeleton />;

  if (loadError && !room) {
    return (
      <main className="container-app pb-14 pt-6">
        <Link
          href="/map"
          className="inline-flex items-center gap-2 text-[12px] font-semibold text-muted transition hover:text-ink"
        >
          <Icon name="arrowLeft" size={15} />
          К карте
        </Link>
        <div className="mt-5">
          <EmptyState
            icon="alertTriangle"
            tone="danger"
            title="Аудитория не загрузилась"
            description={loadError}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadRoom()}
                  className="btn-primary"
                >
                  <Icon name="refresh" size={16} />
                  Повторить
                </button>
                <Link href="/map" className="btn-outline">
                  Вернуться к карте
                </Link>
              </div>
            }
          />
        </div>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="container-app pb-14 pt-6">
        <div className="mt-5">
          <EmptyState
            icon="map"
            title="Аудитория не найдена"
            description="Возможно, схема этажа изменилась. Вернитесь к карте и выберите аудиторию."
            action={
              <Link href="/map" className="btn-primary">
                <Icon name="map" size={16} />
                К карте
              </Link>
            }
          />
        </div>
      </main>
    );
  }

  const stationWord = plural(room.total_workstations, "компьютер", "компьютера", "компьютеров");
  return (
    <main className="container-app pb-14 pt-6">
      <Link
        href="/map"
        className="inline-flex items-center gap-2 text-[12px] font-semibold text-muted transition hover:text-ink"
      >
        <Icon name="arrowLeft" size={15} />
        К карте
      </Link>

      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">
            <Icon name="monitor" size={14} />
            Рабочее место
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[36px] font-bold leading-[1.05] tracking-[-0.02em] text-ink sm:text-[46px] xl:text-[52px]">
              {room.title}
            </h1>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold",
                STATUS_PILL[room.status_color],
              )}
            >
              <span className="size-1.5 rounded-full bg-current" />
              {roomColorLabel(room.status_color)}
            </span>
          </div>
          <p className="mt-2 text-[13px] text-muted">
            {room.title}
            {" · "}
            {room.total_workstations} {stationWord}
            {" · "}
            {room.floor} этаж
          </p>
        </div>
        <div className="hidden items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-[12px] text-muted shadow-sm sm:flex">
          <Icon name="info" size={15} />
          {room.open_tickets_count > 0
            ? `Открытых заявок по аудитории: ${room.open_tickets_count}`
            : "Открытых заявок по аудитории нет"}
        </div>
      </div>

      {qrPickedLabel && (
        <div className="mt-4 flex animate-fade-up items-center gap-2.5 rounded-2xl border border-brand/15 bg-brand-soft/70 px-3.5 py-3 text-[12px] leading-5 text-brand-ink">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface text-brand">
            <Icon name="qr" size={15} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-bold">{qrPickedLabel}</span> выбран по QR-коду с
            монитора.
          </span>
          <button
            type="button"
            onClick={() => setQrPickedLabel(null)}
            className="icon-button size-7 rounded-lg"
            aria-label="Скрыть подсказку"
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      )}

      <div className="mt-6 grid animate-fade-up gap-5 lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,0.92fr)]">
        <section
          ref={planRef}
          className="panel min-w-0 p-3 sm:p-5 lg:sticky lg:top-[94px] lg:self-start"
          aria-label="Схема класса"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 px-1.5 pb-4 pt-1.5 sm:px-2">
            <div>
              <p className="eyebrow">
                <Icon name="grid" size={14} />
                Схема класса
              </p>
              <h2 className="mt-1.5 font-display text-[24px] font-bold tracking-[-0.01em] text-ink sm:text-[27px]">
                Выберите компьютеры
              </h2>
              <p className="mt-0.5 text-[12px] text-muted">
                Нажмите на один или несколько ПК — они подсветятся.
              </p>
            </div>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                disabled={planLocked}
                className="btn-ghost h-9 px-3 text-[11px] text-muted"
              >
                <Icon name="x" size={14} />
                Снять выбор
              </button>
            )}
          </div>

          <RoomPlan
            workstations={room.workstations}
            selectedIds={selectedIds}
            disabled={planLocked}
            showTeacherDesk={room.id !== 10 && room.id !== 14}
            onToggle={toggleWorkstation}
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/[0.05] bg-paper/70 p-3">
            <div className="flex min-w-0 items-start gap-2 text-[12px] leading-5 text-muted">
              <Icon
                name={
                  phase === "success"
                    ? "checkCircle"
                    : roomWide
                      ? "monitor"
                      : selectedIds.length > 0
                        ? "checkCircle"
                        : "info"
                }
                size={16}
                className="mt-0.5 shrink-0 text-brand"
              />
              <span>{planInfo}</span>
            </div>
            {!planLocked && (
              <button
                type="button"
                onClick={toggleRoomWide}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-bold transition",
                  roomWide
                    ? "bg-brand-solid text-white"
                  : "text-brand hover:bg-brand-soft",
                )}
              >
                <Icon name={roomWide ? "monitor" : "clipboard"} size={14} />
                {roomWide ? "Вернуться к выбору ПК" : "Проблема не с конкретным ПК?"}
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-green" />
              Исправен
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-amber" />
              Есть заявка
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-red" />
              Требует внимания
            </span>
          </div>
        </section>

        <section
          className="panel min-w-0 p-5 sm:p-6 lg:self-start lg:p-7"
          aria-label="Форма заявки"
        >
          {phase === "success" && result ? (
            <TicketSuccessPanel result={result} onNew={startNew} />
          ) : phase === "solved" ? (
            <SolvedPanel onNew={startNew} />
          ) : (
            <form onSubmit={validateAndContinue} noValidate>
              <p className="eyebrow">
                <Icon name="clipboard" size={14} />
                Новая заявка
              </p>
              <h2 className="mt-1.5 font-display text-[26px] font-bold tracking-[-0.01em] text-ink sm:text-[30px]">
                Опишите проблему
              </h2>
              <p className="mt-1.5 text-[13px] leading-5 text-muted">
                Чем точнее описание, тем быстрее администратор поможет.
              </p>

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-[13px] font-semibold text-ink-soft">
                    Компьютеры
                  </span>
                  {selectedStations.length > 0 && !roomWide && (
                    <span className="font-mono text-[10px] text-muted">
                      {selectedStations.length} из {room.total_workstations}
                    </span>
                  )}
                </div>
                {roomWide ? (
                  <div className="flex items-center gap-2 rounded-2xl border border-brand/15 bg-brand-soft/60 px-3.5 py-3">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-surface text-brand">
                      <Icon name="monitor" size={15} />
                    </span>
                    <span className="text-[12px] font-bold text-brand-ink">
                      Вся аудитория «{room.title}»
                    </span>
                    <button
                      type="button"
                      onClick={toggleRoomWide}
                      disabled={planLocked}
                      className="ml-auto icon-button size-7 rounded-lg text-brand"
                      aria-label="Убрать выбор всей аудитории"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ) : selectedStations.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedStations.map((station) => (
                      <span
                        key={station.id}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-brand/15 bg-brand-soft/65 py-1.5 pl-2.5 pr-1.5 font-mono text-[11px] font-semibold text-brand-ink"
                      >
                        {station.label}
                        <button
                          type="button"
                          onClick={() => toggleWorkstation(station.id)}
                          disabled={planLocked}
                          aria-label={`Убрать ${station.label}`}
                          className="flex size-5 items-center justify-center rounded-md text-brand/60 transition hover:bg-surface hover:text-brand disabled:opacity-40"
                        >
                          <Icon name="x" size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <div
                    className={cn(
                      "flex items-center gap-2.5 rounded-2xl border border-dashed px-3.5 py-3 text-[12px] leading-5",
                      selectionError
                        ? "border-red/30 bg-red-soft/60 text-red"
                        : "border-ink/[0.12] bg-cream/50 text-muted",
                    )}
                  >
                    <Icon name="monitor" size={16} className="shrink-0" />
                    Выберите ПК на схеме. Если проблема не связана с
                    компьютером, отметьте «Проблема не с конкретным ПК?».
                  </div>
                )}
                {selectionError && (
                  <p role="alert" className="mt-2 text-[12px] text-red">
                    {selectionError}
                  </p>
                )}
              </div>

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label htmlFor="description" className="text-[13px] font-semibold text-ink-soft">
                    Что случилось?
                  </label>
                  <span className="font-mono text-[10px] text-muted">
                    {description.length}/1000
                  </span>
                </div>
                <textarea
                  id="description"
                  ref={descriptionRef}
                  value={description}
                  onChange={(event) => changeDescription(event.target.value)}
                  rows={5}
                  maxLength={1000}
                  disabled={formLocked}
                  placeholder="Например: после включения чёрный экран, но мышка светится. Или: не сохраняется проект, пишет, что нет места на диске."
                  className="field-input min-h-[128px] resize-y leading-6 disabled:opacity-60"
                  aria-invalid={Boolean(descriptionError)}
                  aria-describedby="description-error"
                />
                {descriptionError && (
                  <p id="description-error" role="alert" className="mt-2 text-[12px] text-red">
                    {descriptionError}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                    <Icon name="bolt" size={13} />
                    Примеры:
                  </span>
                  {QUICK_EXAMPLES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => applyDescriptionExample(example)}
                      disabled={formLocked}
                      className="rounded-full border border-ink/[0.08] bg-cream px-2.5 py-1 text-[10px] font-semibold text-ink-soft/70 transition hover:border-brand/25 hover:bg-brand-soft hover:text-brand disabled:opacity-40"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5">
                <FileAttachments
                  photos={files.photos}
                  video={files.video}
                  error={files.fileError}
                  disabled={formLocked}
                  onAddPhotos={files.addPhotos}
                  onAddVideo={files.addVideo}
                  onRemovePhoto={files.removePhoto}
                  onRemoveVideo={files.removeVideo}
                  onClearError={files.clearFileError}
                />
              </div>

              {!analysisError && (
                <div className="mt-5 flex items-start gap-2.5 rounded-2xl bg-brand-soft/55 p-3.5 text-[12px] leading-5 text-brand-ink/80">
                  <Icon name="info" size={16} className="mt-0.5 shrink-0 text-brand" />
                  <p>
                    {aiEnabled ? (
                      <>
                        <span className="font-bold">ИИ-помощник</span> проверит
                        проблему и, возможно, предложит решение за минуту. Если
                        оно не поможет, заявка сразу уйдёт администратору.
                      </>
                    ) : (
                      <>
                        <span className="font-bold">ИИ-помощник отключён</span>{" "}
                        администратором. Заявка сразу уйдёт администратору.
                      </>
                    )}
                  </p>
                </div>
              )}

              {analysisError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber/25 bg-amber-soft px-3.5 py-3 text-[12px] leading-5 text-ink-soft"
                >
                  <Icon name="alertTriangle" size={17} className="mt-0.5 shrink-0 text-amber" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-ink">ИИ-помощник не ответил</p>
                    <p className="mt-0.5 text-ink-soft/70">{analysisError}</p>
                    <button
                      type="button"
                      onClick={() => setAnalysisError(null)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-brand hover:underline"
                    >
                      <Icon name="refresh" size={12} />
                      Попробовать ИИ снова
                    </button>
                  </div>
                </div>
              )}

              {submitError && !adviceOpen && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-2xl border border-red/20 bg-red-soft px-3.5 py-3 text-[12px] leading-5 text-red"
                >
                  <Icon name="alertCircle" size={16} className="mt-0.5 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={formLocked || !canSubmit}
                className="btn-brand mt-5 h-12 w-full text-[14px]"
              >
                {phase === "analyzing" ? (
                  <>
                    <Spinner size={17} />
                    ИИ изучает проблему…
                  </>
                ) : phase === "submitting" ? (
                  <>
                    <Spinner size={17} />
                    {uploadProgress !== null && uploadProgress > 0 && uploadProgress < 100
                      ? `Загружаем ${uploadProgress}%`
                      : "Отправляем заявку…"}
                  </>
                ) : analysisError ? (
                  <>
                    <Icon name="send" size={16} />
                    Отправить заявку без ИИ
                  </>
                ) : (
                  <>
                    <Icon name="send" size={16} />
                    {aiEnabled ? "Продолжить" : "Отправить заявку"}
                    <Icon name="arrowRight" size={17} className="ml-auto opacity-70" />
                  </>
                )}
              </button>

              <p className="mt-3 text-center text-[11px] leading-4 text-muted">
                {roomWide || selectedIds.length > 0
                  ? description.trim().length >= 5
                    ? analysisError
                      ? "ИИ недоступен — заявка будет отправлена администратору без анализа."
                      : aiEnabled
                        ? "Сначала проверим, можно ли решить проблему без заявки."
                        : "ИИ-помощник отключён — заявка уйдёт администратору."
                    : "Опишите проблему, чтобы продолжить."
                  : "Сначала выберите ПК на схеме или отметьте проблему со всей аудиторией."}
              </p>
            </form>
          )}
        </section>
      </div>

      <AiAdviceModal
        open={adviceOpen && ai?.action === "self_fix"}
        analysis={ai?.action === "self_fix" ? ai : null}
        busy={phase === "submitting"}
        progress={uploadProgress}
        error={submitError}
        onClose={closeAdvice}
        onSolved={handleSolved}
        onSend={() => {
          if (!ai || phase !== "idle") return;
          void submitTicket(ai, true, "advice");
        }}
      />
    </main>
  );
}
