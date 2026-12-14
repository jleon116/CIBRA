// Verificador de enlaces y mensajes: reglas locales + consulta a la nube.
import { analyzeMessage, analyzeUrl, anonymizeUrl, type Verdict } from '@cibra/shared';
import { recordLink, remoteCheckUrl } from './cloud.ts';

export interface LinkResult {
  link: string;
  verdict: Verdict;
  reasons: string[];
  checkedOnline: boolean;
}

export interface CheckResult {
  links: LinkResult[];
  warnings: string[];
}

const RANK: Record<Verdict, number> = { unknown: 0, safe: 1, suspicious: 2, malicious: 3 };

/**
 * `fromClipboard`: solo se consulta en la nube lo que claramente es un enlace,
 * para no enviar otra cosa que el usuario haya copiado.
 */
export async function checkText(text: string, fromClipboard = false): Promise<CheckResult> {
  const { links, warnings } = analyzeMessage(text);
  // Una sola palabra sin espacios se trata como enlace completo (conserva "usuario@").
  const single = !/\s/.test(text.trim()) && anonymizeUrl(text.trim());
  const candidates = single ? [text.trim()] : links;

  const results: LinkResult[] = [];
  for (const link of candidates.slice(0, 5)) {
    const target = anonymizeUrl(link);
    if (!target) continue;
    const local = analyzeUrl(target.url, link);
    const obviousLink = /^(https?:\/\/|www\.)/i.test(link) || link.includes('/');
    const remote = fromClipboard && !obviousLink ? null : await remoteCheckUrl(target.url);
    const worst = remote && RANK[remote.verdict] > RANK[local.verdict] ? remote : local;
    results.push({ link, verdict: worst.verdict, reasons: worst.reasons, checkedOnline: Boolean(remote) });
    if (worst.verdict === 'suspicious' || worst.verdict === 'malicious') void recordLink(link, worst.verdict);
  }
  return { links: results, warnings };
}
