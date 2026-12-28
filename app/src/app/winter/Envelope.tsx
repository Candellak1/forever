import { Sprig } from './Notes'

function Seal() {
  return <svg className="ny-seal" viewBox="-60 -60 120 120" aria-hidden="true">
    <defs>
      <linearGradient id="wax-rim" x1="0" x2=".32" y2="1">
        <stop stopColor="#ffba84" /><stop offset=".14" stopColor="#db4650" />
        <stop offset=".53" stopColor="#8f102f" /><stop offset=".88" stopColor="#610c28" />
        <stop offset="1" stopColor="#c73744" />
      </linearGradient>
      <radialGradient id="wax" cx=".35" cy=".35" r=".68">
        <stop stopColor="#e4454e" /><stop offset=".66" stopColor="#b41938" /><stop offset="1" stopColor="#6f0b2b" />
      </radialGradient>
      <linearGradient id="engraving" x2=".38" y2="1">
        <stop stopColor="#ffce78" /><stop offset=".37" stopColor="#fff8d5" />
        <stop offset=".57" stopColor="#f4b65d" /><stop offset="1" stopColor="#ffe8aa" />
      </linearGradient>
      <path id="wax-heart" d="M1 22C-8 13-27 4-23-10Q-17-26 0-11Q17-26 23-10C28 4 6 16 1 22ZM0-11Q6-4 0 1Q-6-4 0-11Z" />
    </defs>
    <path d="M-16-51C-8-56 4-51 10-52S30-55 36-43S54-29 53-11S60 12 49 25S41 47 23 48S4 59-12 53S-40 50-45 33S-56 21-55 6S-50-12-52-22S-39-45-32-45Z" fill="url(#wax)" stroke="url(#wax-rim)" strokeWidth="4" />
    <circle r="44" fill="#6c0927" stroke="url(#wax-rim)" strokeWidth="6" />
    <circle r="39" fill="url(#wax)" stroke="#ff9d7970" strokeWidth="1.5" />
    <circle r="34" fill="none" stroke="url(#engraving)" strokeDasharray=".5 6.18" strokeWidth="2" strokeLinecap="round" />
    <g fill="none" strokeWidth="3" strokeLinejoin="round">
      <use href="#wax-heart" y="2" stroke="#79152f" />
      <use href="#wax-heart" stroke="url(#engraving)" />
      <path d="M-42-21Q-37-35-23-40M19 43Q33 40 41 25" stroke="#ffad8b" strokeLinecap="round" opacity=".8" />
    </g>
    <path fill="#fff5be" d="M31-40Q32-31 40-30Q32-29 31-20Q30-29 22-30Q30-31 31-40" />
  </svg>
}

export function PaperHeart() {
  return <svg width="1em" height="1em" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
    <path d="M16 28C12 23 2 17 2 10A7 7 0 0 1 16 10A7 7 0 0 1 30 10C30 17 20 23 16 28Z" />
  </svg>
}

export function Envelope({ opening, onOpen }: { opening: boolean; onOpen: () => void }) {
  return <div className={'ny-post' + (opening ? ' unsealed' : '')}>
    <header>
      <h2>Письмо тебе</h2>
      <p>Эти строки я написал только для тебя.</p>
    </header>
    <button className="ny-envelope" aria-label="Снять печать" onClick={onOpen}>
      <span className="ny-post-cover">
        <span className="ny-flap"><span /></span>
        <span className="ny-insert"><PaperHeart /></span>
        <svg viewBox="0 0 400 258" className="ny-pocket" aria-hidden="true">
          <defs>
            <linearGradient id="post-side" x2=".65" y2=".88">
              <stop stopColor="#fff3d9" /><stop offset=".73" stopColor="#e8b183" /><stop offset="1" stopColor="#a96949" />
            </linearGradient>
            <linearGradient id="post-base" x2=".22" y2="1">
              <stop stopColor="#d29469" /><stop offset=".45" stopColor="#ffe6bf" /><stop offset="1" stopColor="#f7cf9f" />
            </linearGradient>
          </defs>
          <path fill="url(#post-side)" d="M0 0L212 153 0 258ZM400 0L188 153 400 258Z" />
          <path d="M9 10V246H391V10" fill="none" stroke="#bd8650" />
          <path d="M0 258L183 122Q200 107 217 122L400 258Z" fill="url(#post-base)" stroke="#ffefd0" />
          <path d="M21 249L200 119 379 249Z" fill="none" stroke="#c6955b" />
          <path d="M162 230Q200 227 238 230Q200 233 162 230M200 225l5 5-5 5-5-5Z" fill="#b77c40" />
        </svg>
        <Sprig /><Seal />
      </span>
      <span className="ny-unseal" aria-hidden="true">Снять печать</span>
    </button>
  </div>
}

export function LetterLights() {
  return <div className="ny-letter-lights" aria-hidden="true">
    {[0,1].map(side => <svg key={side} viewBox="0 0 300 340" fill="none">
      <defs><radialGradient id={'post-halo-' + side}>
        <stop stopColor="#fff5bb" stopOpacity=".94" />
        <stop offset=".25" stopColor="#ffba58" stopOpacity=".45" />
        <stop offset="1" stopColor="#ff8f3e" stopOpacity="0" />
      </radialGradient></defs>
      <path d="M-10 306Q12 91 238-18M-10 145Q64 54 305-18" stroke="#efb368" strokeOpacity=".44" />
      {[[1,238],[24,178],[61,117],[107,69],[157,30],[210,14],[143,38],[71,79],[24,111]].map(([x,y],i) =>
        <g key={i} style={{animationDelay: -(i + side * 4) * .83 + 's'}}>
          <circle cx={x} cy={y} r="38" fill={'url(#post-halo-' + side + ')'} />
          <circle cx={x} cy={y} r={i%3+3} fill="#fff8d5" />
          <circle cx={x} cy={y} r="14" fill="#ffb452" opacity=".17" />
        </g>)}
    </svg>)}
    {Array.from({ length: 34 }, (_,i) => <i key={i} style={{
      left: (i * 43.8 % 100) + '%', top: (i * i * 7.3 % 99) + '%', animationDelay: -i * .71 + 's',
    }} />)}
  </div>
}
