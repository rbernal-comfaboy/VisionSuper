"use client";

import React, { useEffect, useState } from "react";
import {
  Settings, Mail, Send, CheckCircle2, AlertCircle,
  Loader2, Save, RefreshCw, Eye, EyeOff,
} from "lucide-react";
import api from "@/lib/api";

const NOTIF_API = "/api/v1/notifications/config";

type TabType = "smtp" | "telegram";

export default function SettingsPage() {
  const [tab, setTab] = useState<TabType>("smtp");
  const [configs, setConfigs] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testLoading, setTestLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [smtpConfig, setSmtpConfig] = useState({
    host: "", port: 587, username: "", password: "",
    from_email: "", use_tls: true, is_active: false,
  });
  const [telegramConfig, setTelegramConfig] = useState({
    bot_token: "", is_active: false,
  });
  const [showPassword, setShowPassword] = useState(false);

  const [testEmail, setTestEmail] = useState("");
  const [testChatId, setTestChatId] = useState("");

  useEffect(() => {
    loadConfigs();
  }, []);

  const loadConfigs = async () => {
    setLoading(true);
    try {
      const resp = await api.get(NOTIF_API);
      const cfgs = resp.data.configs || [];
      const map: Record<string, any> = {};
      cfgs.forEach((c: any) => { map[c.type] = c; });
      setConfigs(map);
      if (map.smtp) {
        const c = map.smtp.config;
        setSmtpConfig({
          host: c.host || "", port: c.port || 587, username: c.username || "",
          password: c.password || "", from_email: c.from_email || "",
          use_tls: c.use_tls !== false, is_active: map.smtp.is_active,
        });
      }
      if (map.telegram) {
        const c = map.telegram.config;
        setTelegramConfig({
          bot_token: c.bot_token || "", is_active: map.telegram.is_active,
        });
      }
    } catch { setError("Error al cargar configuraciones"); }
    finally { setLoading(false); }
  };

  const saveSmtp = async () => {
    setSaving(true); setError(""); setSuccess("");
    try {
      await api.put(`${NOTIF_API}/smtp`, {
        config: {
          host: smtpConfig.host, port: smtpConfig.port,
          username: smtpConfig.username, password: smtpConfig.password,
          from_email: smtpConfig.from_email, use_tls: smtpConfig.use_tls,
        },
        is_active: smtpConfig.is_active,
      });
      setSuccess("Configuracion SMTP guardada");
      await loadConfigs();
    } catch (e: any) { setError(e?.response?.data?.detail || "Error al guardar"); }
    finally { setSaving(false); }
  };

  const saveTelegram = async () => {
    setSaving(true); setError(""); setSuccess("");
    try {
      await api.put(`${NOTIF_API}/telegram`, {
        config: { bot_token: telegramConfig.bot_token },
        is_active: telegramConfig.is_active,
      });
      setSuccess("Configuracion Telegram guardada");
      await loadConfigs();
    } catch (e: any) { setError(e?.response?.data?.detail || "Error al guardar"); }
    finally { setSaving(false); }
  };

  const testSmtp = async () => {
    if (!testEmail) { setError("Ingrese un email de prueba"); return; }
    setTestLoading(true); setError(""); setSuccess("");
    try {
      const resp = await api.post(`${NOTIF_API}/test/smtp`, {
        to_email: testEmail, subject: "Prueba VisionSuper",
        body: "<h2>Prueba exitosa</h2><p>La configuracion SMTP funciona correctamente.</p>",
      });
      if (resp.data.success) setSuccess("Email de prueba enviado exitosamente");
      else setError(resp.data.message || "Error al enviar prueba");
    } catch (e: any) { setError(e?.response?.data?.detail || "Error al enviar prueba"); }
    finally { setTestLoading(false); }
  };

  const testTelegram = async () => {
    if (!testChatId) { setError("Ingrese un Chat ID de prueba"); return; }
    setTestLoading(true); setError(""); setSuccess("");
    try {
      const resp = await api.post(`${NOTIF_API}/test/telegram`, {
        chat_id: testChatId,
        message: "<b>Prueba exitosa</b>\nLa configuracion Telegram funciona correctamente.",
      });
      if (resp.data.success) setSuccess("Mensaje de prueba enviado exitosamente");
      else setError(resp.data.message || "Error al enviar prueba");
    } catch (e: any) { setError(e?.response?.data?.detail || "Error al enviar prueba"); }
    finally { setTestLoading(false); }
  };

  if (loading) return (
    <div className="p-8 max-w-7xl mx-auto flex items-center justify-center h-64">
      <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
    </div>
  );

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Configuracion</h1>
          <p className="text-slate-500 mt-1">Notificaciones: SMTP y Telegram</p>
        </div>
        <button onClick={loadConfigs} className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm hover:bg-slate-50">
          <RefreshCw className="w-4 h-4" /> Recargar
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg text-sm text-red-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 p-3 rounded-lg text-sm text-emerald-700">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> {success}
        </div>
      )}

      <div className="flex border-b border-slate-200">
        <TabBtn active={tab === "smtp"} onClick={() => setTab("smtp")}>
          <Mail className="w-4 h-4" /> SMTP
        </TabBtn>
        <TabBtn active={tab === "telegram"} onClick={() => setTab("telegram")}>
          <Send className="w-4 h-4" /> Telegram
        </TabBtn>
      </div>

      {tab === "smtp" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
          <h3 className="text-lg font-semibold text-slate-900">Servidor SMTP</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Host</label>
              <input value={smtpConfig.host} onChange={(e) => setSmtpConfig({...smtpConfig, host: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="smtp.gmail.com" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Puerto</label>
              <input type="number" value={smtpConfig.port} onChange={(e) => setSmtpConfig({...smtpConfig, port: parseInt(e.target.value) || 587})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Usuario</label>
              <input value={smtpConfig.username} onChange={(e) => setSmtpConfig({...smtpConfig, username: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="correo@dominio.com" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Contrasena</label>
              <div className="relative">
                <input type={showPassword ? "text" : "password"} value={smtpConfig.password}
                  onChange={(e) => setSmtpConfig({...smtpConfig, password: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm pr-10" />
                <button onClick={() => setShowPassword(!showPassword)} className="absolute right-2 top-2.5 text-slate-400">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email Desde</label>
              <input value={smtpConfig.from_email} onChange={(e) => setSmtpConfig({...smtpConfig, from_email: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="noreply@visionsuper.com" />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={smtpConfig.use_tls} onChange={(e) => setSmtpConfig({...smtpConfig, use_tls: e.target.checked})}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600" />
                <span className="text-sm font-medium text-slate-700">Usar TLS</span>
              </label>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={smtpConfig.is_active} onChange={(e) => setSmtpConfig({...smtpConfig, is_active: e.target.checked})}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600" />
              <span className="text-sm font-medium text-slate-700">Activar notificaciones por email</span>
            </label>
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={saveSmtp} disabled={saving}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Guardar SMTP
            </button>
          </div>
          <hr className="border-slate-200" />
          <div>
            <h4 className="text-sm font-semibold text-slate-900 mb-3">Probar Configuracion SMTP</h4>
            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <label className="block text-sm font-medium text-slate-700 mb-1">Email de prueba</label>
                <input value={testEmail} onChange={(e) => setTestEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="destinatario@example.com" />
              </div>
              <button onClick={testSmtp} disabled={testLoading}
                className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50 disabled:opacity-50">
                {testLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Enviar Prueba
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "telegram" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
          <h3 className="text-lg font-semibold text-slate-900">Telegram Bot</h3>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Token del Bot</label>
            <input value={telegramConfig.bot_token} onChange={(e) => setTelegramConfig({...telegramConfig, bot_token: e.target.value})}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              placeholder="1234567890:ABCdefGHIjklmNOPqrstUVwxyz" />
            <p className="text-xs text-slate-400 mt-1">Obtener de <a href="https://t.me/BotFather" target="_blank" className="text-indigo-600 underline">@BotFather</a></p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={telegramConfig.is_active} onChange={(e) => setTelegramConfig({...telegramConfig, is_active: e.target.checked})}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600" />
              <span className="text-sm font-medium text-slate-700">Activar notificaciones por Telegram</span>
            </label>
          </div>
          <button onClick={saveTelegram} disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Guardar Telegram
          </button>
          <hr className="border-slate-200" />
          <div>
            <h4 className="text-sm font-semibold text-slate-900 mb-3">Probar Configuracion Telegram</h4>
            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <label className="block text-sm font-medium text-slate-700 mb-1">Chat ID de prueba</label>
                <input value={testChatId} onChange={(e) => setTestChatId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="123456789" />
              </div>
              <button onClick={testTelegram} disabled={testLoading}
                className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50 disabled:opacity-50">
                {testLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Enviar Prueba
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
        active ? "border-indigo-600 text-indigo-600" : "border-transparent text-slate-500 hover:text-slate-700"
      }`}
    >{children}</button>
  );
}
