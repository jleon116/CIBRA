// La abejita de Cibra: su cara cambia con el estado de protección.
export type Animo = 'tranquila' | 'alerta' | 'feliz';
export type Status = 'protected' | 'attention' | 'at_risk' | 'unknown';

export const animoDe = (status: Status): Animo =>
  status === 'protected' ? 'feliz' : status === 'unknown' ? 'tranquila' : 'alerta';

// Los degradados se declaran una sola vez (en App) y los usan todas las abejitas.
export function AbejaDefs() {
  return (
    <svg className="defs" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="g-cabeza" cx="0.36" cy="0.28" r="0.82">
          <stop offset="0" stopColor="#c4ffdd" /><stop offset="0.38" stopColor="#63f0a2" /><stop offset="0.82" stopColor="#27bd77" /><stop offset="1" stopColor="#138257" />
        </radialGradient>
        <radialGradient id="g-panza" cx="0.4" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#86ffbc" /><stop offset="1" stopColor="#18975c" />
        </radialGradient>
        <linearGradient id="g-cuerpo" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#2d6187" /><stop offset="1" stopColor="#0b2035" />
        </linearGradient>
        <linearGradient id="g-marco" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#a6e6cb" />
        </linearGradient>
        <linearGradient id="g-escudo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d5f72" /><stop offset="1" stopColor="#0a2338" />
        </linearGradient>
        <linearGradient id="g-ala" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" /><stop offset="1" stopColor="#5cee9c" stopOpacity="0.22" />
        </linearGradient>
        <radialGradient id="g-ojo" cx="0.5" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#1b4568" /><stop offset="1" stopColor="#020a12" />
        </radialGradient>
        <clipPath id="c-panza"><path d="M152 232 C 100 226, 50 258, 50 316 C 100 332, 160 304, 172 258 Z" /></clipPath>
      </defs>
    </svg>
  );
}

const Antena = ({ lado, tallo, x }: { lado: 'izq' | 'der'; tallo: string; x: number }) => (
  <g className={`antena antena-${lado}`}>
    <path d={tallo} fill="none" stroke="#04131f" strokeWidth="9" strokeLinecap="round" />
    <circle cx={x} cy="29" r="15" fill="url(#g-cabeza)" stroke="#04131f" strokeWidth="6" />
    <circle cx={x - 4} cy="24" r="4" fill="#fff" />
  </g>
);

const Ojo = ({ x }: { x: number }) => (
  <g className="ojo">
    <ellipse cx={x} cy="142" rx="22" ry="27" fill="url(#g-ojo)" />
    <circle cx={x + 8} cy="131" r="9" fill="#fff" />
    <circle cx={x - 6} cy="154" r="4.5" fill="#fff" />
  </g>
);

const Arco = ({ x }: { x: number }) => (
  <path d={`M${x - 21} 146 Q ${x} 118 ${x + 21} 146`} fill="none" stroke="#04131f" strokeWidth="10" strokeLinecap="round" />
);

