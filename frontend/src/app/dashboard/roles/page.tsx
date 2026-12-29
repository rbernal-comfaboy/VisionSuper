"use client";

import { RoleManager } from "@/components/admin/UserRoleManagers";

// Eje 3, item 21: ver nota en usuarios/page.tsx -- misma razon, ahora ruta propia.
export default function RolesPage() {
  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Roles</h1>
        <p className="text-slate-500 mt-1">Administra los roles y sus permisos por modulo.</p>
      </div>
      <RoleManager />
    </div>
  );
}
