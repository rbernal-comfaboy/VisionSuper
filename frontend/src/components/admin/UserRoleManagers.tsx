"use client";

import React, { useEffect, useState } from "react";
import {
  Shield, ArrowRight, Lock, FileText, Plus, Pencil,
  Trash2, CheckCircle2, AlertCircle, Loader2, Save,
  X, Settings, Users, ToggleLeft, ToggleRight, PenTool,
} from "lucide-react";
import api from "@/lib/api";

export const MODULES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "wizard", label: "Wizard" },
  { id: "reports", label: "Reportes" },
  { id: "ingestion", label: "Ingesta de Datos" },
  { id: "consolidation", label: "Consolidacion" },
  { id: "workflow", label: "Workflow" },
  { id: "admin-columns", label: "Admin Columnas" },
  { id: "settings", label: "Configuracion" },
  { id: "users", label: "Usuarios" },
  { id: "roles", label: "Roles" },
];

export const CRUD_ACTIONS = ["crear", "leer", "actualizar", "eliminar"];


// ==================== USER MANAGER ====================

export function UserManager() {
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ email: "", password: "", full_name: "", role_id: "", is_active: true });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uResp, rResp] = await Promise.all([
        api.get("/admin/users"),
        api.get("/admin/roles"),
      ]);
      setUsers(uResp.data.users || []);
      setRoles(rResp.data.roles || []);
    } catch { setUsers([]); setRoles([]); }
    finally { setLoading(false) }
  };

  useEffect(() => { loadData() }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ email: "", password: "", full_name: "", role_id: "", is_active: true });
    setShowForm(true);
    setError("");
  };

  const openEdit = (u: any) => {
    setEditing(u);
    setForm({ email: u.email, password: "", full_name: u.full_name, role_id: u.role_id || "", is_active: u.is_active });
    setShowForm(true);
    setError("");
  };

  const handleSave = async () => {
    if (!form.email || !form.full_name) { setError("Email y nombre requeridos"); return; }
    if (!editing && !form.password) { setError("Password requerido para nuevo usuario"); return; }
    setSaving(true);
    try {
      if (editing) {
        const payload: any = { email: form.email, full_name: form.full_name, role_id: form.role_id, is_active: form.is_active };
        if (form.password) payload.password = form.password;
        await api.put(`/admin/users/${editing.id}`, payload);
      } else {
        await api.post("/admin/users", { ...form, password: form.password || "changeme123" });
      }
      setShowForm(false);
      await loadData();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error al guardar usuario");
    } finally { setSaving(false) }
  };

  if (loading) return <div className="text-center py-8"><Loader2 className="w-5 h-5 animate-spin text-slate-400 mx-auto" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-slate-500">{users.length} usuarios</p>
        <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">
          <Plus className="w-4 h-4" /> Nuevo Usuario
        </button>
      </div>

      {showForm && (
        <div className="bg-white rounded-xl border border-indigo-200 shadow-sm p-5">
          <h3 className="text-lg font-semibold mb-4">{editing ? "Editar Usuario" : "Nuevo Usuario"}</h3>
          {error && <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg text-sm text-red-700"><AlertCircle className="w-4 h-4" />{error}</div>}
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password {editing ? "(dejar vacio para mantener)" : ""}</label>
              <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nombre Completo</label>
              <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Rol</label>
              <select value={form.role_id} onChange={(e) => setForm({ ...form, role_id: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="">Seleccionar...</option>
                {roles.map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-4 mb-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600" />
              <span className="text-sm font-medium text-slate-700">Usuario activo</span>
            </label>
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowForm(false)} className="px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">Cancelar</button>
            <button onClick={handleSave} disabled={saving}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {editing ? "Actualizar" : "Crear"}
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">Usuario</th>
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">Email</th>
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">Rol</th>
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">Estado</th>
              <th className="px-6 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50">
                <td className="px-6 py-4 text-sm font-medium text-slate-900">{u.full_name}</td>
                <td className="px-6 py-4 text-sm text-slate-600">{u.email}</td>
                <td className="px-6 py-4 text-sm text-slate-600">{u.role_name || "Sin rol"}</td>
                <td className="px-6 py-4">
                  <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${u.is_active ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                    {u.is_active ? "Activo" : "Inactivo"}
                  </span>
                </td>
                <td className="px-6 py-4">
                  <button onClick={() => openEdit(u)} className="p-1.5 hover:bg-slate-100 rounded-lg">
                    <Pencil className="w-4 h-4 text-slate-500" />
                  </button>
                  <button onClick={async () => { await api.delete(`/admin/users/${u.id}`); await loadData(); }} className="p-1.5 hover:bg-red-50 rounded-lg ml-1">
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ==================== ROLE MANAGER ====================

export function RoleManager() {
  const [roles, setRoles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({ name: "", description: "", module_permissions: {} });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const resp = await api.get("/admin/roles");
      setRoles(resp.data.roles || []);
    } catch { setRoles([]); }
    finally { setLoading(false) }
  };

  useEffect(() => { loadData() }, []);

  const openCreate = () => {
    setEditing(null);
    const perms: any = {};
    MODULES.forEach((m) => { perms[m.id] = ["leer"]; });
    setForm({ name: "", description: "", module_permissions: perms });
    setShowForm(true);
    setError("");
  };

  const openEdit = (r: any) => {
    setEditing(r);
    const mp = r.module_permissions || {};
    const perms: any = {};
    MODULES.forEach((m) => { perms[m.id] = mp[m.id] || ["leer"]; });
    setForm({ name: r.name, description: r.description || "", module_permissions: perms });
    setShowForm(true);
    setError("");
  };

  const togglePermission = (moduleId: string, action: string) => {
    const current = form.module_permissions[moduleId] || [];
    const updated = current.includes(action)
      ? current.filter((a: string) => a !== action)
      : [...current, action];
    setForm({
      ...form,
      module_permissions: { ...form.module_permissions, [moduleId]: updated },
    });
  };

  const handleSave = async () => {
    if (!form.name.trim()) { setError("El nombre es requerido"); return; }
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/admin/roles/${editing.id}`, form);
      } else {
        await api.post("/admin/roles", form);
      }
      setShowForm(false);
      await loadData();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error al guardar rol");
    } finally { setSaving(false); }
  };

  if (loading) return <div className="text-center py-8"><Loader2 className="w-5 h-5 animate-spin text-slate-400 mx-auto" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-slate-500">{roles.length} roles</p>
        <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">
          <Plus className="w-4 h-4" /> Nuevo Rol
        </button>
      </div>

      {showForm && (
        <div className="bg-white rounded-xl border border-indigo-200 shadow-sm p-5">
          <h3 className="text-lg font-semibold mb-4">{editing ? "Editar Rol" : "Nuevo Rol"}</h3>
          {error && <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg text-sm text-red-700"><AlertCircle className="w-4 h-4" />{error}</div>}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nombre del Rol</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="Ej: ADMIN, OPERADOR_AREA" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Descripcion</label>
              <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
          </div>

          <h4 className="text-sm font-semibold text-slate-900 mb-3">Permisos por Modulo (CRUD)</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-6">
            {MODULES.map((mod) => (
              <div key={mod.id} className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-sm font-medium text-slate-700">{mod.label}</span>
                <div className="flex gap-1">
                  {CRUD_ACTIONS.map((action) => {
                    const active = form.module_permissions[mod.id]?.includes(action);
                    return (
                      <button
                        key={action}
                        onClick={() => togglePermission(mod.id, action)}
                        className={`px-2 py-1 text-[10px] font-medium rounded border transition-colors ${
                          active
                            ? "bg-indigo-100 text-indigo-700 border-indigo-300"
                            : "bg-white text-slate-400 border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        {action.charAt(0).toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3">
            <button onClick={() => setShowForm(false)} className="px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">Cancelar</button>
            <button onClick={handleSave} disabled={saving}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {editing ? "Actualizar" : "Crear Rol"}
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-4">
        {roles.map((role) => {
          const mp = role.module_permissions || {};
          return (
            <div key={role.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">{role.name}</h3>
                  <p className="text-sm text-slate-500">{role.description}</p>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => openEdit(role)} className="p-1.5 hover:bg-slate-100 rounded-lg"><Pencil className="w-4 h-4 text-slate-500" /></button>
                  <button onClick={async () => { await api.delete(`/admin/roles/${role.id}`); await loadData(); }} className="p-1.5 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4 text-red-500" /></button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MODULES.filter((m) => (mp[m.id] || []).length > 0).map((mod) => (
                  <div key={mod.id} className="flex items-center gap-1 px-2 py-1 bg-slate-50 rounded-md border border-slate-200">
                    <span className="text-xs text-slate-600">{mod.label}:</span>
                    {(mp[mod.id] || []).map((a: string) => (
                      <span key={a} className="text-[10px] px-1 py-0.5 bg-indigo-50 text-indigo-700 rounded font-medium">{a}</span>
                    ))}
                  </div>
                ))}
                {Object.keys(mp).filter((k) => (mp[k] || []).length > 0).length === 0 && (
                  <span className="text-xs text-slate-400">Sin permisos asignados</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
