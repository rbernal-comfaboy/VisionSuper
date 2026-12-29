"use client";

import React, { useState } from "react";
import { CheckCircle2, XCircle, Server, Eye, EyeOff, Loader2 } from "lucide-react";
import { SiPostgresql, SiMysql, SiSupabase, SiGooglesheets } from "react-icons/si";

function SvgIcon({ className, children, viewBox, style }: { className?: string; children: React.ReactNode; viewBox: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox={viewBox} className={className} style={style} fill="currentColor" aria-hidden="true">
      {children}
    </svg>
  );
}

const IconSqlServer = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <SvgIcon className={className} style={style} viewBox="0 0 24 24">
    <path d="M4.724 2.505s-.08.127-.004.315c.046.116.186.256.34.404 0 0 1.615 1.576 1.813 1.804.895 1.033 1.284 2.05 1.32 3.453.022.9-.151 1.692-.573 2.613-.756 1.649-2.35 3.468-4.81 5.49l.36-.12c.233-.173.548-.359 1.292-.766 1.713-.936 3.636-1.798 5.999-2.686 3.399-1.277 8.99-2.776 12.172-3.263l.331-.051-.05-.08c-.292-.452-.49-.731-.73-1.027-.697-.863-1.542-1.567-2.577-2.146-1.422-.797-3.267-1.416-5.6-1.88a67.93 67.93 0 00-2.191-.375 209.29 209.29 0 01-3.924-.64c-.425-.075-1.06-.181-1.481-.272a9.404 9.404 0 01-.961-.258c-.268-.105-.645-.207-.726-.515zm.936.909c.003-.002.063.017.137.042.136.046.316.1.526.159.146.04.307.084.479.127.218.056.399.104.401.107.024.027.391 1.198.516 1.647.048.172.084.315.081.318a.789.789 0 01-.09-.14c-.424-.746-1.097-1.505-1.874-2.116a3.104 3.104 0 01-.176-.144zm1.79.494c.018-.001.099.012.195.034.619.136 1.725.35 2.435.47.119.02.216.04.216.047a.348.348 0 01-.098.062c-.119.06-.602.349-.763.457-.403.27-.766.559-1.03.821a5.4 5.4 0 01-.197.192c-.003 0-.022-.062-.041-.137a12.09 12.09 0 00-.65-1.779 1.801 1.801 0 01-.071-.165c0-.001 0-.002.004-.002zm3.147.598c.02.007.06.13.129.404a6.05 6.05 0 01.153 1.977l-.012.038-.187-.06c-.388-.124-1.02-.31-1.562-.46a6.625 6.625 0 01-.56-.17c0-.022.449-.471.642-.642.369-.326 1.362-1.098 1.397-1.087zm.25.036c.011-.01 1.504.248 2.182.378.506.097 1.237.25 1.281.269.022.008-.054.05-.297.16-.96.432-1.672.82-2.38 1.293-.186.124-.341.226-.344.226-.004 0-.006-.104-.006-.23 0-.69-.139-1.387-.391-1.976a.688.688 0 01-.045-.12zm3.86.764c.011.011-.038.306-.08.48-.132.54-.482 1.344-.914 2.099a2.26 2.26 0 01-.152.246 1.499 1.499 0 01-.219-.115c-.422-.247-.9-.48-1.425-.697a4.588 4.588 0 01-.278-.12c-.024-.022 1.143-.795 1.762-1.166.495-.297 1.292-.741 1.306-.727zm.276.043c.033 0 .695.18 1.037.283.853.255 1.837.614 2.475.904l.265.12-.187.043c-1.561.36-2.9.773-4.188 1.296-.107.044-.2.08-.207.08a.911.911 0 01.075-.185c.388-.823.638-1.687.703-2.42.006-.067.018-.121.027-.121zm-6.58 1.512c.01-.01.514.108.789.185.413.116 1.292.41 1.292.433 0 .004-.097.089-.215.188-.475.397-.934.813-1.483 1.343a5.27 5.27 0 01-.308.285c-.007 0-.01-.023-.006-.05.083-.611.065-1.395-.05-2.193a1.29 1.29 0 01-.02-.19zm10.61.01c.007.008-.234.385-.384.6-.22.314-.537.726-1.261 1.637l-.954 1.202a9.418 9.418 0 01-.269.333c-.003 0-.05-.066-.103-.146a7.584 7.584 0 00-1.47-1.625 9.59 9.59 0 00-.27-.218.427.427 0 01-.074-.063c0-.01.617-.274 1.088-.466a37.02 37.02 0 012.778-.99c.442-.135.912-.27.919-.264zm.278.073a.93.93 0 01.207.1 12.274 12.274 0 012.428 1.824c.194.19.667.683.66.687l-.363.029c-1.53.115-3.486.44-5.37.893-.128.03-.238.056-.246.056-.007 0 .133-.14.311-.312 1.107-1.063 1.611-1.734 2.205-2.934.088-.178.163-.333.166-.342h.002zm-8.088.83c.051.01.523.23.879.408.325.163.818.426.843.449.003.003-.17.093-.386.201-.683.342-1.268.664-1.878 1.037-.175.107-.32.194-.325.194-.015 0-.01-.013.088-.191a7.702 7.702 0 00.738-2.002c.014-.062.03-.1.041-.097zm-.475.084c.01.01-.112.46-.19.7a9.092 9.092 0 01-.835 1.808l-.09.147-.203-.197a2.671 2.671 0 00-.676-.5 1.009 1.009 0 01-.176-.102c0-.03.62-.593 1.098-.998.343-.29 1.064-.867 1.072-.858zm2.888 1.188l.177.115c.407.264.888.619 1.255.924.206.172.605.53.687.616l.044.047-.294.082a53.8 53.8 0 00-4.45 1.424c-.167.061-.31.112-.32.112-.021 0-.042.019.333-.326.96-.883 1.807-1.856 2.44-2.802zm-.759.19c.009.009-.492.71-.789 1.106-.356.473-.99 1.265-1.426 1.78a8.769 8.769 0 01-.346.397c-.01.003-.015-.05-.016-.133 0-.44-.112-.91-.308-1.308-.083-.168-.097-.208-.08-.224.068-.062 1.127-.666 1.794-1.023.459-.246 1.163-.604 1.171-.595zm-4.59 1.125a3.988 3.988 0 01.812.518c.008.005-.087.083-.21.172-.345.249-.87.644-1.173.886-.32.255-.331.263-.295.207.24-.367.36-.574.486-.84.113-.236.224-.516.304-.76a.675.675 0 01.077-.183zm1.223.96c.017-.003.04.028.139.175.207.31.366.722.407 1.058l.008.073-.497.192c-.89.346-1.711.687-2.266.94-.155.072-.428.202-.607.292-.179.09-.325.16-.325.156 0-.004.112-.089.25-.188 1.087-.79 2.025-1.654 2.732-2.519.075-.092.144-.172.153-.178a.016.016 0 01.006-.002zm-.564.14c.015.014-.401.484-.681.77-.7.715-1.396 1.275-2.256 1.821-.108.069-.206.13-.22.138-.023.014.008-.022.386-.434.238-.259.42-.474.628-.743.136-.177.162-.202.362-.346.537-.388 1.767-1.221 1.781-1.207zM9.925 0c-.08-.01-1.371.455-2.2.791-1.123.457-1.996.894-2.534 1.272-.2.14-.452.393-.488.49a.356.356 0 00-.021.123l.488.46 1.158.37L9.087 4l3.153.542.032-.27-.028-.005-.415-.066-.085-.148a27.702 27.702 0 01-1.177-2.325 12.264 12.264 0 01-.53-1.465C9.969.02 9.962.005 9.925 0zm-.061.186h.005c.003.003.017.105.032.225.062.508.176 1 .354 1.53.134.4.136.377-.024.332-.37-.103-2.032-.388-3.234-.555a8.796 8.796 0 01-.357-.053c-.015-.015.867-.477 1.258-.66.501-.232 1.867-.8 1.966-.819zM6.362 1.814l.141.048c.772.262 2.706.632 3.775.72.12.01.222.021.225.024.003.003-.1.058-.228.122-.515.258-1.083.573-1.476.819-.115.072-.22.13-.235.129a4.868 4.868 0 01-.17-.027l-.144-.023-.365-.355c-.641-.62-1.141-1.1-1.335-1.28zm-.143.114l.511.638c.282.35.564.699.626.774.063.075.111.138.108.14-.014.011-.74-.13-1.125-.219a8.532 8.532 0 01-.803-.212l-.2-.064.001-.049c.003-.245.312-.607.836-.976zm4.352.869c.015.001.032.032.077.131.124.272.51 1.008.603 1.15.03.047.08.05-.433-.033-1.23-.198-1.629-.265-1.629-.273a.36.36 0 01.083-.054 7.13 7.13 0 001.107-.767l.175-.147c.006-.005.012-.008.017-.007zm4.309 8.408l-4.808 1.568-4.18 1.846-1.17.31c-.298.282-.613.568-.948.86-.37.321-.716.612-.98.822a7.46 7.46 0 00-.953.945c-.332.414-.592.854-.704 1.193-.2.61-.103 1.228.285 1.798.495.728 1.48 1.468 2.625 1.972.585.256 1.57.588 2.31.774 1.233.312 3.614.65 4.926.7.266.01.62.01.637-.002.028-.019.233-.405.47-.89.806-1.646 1.389-3.19 1.703-4.508.19-.799.338-1.863.434-3.125.027-.354.037-1.533.016-1.934a13.564 13.564 0 00-.183-1.706.435.435 0 01-.012-.15c.014-.01.059-.025.65-.197zm-1.1.645c.045 0 .16 1.114.191 1.82.006.151.005.247-.004.247-.028 0-.615-.345-1.032-.606a28.716 28.716 0 01-1.162-.772c-.035-.028-.031-.029.266-.131.505-.174 1.704-.558 1.742-.558zm-2.448.803c.03 0 .115.047.315.172.75.47 1.766 1.035 2.2 1.225.136.06.151.036-.16.247-.662.45-1.486.892-2.497 1.342a7.59 7.59 0 01-.331.142.989.989 0 01.043-.2c.245-.905.383-1.82.387-2.554.002-.362.002-.364.037-.373h.006zm-.504.193c.021.022.006.834-.02 1.056a9.206 9.206 0 01-.418 1.837c-.014.017-.511-.468-.676-.66a4.918 4.918 0 01-.669-.973c-.082-.162-.214-.484-.202-.493.056-.04 1.971-.78 1.985-.767zm-2.375.936c.004 0 .008.001.01.004a.881.881 0 01.056.131c.116.315.376.782.602 1.08a6.247 6.247 0 001.017 1.06c.023.02.03.016-.562.24a48.53 48.53 0 01-2.294.8c-.327.106-.604.195-.615.2-.033.011-.023-.009.073-.158.427-.666 1.073-1.97 1.435-2.892.062-.16.122-.32.133-.356.015-.052.031-.07.08-.092a.149.149 0 01.065-.017zm-.728.3c.01.009-.174.398-.356.751-.351.686-.739 1.361-1.253 2.185l-.182.288c-.018.027-.026.018-.082-.094a3.307 3.307 0 01-.28-.842 3.39 3.39 0 01.02-1.083c.047-.227.045-.222.152-.276.462-.237 1.966-.942 1.981-.929zm6.268.255v.154a20.106 20.106 0 01-.255 2.992 9.362 9.362 0 01-1.898-.782c-.354-.194-.865-.507-.85-.522.003-.004.154-.083.334-.177.714-.37 1.395-.77 1.988-1.166.222-.148.555-.389.629-.454zM4.981 15.41c.015 0 .011.028-.012.161a4.137 4.137 0 00-.041.39c-.03.532.057.924.32 1.46.074.15.132.274.129.276-.027.023-2.43.726-3.186.933l-.435.12c-.027.008-.029.002-.02-.06.083-.533.49-1.232 1.058-1.82.378-.39.68-.622 1.195-.915a30.782 30.782 0 01.992-.545zm5.669 1.015c.002-.002.091.045.197.107.777.449 1.86.87 2.783 1.081l.084.02-.115.063c-.482.268-2.071.929-3.694 1.537a68.82 68.82 0 00-.513.194.314.314 0 01-.082.027c0-.004.067-.132.149-.286.456-.852.91-1.887 1.144-2.605.023-.073.044-.135.047-.138zm-.578.19a1.39 1.39 0 01-.063.169 23.534 23.534 0 01-1.261 2.54 9.009 9.009 0 01-.252.433c-.005 0-.114-.066-.244-.145-.77-.472-1.452-1.052-1.9-1.617l-.064-.08.332-.091a23.616 23.616 0 003.19-1.103c.142-.06.26-.109.262-.106zm3.59 1.253c.001 0 .002.001.002.003 0 .08-.183.828-.336 1.37-.128.453-.236.808-.435 1.437a8.533 8.533 0 01-.168.504 15.004 15.004 0 01-3-.841 7.964 7.964 0 01-.639-.283c-.006-.007.213-.11.486-.23 1.655-.721 3.369-1.543 3.955-1.896a.432.432 0 01.135-.064zm-8.287.283c.009.009-.454.671-1.1 1.576l-.587.823c-.097.139-.245.358-.329.488l-.153.236-.162-.137c-.191-.16-.525-.501-.677-.69-.312-.389-.523-.798-.607-1.174-.038-.174-.04-.262-.003-.273a176.26 176.26 0 011.934-.455l1.3-.305c.209-.05.382-.09.384-.089zm.465.178l.117.131a6.763 6.763 0 001.706 1.394c.115.066.202.124.195.128a281.967 281.967 0 01-4.33 1.53.858.858 0 01-.072-.048l-.067-.048.105-.152c.34-.493.768-1.035 1.705-2.162zm2.9 2.073c.003-.003.165.054.362.128.473.177.844.292 1.347.418.617.155 1.51.31 2.038.354.08.006.122.016.11.024-.025.016-.56.194-.953.318a258.526 258.526 0 01-4.636 1.363c-.035.007-.157-.025-.157-.04 0-.009.087-.119.193-.246a22.027 22.027 0 001.476-1.984 56.9 56.9 0 01.22-.335zm-.642.018c.005.005-.253.418-.706 1.132-.192.301-.409.645-.483.762-.075.118-.184.298-.242.4l-.107.185-.054-.014c-.13-.035-1.049-.36-1.291-.456-.301-.12-.615-.264-.846-.389-.289-.156-.655-.388-.627-.397l1.105-.302c1.592-.434 2.473-.683 3.05-.864.109-.033.199-.059.2-.057zm4.523 1.061h.006c.015.038-.575 1.67-.79 2.188-.049.116-.066.145-.092.143a55.54 55.54 0 01-1.433-.2c-.906-.138-2.423-.403-2.806-.49l-.089-.02.543-.122c1.164-.262 1.723-.403 2.29-.577a16.544 16.544 0 002.138-.824c.113-.052.21-.093.233-.098Z" />
  </SvgIcon>
);

