"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Upload,
  Settings,
  BarChart3,
  SlidersHorizontal,
  ClipboardList,
  BookOpen,
  Database,
  Wand2,
  GitBranch,
  Users,
  Shield,
  Inbox,
  Cable,
  Boxes,
  LogOut,
  Workflow,
} from "lucide-react";

const NAV_SECTIONS: { label: string; items: { label: string; href: string; icon: any }[] }[] = [
  {
    label: "General",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Wizard", href: "/dashboard/wizard", icon: Wand2 },
      { label: "Bandeja", href: "/dashboard/tasks", icon: Inbox },
      { label: "Reportes", href: "/dashboard/reports", icon: FileText },
    ],
  },
  {
    label: "Datos",
    items: [
      { label: "Conexiones", href: "/dashboard/connections", icon: Cable },
      { label: "Fuentes de Datos", href: "/dashboard/sources", icon: Boxes },
      { label: "Ingesta de Datos", href: "/dashboard/ingestion", icon: Upload },
      { label: "Consolidacion", href: "/dashboard/consolidation", icon: BarChart3 },
      { label: "ETL Visual", href: "/dashboard/data-assistant", icon: Workflow },
    ],
  },
  {
    label: "Procesos",
    items: [
      { label: "Flujos", href: "/dashboard/workflow", icon: GitBranch },
      { label: "Usuarios", href: "/dashboard/workflow?tab=usuarios", icon: Users },
      { label: "Roles", href: "/dashboard/workflow?tab=roles", icon: Shield },
    ],
  },
  {
    label: "Sistema",
    items: [
      { label: "Plantillas de Reporte", href: "/dashboard/admin/report-templates", icon: ClipboardList },
      { label: "Catalogo Regulatorio", href: "/dashboard/admin/regulatory-catalog", icon: BookOpen },
      { label: "Tablas de Dominio", href: "/dashboard/admin/domain-catalog", icon: Database },
      { label: "Admin Columnas", href: "/dashboard/admin/column-config", icon: SlidersHorizontal },
      { label: "Configuracion", href: "/dashboard/settings", icon: Settings },
    ],
  },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = () => {
    localStorage.removeItem("vs_token");
    router.push("/login");
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col shadow-sm">
        <div className="p-6 border-b border-slate-200">
          <h2 className="text-xl font-bold text-indigo-900">VisionSuper</h2>
          <p className="text-xs text-slate-500 mt-1">Plataforma Enterprise</p>
        </div>

        <nav className="flex-1 p-4 space-y-4 overflow-y-auto">
          {NAV_SECTIONS.map((section) => (
            <div key={section.label}>
              <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">{section.label}</p>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const isActive = item.href === pathname || (item.href !== "/dashboard" && pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <item.icon className="w-4 h-4" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center">
              <span className="text-sm font-bold text-indigo-700">A</span>
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-slate-900">Admin</p>
              <p className="text-xs text-slate-500">ADMIN</p>
            </div>
            <button
              onClick={handleLogout}
              title="Cerrar sesion"
              className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
