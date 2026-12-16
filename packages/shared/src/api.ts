// Contrato entre el cliente de escritorio y el Worker.
export type Verdict = 'safe' | 'suspicious' | 'malicious' | 'unknown';

/** POST /v1/check/url */
export interface UrlCheckRequest {
  /** URL ya anonimizada con anonymizeUrl(). */
  url: string;
}

/** POST /v1/check/hashes */
export interface HashCheckRequest {
  /** Hasta 50 SHA-256 en hexadecimal minúscula. Los archivos nunca salen del equipo. */
  sha256: string[];
}

export interface HashCheckResponse {
  results: Record<string, CheckResponse>;
}

export interface CheckResponse {
  verdict: Verdict;
  reasons: string[];
  source: 'cache' | 'database' | 'heuristic' | 'virustotal';
}
