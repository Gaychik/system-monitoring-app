import { NextResponse, type NextRequest } from "next/server";
import { toSessionUser } from "@/lib/domain/user";
import { badRequest, forbidden } from "@/lib/server/errors";
import { handleRouteError, ok, readJsonObject } from "@/lib/server/http";
import { repository } from "@/lib/server/db";
import { clearSessionCookie, requireUser } from "@/lib/server/session";
import { removeUploadUrls } from "@/lib/server/uploads";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    return ok(toSessionUser(user), 200, { "Cache-Control": "no-store" });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireUser(request);
    if (user.role === "admin") {
      throw forbidden("Администратор не заполняет студенческую анкету.");
    }
    const body = await readJsonObject(request);
    const firstName = typeof body.first_name === "string" ? body.first_name.trim() : "";
    const lastName = typeof body.last_name === "string" ? body.last_name.trim() : "";
    if (!firstName || firstName.length > 80) {
      throw badRequest("Укажите имя (до 80 символов).");
    }
    if (!lastName || lastName.length > 80) {
      throw badRequest("Укажите фамилию (до 80 символов).");
    }
    if (body.role !== "student" && body.role !== "teacher") {
      throw badRequest("Роль должна быть student или teacher.");
    }
    let groupName: string | null = null;
    if (body.role === "student") {
      groupName = typeof body.group_name === "string" ? body.group_name.trim() : "";
      if (!groupName) throw badRequest("Для студента укажите группу.");
      if (groupName.length > 40) throw badRequest("Название группы слишком длинное.");
    }

    const updated = await repository.updateUserProfile(user.id, {
      first_name: firstName,
      last_name: lastName,
      role: body.role,
      group_name: groupName,
    });
    return ok(toSessionUser(updated));
  } catch (error) {
    return handleRouteError(error);
  }
}

/**
 * Удаление только собственного профиля (ID не передаётся в URL).
 * Каскадно удаляет заявки, вложения, prevented-записи и auth_tokens.
 * Последний администратор не может удалиться — вернётся 409 CONFLICT.
 */
export async function DELETE(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const result = await repository.deleteUser(user.id);
    await removeUploadUrls(result.deleted_attachments);
    const response = NextResponse.json(
      { success: true, data: result },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
