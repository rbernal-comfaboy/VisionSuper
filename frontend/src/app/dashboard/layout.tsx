"use client";

import React, { Suspense, useEffect, useState } from "react";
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
  Bell, CalendarDays, Scale, Table2,
} from "lucide-react";
import { notificationAPI } from "@/lib/api";

// Campana de notificaciones internas (Eje 2, #13/#22): antes la unica senal de un cambio de
// estado era un correo que puede no revisarse. Consulta el contador cada 30s y, al abrir,
// trae las ultimas y las marca leidas.
function NotificationBell() {
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    const load = () => notificationAPI.unreadCount().then((r) => setUnread(r.data.unread)).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  const handleOpen = async () => {
    setOpen((o) => !o);
    if (!open) {
      try {
        const res = await notificationAPI.mine(20);
        setItems(res.data.notifications || []);
      } catch {}
    }
  };

  const handleReadAll = async () => {
    try {
      await notificationAPI.markAllRead();
      setUnread(0);
      setItems((its) => its.map((i) => ({ ...i, is_read: true })));
    } catch {}
  };

  return (
    <div className="relative">
      <button
        onClick={handleOpen}
        className="relative flex items-center justify-center w-9 h-9 rounded-lg hover:bg-slate-100 text-slate-500"
        title="Notificaciones"
      >
        <Bell className="w-4.5 h-4.5" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute bottom-12 left-0 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50 max-h-96 overflow-y-auto">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-600">Notificaciones</span>
            {unread > 0 && (
              <button onClick={handleReadAll} className="text-[11px] text-indigo-600 hover:underline">
                Marcar todas leidas
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="text-xs text-slate-400 p-4 text-center">Sin notificaciones</p>
          ) : (
            items.map((n) => (
              <div key={n.id} className={`px-3 py-2 border-b border-slate-50 text-xs ${n.is_read ? "" : "bg-indigo-50/50"}`}>
                <p className="font-medium text-slate-800">{n.subject}</p>
                <p className="text-slate-500 mt-0.5">{n.body}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

const NAV_SECTIONS: { label: string; items: { label: string; href: string; icon: any }[] }[] = [
  {
    label: "General",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Wizard", href: "/dashboard/wizard", icon: Wand2 },
      { label: "Bandeja", href: "/dashboard/tasks", icon: Inbox },
      { label: "Calendario", href: "/dashboard/calendario", icon: CalendarDays },
      { label: "Reportes", href: "/dashboard/reports", icon: FileText },
    ],
  },
  {
    label: "Datos",
    items: [
      { label: "Conexiones", href: "/dashboard/connections", icon: Cable },
      { label: "Fuentes de datos", href: "/dashboard/fuentes-datos", icon: Table2 },
      { label: "Administrar reportes", href: "/dashboard/administrar-reportes", icon: Boxes },
    ],
  },
  {
    label: "Procesos",
    items: [
      { label: "Flujos", href: "/dashboard/workflow", icon: GitBranch },
      { label: "Usuarios", href: "/dashboard/usuarios", icon: Users },
      { label: "Roles", href: "/dashboard/roles", icon: Shield },
    ],
  },
  {
    label: "Sistema",
    items: [
      { label: "Plantillas de Reporte", href: "/dashboard/admin/report-templates", icon: ClipboardList },
      { label: "Circular 2025-00008", href: "/dashboard/admin/circular", icon: Scale },
      { label: "Catalogo Regulatorio", href: "/dashboard/admin/regulatory-catalog", icon: BookOpen },
      { label: "Tablas de Dominio", href: "/dashboard/admin/domain-catalog", icon: Database },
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
        <div className="p-6 border-b border-slate-200 flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="VisionSSF" className="h-9 w-auto object-contain shrink-0" />
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-indigo-900 leading-tight whitespace-nowrap">VisionSSF</h2>
          </div>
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
            <NotificationBell />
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

      <main className="flex-1 overflow-auto">
        <Breadcrumbs pathname={pathname} />
        <Suspense fallback={null}>{children}</Suspense>
      </main>
    </div>
  );
}

// Migas de pan (#26): en pantallas anidadas (admin/report-templates, wizard/step/3) no habia
// forma de saber "donde estoy" salvo mirar la URL. Se genera a partir del propio pathname --
// sin tabla de rutas nueva que mantener en paralelo -- y cada segmento intermedio enlaza a su
// propia ruta acumulada.
const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  wizard: "Wizard",
  step: "Paso",
  tasks: "Bandeja",
  reports: "Reportes",
  connections: "Conexiones",
  sources: "Fuentes de Datos",
  ingestion: "Ingesta de Datos",
  consolidation: "Consolidacion",
  "data-assistant": "ETL Visual",
  workflow: "Flujos",
  "fuentes-reporte": "Administrar reportes",
  "administrar-reportes": "Administrar reportes",
  "fuentes-datos": "Fuentes de datos",
  calendario: "Calendario",
  circular: "Circular 2025-00008",
  usuarios: "Usuarios",
  roles: "Roles",
  admin: "Administracion",
  "report-templates": "Plantillas de Reporte",
  "regulatory-catalog": "Catalogo Regulatorio",
  "domain-catalog": "Tablas de Dominio",
  "column-config": "Admin Columnas",
  settings: "Configuracion",
};

function Breadcrumbs({ pathname }: { pathname: string }) {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length <= 1) return null;
  let acc = "";
  return (
    <div className="px-8 pt-4 flex items-center gap-1.5 text-xs text-slate-500">
      {segments.map((seg, i) => {
        acc += `/${seg}`;
        const isLast = i === segments.length - 1;
        const label = SEGMENT_LABELS[seg] || (/^[0-9a-f-]{8,}$/i.test(seg) ? seg.slice(0, 8) + "…" : seg);
        return (
          <React.Fragment key={acc}>
            {i > 0 && <span className="text-slate-300">/</span>}
            {isLast ? (
              <span className="font-medium text-slate-700">{label}</span>
            ) : (
              <Link href={acc} className="hover:text-indigo-600 hover:underline">{label}</Link>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
