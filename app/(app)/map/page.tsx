import type { Metadata } from "next";
import { MapExperience } from "@/components/map/MapExperience";

export const metadata: Metadata = {
  title: "Карта аудиторий",
  description: "Интерактивная карта аудиторий и статусов компьютеров.",
};

export default function MapPage() {
  return <MapExperience />;
}