const IconSalesforce = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <SvgIcon className={className} style={style} viewBox="0 0 24 24">
    <path d="M10.006 5.415a4.195 4.195 0 013.045-1.306c1.56 0 2.954.9 3.69 2.205.63-.3 1.35-.45 2.1-.45 2.85 0 5.159 2.34 5.159 5.22s-2.31 5.22-5.176 5.22c-.345 0-.69-.044-1.02-.104a3.75 3.75 0 01-3.3 1.95c-.6 0-1.155-.15-1.65-.375A4.314 4.314 0 018.88 20.4a4.302 4.302 0 01-4.05-2.82c-.27.062-.54.076-.825.076-2.204 0-4.005-1.8-4.005-4.05 0-1.5.811-2.805 2.01-3.51-.255-.57-.39-1.2-.39-1.846 0-2.58 2.1-4.65 4.65-4.65 1.53 0 2.85.705 3.72 1.8" />
  </SvgIcon>
);

const IconInformix = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <SvgIcon className={className} style={style} viewBox="0 0 192.756 192.756">
    <path d="M21.129 78.895l-1.157 4.1h-3.715l-8.691 30.281H4.903a2.05 2.05 0 0 1-2.068-2.068V80.962c0-1.156.981-2.068 2.068-2.068h16.226v.001zm7.746 0l-8.657 30.281H18.36l7.044-24.708-1.402-1.473-8.656 30.281h16.017a2.05 2.05 0 0 0 2.067-2.068V80.962c0-1.156-1.016-2.068-2.067-2.068h-2.488v.001zM181.301 103.121l-6.344 10.094h-2.348l7.5-11.846-7.255-11.671h2.558l5.889 9.638 5.816-9.638h2.385l-7.08 11.671 7.5 11.846h-2.524l-6.097-10.094zM167.352 89.943h2.312v23.272h-2.312V89.943zM151.336 110.199l6.799-20.256h3.295v23.272h-2.104V92.501l-7.01 20.714h-1.892l-7.008-20.468v20.468h-2.139V89.943h3.049l7.01 20.256zM132.254 101.662c3.994 1.297 1.893 9.639 3.574 11.146v.455h-2.383c-1.893-3.014 1.682-10.619-4.906-10.619h-6.52v10.619h-2.102V89.747h8.621c9.112 0 8.901 9.884 3.716 11.915zM122.02 91.78v8.902h7.01c2.803 0 4.416-2.068 4.416-4.871 0-3.785-3.014-4.031-6.098-4.031h-5.328zM93.133 101.438c0-16.227 23.904-16.471 23.904-.281 0 16.648-23.904 17.138-23.904.281zm2.72 0c-.247 13.809 18.463 14.088 18.463-.281 0-12.686-17.638-13.668-18.463.281zM79.175 102.139v11.076h-2.103V89.698h13.809v2.278H79.175v8.131H89.9v2.032H79.175zM70.484 109.955V89.943h2.102v23.272h-2.312L57.868 92.958v20.257h-2.104V89.943h2.314l12.406 20.012zM48.58 89.943h2.313v23.272H48.58V89.943z" />
  </SvgIcon>
);

