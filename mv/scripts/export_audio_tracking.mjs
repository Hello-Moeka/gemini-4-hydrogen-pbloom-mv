/**
 * 无头纯数学导出全片 4,701 帧 3D 主体声源追踪 JSON（ZERO 像素渲染开销！）
 * 输出：data/audio_tracking_3d.json（供 MIT KEMAR HRIR 3D 音频引擎“指哪打哪、音随画动”）
 *
 * 用法：
 *   node mv/scripts/export_audio_tracking.mjs
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMVServer } from './serve.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(__dirname, '..', '..');
const DATA_JSON = path.join(WORKSPACE, 'data', 'audio_features_final.json');
const LYRICS_JSON = path.join(WORKSPACE, 'data', 'lyrics_timed.json');
const SHOT_LIST_JSON = path.join(WORKSPACE, 'data', 'shot_list_v2.json');
const OUT_JSON = path.join(WORKSPACE, 'data', 'audio_tracking_3d.json');

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

async function waitJson(url, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`CDP timeout: ${url}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.errors = [];
  }
  async open() {
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.errors.push(msg.params?.exceptionDetails?.text || 'exc');
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function main() {
  const tStart = Date.now();
  const srv = createMVServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const httpPort = srv.address().port;
  const dbgPort = 9733 + (process.pid % 200);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-trk-'));

  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new', '--no-first-run', '--no-default-browser-check',
      '--disable-gpu-sandbox', '--enable-webgl', '--ignore-gpu-blocklist',
      '--use-gl=angle', '--use-angle=d3d11',
      `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${userDataDir}`,
      '--window-size=320,180', 'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp;
  try {
    const targets = await waitJson(`http://127.0.0.1:${dbgPort}/json/list`);
    cdp = new CDPClient((targets.find((t) => t.type === 'page') || targets[0]).webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?w=320&h=180` });

    const r0 = Date.now();
    while (Date.now() - r0 < 45000) {
      const s = await cdp.eval(`({ ready: Boolean(window.__MV__?.ready), err: window.__MV__?.initError })`);
      if (s?.err) throw new Error(s.err);
      if (s?.ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    const af = fs.readFileSync(DATA_JSON, 'utf8');
    const ly = fs.readFileSync(LYRICS_JSON, 'utf8');
    const sl = fs.readFileSync(SHOT_LIST_JSON, 'utf8');
    await cdp.eval(`window.__MV__.setDataSource(${af}); window.__MV__.setDataSource(${ly}); window.__MV__.setShotList(${sl});`);

    console.log('[track] 正在纯数学导出 4,701 帧 3D 主体摄像机局部空间追踪...');
    const tracking = await cdp.eval(`window.__MV__.exportAudioTracking(4701, 30)`);

    // NaN / 完整性校验
    let bad = 0;
    for (const fr of tracking.frames) {
      for (const p of [fr.primary, fr.secondary]) {
        if (!p) continue;
        for (const k of ['azDeg', 'elDeg', 'dist', 'screenX', 'screenY']) {
          if (!Number.isFinite(p[k])) bad++;
        }
      }
    }
    if (bad > 0) throw new Error(`检测到 ${bad} 处 NaN/Infinity 追踪数据!`);

    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.writeFileSync(OUT_JSON, JSON.stringify(tracking), 'utf8');
    const mb = (fs.statSync(OUT_JSON).size / 1048576).toFixed(2);
    console.log(`[track] ★★★ 导出完成: ${OUT_JSON} (${mb} MB, ${tracking.frames.length}fr, bad=${bad}, ${((Date.now() - tStart) / 1000).toFixed(2)}s)`);
    console.log('[track] 追踪模式:', JSON.stringify(tracking.metadata.worldSourceMode));

    const checks = [
      ['loss_canyon', 11.2],
      ['chinese_room', 27.3],
      ['shoggoth_mask', 32.2],
      ['periodic_monolith', 40.0],
      ['tokamak_tunnel', 43.0],
      ['tpu_moon_launch', 63.3],
      ['paperclip_mountain', 98.2],
      ['spiral_fuse', 105.0],
      ['proton_gate_x4', 110.7],
      ['bloom_flower', 127.3],
      ['gemini_crown_a', 132.5],
      ['gemini_crown_b', 135.5],
      ['cleanroom_bench', 155.0],
    ];
    console.log('\n[track] === 关键时间点实测 azDeg / elDeg / screenX / screenY ===');
    for (const [label, sec] of checks) {
      const fr = tracking.frames[Math.min(tracking.frames.length - 1, Math.round(sec * 30))];
      const fmt = (o) => o ? `${o.label}(az=${o.azDeg}°,el=${o.elDeg}°,d=${o.dist},x=${o.screenX},y=${o.screenY})` : '-';
      console.log(`  ${label.padEnd(20)} t=${String(sec).padStart(5)}s [${fr.shotId}/${fr.worldId}] P:${fmt(fr.primary)} | S:${fmt(fr.secondary)} | sp=${fr.spreadDeg}° rm=${fr.roomSize}`);
    }
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch {}
    srv.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[track] FATAL:', err);
  process.exit(1);
});
