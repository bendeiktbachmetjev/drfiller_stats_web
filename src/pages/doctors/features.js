// The "Functions" window of a doctor (GET / PUT /doctors/:pid/features): what the owner ticks, and what is sent.
// No React here, so it can be tested on its own.

/**
 * @typedef {{ id: string, label: string, who: string[], byDefault: boolean, override: boolean|null, on: boolean }} FeatureItem
 * @typedef {Object<string, boolean>} FeatureDraft  id → ticked, only for the boxes the owner changed in this window
 */

/** Is the box ticked: the owner's change in this window, else what the server says now. */
export const tickedOf = (item, draft) => (Object.prototype.hasOwnProperty.call(draft, item.id) ? draft[item.id] : item.on);

/** Does the box differ from what the specialty gives (shown as "changed", with a way back). */
export const changedOf = (item, draft) => tickedOf(item, draft) !== item.byDefault;

/**
 * What PUT sends: only the boxes changed in this window. A box set back to what the specialty gives is sent as
 * null, so the person follows the specialty again (also when it changes later); any other as true / false.
 * @param {FeatureItem[]} items @param {FeatureDraft} draft
 * @returns {Object<string, boolean|null>} empty when nothing changed
 */
export function patchOf(items, draft) {
  const patch = {};
  items.forEach((item) => {
    if (!Object.prototype.hasOwnProperty.call(draft, item.id)) return;
    const ticked = draft[item.id];
    if (ticked === item.on && (item.override === null || ticked !== item.byDefault)) return;
    patch[item.id] = ticked === item.byDefault ? null : ticked;
  });
  return patch;
}

/** The draft that puts every box back to what the specialty gives. */
export const allDefaultDraft = (items) => Object.fromEntries(items.map((item) => [item.id, item.byDefault]));

/** The draft that ticks every box (the owner's own account: every function). */
export const allOnDraft = (items) => Object.fromEntries(items.map((item) => [item.id, true]));

/** How many boxes differ from the specialty with this draft. */
export const changedCount = (items, draft) => items.filter((item) => changedOf(item, draft)).length;