import { Cable, Link2 } from "lucide-react";

export const CONNECTORS = [
  { type: "postgres", label: "PostgreSQL", icon: SiPostgresql, fields: ["host", "port", "user", "password", "database", "schema", "table"] },
  { type: "sqlserver", label: "SQL Server", icon: IconSqlServer, fields: ["host", "port", "user", "password", "database", "table"] },
  { type: "mysql", label: "MySQL", icon: SiMysql, fields: ["host", "port", "user", "password", "database", "table"] },
  { type: "supabase", label: "Supabase", icon: SiSupabase, fields: ["host", "port", "user", "password", "database", "schema", "table"] },
  { type: "informix", label: "Informix", icon: IconInformix, fields: ["host", "port", "server", "dsn", "user", "password", "database", "table"] },
  { type: "rest", label: "API REST", icon: Cable, fields: ["url", "method", "headers", "json_path", "fields"] },
  { type: "url", label: "URL / CSV", icon: Link2, fields: ["url", "format"] },
  { type: "sheets", label: "Google Sheets", icon: SiGooglesheets, fields: ["url", "format"] },
  { type: "salesforce", label: "Salesforce", icon: IconSalesforce, fields: ["instance_url", "api_token", "soql"] },
];

export const DB_TYPES = ["postgres", "sqlserver", "mysql", "supabase", "informix"];
export const SOURCE_CONNECTOR_TYPES = ["url", "sheets", "rest", "salesforce"];

