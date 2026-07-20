#!/usr/bin/env node
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

import { configPath, loadConfig, saveConfig } from "./config.mjs";
import { encodeTestSlip } from "./escpos.mjs";
import { sendRawToPrinter } from "./print-tcp.mjs";
import { pairBridge, runLoop } from "./client.mjs";

const DEFAULT_BASE = "https://chaya-app.vercel.app";

async function prompt(rl, q, fallback = "") {
  const a = (await rl.question(q)).trim();
  return a || fallback;
}

async function cmdPair() {
  const rl = readline.createInterface({ input, output });
  try {
    const base =
      process.env.CHAYA_BRIDGE_BASE_URL?.trim() ||
      (await prompt(rl, `API URL [${DEFAULT_BASE}]: `, DEFAULT_BASE));
    const code = await prompt(rl, "페어링 코드 6자리: ");
    const host = await prompt(rl, "프린터 IP: ");
    const port = await prompt(rl, "포트 [9100]: ", "9100");
    const name = await prompt(rl, "기기 이름 [주방 프린터]: ", "주방 프린터");

    if (!/^\d{6}$/.test(code)) {
      console.error("코드는 숫자 6자리여야 합니다.");
      process.exitCode = 1;
      return;
    }
    if (!host) {
      console.error("프린터 IP가 필요합니다.");
      process.exitCode = 1;
      return;
    }

    const result = await pairBridge({ baseUrl: base, code, deviceName: name });
    await saveConfig({
      base_url: base.replace(/\/$/, ""),
      device_token: result.device_token,
      tenant_slug: result.tenant_slug,
      device_id: result.device_id,
      printer_host: host,
      printer_port: Number(port) || 9100,
      device_name: name,
    });
    console.log("페어링 완료. 설정:", configPath());
    console.log("이어서: npm run run  (또는 node src/cli.mjs run)");
  } finally {
    rl.close();
  }
}

async function cmdTestPrint() {
  const cfg = await loadConfig();
  if (!cfg.printer_host) {
    console.error("설정이 없습니다. 먼저 pair 하세요.");
    process.exitCode = 1;
    return;
  }
  const bytes = encodeTestSlip(cfg.tenant_slug || "CHAYA");
  await sendRawToPrinter(cfg.printer_host, Number(cfg.printer_port) || 9100, bytes);
  console.log("테스트 출력 전송 완료");
}

async function cmdRun() {
  const cfg = await loadConfig();
  if (!cfg.device_token || !cfg.base_url || !cfg.printer_host) {
    console.error("설정이 없습니다. 먼저: node src/cli.mjs pair");
    process.exitCode = 1;
    return;
  }
  await runLoop(cfg);
}

async function cmdStatus() {
  const cfg = await loadConfig();
  console.log("config:", configPath());
  console.log(
    JSON.stringify(
      {
        base_url: cfg.base_url ?? null,
        tenant_slug: cfg.tenant_slug ?? null,
        printer_host: cfg.printer_host ?? null,
        printer_port: cfg.printer_port ?? null,
        has_token: Boolean(cfg.device_token),
      },
      null,
      2,
    ),
  );
}

const cmd = process.argv[2] || "help";
if (cmd === "pair") await cmdPair();
else if (cmd === "run") await cmdRun();
else if (cmd === "test-print") await cmdTestPrint();
else if (cmd === "status") await cmdStatus();
else {
  console.log(`CHAYA kitchen print bridge

  node src/cli.mjs pair         페어링 + 프린터 IP 설정
  node src/cli.mjs test-print   테스트 출력
  node src/cli.mjs run          출력 루프 (상주)
  node src/cli.mjs status       설정 확인

설정: ${configPath()}
`);
}
