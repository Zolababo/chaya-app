/** payload JSON → ESC/POS bytes (UTF-8 text mode). */

function enc(s) {
  return Buffer.from(String(s), "utf8");
}

function padLine(left, right, width = 42) {
  const l = String(left);
  const r = String(right);
  const space = Math.max(1, width - [...l].length - [...r].length);
  return l + " ".repeat(space) + r;
}

function fmtKst(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * @param {object} payload
 * @returns {Buffer}
 */
export function encodeKitchenSlip(payload) {
  const chunks = [];
  chunks.push(Buffer.from([0x1b, 0x40])); // ESC @
  chunks.push(Buffer.from([0x1b, 0x61, 0x01])); // center
  chunks.push(Buffer.from([0x1b, 0x45, 0x01])); // bold on
  chunks.push(enc(payload.store_name || "CHAYA"));
  chunks.push(enc("\n"));
  chunks.push(Buffer.from([0x1b, 0x45, 0x00]));
  chunks.push(Buffer.from([0x1b, 0x61, 0x00])); // left
  chunks.push(enc("------------------------------------------\n"));

  const table = payload.table_no ? `테이블 ${payload.table_no}` : "테이블 —";
  const orderNo =
    payload.order_no != null && Number.isFinite(Number(payload.order_no))
      ? `#${payload.order_no}`
      : "";
  chunks.push(enc(padLine(table, orderNo) + "\n"));
  chunks.push(enc(`${fmtKst(payload.created_at)}\n`));
  chunks.push(enc("------------------------------------------\n"));

  for (const line of payload.lines || []) {
    const name = line.name || "";
    const qty = `x${line.qty ?? 1}`;
    chunks.push(enc(padLine(name, qty) + "\n"));
    for (const opt of line.options || []) {
      if (opt) chunks.push(enc(`  · ${opt}\n`));
    }
  }

  chunks.push(enc("------------------------------------------\n"));
  if (payload.guest_note) {
    chunks.push(enc(`요청: ${payload.guest_note}\n`));
    chunks.push(enc("------------------------------------------\n"));
  }

  const total = Number(payload.total_price);
  if (Number.isFinite(total) && total > 0) {
    chunks.push(enc(padLine("합계", `${total.toLocaleString("ko-KR")}원`) + "\n"));
  }

  chunks.push(enc("\n\n\n"));
  chunks.push(Buffer.from([0x1d, 0x56, 0x00])); // GS V 0 full cut
  return Buffer.concat(chunks);
}

export function encodeTestSlip(storeName = "CHAYA") {
  return encodeKitchenSlip({
    store_name: storeName,
    order_no: 0,
    table_no: "TEST",
    created_at: new Date().toISOString(),
    guest_note: "테스트 출력",
    lines: [{ name: "연결 테스트", qty: 1, options: [] }],
    total_price: 0,
  });
}
