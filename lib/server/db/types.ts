import type {
  Attachment,
  AuthTokenRecordBase,
  PreventedTicketRecord,
  Provider,
  RoomIcon,
  SpecsProfileId,
  SvgCoords,
  SystemSettings,
  TicketPriority,
  TicketStatus,
  User,
  UserRole,
  WorkstationSpecs,
  WorkstationStatus,
} from "@/lib/types";

export interface AuthTokenRecord extends AuthTokenRecordBase {}

export interface StoredTicket {
  id: number;
  author_id: number;
  room_id: number;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  ai_summary: string | null;
  ai_advice_shown: boolean;
  created_at: string;
  updated_at: string;
  workstation_ids: number[];
}

export interface StoredAttachment extends Attachment {
  ticket_id: number;
  created_at: string;
}

export interface StoredRoom {
  id: number;
  number: string;
  title: string;
  floor: number;
  icon: RoomIcon;
  specs_profile: SpecsProfileId;
  brand_color_1: string;
  brand_color_2: string | null;
  svg_coords: SvgCoords;
  yellow_threshold: number | null;
  red_threshold: number | null;
  created_at: string;
  updated_at: string;
}

export interface StoredWorkstation {
  id: number;
  room_id: number;
  label: string;
  pos_x: number;
  pos_y: number;
  status: WorkstationStatus;
  qr_token: string;
  api_url: string | null;
  specs: WorkstationSpecs;
  created_at: string;
  updated_at: string;
}

export interface MockDatabase {
  schema_version: number;
  seed_version: number;
  created_at: string;
  users: User[];
  auth_tokens: AuthTokenRecord[];
  rooms: StoredRoom[];
  workstations: StoredWorkstation[];
  tickets: StoredTicket[];
  attachments: StoredAttachment[];
  prevented_tickets: PreventedTicketRecord[];
  settings: SystemSettings;
}

export interface CreateAuthTokenRecord {
  token: string;
  provider: Provider;
  expires_at: string;
  created_at: string;
  now: Date;
}

export interface ConfirmAuthRecord {
  token: string;
  provider: Provider;
  messenger_user_id: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  new_user_role: UserRole;
  now: Date;
}

export interface ConfirmAuthOutcome {
  user: User;
  is_new_user: boolean;
}

export interface NewAttachment {
  file_url: string;
  file_type: "image" | "video";
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

export interface CreateTicketRecord {
  author_id: number;
  room_id: number;
  description: string;
  workstation_ids: number[];
  priority: TicketPriority;
  ai_summary: string | null;
  ai_advice_shown: boolean;
  attachments: NewAttachment[];
  now: Date;
}
