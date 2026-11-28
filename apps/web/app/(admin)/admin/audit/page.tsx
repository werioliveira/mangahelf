"use client";

import { useEffect, useState } from "react";
import { Empty, PageHeader, Panel, Spinner, useToast } from "../_components/ui";

export default function AuditPage() {
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  useEffect(() => { setLoading(false); }, []);
  if (loading) return <Spinner label="Carregando auditoria…" />;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Auditoria" subtitle="Log de ações administrativas." />
      <Panel>
        <Empty icon="users" title="Sem registros" text="Filtros em breve." />
      </Panel>
      {toast.node}
    </div>
  );
}
