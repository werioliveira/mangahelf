"use server";

import { cookies } from "next/headers";
import { API_INTERNAL_URL } from "./api-types";

export async function markAllNotificationsRead() {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get("ms_session");
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (sessionCookie) {
    headers["Cookie"] = `ms_session=${sessionCookie.value}`;
  }
  const res = await fetch(`${API_INTERNAL_URL}/me/notifications/read-all`, {
    method: "POST",
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error("Falha ao marcar todas como lidas");
  }
}

export async function markNotificationRead(notificationId: string) {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get("ms_session");
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (sessionCookie) {
    headers["Cookie"] = `ms_session=${sessionCookie.value}`;
  }
  const res = await fetch(`${API_INTERNAL_URL}/me/notifications`, {
    method: "PATCH",
    headers,
    credentials: "include",
    body: JSON.stringify({ notificationId, read: true }),
  });
  if (!res.ok) {
    throw new Error("Falha ao marcar como lida");
  }
}