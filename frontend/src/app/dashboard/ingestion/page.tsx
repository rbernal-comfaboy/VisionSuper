import { redirect } from "next/navigation";

// La antigua "Ingesta de Datos" era una maqueta (setTimeout + datos fijos, nada se guardaba);
// la carga real vive en el Wizard (paso 3) y en Fuentes por Reporte.
export default function IngestionPage() {
  redirect("/dashboard/administrar-reportes");
}
