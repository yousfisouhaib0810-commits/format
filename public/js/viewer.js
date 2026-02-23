/* ═══════════════════════════════════════════════════════════════
   FormCraft – Form Viewer Logic
   Loads a published form by ID from URL, renders it, handles submit.
═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const LABELS = {
    en: { submit: 'Submit', thanks: 'Thank you!', thanksSub: 'Your response has been recorded.', expired: 'This form has expired.', required: 'This field is required.', expires: 'Expires on' },
    ar: { submit: 'إرسال', thanks: 'شكراً لك!', thanksSub: 'تم تسجيل إجابتك.', expired: 'انتهت صلاحية هذا النموذج.', required: 'هذا الحقل إلزامي.', expires: 'ينتهي في' },
    fr: { submit: 'Soumettre', thanks: 'Merci!', thanksSub: 'Votre réponse a été enregistrée.', expired: 'Ce formulaire a expiré.', required: 'Ce champ est obligatoire.', expires: 'Expire le' },
  };

  let formData = null;

  /* ── Utilities ──────────────────────────────────────────── */
  function escHtml(str) {
    return String(str || '')
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  function L(key) {
    const lang = formData ? formData.language : 'en';
    return (LABELS[lang] || LABELS.en)[key] || key;
  }

  /* ── Render form ────────────────────────────────────────── */
  function renderForm(form) {
    formData = form;
    const lang = form.language || 'en';
    const dir  = lang === 'ar' ? 'rtl' : 'ltr';

    // Set page lang/dir
    document.documentElement.setAttribute('lang', lang);
    document.documentElement.setAttribute('dir', dir);
    document.title = escHtml(form.title);
    document.getElementById('viewerTitle').textContent = form.title;
    document.getElementById('submitLabel').textContent = L('submit');

    if (form.expiresAt) {
      const d = new Date(form.expiresAt).toLocaleString(lang === 'ar' ? 'ar-SA' : lang === 'fr' ? 'fr-FR' : 'en-US');
      document.getElementById('expiryRibbon').innerHTML = `<i class="fa fa-clock"></i> ${L('expires')}: ${d}`;
    }

    const theForm = document.getElementById('theForm');
    theForm.innerHTML = '';

    form.fields.forEach(f => {
      if (f.type === 'divider') {
        const div = document.createElement('div');
        if (f.dividerLabel) {
          div.className = 'form-divider-label';
          div.innerHTML = `<span>${escHtml(f.dividerLabel)}</span>`;
        } else {
          div.innerHTML = '<hr class="form-divider" />';
        }
        theForm.appendChild(div);
        return;
      }

      const fg = document.createElement('div');
      fg.className = 'form-group';
      fg.id = 'fg_' + f.id;
      if (f.conditions && f.conditions.length) {
        fg.dataset.conditions = JSON.stringify(f.conditions);
        fg.style.display = 'none'; // hidden by default if has conditions
      }

      let inner = `<label>${escHtml(f.label)}${f.required ? '<span class="required-star">*</span>' : ''}</label>`;

      switch (f.type) {
        case 'text': case 'email': case 'tel': case 'date': case 'number':
          inner += `<input type="${f.type}" id="${f.id}" name="${f.id}" class="form-control"
            placeholder="${escHtml(f.placeholder || '')}"
            ${f.required ? 'required' : ''}
            ${f.min ? `min="${f.min}"` : ''}
            ${f.max ? `max="${f.max}"` : ''}
            ${f.minLength ? `minlength="${f.minLength}"` : ''}
            ${f.maxLength ? `maxlength="${f.maxLength}"` : ''} />`;
          break;
        case 'textarea':
          inner += `<textarea id="${f.id}" name="${f.id}" class="form-control"
            placeholder="${escHtml(f.placeholder || '')}"
            ${f.required ? 'required' : ''}
            ${f.minLength ? `minlength="${f.minLength}"` : ''}
            ${f.maxLength ? `maxlength="${f.maxLength}"` : ''}></textarea>`;
          break;
        case 'select':
          inner += `<select id="${f.id}" name="${f.id}" class="form-control" ${f.required ? 'required' : ''}>
            <option value="">— ${escHtml(f.placeholder || 'Select')} —</option>
            ${(f.options || []).map(o => `<option value="${escHtml(o)}">${escHtml(o)}</option>`).join('')}
          </select>`;
          break;
        case 'radio':
          inner += `<div class="radio-group">
            ${(f.options || []).map(o => `
              <label class="radio-option">
                <input type="radio" name="${f.id}" value="${escHtml(o)}" ${f.required ? 'required' : ''} onchange="Viewer.applyConditions()" />
                ${escHtml(o)}
              </label>`).join('')}
          </div>`;
          break;
        case 'checkbox':
          inner += `<div class="checkbox-group">
            ${(f.options || []).map(o => `
              <label class="checkbox-option">
                <input type="checkbox" name="${f.id}" value="${escHtml(o)}" onchange="Viewer.applyConditions()" />
                ${escHtml(o)}
              </label>`).join('')}
          </div>`;
          break;
        case 'file':
          inner += `<input type="file" id="${f.id}" name="${f.id}" class="form-control"
            ${f.required ? 'required' : ''} ${f.accept ? `accept="${escHtml(f.accept)}"` : ''} />`;
          break;
        case 'rating':
          const max = f.maxRating || 5;
          inner += `<div class="rating-group">
            ${Array.from({length: max}, (_, i) =>
              `<button type="button" class="star-btn" data-val="${i + 1}" onclick="Viewer.setRating(this,'${f.id}')">★</button>`
            ).join('')}
            <input type="hidden" id="rating_${f.id}" name="${f.id}" ${f.required ? 'required' : ''} />
          </div>`;
          break;
      }

      if (f.hint) inner += `<div class="field-hint">${escHtml(f.hint)}</div>`;
      fg.innerHTML = inner;

      // Attach change listeners to inputs for conditions
      theForm.appendChild(fg);
    });

    // After render, attach listeners for conditional logic
    theForm.querySelectorAll('input,select,textarea').forEach(el => {
      el.addEventListener('change', () => Viewer.applyConditions());
      el.addEventListener('input',  () => Viewer.applyConditions());
    });

    // Initial condition evaluation
    Viewer.applyConditions();

    document.getElementById('viewerLoading').classList.add('hidden');
    document.getElementById('viewerForm').classList.remove('hidden');
  }

  /* ── Conditional visibility ─────────────────────────────── */
  function applyConditions() {
    if (!formData) return;
    formData.fields.forEach(f => {
      if (!f.conditions || !f.conditions.length) return;
      const el = document.getElementById('fg_' + f.id);
      if (!el) return;
      const show = f.conditions.every(c => {
        if (!c.sourceId) return true;
        // Get current value of source field
        let val = '';
        const src = document.getElementById(c.sourceId);
        if (src) {
          val = src.value;
        } else {
          // radio or checkbox
          const checked = document.querySelectorAll(`[name="${c.sourceId}"]:checked`);
          val = Array.from(checked).map(x => x.value).join(',');
        }
        if (c.operator === 'eq')       return val === c.value;
        if (c.operator === 'neq')      return val !== c.value;
        if (c.operator === 'contains') return val.includes(c.value);
        return true;
      });
      el.style.display = show ? '' : 'none';
    });
  }

  /* ── Star rating ────────────────────────────────────────── */
  function setRating(btn, fieldId) {
    const val = parseInt(btn.dataset.val);
    const group = btn.closest('.rating-group');
    group.querySelectorAll('.star-btn').forEach((s, i) => s.classList.toggle('active', i < val));
    const hidden = document.getElementById('rating_' + fieldId);
    if (hidden) hidden.value = val;
  }

  /* ── Submit form ────────────────────────────────────────── */
  async function submitForm() {
    if (!formData) return;
    const theForm = document.getElementById('theForm');
    const btn = document.getElementById('btnSubmit');

    // Validate required visible fields
    let valid = true;
    formData.fields.forEach(f => {
      if (!f.required) return;
      const fg = document.getElementById('fg_' + f.id);
      if (!fg || fg.style.display === 'none') return;

      let val = '';
      if (f.type === 'radio' || f.type === 'checkbox') {
        const checked = theForm.querySelectorAll(`[name="${f.id}"]:checked`);
        val = checked.length > 0 ? 'ok' : '';
      } else if (f.type === 'rating') {
        val = (document.getElementById('rating_' + f.id) || {}).value || '';
      } else {
        const el = theForm.querySelector(`[name="${f.id}"]`);
        val = el ? el.value.trim() : '';
      }

      if (!val) {
        valid = false;
        const fg2 = document.getElementById('fg_' + f.id);
        if (fg2) {
          fg2.style.border = '2px solid var(--danger)';
          fg2.style.borderRadius = '12px';
          fg2.style.padding = '0.5rem';
          setTimeout(() => { fg2.style.border = ''; fg2.style.padding = ''; fg2.style.borderRadius = ''; }, 2000);
        }
      }
    });

    if (!valid) return;

    // Collect data
    const payload = { formId: formData.id, formTitle: formData.title, responses: {} };
    formData.fields.forEach(f => {
      if (f.type === 'divider') return;
      const fg = document.getElementById('fg_' + f.id);
      if (!fg || fg.style.display === 'none') return;

      if (f.type === 'radio') {
        const c = theForm.querySelector(`[name="${f.id}"]:checked`);
        payload.responses[f.label] = c ? c.value : '';
      } else if (f.type === 'checkbox') {
        const checked = theForm.querySelectorAll(`[name="${f.id}"]:checked`);
        payload.responses[f.label] = Array.from(checked).map(x => x.value).join(', ');
      } else if (f.type === 'rating') {
        payload.responses[f.label] = (document.getElementById('rating_' + f.id) || {}).value || '';
      } else if (f.type === 'file') {
        payload.responses[f.label] = '[file]';
      } else {
        const el = theForm.querySelector(`[name="${f.id}"]`);
        payload.responses[f.label] = el ? el.value : '';
      }
    });

    // Disable button, show loading
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i>';

    // Send to Google Sheets if configured
    if (formData.googleSheetUrl) {
      try {
        await fetch(formData.googleSheetUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch (e) { /* no-cors mode won't throw */ }
    }

    // Show success
    document.getElementById('viewerForm').classList.add('hidden');
    const successEl = document.getElementById('viewerSuccess');
    successEl.classList.remove('hidden');
    successEl.querySelector('h2').textContent = L('thanks');
    const sub = document.createElement('p');
    sub.style.color = 'var(--text-muted)';
    sub.textContent = L('thanksSub');
    if (!successEl.querySelector('p')) successEl.appendChild(sub);
  }

  /* ── Init ───────────────────────────────────────────────── */
  async function init() {
    const id = location.pathname.split('/f/')[1];
    if (!id) return;
    try {
      const res = await fetch(`/api/forms/${id}`);
      if (!res.ok) {
        document.getElementById('viewerLoading').innerHTML = '<p style="color:var(--danger)">Form not found or expired.</p>';
        return;
      }
      const form = await res.json();
      renderForm(form);
    } catch(e) {
      document.getElementById('viewerLoading').innerHTML = '<p style="color:var(--danger)">Failed to load form.</p>';
    }
  }

  /* Public API */
  window.Viewer = { submitForm, applyConditions, setRating };

  init();
})();
