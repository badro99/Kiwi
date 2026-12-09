export type PrinterSocketErrorCode =
  | 'timeout'
  | 'refused'
  | 'unreachable'
  | 'local-network-denied'
  | 'bad-args'
  /** The connection was open and the ticket on its way: it may be on paper. */
  | 'send-timeout'
  | 'send-failed';

export interface PrinterSocketError {
  ok: false;
  code: PrinterSocketErrorCode;
  message: string;
  /**
   * True when bytes may already have reached the printer (`send-timeout`,
   * `send-failed`). The caller must not send the same ticket by another path.
   */
  uncertain?: true;
}

export interface SendOptions {
  host: string;
  port: number;
  data: string;
  timeoutMs?: number;
}

export interface ProbeOptions {
  host: string;
  port: number;
  timeoutMs?: number;
}

export interface ScanOptions {
  port?: number;
  timeoutMs?: number;
  subnet?: string;
}

export interface SendResult {
  ok: true;
  bytes: number;
  ms: number;
}

export interface ProbeResult {
  ok: true;
  ms: number;
}

export interface ScanHost {
  host: string;
  ms: number;
}

export interface ScanResult {
  ok: true;
  hosts: ScanHost[];
}

export interface SecureKeyOptions { key: string; }
export interface SecureValueOptions extends SecureKeyOptions { value: string; }
export interface SecureGetResult { value: string | null; }
export interface DeviceIdentityResult { id: string; }
export interface LedgerOptions { name: string; }
export interface LedgerWriteOptions extends LedgerOptions { value: string; }
export interface LedgerReadResult { value: string | null; }

export interface KiwiPrinterSocketPlugin {
  /** Presents a local A4 PDF. Saving, printing and sharing remain user actions. */
  exportInvoice(options: { html: string; name: string }): Promise<{ ok: true; presented: true; pages: number; bytes: number }>;
  /** Lays out any printable page in WebKit and presents it as an A4 PDF (Print, Files, Share). */
  printHtml(options: { html: string; name: string; baseUrl?: string }): Promise<{ ok: true; presented: true; bytes: number }>;
  /** Presents bytes built in the page (CSV, PDF blob) in the system share sheet. `data` is base64. */
  shareFile(options: { name: string; mime: string; data: string }): Promise<{ ok: true; presented: true; bytes: number }>;
  send(options: SendOptions): Promise<SendResult | PrinterSocketError>;
  probe(options: ProbeOptions): Promise<ProbeResult | PrinterSocketError>;
  scan(options?: ScanOptions): Promise<ScanResult | PrinterSocketError>;
  secureGet(options: SecureKeyOptions): Promise<SecureGetResult>;
  secureSet(options: SecureValueOptions): Promise<void>;
  secureRemove(options: SecureKeyOptions): Promise<void>;
  deviceIdentity(): Promise<DeviceIdentityResult>;
  ledgerRead(options: LedgerOptions): Promise<LedgerReadResult>;
  ledgerWrite(options: LedgerWriteOptions): Promise<void>;
}
