/** Our own duck. The understudy wears a wig, and reads from a paper when it only has an old reply. */
export function Duck({ wig = false, paper = "", quiet = false }: { wig?: boolean; paper?: string; quiet?: boolean }) {
  return (
    <svg className="duck" viewBox="0 0 240 220" aria-hidden="true" data-quiet={quiet || undefined}>
      <ellipse cx="118" cy="204" rx="78" ry="8" fill="currentColor" opacity=".18" />
      <path d="M96 188l-10 14h26l-6-14zM138 188l-6 14h26l-10-14z" fill="#e8730c" />
      <path d="M36 122c-8-14-10-26-6-34 10 12 24 20 42 22 12-6 28-9 46-9 48 0 82 22 82 50 0 26-34 44-82 44-46 0-78-18-82-73z" fill="var(--duck, #ffc83d)" />
      <path d="M84 138c22-14 54-14 72 2-10 24-52 30-72-2z" fill="#e9a81f" />
      <circle cx="166" cy="74" r="40" fill="var(--duck, #ffc83d)" />
      <path d="M200 70c18-2 30 4 32 12-8 10-26 12-38 6z" fill="#e8730c" />
      <path d="M197 81c14 2 26 2 35 1" stroke="#a84e05" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {quiet ? <path d="M168 66q8 7 16 0" stroke="#2b1a00" strokeWidth="4" fill="none" strokeLinecap="round" /> : <><circle cx="177" cy="66" r="6.5" fill="#2b1a00" /><circle cx="179.500" cy="63.500" r="2" fill="#fff" /></>}
      {wig && (
        <g className="wig">
          <path d="M122 92c-14-10-16-50 8-66 24-16 62-10 74 14 4 8 2 14-4 14-8-10-22-14-36-10-4 18-14 24-20 30 0 12-6 24-22 18z" fill="#7a2fd0" />
          <path d="M132 40c10-10 30-14 46-8M126 58c6-8 14-12 24-14M126 76c4-6 8-8 14-10" stroke="#a66bf0" strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
      )}
      {paper && (
        <g className="paper">
          <path d="M196 88l40 4-4 52-46-6z" fill="#fffdf5" stroke="#b9b29b" strokeWidth="1.500" />
          <path d="M200 102l28 3M199 112l28 3M198 122l18 2" stroke="#b9b29b" strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

/** A plug and its socket. Pulled, the two come apart. */
export function PlugArt({ out }: { out: boolean }) {
  return (
    <svg className="plugart" viewBox="0 0 120 56" aria-hidden="true" data-out={out || undefined}>
      <rect x="2" y="8" width="40" height="40" rx="10" fill="var(--socket)" />
      <circle cx="30" cy="20" r="3.500" fill="var(--hole)" /><circle cx="30" cy="36" r="3.500" fill="var(--hole)" />
      <circle className="lamp" cx="13" cy="28" r="4.500" />
      <g className="plug">
        <path d="M42 20h12M42 36h12" stroke="var(--pin)" strokeWidth="5" strokeLinecap="round" />
        <path d="M54 12h18a16 16 0 0 1 0 32H54z" fill="var(--plug)" />
        <path d="M88 28c14 0 12 16 32 14" stroke="var(--plug)" strokeWidth="6" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}
