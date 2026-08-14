"use client";

import React from "react";
import Link from "next/link";
import { Upload, Database, FileSpreadsheet, Globe } from "lucide-react";

const INGESTION_METHODS = [
  {
    title: "Carga de Excel / CSV",
    description: "Sube archivos Excel o CSV para carga masiva via Celery",
    icon: FileSpreadsheet,
    href: "/dashboard/ingestion/excel",
    color: "text-emerald-600",
    bg: "bg-emerald-50",
  },
  {
    title: "Conexion a BD Externa",
    description: "Conecta a PostgreSQL, MySQL, SQL Server o SQLite",
    icon: Database,
    href: "/dashboard/ingestion/external-db",
    color: "text-blue-600",
    bg: "bg-blue-50",
  },
  {
    title: "Web Grid (Captura Manual)",
    description: "Captura directa en tabla interactiva tipo Excel",
    icon: Globe,
    href: "/dashboard/ingestion/web-grid",
    color: "text-purple-600",
    bg: "bg-purple-50",
  },
];

export default function IngestionPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Ingesta de Datos</h1>
        <p className="text-slate-500 mt-1">
          Selecciona el metodo de carga para tu reporte
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {INGESTION_METHODS.map((method) => (
          <Link
            key={method.href}
            href={method.href}
            className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md hover:border-indigo-200 transition-all group"
          >
            <div className={`w-12 h-12 rounded-xl ${method.bg} flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
              <method.icon className={`w-6 h-6 ${method.color}`} />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">{method.title}</h3>
            <p className="text-sm text-slate-500 mt-2">{method.description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
