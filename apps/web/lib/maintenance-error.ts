export class MaintenanceError extends Error {
  constructor() {
    super("em_manutencao");
    this.name = "MaintenanceError";
  }
}

export function isMaintenanceError(error: unknown): boolean {
  return (
    error instanceof MaintenanceError ||
    (typeof error === "object" && error !== null && (error as { name?: string }).name === "MaintenanceError")
  );
}