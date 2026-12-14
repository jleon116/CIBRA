import { useCallback, useEffect, useState } from 'react';
import { explain, supabase } from '../lib/cloud.ts';

interface Challenge {
  id: number;
  question: string;
  options: string[];
}

interface Reward {
  code: string;
  title: string;
  description: string;
  required_solved: number;
}

export function Learn({ signedIn, onReward, onAccount }: { signedIn: boolean; onReward: () => void; onAccount: () => void }) {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [solved, setSolved] = useState<Set<number>>(new Set());
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const [c, r, p] = await Promise.all([
      supabase.from('education_challenges').select('id,question,options').order('id'),
      supabase.from('rewards').select('*').order('required_solved'),
      signedIn ? supabase.from('education_progress').select('challenge_id') : null,
    ]);
    if (c.error) return setFeedback(explain(c.error));
    setChallenges(c.data);
    setRewards(r.data ?? []);
    setSolved(new Set(p?.data?.map((row) => row.challenge_id)));
  }, [signedIn]);

  useEffect(() => void load(), [load]);

  async function answer(id: number, option: number) {
    const { data, error } = await supabase!.rpc('submit_challenge_answer', { p_challenge_id: id, p_option: option });
    if (error) return setFeedback(explain(error));
    if (!data.correct) return setFeedback('Esa no es. Piénsalo de nuevo y elige otra.');
    setFeedback(data.new_rewards.length ? `${data.explanation} ¡Ganaste un beneficio!` : data.explanation);
    if (data.new_rewards.length) onReward();
    await load();
  }

  const next = challenges.find((c) => !solved.has(c.id));

  return (
    <>
      <h1>Aprende a detectar estafas</h1>
      {!supabase && <p>Los retos necesitan conexión con el servidor de Cibra, que esta instalación no tiene configurado.</p>}
      {supabase && !signedIn && (
        <p>Para guardar tu progreso y ganar beneficios, <button className="link" onClick={onAccount}>entra a tu cuenta</button>.</p>
      )}
      {feedback && <p className="note" role="status">{feedback}</p>}

      {signedIn && next && (
        <section>
          <h2>{next.question}</h2>
          <div className="stack">
            {next.options.map((option, i) => (
              <button key={option} className="quiet option" onClick={() => answer(next.id, i)}>{option}</button>
            ))}
          </div>
        </section>
      )}
      {signedIn && challenges.length > 0 && !next && <h2>Completaste todos los retos.</h2>}

      {rewards.length > 0 && (
        <section>
          <h2>Beneficios</h2>
          {signedIn && <p>Llevas {solved.size} de {challenges.length} retos.</p>}
          <ul className="rows">
            {rewards.map((r) => (
              <li key={r.code}>
                <span><strong>{r.title}</strong> {r.description}</span>
                <span className="muted">{solved.size >= r.required_solved ? 'Conseguido' : `Con ${r.required_solved} retos`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
