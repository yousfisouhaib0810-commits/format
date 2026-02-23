/* ════════════════════════════════════════════════════
   FormCraft Builder v2
════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── Helpers ─────────────────────────────────── */
  const $ = id => document.getElementById(id);
  const esc = s => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

  /* ── State ───────────────────────────────────── */
  let S = {
    formId: null,
    lang: 'ar',      // form language
    title: '',
    desc: '',
    fields: [],
    googleSheetUrl: '',
    oauthStateId: null,   // stateId returned after Google OAuth
    activeFieldId: null,
    dragIdx: null,
  };

  /* ── Apply language to entire UI ────────────── */
  function applyLang(lang) {
    window._formLang = lang;
    S.lang = lang;
    const cfg = LANG[lang] || LANG.ar;
    document.documentElement.setAttribute('lang', lang);
    document.documentElement.setAttribute('dir', cfg.dir);
    document.body.style.fontFamily = cfg.fontFamily;

    // Update all text nodes
    setText('dashTitle',        t('dashTitle'));
    setText('btnCreateLabel',   t('btnCreate'));
    setText('emptyMsg',         t('emptyMsg'));
    setText('btnStartEmpty',    t('btnStartEmpty'));
    setText('btnCancelLang',    t('btnCancel'));
    setText('labelConnectSheets', t('labelConnectSheets'));
    setText('labelPreview',     t('labelPreview'));
    setText('labelSave',        t('labelSave'));
    setText('labelPublish',     t('labelPublish'));
    setText('labelAddField',    t('labelAddField'));
    setText('emptyCanvasMsg',   t('emptyCanvasMsg'));
    setText('propsPlaceholderMsg', t('propsPlaceholderMsg'));
    setText('sheetsModalTitle', t('sheetsModalTitle'));
    setText('sheetsDesc',       t('sheetsDesc'));
    setText('btnCancelSheets',  t('btnCancel'));
    setText('btnSaveSheets',    t('saved'));
    setText('publishModalTitle',t('publishModalTitle'));
    setText('publishDesc',      t('publishDesc'));
    setText('durDayLabel',      t('durDay'));
    setText('durDaysLabel',     t('durDays'));
    setText('customDurLabel',   t('customDurLabel'));
    setText('btnCancelPublish', t('btnCancel'));
    setText('btnDoPublishLabel',t('btnDoPublish'));
    setText('successTitle',     t('successTitle'));
    setText('successDesc',      t('successDesc'));
    setText('btnOpenFormLabel', t('btnOpenForm'));
    setText('btnDone',          t('btnDone'));
    setText('previewModalTitle',t('previewModalTitle'));
    setText('langModalTitle',   t('langModalTitle'));

    // Update field type labels
    document.querySelectorAll('[data-key]').forEach(el => {
      el.textContent = t(el.dataset.key);
    });

    // Canvas placeholder
    const desc = $('canvasDesc');
    if (desc) desc.setAttribute('data-ph', t('descPlaceholder'));
  }

  function setText(id, val) {
    const el = $(id);
    if (el) el.textContent = val;
  }

  /* ── Toast ───────────────────────────────────── */
  function toast(msg, type = '') {
    const el = $('toast');
    el.textContent = msg;
    el.className = 'toast' + (type ? ' ' + type : '');
    el.classList.remove('hidden');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  /* ── Page switching ──────────────────────────── */
  function showPage(id) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    $(id).classList.add('active');
  }

  /* ── Field factory ───────────────────────────── */
  const DEFAULT_LABELS = {
    ar: { text:'نص قصير', textarea:'نص طويل', number:'رقم', email:'البريد الإلكتروني', tel:'رقم الهاتف', date:'التاريخ', select:'قائمة الخيارات', radio:'اختيار واحد', checkbox:'مربعات الاختيار', file:'رفع ملف', rating:'التقييم', divider:'قسم' },
    fr: { text:'Texte court', textarea:'Texte long', number:'Nombre', email:'E-mail', tel:'Téléphone', date:'Date', select:'Liste', radio:'Radio', checkbox:'Cases à cocher', file:'Fichier', rating:'Évaluation', divider:'Section' },
    en: { text:'Short Text', textarea:'Long Text', number:'Number', email:'Email', tel:'Phone Number', date:'Date', select:'Dropdown', radio:'Radio', checkbox:'Checkboxes', file:'File Upload', rating:'Rating', divider:'Section' },
  };
  const DEFAULT_OPTS = {
    ar: ['الخيار الأول', 'الخيار الثاني'],
    fr: ['Option 1', 'Option 2'],
    en: ['Option 1', 'Option 2'],
  };

  function makeField(type) {
    const labels = DEFAULT_LABELS[S.lang] || DEFAULT_LABELS.en;
    const opts   = DEFAULT_OPTS[S.lang]   || DEFAULT_OPTS.en;
    return {
      id: 'f' + Math.random().toString(36).slice(2, 10),
      type,
      label: labels[type] || type,
      placeholder: '',
      hint: '',
      required: false,
      options: ['select','radio','checkbox'].includes(type) ? [...opts] : [],
      conditions: [],
      minLength: '', maxLength: '',
      min: '', max: '',
      maxRating: 5,
      accept: '',
      dividerLabel: '',
    };
  }

  /* ── Render fields on canvas ─────────────────── */
  function renderCanvas() {
    const container = $('canvasFields');
    // Remove existing field cards (keep emptyCanvas)
    container.querySelectorAll('.c-field').forEach(e => e.remove());

    const empty = $('emptyCanvas');
    if (S.fields.length === 0) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    S.fields.forEach((f, idx) => {
      const el = document.createElement('div');
      el.className = 'c-field' + (f.id === S.activeFieldId ? ' selected' : '');
      el.dataset.id = f.id;
      el.dataset.idx = idx;
      el.innerHTML = buildFieldCardHTML(f, idx);
      el.addEventListener('click', () => App.selectField(f.id));
      el.addEventListener('dragstart', onDragStart);
      el.addEventListener('dragover',  onDragOver);
      el.addEventListener('drop',      onDrop);
      el.addEventListener('dragend',   onDragEnd);
      el.setAttribute('draggable', 'true');
      container.appendChild(el);
    });
  }

  function buildFieldCardHTML(f, idx) {
    const upDisabled   = idx === 0 ? 'disabled' : '';
    const downDisabled = idx === S.fields.length - 1 ? 'disabled' : '';

    let previewHtml = '';
    switch (f.type) {
      case 'text': case 'email': case 'tel': case 'number': case 'date':
        previewHtml = `<input type="${f.type}" placeholder="${esc(f.placeholder)}" disabled />`;
        break;
      case 'textarea':
        previewHtml = `<textarea placeholder="${esc(f.placeholder)}" disabled></textarea>`;
        break;
      case 'select':
        previewHtml = `<select disabled><option>${t('btnCancel') === 'إلغاء' ? 'اختر...' : t('lang')==='fr'?'Choisir...':'Choose...'}</option></select>`;
        break;
      case 'radio': case 'checkbox':
        previewHtml = `<div class="preview-options">${(f.options||[]).slice(0,3).map(o=>`
          <div class="preview-option">
            <input type="${f.type}" disabled />
            <span>${esc(o)}</span>
          </div>`).join('')}</div>`;
        break;
      case 'file':
        previewHtml = `<input type="file" disabled />`;
        break;
      case 'rating':
        previewHtml = `<div class="preview-stars">
          ${Array.from({length: f.maxRating||5}, () => '<i class="fa fa-star"></i>').join('')}
        </div>`;
        break;
      case 'divider':
        return `<div class="c-field-divider-label">${esc(f.dividerLabel)}</div>
          <hr class="c-field-divider" />
          <div class="c-field-actions">
            <button class="c-field-icon-btn" onclick="App.moveField('${f.id}',-1);event.stopPropagation()" ${upDisabled}><i class="fa fa-arrow-up"></i></button>
            <button class="c-field-icon-btn" onclick="App.moveField('${f.id}',1);event.stopPropagation()" ${downDisabled}><i class="fa fa-arrow-down"></i></button>
            <button class="c-field-icon-btn del" onclick="App.deleteField('${f.id}');event.stopPropagation()"><i class="fa fa-trash"></i></button>
          </div>`;
    }

    return `
      <div class="c-field-header">
        <div class="c-field-label">
          ${esc(f.label)}${f.required ? '<span class="c-field-required">*</span>' : ''}
        </div>
        <div class="c-field-actions">
          <button class="c-field-icon-btn" onclick="App.moveField('${f.id}',-1);event.stopPropagation()" ${upDisabled}><i class="fa fa-arrow-up"></i></button>
          <button class="c-field-icon-btn" onclick="App.moveField('${f.id}',1);event.stopPropagation()" ${downDisabled}><i class="fa fa-arrow-down"></i></button>
          <button class="c-field-icon-btn" onclick="App.duplicateField('${f.id}');event.stopPropagation()"><i class="fa fa-copy"></i></button>
          <button class="c-field-icon-btn del" onclick="App.deleteField('${f.id}');event.stopPropagation()"><i class="fa fa-trash"></i></button>
        </div>
      </div>
      <div class="c-field-preview">${previewHtml}</div>
      ${f.hint ? `<div class="c-field-hint">${esc(f.hint)}</div>` : ''}
    `;
  }

  /* ── Drag reorder ────────────────────────────── */
  function onDragStart(e) { S.dragIdx = +e.currentTarget.dataset.idx; e.dataTransfer.effectAllowed='move'; }
  function onDragOver(e)  { e.preventDefault(); e.dataTransfer.dropEffect='move'; e.currentTarget.style.outline='2px solid var(--primary)'; }
  function onDrop(e) {
    e.preventDefault(); e.currentTarget.style.outline='';
    const to = +e.currentTarget.dataset.idx;
    if (S.dragIdx === null || S.dragIdx === to) return;
    const moved = S.fields.splice(S.dragIdx, 1)[0];
    S.fields.splice(to, 0, moved);
    S.dragIdx = null;
    renderCanvas();
    if (S.activeFieldId) renderProps();
  }
  function onDragEnd(e) { e.currentTarget.style.outline=''; S.dragIdx=null; }

  /* ── Render Properties Panel ─────────────────── */
  function renderProps() {
    const f = S.fields.find(x => x.id === S.activeFieldId);
    const placeholder = $('propsPlaceholder');
    const form = $('propsForm');

    if (!f) {
      placeholder.classList.remove('hidden');
      form.classList.add('hidden');
      return;
    }
    placeholder.classList.add('hidden');
    form.classList.remove('hidden');

    const hasOptions = ['select','radio','checkbox'].includes(f.type);
    const isText     = ['text','textarea','email','tel'].includes(f.type);
    const isNumber   = f.type === 'number';
    const isRating   = f.type === 'rating';
    const isFile     = f.type === 'file';
    const isDivider  = f.type === 'divider';

    // Other fields that can be condition sources (select/radio)
    const condSources = S.fields.filter(x => x.id !== f.id && ['select','radio'].includes(x.type));

    // Currently selected condition source
    const curCond = f.conditions && f.conditions[0];
    const selSource = curCond ? curCond.sourceId : '';
    const selOp     = curCond ? (curCond.operator || 'eq') : 'eq';
    const selVal    = curCond ? (curCond.value || '') : '';

    // Build source field options for condition
    let condSourceOptions = `<option value="">${t('condNone')}</option>`;
    condSources.forEach(cs => {
      condSourceOptions += `<option value="${cs.id}" ${selSource===cs.id?'selected':''}>${esc(cs.label)}</option>`;
    });

    // Build condition value options (from source field's options)
    const srcField = condSources.find(x => x.id === selSource);
    let condValueHtml = '';
    if (srcField && srcField.options && srcField.options.length) {
      condValueHtml = `<div class="cond-value-row props-group">
        <label class="props-label">${t('condValueLabel')}</label>
        <select class="cond-select" onchange="App.setCondValue('${f.id}',this.value)">
          ${srcField.options.map(o => `<option value="${esc(o)}" ${selVal===o?'selected':''}>${esc(o)}</option>`).join('')}
        </select>
      </div>`;
    }

    form.innerHTML = `
      <div class="props-section-title">${t('propsSectionTitle')}</div>
      <button class="props-del-btn" onclick="App.deleteField('${f.id}')">
        <i class="fa fa-trash" style="color:var(--danger)"></i>${t('deleteField')}
      </button>

      ${isDivider ? `
        <div class="props-group">
          <label class="props-label">${t('sectionLabel')}</label>
          <input class="text-input" value="${esc(f.dividerLabel)}"
            oninput="App.setProp('${f.id}','dividerLabel',this.value)" />
        </div>` : `

        <div class="props-group">
          <label class="props-label">${t('fieldLabelLbl')}</label>
          <input class="text-input" value="${esc(f.label)}"
            oninput="App.setProp('${f.id}','label',this.value)" />
        </div>

        ${!hasOptions ? `
        <div class="props-group">
          <label class="props-label">${t('fieldPlaceholderLbl')}</label>
          <input class="text-input" value="${esc(f.placeholder)}"
            oninput="App.setProp('${f.id}','placeholder',this.value)" />
        </div>` : ''}

        <div class="props-group">
          <label class="props-label">${t('fieldHintLbl')}</label>
          <input class="text-input" value="${esc(f.hint)}"
            oninput="App.setProp('${f.id}','hint',this.value)" />
        </div>

        <div class="props-group">
          <div class="check-row">
            <input type="checkbox" id="chkRequired_${f.id}"
              ${f.required ? 'checked' : ''}
              onchange="App.setProp('${f.id}','required',this.checked)" />
            <label for="chkRequired_${f.id}">${t('fieldRequired')}</label>
          </div>
        </div>

        ${isText ? `
        <div class="props-group">
          <label class="props-label">${t('fieldMinLength')}</label>
          <input type="number" class="text-input" value="${esc(f.minLength)}" min="0"
            oninput="App.setProp('${f.id}','minLength',this.value)" />
        </div>
        <div class="props-group">
          <label class="props-label">${t('fieldMaxLength')}</label>
          <input type="number" class="text-input" value="${esc(f.maxLength)}" min="0"
            oninput="App.setProp('${f.id}','maxLength',this.value)" />
        </div>` : ''}

        ${isNumber ? `
        <div class="props-group">
          <label class="props-label">${t('fieldMin')}</label>
          <input type="number" class="text-input" value="${esc(f.min)}"
            oninput="App.setProp('${f.id}','min',this.value)" />
        </div>
        <div class="props-group">
          <label class="props-label">${t('fieldMax')}</label>
          <input type="number" class="text-input" value="${esc(f.max)}"
            oninput="App.setProp('${f.id}','max',this.value)" />
        </div>` : ''}

        ${isRating ? `
        <div class="props-group">
          <label class="props-label">${t('maxStars')}</label>
          <input type="number" class="text-input" value="${f.maxRating||5}" min="3" max="10"
            oninput="App.setProp('${f.id}','maxRating',parseInt(this.value)||5)" />
        </div>` : ''}

        ${isFile ? `
        <div class="props-group">
          <label class="props-label">${t('acceptedFiles')}</label>
          <input class="text-input" value="${esc(f.accept)}" placeholder=".pdf,.jpg"
            oninput="App.setProp('${f.id}','accept',this.value)" />
        </div>` : ''}

        ${hasOptions ? `
        <div class="props-group">
          <label class="props-label">${t('fieldOptions')}</label>
          <div class="opts-list" id="optsList_${f.id}">
            ${(f.options||[]).map((o,i) => `
              <div class="opt-row">
                <input class="text-input" value="${esc(o)}"
                  oninput="App.setOption('${f.id}',${i},this.value)" />
                <button class="icon-btn" onclick="App.removeOption('${f.id}',${i})"><i class="fa fa-times"></i></button>
              </div>`).join('')}
          </div>
          <button class="add-opt-btn" onclick="App.addOption('${f.id}')">${t('addOption')}</button>
        </div>` : ''}

        <div class="cond-section">
          <div class="cond-title"><i class="fa fa-code-branch"></i>${t('condTitle')}</div>
          ${condSources.length === 0
            ? `<p class="cond-desc">${t('condNeedSource')}</p>`
            : `<p class="cond-desc">${t('condDesc')}</p>
               <select class="cond-select" onchange="App.setCondSource('${f.id}',this.value)">
                 ${condSourceOptions}
               </select>
               ${selSource ? `
               <div class="props-group" style="margin-top:.5rem">
                 <label class="props-label">${t('condOperatorLabel')}</label>
                 <select class="cond-select" onchange="App.setCondOp('${f.id}',this.value)">
                   <option value="eq"  ${selOp==='eq'?'selected':''}>${t('condEquals')}</option>
                   <option value="neq" ${selOp==='neq'?'selected':''}>${t('condNotEquals')}</option>
                   <option value="contains" ${selOp==='contains'?'selected':''}>${t('condContains')}</option>
                 </select>
               </div>
               ${condValueHtml}` : ''}`
          }
        </div>
      `}
    `;

    // Mobile: open props panel
    if (window.innerWidth <= 600) {
      $('propsPanel').classList.add('mobile-open');
    }
  }

  /* ── Build Preview HTML ──────────────────────── */
  function buildPreviewHtml(fields, lang) {
    const cfg = LANG[lang] || LANG.ar;
    let html = `<div dir="${cfg.dir}" style="font-family:${cfg.fontFamily}">
       <div class="pv-form">`;
    fields.forEach(f => {
      if (f.type === 'divider') {
        html += f.dividerLabel
          ? `<div class="pv-divider-label"><span>${esc(f.dividerLabel)}</span></div>`
          : `<hr class="pv-divider" />`;
        return;
      }
      const cAttr = f.conditions && f.conditions.length
        ? ` data-cond='${JSON.stringify(f.conditions)}'` : '';
      html += `<div class="pv-group" id="pvg_${f.id}"${cAttr}>`;
      html += `<label>${esc(f.label)}${f.required?'<span class="pv-req">*</span>':''}</label>`;
      switch (f.type) {
        case 'text': case 'email': case 'tel': case 'number': case 'date':
          html += `<input type="${f.type}" class="pv-input" placeholder="${esc(f.placeholder)}"
            ${f.required?'required':''} ${f.min?`min="${f.min}"`:''}
            ${f.max?`max="${f.max}"`:''}
            ${f.minLength?`minlength="${f.minLength}"`:''}
            ${f.maxLength?`maxlength="${f.maxLength}"`:''} />`;
          break;
        case 'textarea':
          html += `<textarea class="pv-input" placeholder="${esc(f.placeholder)}"
            ${f.required?'required':''}
            ${f.minLength?`minlength="${f.minLength}"`:''}
            ${f.maxLength?`maxlength="${f.maxLength}"`:''} ></textarea>`;
          break;
        case 'select':
          html += `<select class="pv-input" ${f.required?'required':''}>
            <option value="">${lang==='ar'?'اختر...':lang==='fr'?'Choisir...':'Choose...'}</option>
            ${(f.options||[]).map(o=>`<option>${esc(o)}</option>`).join('')}
          </select>`;
          break;
        case 'radio':
          html += `<div class="pv-radio-group">
            ${(f.options||[]).map(o=>`
              <label class="pv-option">
                <input type="radio" name="${f.id}" value="${esc(o)}" onchange="PV.check()" />
                ${esc(o)}
              </label>`).join('')}
          </div>`;
          break;
        case 'checkbox':
          html += `<div class="pv-check-group">
            ${(f.options||[]).map(o=>`
              <label class="pv-option">
                <input type="checkbox" value="${esc(o)}" onchange="PV.check()" />
                ${esc(o)}
              </label>`).join('')}
          </div>`;
          break;
        case 'file':
          html += `<input type="file" class="pv-input" ${f.accept?`accept="${esc(f.accept)}"`:''}/>`;
          break;
        case 'rating':
          html += `<div class="pv-stars">
            ${Array.from({length:f.maxRating||5},(_,i)=>`
              <button type="button" class="pv-star" data-v="${i+1}" onclick="PV.rate(this,'${f.id}')">&#9733;</button>`).join('')}
            <input type="hidden" id="pvr_${f.id}" />
          </div>`;
          break;
      }
      if (f.hint) html += `<div class="pv-hint">${esc(f.hint)}</div>`;
      html += `</div>`;
    });
    html += `</div>
      <div class="pv-submit-row">
        <button class="btn btn-primary" style="font-size:1rem;padding:.7rem 2rem" disabled>
          ${(LANG[lang]||LANG.ar).submitBtn}
        </button>
      </div>
    </div>`;
    return html;
  }

  /* Preview helper */
  window.PV = {
    rate(btn, fid) {
      const v = +btn.dataset.v;
      btn.closest('.pv-stars').querySelectorAll('.pv-star').forEach((s,i) => s.classList.toggle('on', i < v));
      const h = document.getElementById('pvr_' + fid);
      if (h) h.value = v;
      PV.check();
    },
    check() {
      // Apply conditions in preview
      const allFields = window._previewFields || [];
      allFields.forEach(f => {
        if (!f.conditions || !f.conditions.length) return;
        const el = document.getElementById('pvg_' + f.id);
        if (!el) return;
        const show = f.conditions.every(c => {
          if (!c.sourceId) return true;
          const inputs = document.querySelectorAll(`[name="${c.sourceId}"]:checked, #pvg_${c.sourceId} select, #pvg_${c.sourceId} input:not([type=radio]):not([type=checkbox])`);
          let val = '';
          inputs.forEach(i => { if (i.tagName==='SELECT'||i.type==='text'||i.type==='email'||i.type==='tel'||i.type==='number') val = i.value; else if (i.checked) val = i.value; });
          if (c.operator==='eq') return val===c.value;
          if (c.operator==='neq') return val!==c.value;
          if (c.operator==='contains') return val.includes(c.value);
          return true;
        });
        el.style.display = show ? '' : 'none';
      });
    }
  };

  /* ── Load dashboard forms ────────────────────── */
  /* Dashboard is always fresh — forms are not listed for the creator.
     Once published, the creator only has the shareable link. */
  function loadDashboard() {
    const grid  = $('formsGrid');
    const empty = $('emptyState');
    if (grid)  grid.classList.add('hidden');
    if (empty) empty.classList.remove('hidden');
  }

  async function loadFormForEdit(id) {
    try {
      const res = await fetch(`/api/forms/${id}`);
      if (!res.ok) return toast('Not found', 'error');
      const f = await res.json();
      S.formId = f.id; S.lang = f.language; S.title = f.title;
      S.fields = f.fields; S.googleSheetUrl = f.googleSheetUrl || '';
      S.desc = f.desc || ''; S.activeFieldId = null;
      applyLang(f.language);
      $('canvasTitle').textContent = f.title;
      $('canvasDesc').textContent  = f.desc || '';
      $('navFormTitle').textContent = f.title;
      renderCanvas(); renderProps();
      showPage('builderPage');
    } catch(e) { toast('Error', 'error'); }
  }

  /* ── Public App API ──────────────────────────── */
  window.App = {

    openLangModal()  { $('langModal').classList.remove('hidden'); },
    closeLangModal() { $('langModal').classList.add('hidden'); },

    selectLang(lang) {
      S.lang = lang;
      S.formId = null;
      S.fields = [];
      S.googleSheetUrl = '';
      S.oauthStateId = null;
      S.activeFieldId = null;
      S.title = (LANG[lang]||LANG.ar).newFormTitle;
      S.desc  = '';
      applyLang(lang);
      $('canvasTitle').textContent = S.title;
      $('canvasDesc').textContent  = '';
      $('navFormTitle').textContent = S.title;
      renderCanvas();
      renderProps();
      $('langModal').classList.add('hidden');
      showPage('builderPage');
    },

    backToDashboard() {
      showPage('dashboardPage');
      loadDashboard();
    },

    onTitleBlur(val) {
      S.title = val || ((LANG[S.lang]||LANG.ar).newFormTitle);
      $('canvasTitle').textContent = S.title;
      $('navFormTitle').textContent = S.title;
    },

    addField(type) {
      const f = makeField(type);
      S.fields.push(f);
      S.activeFieldId = f.id;
      renderCanvas();
      renderProps();
      // scroll canvas to bottom
      const cc = document.querySelector('.canvas-col');
      if (cc) cc.scrollTop = cc.scrollHeight;
    },

    selectField(id) {
      S.activeFieldId = id;
      renderCanvas();
      renderProps();
    },

    setProp(id, prop, val) {
      const f = S.fields.find(x => x.id === id);
      if (!f) return;
      f[prop] = val;
      renderCanvas();
      // Don't re-render props to avoid losing focus, except for label
      if (prop === 'label') {
        $('navFormTitle').textContent = S.title;
        renderCanvas();
      }
    },

    setOption(id, idx, val) {
      const f = S.fields.find(x => x.id === id);
      if (f) f.options[idx] = val;
    },

    addOption(id) {
      const f = S.fields.find(x => x.id === id);
      if (!f) return;
      const lang = S.lang;
      f.options.push(lang==='ar' ? `الخيار ${f.options.length+1}` : `Option ${f.options.length+1}`);
      renderCanvas(); renderProps();
    },

    removeOption(id, idx) {
      const f = S.fields.find(x => x.id === id);
      if (!f) return;
      f.options.splice(idx, 1);
      renderCanvas(); renderProps();
    },

    deleteField(id) {
      S.fields = S.fields.filter(x => x.id !== id);
      if (S.activeFieldId === id) S.activeFieldId = null;
      renderCanvas(); renderProps();
    },

    duplicateField(id) {
      const f = S.fields.find(x => x.id === id);
      if (!f) return;
      const copy = JSON.parse(JSON.stringify(f));
      copy.id = 'f' + Math.random().toString(36).slice(2,10);
      const idx = S.fields.findIndex(x => x.id === id);
      S.fields.splice(idx+1, 0, copy);
      S.activeFieldId = copy.id;
      renderCanvas(); renderProps();
    },

    moveField(id, dir) {
      const idx = S.fields.findIndex(x => x.id === id);
      if (idx < 0) return;
      const to = idx + dir;
      if (to < 0 || to >= S.fields.length) return;
      [S.fields[idx], S.fields[to]] = [S.fields[to], S.fields[idx]];
      renderCanvas(); renderProps();
    },

    // Conditions
    setCondSource(fid, srcId) {
      const f = S.fields.find(x => x.id === fid);
      if (!f) return;
      if (!srcId) { f.conditions = []; renderProps(); return; }
      f.conditions = [{ sourceId: srcId, operator: 'eq', value: '' }];
      renderProps();
    },
    setCondOp(fid, op) {
      const f = S.fields.find(x => x.id === fid);
      if (f && f.conditions[0]) { f.conditions[0].operator = op; }
    },
    setCondValue(fid, val) {
      const f = S.fields.find(x => x.id === fid);
      if (f && f.conditions[0]) { f.conditions[0].value = val; }
    },

    // Sheets — OAuth2 flow
    openSheetsModal() {
      $('sheetsUrlInput').value = S.googleSheetUrl || '';
      $('sheetVerifyStatus').textContent = '';
      // Reflect current auth state
      if (S.oauthStateId) {
        $('oauthNotConnected').classList.add('hidden');
        $('oauthConnected').classList.remove('hidden');
        $('sheetUrlSection').classList.remove('hidden');
      } else {
        $('oauthNotConnected').classList.remove('hidden');
        $('oauthConnected').classList.add('hidden');
        $('sheetUrlSection').classList.add('hidden');
      }
      $('oauthLoading').classList.add('hidden');
      $('sheetsModal').classList.remove('hidden');
    },
    closeSheetsModal() { $('sheetsModal').classList.add('hidden'); },

    connectGoogle() {
      // Generate a random stateId for this OAuth session
      const stateId = 'st_' + Math.random().toString(36).slice(2, 18);
      S._pendingStateId = stateId;
      $('oauthLoading').classList.remove('hidden');
      $('oauthNotConnected').classList.add('hidden');

      const popup = window.open(
        `/auth/google?stateId=${stateId}`,
        'google_oauth',
        'width=500,height=620,left=200,top=100'
      );

      // Listen for postMessage from the popup
      const handler = async (e) => {
        if (e.data && e.data.type === 'oauth_success') {
          window.removeEventListener('message', handler);
          S.oauthStateId = e.data.stateId;
          $('oauthLoading').classList.add('hidden');
          $('oauthNotConnected').classList.add('hidden');
          $('oauthConnected').classList.remove('hidden');
          $('sheetUrlSection').classList.remove('hidden');
          toast('تم ربط حساب Google بنجاح ✅', 'success');
        } else if (e.data && e.data.type === 'oauth_error') {
          window.removeEventListener('message', handler);
          $('oauthLoading').classList.add('hidden');
          $('oauthNotConnected').classList.remove('hidden');
          toast('\u0641\u0634\u0644 الربط: ' + e.data.error, 'error');
        }
      };
      window.addEventListener('message', handler);

      // Fallback: if popup is closed without postMessage
      const timer = setInterval(() => {
        if (popup && popup.closed) {
          clearInterval(timer);
          window.removeEventListener('message', handler);
          $('oauthLoading').classList.add('hidden');
          if (!S.oauthStateId) $('oauthNotConnected').classList.remove('hidden');
        }
      }, 600);
    },

    disconnectGoogle() {
      S.oauthStateId = null;
      S.googleSheetUrl = '';
      $('sheetsUrlInput').value = '';
      $('oauthConnected').classList.add('hidden');
      $('sheetUrlSection').classList.add('hidden');
      $('oauthNotConnected').classList.remove('hidden');
      $('sheetVerifyStatus').textContent = '';
    },

    async verifySheet() {
      const url = $('sheetsUrlInput').value.trim();
      if (!url) return;
      if (!S.oauthStateId) return toast('سجّل دخول بحساب Google أولاً', 'error');
      $('sheetVerifyStatus').innerHTML = '<i class="fa fa-spinner fa-spin"></i> جارٍ التحقق...';
      try {
        const r = await fetch('/api/check-sheet', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sheetUrl: url, stateId: S.oauthStateId }),
        });
        const d = await r.json();
        if (d.valid) {
          $('sheetVerifyStatus').innerHTML = `<span style="color:#16a34a"><i class="fa fa-circle-check"></i> تم التحقق — اسم الشيت: <strong>${d.sheetTitle}</strong></span>`;
        } else {
          $('sheetVerifyStatus').innerHTML = `<span style="color:#dc2626"><i class="fa fa-circle-xmark"></i> ${d.error}</span>`;
        }
      } catch(e) { $('sheetVerifyStatus').innerHTML = '<span style="color:#dc2626">تعذّر التحقق</span>'; }
    },

    saveSheets() {
      S.googleSheetUrl = $('sheetsUrlInput').value.trim();
      $('sheetsModal').classList.add('hidden');
      if (S.googleSheetUrl) toast('تم ربط Google Sheet ✅', 'success');
    },

    // Preview
    previewForm() {
      if (!S.fields.length) return toast(t('errNoFields'), 'error');
      window._previewFields = S.fields;
      const html = buildPreviewHtml(S.fields, S.lang);
      $('previewBody').innerHTML = `
        <div style="padding:.5rem 0">
          <h2 style="font-size:1.4rem;font-weight:700;margin-bottom:.25rem">${esc(S.title)}</h2>
          ${S.desc ? `<p style="color:var(--muted);font-size:.9rem;margin-bottom:1rem">${esc(S.desc)}</p>` : ''}
        </div>
        ${html}`;
      $('previewModal').classList.remove('hidden');
      setTimeout(() => PV.check(), 100);
    },
    closePreview() { $('previewModal').classList.add('hidden'); },

    // Save — local state only (no database, no server call)
    saveForm() {
      S.title = ($('canvasTitle').textContent || '').trim() || (LANG[S.lang]||LANG.ar).newFormTitle;
      S.desc  = ($('canvasDesc').textContent || '').trim();
      if (!S.fields.length) return toast(t('errNoFields'), 'error');
      $('navFormTitle').textContent = S.title;
      toast(t('saved'), 'success');
    },

    // Publish modal
    openPublishModal() {
      if (!S.fields.length) return toast(t('errNoFields'), 'error');
      $('publishModal').classList.remove('hidden');
      document.querySelectorAll('.dur-item').forEach(d => {
        const r = d.querySelector('input');
        d.classList.toggle('active', r && r.checked);
        r && r.addEventListener('change', () => {
          document.querySelectorAll('.dur-item').forEach(x => x.classList.remove('active'));
          d.classList.add('active');
        });
      });
    },
    closePublishModal() { $('publishModal').classList.add('hidden'); },

    async publishForm() {
      let dur = document.querySelector('input[name=dur]:checked')?.value;
      const custom = $('customDurInput').value;
      if (custom && +custom > 0) dur = custom;
      if (!dur) return toast(t('errSelectDur'), 'error');

      // Sync latest title/desc from canvas
      S.title = ($('canvasTitle').textContent || '').trim() || (LANG[S.lang]||LANG.ar).newFormTitle;
      S.desc  = ($('canvasDesc').textContent || '').trim();
      if (!S.fields.length) return toast(t('errNoFields'), 'error');

      // Show spinner on publish button
      const btnLabel = $('btnDoPublishLabel');
      const btnPub   = btnLabel ? btnLabel.closest('button') : null;
      if (btnPub) { btnPub.disabled = true; btnPub.innerHTML = '<i class="fa fa-spinner fa-spin"></i>'; }

      try {
        const r = await fetch('/api/forms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title:          S.title,
            desc:           S.desc,
            language:       S.lang,
            fields:         S.fields,
            sheetUrl:       S.googleSheetUrl || '',
            stateId:        S.oauthStateId   || '',
            duration:       +dur,
          }),
        });
        const d = await r.json();
        if (!r.ok) { toast(d.error || 'Publish failed', 'error'); return; }
        $('publishedUrl').value = d.url;
        $('openFormLink').href  = d.url;
        $('expiryNote').innerHTML = `<i class="fa fa-clock"></i> ${t('expiresOn')} ${new Date(d.expiresAt).toLocaleString()}`;
        $('publishModal').classList.add('hidden');
        $('successModal').classList.remove('hidden');
      } catch(e) {
        toast('Publish failed — check your connection', 'error');
      } finally {
        if (btnPub) { btnPub.disabled = false; btnPub.innerHTML = `<i class="fa fa-rocket"></i> <span id="btnDoPublishLabel">${t('btnDoPublish')}</span>`; }
      }
    },
    closeSuccessModal() {
      $('successModal').classList.add('hidden');
      // Reset builder state completely after publish
      S.formId = null; S.fields = []; S.googleSheetUrl = '';
      S.oauthStateId = null;
      S.activeFieldId = null; S.title = ''; S.desc = '';
      showPage('dashboardPage');
      loadDashboard();
    },

    copyLink() {
      navigator.clipboard.writeText($('publishedUrl').value).then(()=>toast(t('copied'),'success'));
    },
  };

  /* ── Init ────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', () => {
    applyLang('ar'); // default UI in Arabic
    loadDashboard();

    // Close modals on overlay click
    document.querySelectorAll('.modal-overlay').forEach(ov => {
      ov.addEventListener('click', e => {
        if (e.target === ov) ov.classList.add('hidden');
      });
    });

    // canvas desc placeholder
    const desc = $('canvasDesc');
    if (desc) {
      desc.setAttribute('data-ph', t('descPlaceholder'));
    }
  });

})();
