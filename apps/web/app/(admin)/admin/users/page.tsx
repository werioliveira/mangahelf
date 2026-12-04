"use client";

import Link from "next/link";
import {
  API_URL, Badge, Btn, Empty, Field, Icon, Modal, PageHeader, Panel, SearchBox, Segmented, SkeletonTable, Th,
  errMsg, fmtDate, inputCls, useToast, StatCard, type Tone,
} from "../_components/ui";
import { Select } from "@/components/Select";

type User = {
  id: string;
  email: string;
  username: string | null;
  status: string;
  has_vip: boolean;
  vip_expires: string | null;
  created_at: string;
};

type Role = {
  id: string;
  name: string;
  position: number;
  system: boolean;
  permissions: string[];
  group_id?: string;
};

const STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Ativo", tone: "green" },
  suspended: { label: "Suspenso", tone: "amber" },
  banned: { label: "Banido", tone: "red" },
  pending_deletion: { label: "Pendente de exclusão", tone: "red" },
};

async function fetchUsers() {
  const res = await fetch(`${API_URL}/admin/users`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar usuários");
  const data = await res.json();
  return (data.items ?? []) as User[];
}

async function fetchRoles() {
  const res = await fetch(`${API_URL}/admin/roles`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar cargos");
  const data = await res.json();
  return (data ?? []) as Role[];
}

async function patchUser(id: string, body: Record<string, unknown>) {
  const res = await fetch(`${API_URL}/admin/users/${id}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Erro ao salvar");
  return res.json();
}

async function fetchUserRoles(userId: string) {
  const res = await fetch(`${API_URL}/admin/users/${userId}/roles`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar cargos do usuário");
  const data = await res.json();
  return (data.role_ids ?? []) as string[];
}

async function setUserRoles(userId: string, roleIds: string[]) {
  const res = await fetch(`${API_URL}/admin/users/${userId}/roles`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role_ids: roleIds }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Erro ${res.status}`);
  }
}

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [editing, setEditing] = useState<User | null>(null);
  const [editStatus, setEditStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<User | null>(null);
  const toast = useToast();

  // Roles modal state
  const [rolesUser, setRolesUser] = useState<User | null>(null);
  const [rolesList, setRolesList] = useState<Role[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [savingRoles, setSavingRoles] = useState(false);

  useEffect(() => {
    fetchUsers()
      .then((data) => setUsers(data ?? []))
      .catch((e) => setError(errMsg(e, "Erro ao carregar usuários")))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter(
      (u) =>
        (statusFilter === "all" || u.status === statusFilter) &&
        (!q || u.email.toLowerCase().includes(q) || (u.username ?? "").toLowerCase().includes(q)),
    );
  }, [users, query, statusFilter]);

  const count = (s: string) => users.filter((u) => u.status === s).length;

  const openEdit = (u: User) => {
    setEditing(u);
    setEditStatus(u.status);
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await patchUser(editing.id, { status: editStatus });
      setUsers((p) => p.map((u) => (u.id === editing.id ? { ...u, status: editStatus } : u)));
      toast.show("Usuário atualizado.");
      setEditing(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao salvar usuário"), false);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/admin/users/${toDelete.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Erro ao excluir");
      setUsers((p) => p.filter((u) => u.id !== toDelete.id));
      toast.show("Usuário excluído.");
      setToDelete(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao excluir usuário"), false);
    } finally {
      setSaving(false);
    }
  };

  const openRoles = async (u: User) => {
    setRolesUser(u);
    setLoadingRoles(true);
    try {
      const [roles, userRoleIds] = await Promise.all([fetchRoles(), fetchUserRoles(u.id)]);
      setRolesList(roles);
      setSelectedRoleIds(userRoleIds);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao abrir cargos"), false);
    } finally {
      setLoadingRoles(false);
    }
  };

  const toggleRole = (roleId: string) => {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId]
    );
  };

  const saveRoles = async () => {
    if (!rolesUser) return;
    setSavingRoles(true);
    try {
      await setUserRoles(rolesUser.id, selectedRoleIds);
      toast.show("Cargos atualizados.");
      setRolesUser(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao salvar cargos"), false);
    } finally {
      setSavingRoles(false);
    }
  };

  const newBtn = (
    <Btn onClick={() => toast.show("Cadastro de usuário não implementado.", false)}>
      <Icon name="plus" /> Novo usuário
    </Btn>
  );

  if (loading) return <SkeletonTable rows={8} cols={6} />;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Usuários"
        subtitle={`${users.length} no catálogo. Controle status, acesso VIP e cargos de cada conta.`}
        action={newBtn}
      />

      {error && (
        <div className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar por e-mail ou usuário" />
        <Segmented
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "all", label: "Todos", count: users.length },
            { value: "active", label: "Ativos", count: count("active") },
            { value: "suspended", label: "Suspensos", count: count("suspended") },
            { value: "banned", label: "Banidos", count: count("banned") },
          ]}
        />
      </div>

      <Panel>
        {visible.length === 0 ? (
          <Empty
            icon="users"
            title={users.length === 0 ? "Nenhum usuário cadastrado" : "Nada encontrado"}
            text={users.length === 0 ? "Cadastre o primeiro usuário para começar." : "Tente outro termo ou remova o filtro."}
            action={users.length === 0 ? newBtn : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02]">
                <tr>
                  <Th>E-mail</Th>
                  <Th>Usuário</Th>
                  <Th>Status</Th>
                  <Th>VIP</Th>
                  <Th right>Criado em</Th>
                  <Th right>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((u) => (
                  <tr key={u.id} className="group transition-colors hover:bg-white/[0.03]">
                    <td className="max-w-[200px] truncate px-5 py-3.5 font-medium text-slate-100">{u.email}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500">{u.username ?? "—"}</td>
                    <td className="px-5 py-3.5">
                      <Badge tone={STATUS[u.status]?.tone ?? "gray"}>
                        {STATUS[u.status]?.label ?? u.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone={u.has_vip ? "violet" : "gray"}>
                        {u.has_vip ? "VIP" : "Sem VIP"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-500">
                      {fmtDate(u.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openRoles(u)}
                          aria-label={`Cargos de ${u.email}`}
                          className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"
                          title="Gerenciar cargos"
                        >
                          <Icon name="layers" />
                        </button>
                        <button
                          onClick={() => openEdit(u)}
                          aria-label={`Editar ${u.email}`}
                          className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"
                        >
                          <Icon name="edit" />
                        </button>
                        <button
                          onClick={() => setToDelete(u)}
                          aria-label={`Excluir ${u.email}`}
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-500/10 hover:text-red-300"
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {editing && (
        <Modal
          title="Editar usuário"
          onClose={() => setEditing(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setEditing(null)}>Cancelar</Btn>
              <Btn onClick={save} disabled={saving}>
                {saving ? "Salvando…" : "Salvar alterações"}
              </Btn>
            </>
          }
        >
          <Field label="E-mail">
            <input value={editing.email} className={inputCls} readOnly />
          </Field>
          <Field label="Status">
            <div className="w-64">
              <Select value={editStatus} onChange={(v) => setEditStatus(v ?? "active")} options={[
                { value: "active", label: "Ativo" },
                { value: "suspended", label: "Suspenso" },
                { value: "banned", label: "Banido" },
                { value: "pending_deletion", label: "Pendente de exclusão" },
              ]} />
            </div>
          </Field>
        </Modal>
      )}

      {toDelete && (
        <Modal
          title="Excluir usuário"
          onClose={() => setToDelete(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setToDelete(null)}>Cancelar</Btn>
              <Btn variant="danger" onClick={remove} disabled={saving}>
                {saving ? "Excluindo…" : "Excluir"}
              </Btn>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            Tem certeza que deseja excluir <strong className="text-white">{toDelete.email}</strong>?
          </p>
        </Modal>
      )}

      {rolesUser && (
        <Modal
          title={`Cargos: ${rolesUser.email}`}
          onClose={() => setRolesUser(null)}
          size="lg"
          footer={
            <>
              <Btn variant="ghost" onClick={() => setRolesUser(null)}>Cancelar</Btn>
              <Btn onClick={saveRoles} disabled={savingRoles}>
                {savingRoles ? "Salvando…" : "Salvar cargos"}
              </Btn>
            </>
          }
        >
          {loadingRoles ? (
            <div className="flex items-center justify-center py-8">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
            </div>
          ) : (
            <div className="space-y-3 max-h-[50vh] overflow-y-auto">
              {rolesList.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-4">Nenhum cargo disponível.</p>
              ) : (
                rolesList.map((role) => (
                  <label
                    key={role.id}
                    className="flex items-center gap-3 rounded-lg border border-white/5 bg-[#111830] p-3 cursor-pointer transition-colors hover:bg-white/[0.03]"
                  >
                    <input
                      type="checkbox"
                      checked={selectedRoleIds.includes(role.id)}
                      onChange={() => toggleRole(role.id)}
                      className="h-4 w-4 rounded border-white/10 bg-[#0b1020] text-indigo-500 focus:ring-indigo-400"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-100 truncate">{role.name}</span>
                        {role.system && <Badge tone="amber">Sistema</Badge>}
                        {role.group_id && <Badge tone="gray">Grupo</Badge>}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {role.permissions.length === 0 ? (
                          <span className="text-xs text-slate-500">—</span>
                        ) : (
                          role.permissions.map((p) => (
                            <Badge key={p} tone="sky" className="text-[10px] px-1.5 py-0.5">
                              {p}
                            </Badge>
                          ))
                        )}
                      </div>
                    </div>
                  </label>
                ))
              )}
            </div>
          )}
        </Modal>
      )}

      {toast.node}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";