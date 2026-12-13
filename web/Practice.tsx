// The welcome tour's practice: the app's own layout (sidebar, chat, card, reply box) with demo tasks, nothing real.
// A coach card names one key at a time and waits for it; the mouse does nothing here but point at the key. Every
// step clears a task (E archive, 1 answer, H later, ↵ reply) until nothing needs you. Rules: web/practice.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import { I } from './icons.tsx';
import { Button, Kbd } from './ui/parts.tsx';
import { Input } from './components/ui/input.tsx';
import { Textarea } from './components/ui/textarea.tsx';
import { celebrate } from './StarPrompt.tsx';
import { useT, useTN } from './i18n.ts';
import { DEMO, REMIND, TAUGHT, atZero, current, keysFor, left, press, remindRows, sayFor, start, typed, type DemoTask, type Practice as State } from './practice.ts';

/** The toast's line in the app's language (practice.ts writes English keys; "Later: …" names the picked time). */
function toastText(said: string, tr: (s: string, v?: Record<string, string | number>) => string): string {
  const m = /^Later: (.+)\.$/.exec(said);
  if (!m) return tr(said);
  const row = REMIND.find((r) => r.toLowerCase() === m[1]) ?? m[1];
  return tr('Later: {when}.', { when: tr(row).toLowerCase() });
}

