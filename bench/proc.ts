// Finds and reads the processes of one app through /proc and its cgroup.
import { readdirSync, readFileSync, statSync } from "node:fs";

const read = (p: string) => { try { return readFileSync(p, "utf8"); } catch { return undefined; } };

interface Stat { pid: number; ppid: number; comm: string; state: string; ticks: number }
export function stat(pid: number): Stat | undefined {
  const s = read(`/proc/${pid}/stat`);
  if (!s) return;
  const end = s.lastIndexOf(")");
  const f = s.slice(end + 2).split(" ");
  return { pid, comm: s.slice(s.indexOf("(") + 1, end), state: f[0]!, ppid: Number(f[1]), ticks: Number(f[11]) + Number(f[12]) };
}
export const allPids = () => readdirSync("/proc").filter((n) => /^\d+$/.test(n)).map(Number);

/**
 * Everything the app started. The run lives in its own systemd scope, and a process cannot leave its
 * cgroup by re-parenting, so WebKit's and Chromium's helpers are all here. Descendants by parent id are
 * added in case something was moved to another cgroup.
 */
export function members(cgroup: string): number[] {
  const set = new Set<number>();
  const walk = (dir: string) => {
    for (const l of (read(`${dir}/cgroup.procs`) ?? "").split("\n")) if (l) set.add(Number(l));
    try { for (const d of readdirSync(dir, { withFileTypes: true })) if (d.isDirectory()) walk(`${dir}/${d.name}`); } catch { /* gone */ }
  };
  walk(cgroup);
  const all = allPids().map(stat).filter((s) => !!s);
  for (let grew = true; grew;) {
    grew = false;
    for (const s of all) if (!set.has(s.pid) && set.has(s.ppid)) { set.add(s.pid); grew = true; }
  }
  return [...set].sort((a, b) => a - b);
}

/** A name that tells processes of one app apart: `Kiln gpu-process`, `WebKitWebProcess`. */
export function label(pid: number): string {
  const args = (read(`/proc/${pid}/cmdline`) ?? "").split(/[\0 ]/).filter(Boolean);
  const name = (args[0] ?? stat(pid)?.comm ?? "?").split("/").pop()!;
  const type = args.find((a) => a.startsWith("--type="))?.slice(7);
  const sub = args.find((a) => a.startsWith("--utility-sub-type="))?.slice(19).split(".")[0];
  return [name, type, sub].filter(Boolean).join(" ");
}

export interface Gpu { totalKb: number; residentKb: number; sharedKb: number; renderNs: number }
/** DRM clients of these processes. A client seen through several descriptors or processes counts once. */
export function gpu(pids: number[]): Map<number, Gpu> {
  const seen = new Set<string>();
  const out = new Map<number, Gpu>();
  const unit: Record<string, number> = { KiB: 1, MiB: 1024, GiB: 1024 * 1024 };
  for (const pid of pids) {
    let fds: string[] = [];
    try { fds = readdirSync(`/proc/${pid}/fdinfo`); } catch { continue; }
    for (const fd of fds) {
      const s = read(`/proc/${pid}/fdinfo/${fd}`);
      const id = s && /drm-client-id:\s*(\d+)/.exec(s)?.[1];
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const g = out.get(pid) ?? { totalKb: 0, residentKb: 0, sharedKb: 0, renderNs: 0 };
      for (const m of s.matchAll(/^drm-(total|resident|shared)-(?:system|stolen-system|vram|gtt|local|stolen)\w*:\s*(\d+)(?: (\w+))?/gm)) {
        const kb = m[3] ? Number(m[2]) * unit[m[3]]! : Number(m[2]) / 1024;
        g[`${m[1]}Kb` as "totalKb" | "residentKb" | "sharedKb"] += kb;
      }
      for (const m of s.matchAll(/^drm-engine-\w[\w-]*:\s*(\d+) ns/gm)) g.renderNs += Number(m[1]);
      out.set(pid, g);
    }
  }
  return out;
}

export interface ProcMemory { pid: number; name: string; pssKb: number; swapPssKb: number; ussKb: number; anonKb: number; fileKb: number; shmemKb: number; gpuKb: number }
export function memory(pids: number[]): ProcMemory[] {
  const g = gpu(pids);
  return pids.flatMap((pid) => {
    const name = label(pid);
    const s = read(`/proc/${pid}/smaps_rollup`);
    if (!s) {
      const now = stat(pid);
      if (!now || now.state === "Z") return []; // it ended while we looked
      throw new Error(`cannot read the memory of ${name} (${pid}); the sum would be too small`);
    }
    const kb = (k: string) => Number(new RegExp(`^${k}:\\s*(\\d+)`, "m").exec(s)?.[1] ?? 0);
    return [{
      pid, name, pssKb: kb("Pss"), swapPssKb: kb("SwapPss"), ussKb: kb("Private_Clean") + kb("Private_Dirty") + kb("Private_Hugetlb"),
      anonKb: kb("Pss_Anon"), fileKb: kb("Pss_File"), shmemKb: kb("Pss_Shmem"), gpuKb: Math.round(g.get(pid)?.totalKb ?? 0),
    }];
  });
}

/** Files from outside `own` that these processes have mapped: what the system has to provide. */
export function systemFiles(pids: number[], own: string[]): { files: number; bytes: number; biggest: [string, number][] } {
  const found = new Map<string, number>();
  for (const pid of pids) for (const l of (read(`/proc/${pid}/maps`) ?? "").split("\n")) {
    const path = /\s(\/(?:usr|lib|opt)\/.*)$/.exec(l)?.[1];
    if (!path || found.has(path) || own.some((d) => path.startsWith(d))) continue;
    try { found.set(path, statSync(path).size); } catch { /* deleted */ }
  }
  const all = [...found].sort((a, b) => b[1] - a[1]);
  return { files: all.length, bytes: all.reduce((n, [, s]) => n + s, 0), biggest: all.slice(0, 12) };
}

export const ticksPerSecond = Number(Bun.spawnSync(["getconf", "CLK_TCK"]).stdout.toString()) || 100;

/** Share of the whole machine that was busy, 0 to 1, over `ms`. */
export async function busy(ms: number): Promise<number> {
  const at = () => { const f = read("/proc/stat")!.split("\n")[0]!.trim().split(/\s+/).slice(1, 9).map(Number); return { idle: f[3]! + f[4]!, all: f.reduce((a, b) => a + b, 0) }; };
  const a = at(); await Bun.sleep(ms); const b = at();
  return 1 - (b.idle - a.idle) / Math.max(1, b.all - a.all);
}

export function machine() {
  const mem = read("/proc/meminfo")!;
  const kb = (k: string) => Number(new RegExp(`^${k}:\\s*(\\d+)`, "m").exec(mem)?.[1] ?? 0);
  return { load1: Number(read("/proc/loadavg")!.split(" ")[0]), availableMb: Math.round(kb("MemAvailable") / 1024), swapUsedMb: Math.round((kb("SwapTotal") - kb("SwapFree")) / 1024) };
}
export { read };
