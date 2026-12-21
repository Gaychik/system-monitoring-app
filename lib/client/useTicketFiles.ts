"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  MAX_PHOTOS,
  validateForKind,
} from "@/lib/files/validation";

export interface DraftFile {
  id: string;
  file: File;
  url: string;
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useTicketFiles() {
  const [photos, setPhotos] = useState<DraftFile[]>([]);
  const [video, setVideo] = useState<DraftFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const photosRef = useRef<DraftFile[]>([]);
  const videoRef = useRef<DraftFile | null>(null);

  useEffect(() => {
    return () => {
      photosRef.current.forEach((item) => URL.revokeObjectURL(item.url));
      if (videoRef.current) URL.revokeObjectURL(videoRef.current.url);
    };
  }, []);

  const addPhotos = useCallback((files: File[]) => {
    if (files.length === 0) return;
    const current = photosRef.current;
    if (current.length >= MAX_PHOTOS) {
      setFileError(`К заявке можно прикрепить не более ${MAX_PHOTOS} фото.`);
      return;
    }
    const available = MAX_PHOTOS - current.length;
    const accepted: DraftFile[] = [];
    const errors: string[] = [];
    let overflow = false;
    for (const file of files) {
      if (accepted.length >= available) {
        overflow = true;
        break;
      }
      const error = validateForKind(file, "image");
      if (error) {
        errors.push(`«${file.name}»: ${error}`);
        continue;
      }
      accepted.push({
        id: makeId(),
        file,
        url: URL.createObjectURL(file),
      });
    }
    if (overflow) {
      errors.push(`Можно добавить не более ${MAX_PHOTOS} фото всего.`);
    }
    if (accepted.length > 0) {
      const next = [...current, ...accepted];
      photosRef.current = next;
      setPhotos(next);
    }
    setFileError(errors.length > 0 ? errors.join(" ") : null);
  }, []);

  const addVideo = useCallback((files: File[]) => {
    if (files.length === 0) return;
    if (files.length > 1) {
      setFileError("К заявке можно прикрепить только одно видео.");
      return;
    }
    if (videoRef.current) {
      setFileError("Видео уже прикреплено. Удалите его, чтобы выбрать другое.");
      return;
    }
    const file = files[0];
    if (!file) return;
    const error = validateForKind(file, "video");
    if (error) {
      setFileError(`«${file.name}»: ${error}`);
      return;
    }
    const draft: DraftFile = {
      id: makeId(),
      file,
      url: URL.createObjectURL(file),
    };
    videoRef.current = draft;
    setVideo(draft);
    setFileError(null);
  }, []);

  const removePhoto = useCallback((id: string) => {
    const current = photosRef.current;
    const target = current.find((item) => item.id === id);
    if (target) URL.revokeObjectURL(target.url);
    const next = current.filter((item) => item.id !== id);
    photosRef.current = next;
    setPhotos(next);
    setFileError(null);
  }, []);

  const removeVideo = useCallback(() => {
    if (videoRef.current) URL.revokeObjectURL(videoRef.current.url);
    videoRef.current = null;
    setVideo(null);
    setFileError(null);
  }, []);

  const clearFiles = useCallback(() => {
    photosRef.current.forEach((item) => URL.revokeObjectURL(item.url));
    if (videoRef.current) URL.revokeObjectURL(videoRef.current.url);
    photosRef.current = [];
    videoRef.current = null;
    setPhotos([]);
    setVideo(null);
    setFileError(null);
  }, []);

  const clearFileError = useCallback(() => setFileError(null), []);

  return {
    photos,
    video,
    fileError,
    addPhotos,
    addVideo,
    removePhoto,
    removeVideo,
    clearFiles,
    clearFileError,
  };
}
