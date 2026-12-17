import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoomExperience } from "@/components/room/RoomExperience";
import { ROOM_LAYOUTS } from "@/config/floorplan";

interface RoomPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ workstation?: string | string[] }>;
}

function findLayout(id: number) {
  return ROOM_LAYOUTS.find((room) => room.id === id);
}

export async function generateMetadata({ params }: RoomPageProps): Promise<Metadata> {
  const { id } = await params;
  const layout = findLayout(Number(id));
  return {
    title: layout ? `Аудитория ${layout.number}` : "Аудитория",
    description: layout
      ? `${layout.title}: выберите компьютеры и сообщите о неисправности.`
      : "Выберите компьютеры и сообщите о неисправности.",
  };
}

export default async function RoomPage({ params, searchParams }: RoomPageProps) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const roomId = Number(id);
  if (!Number.isSafeInteger(roomId) || roomId <= 0) notFound();

  const query = await searchParams;
  const rawWorkstation = Array.isArray(query.workstation)
    ? query.workstation[0]
    : query.workstation;
  const workstationId =
    rawWorkstation && /^\d+$/.test(rawWorkstation) ? Number(rawWorkstation) : null;

  return <RoomExperience roomId={roomId} initialWorkstationId={workstationId} />;
}
