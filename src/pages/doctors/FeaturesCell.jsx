import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Pencil, RotateCcw } from 'lucide-react';
import { MenuPanel } from '../../ui/index.js';
import useIsPhone from '../../context/useIsPhone.js';
import { has, t } from '../../copy/index.js';
import { fmt } from '../../format/format.js';
import { doctorFeaturesRoute } from '../../data/api/endpoints.js';
import { reasonOf } from '../clinics/reason.js';
import { allDefaultDraft, allOnDraft, changedCount, changedOf, patchOf, tickedOf } from './features.js';

const RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const PILL = `relative inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-xs font-semibold whitespace-nowrap transition-colors after:absolute after:-inset-1.5 print:hidden ${RING}`;
const TEXT_BUTTON = `relative inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-line bg-surface text-[13px] font-semibold text-ink-soft hover:bg-line/20 transition-colors after:absolute after:-inset-1 disabled:cursor-not-allowed disabled:text-ink-mute disabled:hover:bg-transparent ${RING}`;
const SAVE_BUTTON = `inline-flex items-center h-9 px-4 rounded-full bg-brand text-[13px] font-bold text-white hover:bg-brand-strong transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${RING}`;
const RESET = `relative inline-flex w-7 h-7 shrink-0 items-center justify-center rounded-full text-ink-mute hover:bg-line/20 hover:text-ink after:absolute after:-inset-1 ${RING}`;

const whoText = (who) =>
  who.map((group) => (has(`doctors.features.who.${group}`) ? t(`doctors.features.who.${group}`) : group)).join(', ');

/**
 * The "Functions" cell of the Doctors table: "By specialty" or "N changed", and a pencil. The pencil opens a window
 * over the table with every Dr. Filler function of this person: ticked = they have it. Each line says who has it by
 * default; a line set otherwise than the specialty gives says "changed" and has a way back. "Save" sends only the
 * lines changed in the window (PUT /doctors/:pid/features); the person's Dr. Filler shows it with its next profile
 * answer. A popover on wider screens, a bottom sheet on phones; Escape or a press outside closes it.
 * @param {{ pid: string, name: string, changed: number|null, client: import('../../data/api/client.js').ApiClient,
 *   onSaved: (pid: string, changed: number) => void }} props
 *   changed: how many functions differ from the specialty (null: a server that does not tell)
 */
