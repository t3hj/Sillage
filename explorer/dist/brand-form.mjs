// The for-brands form: renders the permission checkboxes from the
// exact wording in brand-submission.mjs, validates with the same
// module, and builds the packet on this device. It makes no network
// request and sends no email — the house downloads the packet and
// emails it with its press asset, so nothing arrives unreviewed and
// no asset is ever fetched or published from this page.
import {
  brandPermissions,
  requiredBrandPermissions,
  validateBrandSubmission,
  buildBrandPacket,
  brandPacketSummary,
} from './brand-submission.mjs';

export const brandContactEmail = 'sillage.wardrobe@gmail.com';

const esc = value => String(value).replace(/[&<>"]/g,
  char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));

// One checkbox per grant, labelled with the module's wording so the
// page cannot quietly widen what a house agreed to. Required grants
// say so; the optional social grant says that too.
export function brandPermissionFieldsHtml() {
  return Object.entries(brandPermissions).map(([name, wording]) => {
    const required = requiredBrandPermissions.includes(name);
    return '<label class="ugc-check">'
      + `<input type="checkbox" name="${name}">`
      + `<span>${esc(wording)} <strong>${required ? '(required)' : '(optional)'}</strong></span></label>`;
  }).join('');
}

export function readBrandForm(form) {
  const field = name => form.querySelector(`[name="${name}"]`);
  const value = name => field(name)?.value || '';
  const ticked = name => field(name)?.checked === true;
  const input = {
    house: value('house'),
    contactName: value('contactName'),
    contactRole: value('contactRole'),
    contactEmail: value('contactEmail'),
    fragranceName: value('fragranceName'),
    concentration: value('concentration'),
    catalogueId: value('catalogueId'),
    assetUrl: value('assetUrl'),
    assetAttached: ticked('assetAttached'),
    assetDescription: value('assetDescription'),
    credit: value('credit'),
    creditUrl: value('creditUrl'),
    removalEmail: value('removalEmail'),
    note: value('note'),
  };
  for (const name of Object.keys(brandPermissions)) input[name] = ticked(name);
  return input;
}

export function brandErrorsHtml(errors) {
  if (!errors.length) return '';
  return '<ul class="ugc-errors" role="alert">'
    + errors.map(error => `<li>${esc(error.message)}</li>`).join('')
    + '</ul>';
}

export function brandResultHtml(packet) {
  const subject = encodeURIComponent(
    `Sillage press asset — ${packet.house} ${packet.fragrance.name} (${packet.fragrance.concentration})`);
  return '<h2>Packet ready — nothing has been sent</h2>'
    + '<p>Download the packet, then email it to '
    + `<a href="mailto:${brandContactEmail}?subject=${subject}">${brandContactEmail}</a> `
    + 'with your press asset attached (or its link in the packet). '
    + 'Paste the summary below into the email so the permission is readable '
    + 'at a glance. A person reviews the exact variant before anything appears.</p>'
    + '<p><button type="button" class="button" data-brand-download>Download packet (JSON) ↓</button> '
    + '<button type="button" class="button outline" data-brand-copy>Copy email summary</button></p>'
    + `<label class="form-field">Email summary<textarea readonly rows="8" data-brand-summary>${esc(brandPacketSummary(packet))}</textarea></label>`;
}

export function mountBrandForm(doc = document) {
  const form = doc.querySelector('#brand-form');
  if (!form) return;
  const permissions = doc.querySelector('#brand-permissions');
  if (permissions) permissions.innerHTML = brandPermissionFieldsHtml();
  const errorsBox = doc.querySelector('#brand-errors');
  const resultBox = doc.querySelector('#brand-result');
  let packet = null;
  // Editing the form after a packet is built voids that packet: the
  // download must record the permission currently ticked, not the
  // one ticked when the button was first pressed.
  form.addEventListener('input', () => {
    if (!packet) return;
    packet = null;
    if (resultBox) resultBox.innerHTML = '';
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const input = readBrandForm(form);
    const check = validateBrandSubmission(input);
    if (!check.ok) {
      packet = null;
      if (errorsBox) errorsBox.innerHTML = brandErrorsHtml(check.errors);
      if (resultBox) resultBox.innerHTML = '';
      errorsBox?.querySelector('li')?.scrollIntoView?.({ block: 'center' });
      return;
    }
    if (errorsBox) errorsBox.innerHTML = '';
    packet = buildBrandPacket(input);
    if (resultBox) resultBox.innerHTML = brandResultHtml(packet);
  });
  resultBox?.addEventListener('click', async event => {
    if (!packet) return;
    if (event.target.closest?.('[data-brand-download]')) {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' }));
      const link = doc.createElement('a');
      link.href = url;
      link.download = 'sillage-brand-submission.json';
      doc.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } else if (event.target.closest?.('[data-brand-copy]')) {
      const summary = resultBox.querySelector('[data-brand-summary]');
      summary?.select?.();
      try {
        await navigator.clipboard.writeText(summary?.value || brandPacketSummary(packet));
        event.target.textContent = 'Summary copied ✓';
      } catch {
        // Clipboard refused: the summary stays selected for manual copy.
      }
    }
  });
}

if (typeof document !== 'undefined') mountBrandForm();
