"use client";

import { useEffect, useState } from "react";
import { API_URL, Empty, PageHeader, Panel, Spinner, useToast } from "../_components/ui";

export default function RolesPage() {
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  useEffect(() => { setLoading(false); }, []);
  if (loading) return <Spinner label="Carregando cargos…" />;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Cargos" subtitle="Gerencie cargos e matriz de permissões." />
      <Panel>
        <Empty icon="users" title="Nenhum cargo" text="Matriz de permissões em breve." />
      </Panel>
      {toast.node}
    </div>
  );
}
