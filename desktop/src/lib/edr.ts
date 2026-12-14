// Puente con el EDR en Rust (src-tauri/edr).
import type { RuleCode, SecurityEvent, Severity } from '@cibra/shared';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { useCallback, useEffect, useState } from 'react';
import { inApp } from './native.ts';
import { reportEvents } from './telemetry.ts';

export interface Target {
  pid: number;
  started: number;
  name: string;
  path: string | null;
}

interface NativeAlert {
  rule: RuleCode;
  severity: Severity;
  message: string;
  occurred_at_ms: number;
  sha256: string | null;
  location: SecurityEvent['location'];
  path: string | null;
  processes: Target[];
}

export interface LocalAlert extends NativeAlert {
  id: string;
  /** Lo que la persona ya hizo con esta alerta. */
  done: string[];
}

export interface Quarantined {
  id: string;
  original_path: string;
  sha256: string;
  quarantined_at_ms: number;
}

export const quarantineFile = (path: string) => invoke<Quarantined>('quarantine_file', { path });
export const quarantineList = () => invoke<Quarantined[]>('quarantine_list');
export const quarantineRestore = (id: string) => invoke<string>('quarantine_restore', { id });
export const terminateProcess = (t: Target) => invoke<void>('edr_terminate', { pid: t.pid, started: t.started });
export const simulateAttack = () => invoke<string>('simulate_attack');

const toEvent = (a: LocalAlert, action: SecurityEvent['action']) => ({
  event_uid: a.id,
  rule: a.rule,
  occurred_at: new Date(a.occurred_at_ms).toISOString(),
  action,
  location: a.location,
  ...(a.sha256 ? { sha256: a.sha256 } : {}),
});

async function notify(body: string) {
  if ((await isPermissionGranted()) || (await requestPermission()) === 'granted') {
    sendNotification({ title: 'Cibra: alerta en tu equipo', body });
  }
}

/** Estado de la vigilancia. Vive en App para seguir activa en cualquier vista. */
export function useEdr() {
  const [enabled, setEnabled] = useState(() => localStorage.getItem('cibra.edr') === 'on');
  const [alerts, setAlerts] = useState<LocalAlert[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    localStorage.setItem('cibra.edr', enabled ? 'on' : 'off');
    if (!inApp) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    setError('');
    if (!enabled) {
      void invoke('edr_stop');
      return;
    }
    // Primero se escucha y después se arranca, para no perder las primeras alertas.
    void listen<NativeAlert>('edr-alert', ({ payload }) => {
      const alert: LocalAlert = { ...payload, id: crypto.randomUUID(), done: [] };
      setAlerts((list) => [alert, ...list].slice(0, 50));
      void reportEvents([toEvent(alert, 'none')]);
      if (alert.severity === 'high' || alert.severity === 'critical') void notify(alert.message);
    }).then((stop) => {
      if (cancelled) return stop();
      unlisten = stop;
      return invoke('edr_start').catch((e) => setError(String(e)));
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [enabled]);

  const markDone = useCallback((alert: LocalAlert, note: string, action: SecurityEvent['action']) => {
    setAlerts((list) => list.map((a) => (a.id === alert.id ? { ...a, done: [...a.done, note] } : a)));
    void reportEvents([toEvent(alert, action)]);
  }, []);

  return { enabled, setEnabled, alerts, error, markDone };
}
