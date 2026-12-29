"use client";

import { UserManager } from "@/components/admin/UserRoleManagers";

// Eje 3, item 21: antes "Usuarios" era ?tab=usuarios sobre /dashboard/workflow -- no se podia
// enlazar, favoritear ni recargar directo a la pantalla de usuarios sin pasar primero por
// Flujos. Ahora es una ruta propia que reusa el mismo componente.
export default function UsuariosPage() {
  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Usuarios</h1>
        <p className="text-slate-500 mt-1">Administra los usuarios de la plataforma y su rol asignado.</p>
      </div>
      <UserManager />
    </div>
  );
}
