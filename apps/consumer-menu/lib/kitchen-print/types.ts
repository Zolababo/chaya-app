/** 주방 프린트 잡 payload — 서버가 넣고 브리지가 ESC/POS로 변환. */
export type KitchenPrintLine = {
  name: string;
  qty: number;
  options: string[];
};

export type KitchenPrintPayload = {
  store_name: string;
  order_no: number | null;
  table_no: string | null;
  created_at: string;
  guest_note: string | null;
  lines: KitchenPrintLine[];
  total_price: number;
};

export type KitchenPrintJobKind = "order_created" | "reprint";
export type KitchenPrintJobStatus = "queued" | "printing" | "done" | "failed";
