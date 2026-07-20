import { encodeKitchenSlip } from "./escpos.mjs";
import { sendRawToPrinter } from "./print-tcp.mjs";

/**
 * @param {string} baseUrl
 * @param {string} token
 * @param {string} path
 * @param {object} [body]
 */
async function api(baseUrl, token, path, body) {
  const res = await fetch(new URL(path, baseUrl).toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || `http_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

export async function pairBridge({ baseUrl, code, deviceName }) {
  const res = await fetch(new URL("/api/bridge/pair", baseUrl).toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ code, device_name: deviceName }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `pair_failed_${res.status}`);
  }
  return json;
}

export async function heartbeat(cfg) {
  return api(cfg.base_url, cfg.device_token, "/api/bridge/heartbeat", {
    printer_ok: true,
    printer_target: {
      host: cfg.printer_host,
      port: cfg.printer_port,
    },
  });
}

export async function claimAndPrint(cfg) {
  const claimed = await api(cfg.base_url, cfg.device_token, "/api/bridge/jobs/claim", {
    limit: 5,
  });
  const jobs = Array.isArray(claimed.jobs) ? claimed.jobs : [];
  for (const job of jobs) {
    try {
      const bytes = encodeKitchenSlip(job.payload || {});
      await sendRawToPrinter(cfg.printer_host, Number(cfg.printer_port) || 9100, bytes);
      await api(cfg.base_url, cfg.device_token, `/api/bridge/jobs/${job.id}/ack`, {
        ok: true,
      });
      console.log(`[ok] printed job ${job.id}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`[fail] job ${job.id}:`, msg);
      try {
        await api(cfg.base_url, cfg.device_token, `/api/bridge/jobs/${job.id}/ack`, {
          ok: false,
          error_code: "printer_offline",
          error_detail: msg.slice(0, 400),
        });
      } catch (ackErr) {
        console.error("[ack fail]", ackErr);
      }
    }
  }
  return jobs.length;
}

export async function runLoop(cfg, { intervalMs = 2500 } = {}) {
  console.log(`CHAYA kitchen bridge running → ${cfg.printer_host}:${cfg.printer_port}`);
  console.log(`API ${cfg.base_url} · Ctrl+C to stop`);
  for (;;) {
    try {
      await heartbeat(cfg);
      const n = await claimAndPrint(cfg);
      if (n === 0) await sleep(intervalMs);
    } catch (e) {
      console.error("[loop]", e instanceof Error ? e.message : e);
      await sleep(intervalMs);
    }
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
