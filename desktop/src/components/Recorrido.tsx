import { useEffect, useRef } from 'react';

export interface Paso<V extends string> {
  view: V;
  title: string;
  body: string;
}

/** Recorrido guiado: cambia de vista paso a paso y explica cada parte de la app. */
export const PASOS = [
  { view: 'home', title: 'Bienvenido a Cibra', body: 'Este recorrido te muestra cada parte de la app en un minuto. Inicio te dice cómo está tu equipo y desde aquí lanzas un escaneo.' },
  { view: 'home', title: 'Escudo y enlaces raros', body: 'Activa el Escudo de enlaces para que Cibra revise los enlaces que copias. Si te llega un SMS o WhatsApp sospechoso, pégalo en "¿Te llegó un enlace raro?" y pulsa Revisar.' },
  { view: 'scan', title: 'Escanear', body: 'Elige una carpeta o un archivo. Empieza por Descargas. Los archivos se analizan en tu equipo: a internet solo viaja su huella (hash). Con "Crear y escanear archivos de prueba" compruebas que funciona.' },
  { view: 'protection', title: 'Protección en tiempo real', body: 'Activa "Vigilar este equipo" para recibir alertas si algo empieza a cifrar tus archivos. Aquí también están la cuarentena, donde puedes restaurar archivos, y un simulacro de ransomware que no toca tus archivos.' },
  { view: 'incidents', title: 'Incidentes', body: 'Con tu cuenta ves la línea de tiempo de cada alerta. Guardarlas en la nube es opcional y está apagado hasta que lo autorices.' },
  { view: 'learn', title: 'Aprender', body: 'Responde retos cortos para reconocer estafas. Con tu cuenta guardas el progreso y ganas beneficios.' },
  { view: 'group', title: 'Mi grupo', body: 'Con CIBRA Total cuidas los equipos de hasta 5 personas. Unirte a un grupo con un código es gratis.' },
  { view: 'account', title: 'Cuenta', body: 'Crea tu cuenta, activa un plan y maneja tus datos (Ley 1581): exportarlos, corregirlos o eliminar tu cuenta.' },
  { view: 'help', title: 'Ayuda', body: 'Aquí tienes la guía, las preguntas frecuentes y el formulario para reportar un problema. Puedes repetir este recorrido cuando quieras.' },
] as const;

interface Props {
  paso: number;
  onPaso: (n: number) => void;
  onCerrar: () => void;
}

export function Recorrido({ paso, onPaso, onCerrar }: Props) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const actual = PASOS[paso];
  const ultimo = paso === PASOS.length - 1;

  useEffect(() => titulo.current?.focus(), [paso]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  return (
    <div className="recorrido" role="dialog" aria-labelledby="recorrido-titulo" aria-describedby="recorrido-texto">
      <p className="recorrido-paso">Paso {paso + 1} de {PASOS.length}</p>
      <h2 id="recorrido-titulo" ref={titulo} tabIndex={-1}>{actual.title}</h2>
      <p id="recorrido-texto">{actual.body}</p>
      <div className="recorrido-puntos" aria-hidden="true">
        {PASOS.map((p, i) => <span key={p.title} className={i === paso ? 'activo' : ''} />)}
      </div>
      <div className="buttons">
        {paso > 0 && <button className="quiet" onClick={() => onPaso(paso - 1)}>Anterior</button>}
        <button onClick={() => (ultimo ? onCerrar() : onPaso(paso + 1))}>{ultimo ? 'Terminar' : 'Siguiente'}</button>
        {!ultimo && <button className="link" onClick={onCerrar}>Saltar recorrido</button>}
      </div>
    </div>
  );
}
