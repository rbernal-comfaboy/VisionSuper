"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function DataAssistantRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/dashboard/connections");
  }, [router]);
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <p className="text-sm text-slate-500">Redirigiendo a Conexiones...</p>
    </div>
  );
}
