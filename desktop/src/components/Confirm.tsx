import { useState } from 'react';

/** Acción que no se puede deshacer a la ligera: pide confirmar en el mismo sitio. */
export function Confirm({ label, question, onConfirm }: { label: string; question: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="quiet" onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="confirm" role="group">
      <span>{question}</span>
      <button className="danger" onClick={() => { setAsking(false); onConfirm(); }}>{label}</button>
      <button className="quiet" onClick={() => setAsking(false)}>Cancelar</button>
    </span>
  );
}
