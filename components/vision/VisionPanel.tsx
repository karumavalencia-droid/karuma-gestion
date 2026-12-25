"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/Card";
import type { CamaraVision, RespuestaVision } from "@/lib/vision/estado";

// Esta página es solo para el propietario, que lee chino: por eso no pasa por
// las traducciones generales de la aplicación.
const TEXTO_ESTADO: Record<CamaraVision["estado"], string> = {
  en_linea: "正常",
  conectando: "正在连接",
  reintentando: "连不上，正在自动重试",
  clave_rechazada: "录像机密码不对",
  detenida: "已停止",
};

type Tono = "bien" | "aviso" | "mal" | "neutro";
const COLOR: Record<Tono, string> = {
  bien: "bg-emerald-500",
  aviso: "bg-amber-500",
  mal: "bg-red-500",
  neutro: "bg-gray-400",
};

function hace(segundos: number): string {
  if (segundos < 60) return "刚刚";
  if (segundos < 3600) return `${Math.floor(segundos / 60)} 分钟前`;
  if (segundos < 86400) return `${Math.floor(segundos / 3600)} 小时前`;
  return `${Math.floor(segundos / 86400)} 天前`;
}

/** Con noticias viejas no se sabe nada: nunca se enseña como si fuera actual. */
export function resumen(r: RespuestaVision): { tono: Tono; titulo: string; ayuda: string } {
  if (r.situacion === "sin_datos")
    return { tono: "neutro", titulo: "还没有启用", ayuda: "主机装好并连接后台后，这里会显示摄像头状态。" };
  if (r.situacion === "sin_noticias")
    return {
      tono: "mal",
      titulo: "主机没有消息",
      ayuda: `最后一次消息：${hace(r.hace_s)}。请检查主机有没有开机、店里网络是否正常。`,
    };
  const { servicio, sano, camaras } = r.informe;
  if (!servicio || !sano)
    return { tono: "mal", titulo: "监控程序有问题", ayuda: "主机开着，但监控程序没有正常运行。可以重启一次主机。" };
  if (camaras.some((c) => c.estado === "clave_rechazada"))
    return { tono: "mal", titulo: "录像机密码不对", ayuda: "不要重启主机。请在主机上重新输入录像机密码。" };
  const bien = camaras.filter((c) => c.imagen).length;
  if (bien === camaras.length && camaras.some((c) => c.simulada))
    return { tono: "bien", titulo: "模拟测试正常", ayuda: "现在是模拟画面，还没有接真实摄像头。" };
  if (bien === camaras.length) return { tono: "bien", titulo: "全部正常", ayuda: `${bien} 路摄像头都在线。` };
  return {
    tono: "aviso",
    titulo: `${camaras.length} 路里有 ${camaras.length - bien} 路没有画面`,
    ayuda: "程序会自动重试。如果一直不好，请检查录像机的电源和网线。",
  };
}

export function VisionPanel() {
  const [datos, setDatos] = useState<RespuestaVision | null>(null);
  const [error, setError] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const r = await fetch("/api/vision/estado", { cache: "no-store" });
      if (!r.ok) throw new Error();
      setDatos(await r.json());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
    const t = setInterval(() => void cargar(), 30_000);
    return () => clearInterval(t);
  }, [cargar]);

  const r = error
    ? { tono: "neutro" as const, titulo: "暂时读不到状态", ayuda: "网页连不上后台，会自动重试。" }
    : datos && resumen(datos);
  const camaras = !error && datos?.situacion === "al_dia" && datos.informe.servicio ? datos.informe.camaras : [];

  return (
    <div lang="zh" className="mx-auto max-w-2xl space-y-4">
      <Card>
        <div className="flex items-start justify-between gap-4">
          <div role="status">
            <p className="flex items-center gap-2 text-xl font-semibold text-gray-900">
              {r && <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full ${COLOR[r.tono]}`} />}
              {r?.titulo ?? "正在读取…"}
            </p>
            {r && <p className="mt-1 text-sm text-gray-600">{r.ayuda}</p>}
          </div>
          <button
            type="button"
            onClick={() => void cargar()}
            disabled={cargando}
            aria-label="刷新"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-5 w-5 ${cargando ? "animate-spin" : ""}`} />
          </button>
        </div>
      </Card>

      {camaras.length > 0 && (
        <Card title="摄像头">
          <ul className="divide-y divide-gray-100">
            {camaras.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <span className="font-medium text-gray-900">
                  {c.id.replace(/^cam-?(\d+)$/, "$1 号摄像头")}
                  {c.simulada && <span className="ml-2 text-xs font-normal text-gray-500">模拟画面</span>}
                </span>
                <span className="flex items-center gap-2 text-right text-sm text-gray-700">
                  <span
                    aria-hidden
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLOR[c.imagen ? "bien" : c.estado === "clave_rechazada" ? "mal" : "aviso"]}`}
                  />
                  {c.estado === "en_linea" && !c.imagen ? "画面中断" : TEXTO_ESTADO[c.estado]}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="px-1 text-xs text-gray-500">只有你的管理员账号能看到这一页。这里只显示状态，不显示画面。</p>
    </div>
  );
}
