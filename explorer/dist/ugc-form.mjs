// Gated UGC form hook: hidden until SQL applied + reviewer watching.
import {ugcAttestations} from './ugc-photo.mjs';
export const ugcEnabled = (win=globalThis) => win.__SILLAGE_UGC_ENABLED__===true;
export const shouldShowUgcForm = ({enabled,signedIn,hasPhoto}={}) => !!enabled && !!signedIn && !hasPhoto;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export function ugcFormHtml(scent={}) {
  const boxes=Object.entries(ugcAttestations).map(([k,v])=>
    `<label><input type="checkbox" name="ugc-${k}" required> ${esc(v)}</label>`).join('');
  return `<form id="ugc-photo-form" data-scent="${esc(scent.id||'')}">
    <h3>Add your bottle photo</h3>
    <p>Real photo of your own ${esc(scent.brand||'')} ${esc(scent.name||'')} bottle. Reviewed before it appears; never published automatically.</p>
    <input type="file" name="ugc-file" accept="image/jpeg,image/png,image/webp" required>
    <input name="ugc-credit" maxlength="80" placeholder="Credit name" required>
    ${boxes}<button type="submit">Submit for review</button></form>`;
}