export function Practice({ name, onDone, onEnd }: { name: string; onDone: () => void; onEnd: () => void }) {
  const tr = useT();
  const tn = useTN();
  const [p, setP] = useState<State>(start);
  // A mouse click in the demo: the coach shakes and names the key (bumped so the animation runs again).
  const [nudge, setNudge] = useState(0);
  const field = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const zeroAt = useRef<HTMLDivElement>(null);
  const cur = current(p);
  const zero = atZero(p);
  const keys = keysFor(p);
  const coach = sayFor(p);
  const total = DEMO.length;

  // A new step: the mouse warning of the step before goes.
  const stepKey = `${cur?.id}-${p.mode}`;
  useEffect(() => setNudge(0), [stepKey]);
  // The toast goes after a moment.
  useEffect(() => {
    if (!p.said) return;
    const said = p.said;
    const t = setTimeout(() => setP((x) => (x.said === said ? { ...x, said: null } : x)), 1800);
    return () => clearTimeout(t);
  }, [p.said]);
  // The remind field and the reply box take the focus when they open.
  useEffect(() => {
    if (p.mode !== 'list') setTimeout(() => field.current?.focus(), 0);
  }, [p.mode]);
  // Zero: a burst of confetti from the empty list.
  useEffect(() => {
    if (zero) celebrate(zeroAt.current?.getBoundingClientRect());
  }, [zero]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Every key belongs to the practice while it is open.
      e.stopPropagation();
      if (['Shift', 'Meta', 'Control', 'Alt', 'CapsLock', 'Tab'].includes(e.key)) return;
      if (zero) {
        if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          setP((x) => press(x, { key: 'z' }));
        } else if (e.key === 'Enter') {
          e.preventDefault();
          onDone();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onEnd();
        }
        return;
      }
      if (p.mode !== 'list') {
        // Typing: letters go into the field; ↵ and esc are the step's.
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          setP((x) => press(x, { key: e.key, shift: e.shiftKey }));
        }
        return;
      }
      e.preventDefault();
      // S skips the practice, esc the rest of the tour (as on every screen of the tour).
      if (e.key === 'Escape') return onEnd();
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 's') return onDone();
      setP((x) => press(x, { key: e.key, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey }));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [p.mode, zero, onDone, onEnd]);

  // The mouse points at the key instead: only the coach's own buttons and the open field take clicks.
  const onMouseDown = useCallback((e: React.MouseEvent) => {
    const t = e.target as Element;
    if (t.closest('.pr-coach button, .pr-zero button, input, textarea')) return;
    e.preventDefault();
    e.stopPropagation();
    setNudge((n) => n + 1);
  }, []);

  const shown = p.tasks.filter((t) => t.where === 'input' || t.where === 'working');
  const later = p.tasks.filter((t) => t.where === 'later').length;
  const step = total - left(p);

  return (
    <div className="pr" onMouseDownCapture={onMouseDown} aria-label={tr('Practice with demo tasks')}>
      <aside className="pr-side" aria-label={tr('Demo sidebar')}>
        <div className="pr-side-top">
          <I.sidebar />
          <I.back />
          <I.forward />
        </div>
        <div className="pr-search">
          <span className="pr-searchbox">
            <I.search /> {tr('Search')}
          </span>
          <span className="pr-new">
            <I.plus />
          </span>
        </div>
        <div className="pr-nav">
          <span>
            <I.clock /> {tr('Later')} {later > 0 && <b className="pr-count">{later}</b>}
          </span>
          <span>
            <I.check /> {tr('To-dos')}
          </span>
        </div>
        <div className="pr-seg">
          <span className="on">
            {tr('Active')} {left(p) > 0 && <b className="pr-badge">{left(p)}</b>}
          </span>
          <span>
            <I.archive /> {tr('Archive')}
          </span>
        </div>
        <div className="pr-rows">
          {shown.map((t) => (
            <div key={t.id} className={`pr-row ${t === cur ? 'sel' : ''} ${t.where === 'input' ? 'needs' : ''}`}>
              <span className={`mark ${t.where === 'working' ? 'pr-working' : 'needs'}`} />
              <span className="pr-row-title">{tr(t.title)}</span>
            </div>
          ))}
          {zero && <div className="pr-row-empty">{tr('Nothing needs you.')}</div>}
        </div>
        <div className="pr-me">
          <span className="pr-avatar">{(name || tr('You')).slice(0, 1).toUpperCase()}</span> {name || tr('You')}
        </div>
      </aside>

      <main className="pr-main">
        {zero ? (
          <div className="pr-zero" ref={zeroAt}>
            <div className="pr-zero-n">0</div>
            <h1>{tr('Nothing needs you.')}</h1>
            <p>{tr('That is the whole job: every task gets an answer, goes to Later or to the Archive. The agents work on in the background and come back when they need you.')}</p>
            <div className="pr-taught">
              {TAUGHT.map((x) => (
                <span key={x.keys}>
                  <Kbd>{x.keys}</Kbd> {tr(x.what)}
                </span>
              ))}
            </div>
            <p className="pr-more">
              {tn('{jk} move through the list, {palette} finds every command, {help} lists all keys.', {
                jk: (
                  <>
                    <Kbd>J</Kbd> <Kbd>K</Kbd>
                  </>
                ),
                palette: <Kbd>⌘K</Kbd>,
                help: <Kbd>?</Kbd>,
              })}
            </p>
            <Button variant="primary" size="lg" kbd="↵" onClick={onDone}>
              {tr('Continue')}
            </Button>
          </div>
        ) : (
          cur && <Chat t={cur} />
        )}

        {!zero && (
          <div className={`pr-reply ${p.mode === 'reply' ? 'on' : ''}`}>
            {p.mode === 'reply' ? (
              <Textarea
                bare
                ref={(el) => {
                  field.current = el;
                }}
                rows={1}
                value={p.text}
                placeholder={tr('Type the price, e.g. $29')}
                onChange={(e) => setP((x) => typed(x, e.target.value))}
              />
            ) : (
              <span className="pr-reply-ph">{tr('Reply')}</span>
            )}
            <Kbd>↵</Kbd>
          </div>
        )}

        {p.mode === 'remind' && cur && (
          <div className="pr-scrim">
            <div className="pr-dialog" aria-label={tr('Remind me')}>
              <h2>{tr('Remind me')}</h2>
              <p>{tr('“{title}” comes back to Needs you at this time.', { title: tr(cur.title) })}</p>
              <Input
                ref={(el) => {
                  field.current = el;
                }}
                value={p.text}
                placeholder={tr('Type a time: tom, fri 3pm, 2 days')}
                onChange={(e) => setP((x) => typed(x, e.target.value))}
              />
              <div className="pr-remind-rows">
                {remindRows(p.text).map((r, i) => (
                  <div key={r} className={i === 0 ? 'on' : ''}>
                    {tr(r)}
                  </div>
                ))}
                {!remindRows(p.text).length && <div className="none">{tr('No time like that. Try “tom”.')}</div>}
              </div>
            </div>
          </div>
        )}

        {p.said && (
          <div className="pr-toast" role="status">
            {toastText(p.said, tr)}
            {p.done.length > 0 && p.said !== 'Back in Needs you.' && (
              <span className="pr-toast-undo">
                {tr('Undo')} <Kbd>Z</Kbd>
              </span>
            )}
          </div>
        )}

        {!zero && (
          <div className={`pr-coach ${p.miss || nudge ? 'shake' : ''}`} key={`${stepKey}-${p.miss}-${nudge}`} role="status">
            <div className="pr-coach-head">
              <span>{tr('Practice · {n} of {total}', { n: step, total })}</span>
              <Button variant="ghost" size="sm" kbd="S" onClick={onDone} tip={tr('Skip the practice (S)')}>
                {tr('Skip')}
              </Button>
            </div>
            <div className="pr-coach-say">{nudge && !p.miss ? tr('Use the key, not the mouse: {keys}', { keys: keys.join(' ') }) : tr(coach.say)}</div>
            <div className="pr-coach-keys">
              {p.mode === 'remind' && <span className="pr-or">{tr('type “tom”, then')}</span>}
              {p.mode === 'reply' && <span className="pr-or">{tr('type, then')}</span>}
              {keys.map((k) => (
                <Kbd key={k} className="keycap">
                  {k}
                </Kbd>
              ))}
            </div>
            {p.miss > 2 ? <p className="pr-coach-miss">{tr('Press {keys} on your keyboard.', { keys: keys.join(' ') })}</p> : p.miss > 0 ? <p className="pr-coach-miss">{tr('Not that one. Try again.')}</p> : null}
            <p className="pr-coach-why">{tr(coach.why)}</p>
            <div className="pr-dots" aria-hidden>
              {DEMO.map((d, i) => (
                <i key={d.id} className={i < step ? 'done' : i === step ? 'on' : ''} />
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Chat({ t }: { t: DemoTask }) {
  const tr = useT();
  return (
    <>
      <header className="pr-head">
        <b>{tr(t.title)}</b>
        <span>~/{t.folder}</span>
      </header>
      <div className="pr-chat">
        <div className="pr-bubble">{tr(t.ask)}</div>
        <div className="pr-agent">{tr('I looked into it.')}</div>
        <section className="pr-card">
          {t.need === 'archive' ? (
            <>
              <div className="pr-card-k">{tr('Done')}</div>
              <p>{tr(t.text)}</p>
              <span className="pr-btn">
                <I.archive /> {tr('Archive')} <Kbd>E</Kbd>
              </span>
            </>
          ) : t.need === 'reply' ? (
            <>
              <div className="pr-card-k">{tr('Question')}</div>
              <p>{tr(t.text)}</p>
            </>
          ) : (
            <>
              <div className="pr-card-k">{tr('Question')}</div>
              <p>{tr(t.text)}</p>
              <div className="pr-opts">
                {t.options!.map((o, i) => (
                  <div key={o} className={`pr-opt ${t.need === 'option' && i === 0 ? 'hot' : ''}`}>
                    <Kbd>{String(i + 1)}</Kbd> {tr(o)}
                  </div>
                ))}
              </div>
              {t.need === 'later' && (
                <span className="pr-btn ghost">
                  <I.clock /> {tr('Later')} <Kbd>H</Kbd>
                </span>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