export function Abeja({ animo = 'tranquila', size = 184, volando = false, className = '' }: {
  animo?: Animo; size?: number; volando?: boolean; className?: string;
}) {
  return (
    <svg
      className={`bicho ${volando ? 'volando ' : ''}${className}`}
      data-animo={animo}
      width={size}
      height={size * (350 / 360)}
      viewBox="0 0 360 350"
      aria-hidden="true"
    >
      <ellipse className="sombra" cx="182" cy="337" rx="90" ry="9" fill="#000" opacity="0.28" />
      <g className="cuerpo-entero">
        <g className="fondo">
          <g className="ala ala-izq">
            <path d="M140 224 C 92 140, 14 138, 12 194 C 12 242, 86 254, 140 234 Z" fill="url(#g-ala)" stroke="#9af7cd" strokeWidth="4" />
            <path d="M134 228 C 100 196, 62 184, 30 186 M112 214 C 92 220, 70 224, 48 222" fill="none" stroke="#dffdee" strokeWidth="2.5" opacity="0.8" />
          </g>
          <g className="ala ala-der">
            <path d="M224 224 C 272 140, 350 138, 352 194 C 352 242, 278 254, 224 234 Z" fill="url(#g-ala)" stroke="#9af7cd" strokeWidth="4" />
            <path d="M230 228 C 264 196, 302 184, 334 186 M252 214 C 272 220, 294 224, 316 222" fill="none" stroke="#dffdee" strokeWidth="2.5" opacity="0.8" />
          </g>
          <path d="M152 232 C 100 226, 50 258, 50 316 C 100 332, 160 304, 172 258 Z" fill="url(#g-panza)" />
          <path d="M118 228 C 118 262, 134 284, 166 292 M80 244 C 80 286, 102 314, 136 322" fill="none" stroke="#0d5a43" strokeWidth="17" clipPath="url(#c-panza)" />
          <path d="M152 232 C 100 226, 50 258, 50 316 C 100 332, 160 304, 172 258 Z" fill="none" stroke="#04131f" strokeWidth="6" strokeLinejoin="round" />
        </g>

        <path d="M157 270 L 152 318 M207 270 L 213 318" stroke="#04131f" strokeWidth="32" strokeLinecap="round" />
        <path d="M157 270 L 152 318 M207 270 L 213 318" stroke="#163a58" strokeWidth="20" strokeLinecap="round" />
        <g fill="url(#g-cuerpo)" stroke="#04131f" strokeWidth="6">
          <ellipse cx="141" cy="324" rx="25" ry="13" />
          <ellipse cx="224" cy="324" rx="25" ry="13" />
          <path d="M142 200 C 126 238, 130 274, 154 288 L 212 288 C 236 274, 240 238, 222 200 Z" />
        </g>

        <g className="cabeza">
          <Antena lado="izq" tallo="M136 72 C 128 36, 106 22, 84 28" x={81} />
          <Antena lado="der" tallo="M220 72 C 228 36, 250 22, 272 28" x={275} />
          <path d="M178 56 C 250 56, 292 94, 292 139 C 292 188, 248 216, 176 216 C 108 216, 64 188, 64 139 C 64 92, 108 56, 178 56 Z" fill="url(#g-cabeza)" stroke="#04131f" strokeWidth="7" />
          <path d="M90 118 C 100 92, 128 76, 160 73" fill="none" stroke="#eafff3" strokeWidth="10" strokeLinecap="round" />
          <circle cx="85" cy="136" r="5" fill="#eafff3" />
          <path d="M118 204 C 160 216, 216 214, 252 198" fill="none" stroke="#a9ffd0" strokeWidth="4" strokeLinecap="round" opacity="0.6" />
          <g className="cara">
            <ellipse cx="100" cy="174" rx="15" ry="9" fill="#ff8d9d" opacity="0.55" />
            <ellipse cx="258" cy="174" rx="15" ry="9" fill="#ff8d9d" opacity="0.55" />
            <g className="gesto gesto-tranquila">
              <Ojo x={132} />
              <path d="M205 146 Q 226 124 247 143 M244 140 l 9 -6" fill="none" stroke="#04131f" strokeWidth="9" strokeLinecap="round" />
              <path d="M154 172 Q 179 179 204 170 Q 198 200 178 200 Q 160 198 154 172 Z" fill="#04131f" stroke="#04131f" strokeWidth="5" strokeLinejoin="round" />
              <ellipse cx="180" cy="192" rx="12" ry="6" fill="#ff7d95" />
            </g>
            <g className="gesto gesto-alerta">
              <Ojo x={132} />
              <Ojo x={226} />
              <path d="M108 112 L 150 98 M250 112 L 208 98" stroke="#04131f" strokeWidth="8" strokeLinecap="round" />
              <ellipse cx="179" cy="189" rx="11" ry="14" fill="#04131f" />
            </g>
            <g className="gesto gesto-feliz">
              <Arco x={132} />
              <Arco x={226} />
              <path d="M148 168 Q 179 176 210 168 Q 204 208 179 208 Q 154 208 148 168 Z" fill="#04131f" stroke="#04131f" strokeWidth="5" strokeLinejoin="round" />
              <ellipse cx="179" cy="198" rx="16" ry="8" fill="#ff7d95" />
            </g>
          </g>
        </g>

        <g className="frente">
          <g className="escudo">
            <path d="M182 210 C 202 224, 224 230, 242 230 C 243 268, 224 294, 182 312 C 140 294, 121 268, 122 230 C 140 230, 162 224, 182 210 Z" fill="url(#g-marco)" stroke="#04131f" strokeWidth="7" strokeLinejoin="round" />
            <path d="M182 224 C 198 234, 213 239, 229 240 C 228 266, 213 285, 182 299 C 151 285, 136 266, 135 240 C 151 239, 166 234, 182 224 Z" fill="url(#g-escudo)" />
            <path d="M182 224 C 198 234, 213 239, 229 240 C 228 266, 213 285, 182 299 Z" fill="#5cee9c" opacity="0.16" />
            <path d="M174 247 l-9 -9 M190 247 l9 -9 M170 259 l-15 -4 M194 259 l15 -4 M170 270 l-15 5 M194 270 l15 5 M175 278 l-8 11 M189 278 l8 11" fill="none" stroke="#5cee9c" strokeWidth="4.5" strokeLinecap="round" />
            <ellipse cx="182" cy="265" rx="15" ry="20" fill="#5cee9c" />
            <circle cx="182" cy="243" r="8" fill="#5cee9c" />
            <path d="M182 253 v30" stroke="#0a2338" strokeWidth="3" />
          </g>
          <path d="M146 232 C 130 232, 120 242, 120 254" fill="none" stroke="#04131f" strokeWidth="26" strokeLinecap="round" />
          <path d="M146 232 C 130 232, 120 242, 120 254" fill="none" stroke="#1d4668" strokeWidth="15" strokeLinecap="round" />
          <ellipse cx="124" cy="258" rx="14" ry="17" fill="url(#g-cuerpo)" stroke="#04131f" strokeWidth="6" />
          <path d="M126 252 h10 M126 263 h10" stroke="#04131f" strokeWidth="4" strokeLinecap="round" />
          <g className="brazo">
            <path d="M224 236 C 254 250, 286 240, 296 212" fill="none" stroke="#04131f" strokeWidth="30" strokeLinecap="round" />
            <path d="M224 236 C 254 250, 286 240, 296 212" fill="none" stroke="#1d4668" strokeWidth="19" strokeLinecap="round" />
            <path d="M278 204 C 274 188, 282 180, 292 180 L 290 160 C 290 146, 310 146, 310 160 L 308 178 C 324 178, 330 187, 325 194 C 331 199, 329 208, 322 209 C 325 217, 320 224, 312 224 L 294 224 C 284 224, 280 216, 278 204 Z" fill="url(#g-cuerpo)" stroke="#04131f" strokeWidth="6" strokeLinejoin="round" />
            <path d="M307 194 h17 M306 209 h16" stroke="#04131f" strokeWidth="4" strokeLinecap="round" />
            <path d="M296 160 v12" stroke="#7fb0d0" strokeWidth="4" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </svg>
  );
}
