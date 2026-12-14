import { useState } from 'react';
import { explain } from '../lib/cloud.ts';
import { checkText, type CheckResult } from '../lib/shield.ts';

const TITLES = {
  malicious: 'Peligroso: no lo abras',
  suspicious: 'Sospechoso: mejor no lo abras',
  safe: 'Es un sitio oficial',
  unknown: 'Sin señales de fraude, pero eso no garantiza que sea seguro',
};

export function Verdicts({ result }: { result: CheckResult }) {
  return (
    <div className="verdicts" role="status">
      {result.links.map((l) => (
        <article key={l.link} className={`verdict ${l.verdict}`}>
          <h3>{TITLES[l.verdict]}</h3>
          <p className="path">{l.link}</p>
          {l.reasons.length > 0 && <ul>{l.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          {!l.checkedOnline && <p className="muted">Revisado solo en este equipo.</p>}
        </article>
      ))}
      {result.warnings.length > 0 && (
        <article className="verdict suspicious">
          <h3>El mensaje tiene señales de estafa</h3>
          <ul>{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </article>
      )}
      {!result.links.length && !result.warnings.length && <p>No encontramos enlaces ni señales de estafa en el texto.</p>}
    </div>
  );
}

export function LinkChecker() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      setResult(await checkText(text));
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>¿Te llegó un enlace raro?</h2>
      <form onSubmit={submit} className="stack">
        <label htmlFor="message">Pega el enlace o el mensaje de SMS o WhatsApp</label>
        <textarea
          id="message"
          rows={3}
          value={text}
          placeholder="Su Nequi fue bloqueado, ingrese en nequi-premios.example"
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
          }}
        />
        <button disabled={busy || !text.trim()}>{busy ? 'Revisando…' : 'Revisar'}</button>
      </form>
      {error && <p className="error">{error}</p>}
      {result && <Verdicts result={result} />}
    </section>
  );
}