export const connectorLabel = (type: string) => CONNECTORS.find((c) => c.type === type)?.label || type;

export function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}

export const inputCls =
  "mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white";

export function Spinner() {
  return <Loader2 className="w-4 h-4 animate-spin" />;
}

export function ErrorBanner({ error, onRetry }: { error: string; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
      <XCircle className="w-4 h-4" /> {error}
      {onRetry && <button onClick={onRetry} className="underline ml-auto">Reintentar</button>}
    </div>
  );
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return "nunca";
  const date = new Date(value);
  const diff = Date.now() - date.getTime();
  if (isNaN(diff) || diff < 0) return date.toLocaleString();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return "hace " + sec + "s";
  const min = Math.floor(sec / 60);
  if (min < 60) return "hace " + min + "min";
  const hr = Math.floor(min / 60);
  if (hr < 24) return "hace " + hr + "h";
  return date.toLocaleString();
}

export function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob(["\ufeff" + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function toCSV(rows: Record<string, any>[]): string {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  const escape = (v: any) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(","), ...rows.map((r) => keys.map((k) => escape(r[k])).join(","))].join("\n");
}

export function SkeletonRow() {
  return (
    <div className="animate-pulse">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex gap-4 px-4 py-4 border-b border-slate-100">
          <div className="h-4 w-4 bg-slate-200 rounded" />
          <div className="h-4 w-56 bg-slate-200 rounded" />
          <div className="h-4 w-32 bg-slate-200 rounded" />
          <div className="h-4 w-20 bg-slate-200 rounded" />
          <div className="h-4 w-20 bg-slate-200 rounded" />
          <div className="h-8 w-44 bg-slate-200 rounded" />
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog({ title, message, confirmText = "Eliminar", onCancel, onConfirm }: {
  title: string; message: string; confirmText?: string; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-4" onClick={onCancel}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        <p className="mt-2 text-sm text-slate-600">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onCancel} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">Cancelar</button>
          <button onClick={onConfirm} className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700">{confirmText}</button>
        </div>
      </div>
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const cls = status === "ok" ? "bg-emerald-50 text-emerald-700"
    : status === "error" ? "bg-red-50 text-red-600"
    : "bg-slate-100 text-slate-500";
  return <span className={`text-xs px-2 py-1 rounded-full ${cls}`}>{status}</span>;
}

// Colores de marca de cada conector (logo + fondo suave), al estilo de la galeria de
// conectores de Looker Studio.
export const CONNECTOR_BRAND: Record<string, { color: string; bg: string; ring: string }> = {
  postgres: { color: "#336791", bg: "#EAF1FA", ring: "#BFD3EC" },
  sqlserver: { color: "#CC2927", bg: "#FCEDEC", ring: "#F2C4C3" },
  mysql: { color: "#00758F", bg: "#E6F4F7", ring: "#B3DCE5" },
  supabase: { color: "#3ECF8E", bg: "#E9FAF2", ring: "#B9EDD5" },
  informix: { color: "#0F62FE", bg: "#E8EFFF", ring: "#BCD0FF" },
  rest: { color: "#7C3AED", bg: "#F3EEFE", ring: "#D9C9FB" },
  url: { color: "#475569", bg: "#F1F5F9", ring: "#CBD5E1" },
  sheets: { color: "#0F9D58", bg: "#E7F6EE", ring: "#B5E3CB" },
  salesforce: { color: "#00A1E0", bg: "#E5F6FC", ring: "#B0E3F6" },
};

export function ConnectorIcon({ type, className, brand = true }: { type: string; className?: string; brand?: boolean }) {
  const ci = CONNECTORS.find((x) => x.type === type);
  const Icon = ci?.icon || Server;
  const color = brand ? CONNECTOR_BRAND[type]?.color : undefined;
  return <Icon className={className || "w-3.5 h-3.5"} style={color ? { color } : undefined} />;
}

/** Logo del conector en una baldosa con su color de marca. size: sm (28px) | md (40px) | lg (56px). */
export function ConnectorLogo({ type, size = "md", className = "" }: { type: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const ci = CONNECTORS.find((x) => x.type === type);
  const Icon = ci?.icon || Server;
  const b = CONNECTOR_BRAND[type] || { color: "#64748B", bg: "#F1F5F9", ring: "#CBD5E1" };
  const box = size === "sm" ? "w-7 h-7 rounded-md" : size === "lg" ? "w-14 h-14 rounded-2xl" : "w-10 h-10 rounded-xl";
  const icon = size === "sm" ? "w-4 h-4" : size === "lg" ? "w-8 h-8" : "w-6 h-6";
  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${box} ${className}`}
      style={{ background: b.bg, boxShadow: `inset 0 0 0 1px ${b.ring}` }} title={ci?.label || type}>
      <Icon className={icon} style={{ color: b.color }} />
    </span>
  );
}

export function sourceLabel(c: any): string {
  return c.config?.sql ? "SQL personalizado" : c.config?.table ? c.config.table : "Sin fuente definida";
}

export type Toast = { id: number; kind: "ok" | "err"; text: string };

export function ToastStack({ toasts, onClose }: { toasts: Toast[]; onClose: (id: number) => void }) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[70] space-y-2 w-80">
      {toasts.map((t) => (
        <div key={t.id} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm shadow-lg ${t.kind === "ok" ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}`}>
          {t.kind === "ok" ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
          <span className="flex-1">{t.text}</span>
          <button onClick={() => onClose(t.id)} className="opacity-70 hover:opacity-100">X</button>
        </div>
      ))}
    </div>
  );
}

export function SecretField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label}>
      <div className="relative mt-1">
        <input
          type={show ? "text" : "password"}
          className={inputCls + " pr-9"}
          value={value || ""}
          onChange={onChange}
          placeholder={placeholder}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          title={show ? "Ocultar" : "Mostrar"}
          className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </Field>
  );
}

export function StatCard({ label, value, sub, icon, accent }: { label: string; value: React.ReactNode; sub?: string; icon: React.ReactNode; accent: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${accent}`}>{icon}</div>
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wide text-slate-500 font-medium">{label}</p>
        <p className="text-xl font-bold text-slate-900 leading-tight">{value}</p>
        {sub && <p className="text-xs text-slate-400 truncate">{sub}</p>}
      </div>
    </div>
  );
}
