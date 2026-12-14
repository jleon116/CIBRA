// Puente con el motor en Rust (src-tauri).
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export interface Finding {
  path: string;
  sha256: string;
  severity: 'malicious' | 'suspicious';
  rule: string;
  message: string;
}

export interface ScanSummary {
  files_scanned: number;
  files_skipped: number;
  findings: Finding[];
  candidates: { path: string; sha256: string }[];
  duration_ms: number;
  cancelled: boolean;
}

export interface Progress {
  files_scanned: number;
  findings: number;
  current: string;
}

export const inApp = isTauri();

export const scanPath = (path: string) => invoke<ScanSummary>('scan_path', { path });
export const cancelScan = () => invoke<void>('cancel_scan');
export const eicarSelfTest = () => invoke<Finding>('eicar_self_test');
export const createSamples = () => invoke<string>('create_samples');
export const saveExport = (contents: string) => invoke<boolean>('save_export', { contents });
export const deviceInfo = () => invoke<{ name: string; platform: string }>('device_info');

export const onScanProgress = (handler: (p: Progress) => void) =>
  listen<Progress>('scan-progress', (event) => handler(event.payload));