export default function FeaturesCell({ pid, name, changed, client, onSaved }) {
  const isPhone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [load, setLoad] = useState({ status: 'idle', data: null, error: null });
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const titleId = useId();

  const fetchNow = useCallback(async () => {
    setLoad({ status: 'loading', data: null, error: null });
    try {
      setLoad({ status: 'ok', data: await client.get(doctorFeaturesRoute(pid)), error: null });
    } catch (err) {
      setLoad({ status: 'error', data: null, error: reasonOf(err) });
    }
  }, [client, pid]);

  useEffect(() => {
    if (!open) return;
    setDraft({});
    setMessage(null);
    fetchNow();
  }, [open, fetchNow]);

  const items = load.data?.items ?? [];
  const patch = patchOf(items, draft);
  const dirty = Object.keys(patch).length > 0;
  const nowChanged = load.data ? changedCount(items, draft) : changed;

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const data = await client.put(doctorFeaturesRoute(pid), { features: patch });
      setLoad({ status: 'ok', data, error: null });
      setDraft({});
      setMessage({ tone: 'good', text: t('doctors.features.saved') });
      onSaved(pid, data.changed);
    } catch (err) {
      setMessage({ tone: 'bad', text: t('doctors.features.error', { reason: reasonOf(err) }) });
    }
    setBusy(false);
  };

  const shown = Number.isFinite(changed) && changed > 0 ? t('doctors.features.changed', { n: fmt.int(changed) }) : t('doctors.features.bySpecialty');
  const tone = Number.isFinite(changed) && changed > 0 ? 'border-brand/40 bg-brand/10 text-brand hover:bg-brand/15' : 'border-line bg-surface text-ink-soft hover:bg-line/20';

  return (
    <>
      <span className="hidden print:inline">{shown}</span>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${shown}. ${t('doctors.features.edit', { name })}`}
        title={t('doctors.features.edit', { name })}
        onClick={() => setOpen((value) => !value)}
        className={`${PILL} ${tone}`}
      >
        {shown}
        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <MenuPanel
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        variant={isPhone ? 'sheet' : 'popover'}
        width="w-[440px] max-w-[calc(100vw-16px)]"
        id={panelId}
        ariaLabel={t('doctors.features.aria', { name })}
      >
        <div className={isPhone ? 'pb-2' : 'p-2.5'}>
          <p id={titleId} className="text-base font-bold text-ink">{t('doctors.features.title')}</p>
          <p className="text-sm font-bold text-ink sf-wrap-any">{name}</p>
          {load.data && (
            <p className="mt-0.5 text-xs font-medium text-ink-soft">
              {load.data.specialization ? t('doctors.features.specialty', { specialty: load.data.specialization }) : t('doctors.features.noSpecialty')}
            </p>
          )}

          {load.status === 'loading' && <p className="mt-3 text-sm font-medium text-ink-soft">{t('doctors.features.loading')}</p>}
          {load.status === 'error' && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p role="alert" className="text-sm font-semibold text-bad">{t('doctors.features.loadError', { reason: load.error })}</p>
              <button type="button" onClick={fetchNow} className={TEXT_BUTTON}>{t('doctors.features.retry')}</button>
            </div>
          )}

          {load.data && (
            <ul aria-labelledby={titleId} className="mt-3 flex flex-col gap-0.5">
              {items.map((item) => {
                const ticked = tickedOf(item, draft);
                const differs = changedOf(item, draft);
                return (
                  <li key={item.id} className="flex items-start gap-2 rounded-[10px] px-2 py-1.5 hover:bg-line/20">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={ticked}
                        disabled={busy}
                        onChange={() => setDraft((d) => ({ ...d, [item.id]: !ticked }))}
                        className={`mt-0.5 w-4 h-4 shrink-0 accent-brand ${RING}`}
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-ink sf-wrap-any">{item.label}</span>
                        <span className="block text-xs font-medium text-ink-mute">
                          {t('doctors.features.who', { who: whoText(item.who) })}
                          {differs && (
                            <>
                              {' · '}
                              <span className="font-bold text-brand">{t('doctors.features.changedMark')}</span>
                              {' ('}
                              {t('doctors.features.default', { state: t(item.byDefault ? 'doctors.features.on' : 'doctors.features.off') })}
                              {')'}
                            </>
                          )}
                        </span>
                      </span>
                    </label>
                    {differs && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDraft((d) => ({ ...d, [item.id]: item.byDefault }))}
                        aria-label={t('doctors.features.resetAria', { label: item.label })}
                        title={t('doctors.features.reset')}
                        className={RESET}
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {message && (
            <p role="status" className={`mt-3 text-sm font-semibold ${message.tone === 'bad' ? 'text-bad' : 'text-ink-soft'}`}>
              {message.text}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy || !load.data || nowChanged === 0} onClick={() => setDraft(allDefaultDraft(items))} className={TEXT_BUTTON}>
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                {t('doctors.features.allReset')}
              </button>
              <button type="button" disabled={busy || !load.data || items.every((i) => tickedOf(i, draft))} onClick={() => setDraft(allOnDraft(items))} className={TEXT_BUTTON}>
                {t('doctors.features.allOn')}
              </button>
            </span>
            <span className="flex items-center gap-2">
              <button type="button" onClick={() => setOpen(false)} className={TEXT_BUTTON}>{t('doctors.features.cancel')}</button>
              <button type="button" disabled={busy || !dirty} onClick={save} className={SAVE_BUTTON}>{t('doctors.features.save')}</button>
            </span>
          </div>
        </div>
      </MenuPanel>
    </>
  );
}
