import { redirect } from "next/navigation";

// "Fuentes por Reporte" ahora es "Administrar reportes".
export default function FuentesReporteRedirect() {
  redirect("/dashboard/administrar-reportes");
}
