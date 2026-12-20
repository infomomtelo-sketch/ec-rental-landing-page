// Dashboard "Documents" page: fill in a template from a property, preview it, save, print, download as PDF,
// send a copy (text, email, private link) and share with a tenant's portal.
(function() {
  var body = document.getElementById('documentsBody');
  if (!body || !window.ECDocs) return;
  var D = window.ECDocs, esc = D.esc;
  var editor = document.getElementById('docEditor');
  var state = { id: null, type: null, data: null, tenancyId: null, signStatus: null, link: null, linkInfo: null };
  var SIGN_BADGES = { awaiting_tenant: ['badge-yellow', 'Waiting for tenant to sign'], awaiting_landlord: ['badge-yellow', 'Ready for your signature'], completed: ['badge-green', 'Signed'] };
  var cache = { properties: [], tenancies: [], listings: [], user: null };
  var REMEMBER_KEY = 'ec_doc_landlord';
  // Notices have a legally required way of being served in California, and a texted or emailed copy is not it.
  var SERVICE_RULE_TYPES = ['notice_pay_or_quit', 'notice_of_entry'];

  function token() { try { return localStorage.getItem('ec_token'); } catch (e) { return null; } }
  // Every request gets a time limit and a plain-English error, so a button never just sits there on a slow or dropped connection.
  function api(path, method, payload) {
    var opts = { method: method || 'GET', headers: { 'Authorization': 'Bearer ' + token() } };
    var ctl = window.AbortController ? new AbortController() : null, timer = null;
    if (ctl) { opts.signal = ctl.signal; timer = setTimeout(function() { ctl.abort(); }, 25000); }
    if (payload) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(payload); }
    return fetch('/api' + path, opts).then(function(res) {
      return res.json().catch(function() { return {}; }).then(function(d) {
        if (!res.ok) throw new Error(res.status === 401 ? 'Your session ended. Please sign in again.' : (d.error || 'Something went wrong (' + res.status + '). Please try again.'));
        return d;
      });
    }, function(err) {
      throw new Error(err && err.name === 'AbortError' ? 'That took too long. Check your connection and try again.' : 'Could not reach the server. Check your connection and try again.');
    }).then(function(d) { if (timer) clearTimeout(timer); return d; }, function(err) { if (timer) clearTimeout(timer); throw err; });
  }
  function remembered() { try { return JSON.parse(localStorage.getItem(REMEMBER_KEY) || '{}'); } catch (e) { return {}; } }
  function remember(d) { try { var r = remembered(); ['landlord_address', 'landlord_phone', 'pay_address'].forEach(function(k) { if (d[k]) r[k] = d[k]; }); if (d.pay_phone && !r.landlord_phone) r.landlord_phone = d.pay_phone; localStorage.setItem(REMEMBER_KEY, JSON.stringify(r)); } catch (e) {} }
  function date(s) { return s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
  function attr(s) { return esc(s); }
  // Runs fn even if it throws before returning, so a bug becomes a visible message instead of a button that does nothing.
  function attempt(fn) { return new Promise(function(resolve) { resolve(fn()); }); }

  // A message that is always on screen (the editor is long on a phone, so a line above the buttons is easy to miss).
  var toastTimer = null;
  function toast(text, ok) {
    var t = document.getElementById('docToast');
    if (!text) { if (t) t.remove(); return; }
    if (!t) { t = document.createElement('div'); t.id = 'docToast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.className = 'doc-toast' + (ok ? '' : ' err'); t.textContent = text;
    clearTimeout(toastTimer); toastTimer = setTimeout(function() { if (t.parentNode) t.remove(); }, ok ? 4000 : 9000);
  }
  function msg(text, ok) {
    var m = document.getElementById('docMsg');
    if (m) { m.textContent = text || ''; m.style.color = ok ? '#166534' : '#991b1b'; m.style.display = text ? 'block' : 'none'; }
    toast(text, ok);
  }
  // Shows a button's busy state and restores it afterwards.
  function busy(el, label) { var was = el.textContent; el.disabled = true; el.textContent = label; return function(done) { el.disabled = false; el.textContent = done || was; }; }

  function loadRefs() {
    return Promise.all([api('/properties').catch(function() { return []; }), api('/tenancies').catch(function() { return []; }), api('/listings').catch(function() { return []; }), api('/me').catch(function() { return {}; })]).then(function(r) {
      cache.properties = Array.isArray(r[0]) ? r[0] : []; cache.tenancies = Array.isArray(r[1]) ? r[1] : []; cache.listings = Array.isArray(r[2]) ? r[2] : []; cache.user = r[3].user || null;
    });
  }

  function loadList() {
    if (!token()) return;
    api('/documents').then(function(list) {
      if (!list.length) { body.innerHTML = '<tr><td colspan="5" class="empty-state"><div class="icon"><svg class="ico" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></svg></div>No documents yet. Click "New Document" to make a lease, notice, invoice or receipt.</td></tr>'; return; }
      body.innerHTML = list.map(function(doc) {
        var t = D.types[doc.doc_type];
        return '<tr><td><strong>' + esc(doc.title) + '</strong><br><small style="color:var(--gray)">' + esc(t ? t.label : doc.doc_type) + '</small></td><td>' + esc(doc.property_address || '—') + '</td><td>' + (doc.shared_with ? '<span class="badge badge-green">Shared</span><br><small style="color:var(--gray)">' + esc(doc.shared_with) + '</small>' : '<span style="color:var(--gray)">Not shared</span>') + (SIGN_BADGES[doc.sign_status] ? '<br><span class="badge ' + SIGN_BADGES[doc.sign_status][0] + '">' + SIGN_BADGES[doc.sign_status][1] + '</span>' : '') + '</td><td>' + date(doc.updated_at) + '</td><td style="white-space:nowrap"><button class="btn btn-sm" data-open="' + doc.id + '">Open</button> <a class="btn btn-sm btn-secondary" href="/document?id=' + doc.id + '" target="_blank" rel="noopener">View</a>' + (doc.sign_status ? '' : ' <button class="btn btn-sm btn-danger" data-del="' + doc.id + '">Delete</button>') + '</td></tr>';
      }).join('');
    }).catch(function(err) { body.innerHTML = '<tr><td colspan="5" class="empty-state">' + esc(err.message) + '</td></tr>'; });
  }

  // Step 1: choose a type.
  function chooseType() {
    state = { id: null, type: null, data: null, tenancyId: null, signStatus: null, link: null, linkInfo: null };
    editor.style.display = 'block';
    editor.innerHTML = '<div class="data-card-header" style="padding:0 0 1rem"><h2>What do you want to make?</h2><button class="btn btn-sm btn-secondary" data-close>Cancel</button></div><div class="doc-types">' +
      D.order.map(function(k) { var t = D.types[k]; return '<button type="button" class="doc-type" data-type="' + k + '"><strong>' + esc(t.label) + '</strong><span>' + esc(t.blurb) + '</span></button>'; }).join('') + '</div>';
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function propertyOptions(selected) {
    return '<option value="">No property (fill in by hand)</option>' + cache.properties.map(function(p) { return '<option value="' + p.id + '"' + (String(p.id) === String(selected || '') ? ' selected' : '') + '>' + esc(p.address + (p.city ? ', ' + p.city : '')) + '</option>'; }).join('');
  }
  function contextFor(propertyId) {
    var p = cache.properties.filter(function(x) { return String(x.id) === String(propertyId); })[0] || null;
    var l = p ? cache.listings.filter(function(x) { return String(x.property_id) === String(p.id); })[0] : null;
    return D.context({ property: p, user: cache.user, listing: l, origin: location.origin });
  }

  function fieldHtml(f, val) {
    var id = 'docf_' + f.k, input;
    if (f.type === 'textarea') input = '<textarea id="' + id + '" data-k="' + f.k + '" rows="3">' + esc(val) + '</textarea>';
    else if (f.type === 'select') input = '<select id="' + id + '" data-k="' + f.k + '">' + f.opts.map(function(o) { return '<option value="' + attr(o[0]) + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
    else if (f.type === 'check') return '<div class="form-group doc-full"><label class="doc-check"><input type="checkbox" id="' + id + '" data-k="' + f.k + '"' + (val ? ' checked' : '') + ' /> ' + esc(f.label) + '</label>' + (f.hint ? '<small class="doc-hint">' + esc(f.hint) + '</small>' : '') + '</div>';
    else if (f.type === 'items') {
      input = '<div class="doc-items" data-items="' + f.k + '">' + (val || []).map(function(r, i) { return '<div class="doc-item"><input placeholder="Description" data-row="' + i + '" data-col="desc" value="' + attr(r.desc) + '" /><input placeholder="Amount" inputmode="decimal" data-row="' + i + '" data-col="amount" value="' + attr(r.amount) + '" /><button type="button" class="btn btn-sm btn-secondary" data-remove-row="' + i + '" aria-label="Remove line">✕</button></div>'; }).join('') + '<button type="button" class="btn btn-sm btn-secondary" data-add-row>+ Add line</button></div>';
    } else input = '<input id="' + id + '" data-k="' + f.k + '" type="' + (f.type === 'date' ? 'date' : 'text') + '"' + (f.type === 'money' || f.type === 'number' ? ' inputmode="decimal"' : '') + ' value="' + attr(val) + '" />';
    return '<div class="form-group' + (f.full ? ' doc-full' : '') + '"><label for="' + id + '">' + esc(f.label) + '</label>' + input + (f.hint ? '<small class="doc-hint">' + esc(f.hint) + '</small>' : '') + '</div>';
  }

  // Step 2: the editor with live preview.
  function openEditor(type, data, opts) {
    opts = opts || {};
    var t = D.types[type];
    var sameDoc = !!opts.id && opts.id === state.id;
    state.type = type; state.data = data; state.id = opts.id || null; state.tenancyId = opts.tenancyId || null; state.signStatus = opts.signStatus || null;
    // The private link's secret exists only in this browser tab, so it is kept while the same document is being edited and dropped otherwise.
    if (!sameDoc) { state.link = null; state.linkInfo = null; }
    editor.style.display = 'block';
    editor.innerHTML = '<div class="data-card-header" style="padding:0 0 1rem"><h2>' + esc(t.label) + '</h2><button class="btn btn-sm btn-secondary" data-close>Close</button></div>' +
      '<p class="doc-note">These templates follow California rules but are not legal advice. Read the document before you use it, and talk to a lawyer about anything unusual.</p>' +
      (t.warn ? '<p class="doc-warn">' + esc(t.warn) + '</p>' : '') +
      '<div class="doc-layout"><div class="doc-form"><div class="doc-fields">' +
      '<div class="form-group doc-full"><label for="docProperty">Property</label><select id="docProperty">' + propertyOptions(opts.propertyId) + '</select>' + (state.id ? '' : '<small class="doc-hint">Picking a property fills in the address, tenant and rent.</small>') + '</div>' +
      '<div class="form-group doc-full"><label for="docTitle">Document name</label><input id="docTitle" value="' + attr(opts.title || t.title(data)) + '" /></div>' +
      t.fields.map(function(f) { return fieldHtml(f, data[f.k]); }).join('') +
      '</div><p id="docMsg" style="display:none;font-size:0.85rem;margin:0.5rem 0;overflow-wrap:anywhere"></p>' +
      (state.signStatus ? '<p class="doc-warn">' + (state.signStatus === 'completed' ? 'This document is signed, so it is locked. Make a new document to change anything.' : 'This document is out for signature, so it is locked. Cancel the signature request below to change it.') + '</p>' : '') +
      '<div class="doc-actions">' + (state.signStatus ? '' : '<button class="btn" data-save>Save</button>') + '<button class="btn btn-secondary" data-print>Print</button><button class="btn btn-secondary" data-pdf>Download PDF</button></div>' +
      '<div class="doc-share doc-send" id="docSend"></div>' +
      '<div class="doc-share" id="docShare"></div></div>' +
      '<div class="doc-preview"><div class="doc-preview-label">Preview</div><div id="docPreview"></div></div></div>';
    state.titleTouched = !!opts.title;
    renderShare(); renderSend(); preview();
    if (state.id) refreshLinkInfo();
    if (state.signStatus) editor.querySelectorAll('.doc-fields input, .doc-fields select, .doc-fields textarea, .doc-fields button, #docProperty, #docTitle').forEach(function(x) { x.disabled = true; });
  }

  function preview() { var el = document.getElementById('docPreview'); if (el) el.innerHTML = D.render(state.type, state.data); }

  function renderShare() {
    var box = document.getElementById('docShare'); if (!box) return;
    var propId = document.getElementById('docProperty').value;
    var options = cache.tenancies.filter(function(t) { return t.status !== 'ended' && (!propId || String(t.property_id) === propId); });
    if (!state.id) { box.innerHTML = '<p class="doc-hint">Save to share this document with a tenant in their portal.</p>'; return; }
    if (state.signStatus) {
      var open = '<a class="btn btn-sm" href="/document?id=' + state.id + '" target="_blank" rel="noopener">';
      box.innerHTML = '<label>E-signature</label>' + (state.signStatus === 'completed' ? '<p class="doc-hint">Signed by you and your tenant. Both of you got the signed copy by email.</p>' + open + 'Open signed copy</a>'
        : state.signStatus === 'awaiting_landlord' ? '<p class="doc-hint">Your tenant signed. Countersign to finish.</p>' + open + 'Countersign now</a> <button class="btn btn-sm btn-secondary" data-cancel-sign>Cancel signature request</button>'
        : '<p class="doc-hint">Sent for signature. Waiting for your tenant to sign in their portal.</p>' + open + 'Open document</a> <button class="btn btn-sm btn-secondary" data-cancel-sign>Cancel signature request</button>');
      return;
    }
    if (!options.length) { box.innerHTML = '<p class="doc-hint">To share this in a tenant\'s portal, invite the tenant from the Tenants page first.</p>'; return; }
    box.innerHTML = '<label for="docShareSel">Share in tenant portal</label><div class="doc-share-row"><select id="docShareSel"><option value="">Not shared</option>' + options.map(function(t) { return '<option value="' + t.id + '"' + (String(t.id) === String(state.tenancyId || '') ? ' selected' : '') + '>' + esc((t.tenant_name ? t.tenant_name + ' · ' : '') + t.email + (t.status === 'invited' ? ' (invited)' : '')) + '</option>'; }).join('') + '</select><button class="btn btn-sm" data-share>Update sharing</button></div>' +
      (state.tenancyId ? '<div style="margin-top:0.75rem"><button class="btn btn-sm" data-request-sign>Ask tenant to sign</button><small class="doc-hint">Your tenant signs in their portal by typing their name, then you countersign. The document locks once it is sent.</small></div>' : '<small class="doc-hint">Share it with a tenant to ask them to sign it online.</small>');
  }

  // "Send a copy": a private, view-only link that can go by text, email, the phone's share sheet, or be copied.
  function senderName() { var u = cache.user || {}; return u.company || u.name || 'Your landlord'; }
  function docTitleNow() { var el = document.getElementById('docTitle'); return (el && el.value) || (D.types[state.type] && D.types[state.type].label) || 'Document'; }
  function shareMessage() { return senderName() + ' sent you "' + docTitleNow() + '". Open it here: ' + state.link.url; }

  function refreshLinkInfo() {
    var id = state.id; if (!id) return;
    api('/documents/' + id + '/link').then(function(info) { if (state.id !== id) return; state.linkInfo = info; renderSend(); }).catch(function() {});
  }

  function renderSend() {
    var box = document.getElementById('docSend'); if (!box) return;
    if (!state.id) { box.innerHTML = '<p class="doc-hint">Save to send a copy by text, email or link.</p>'; return; }
    var legal = SERVICE_RULE_TYPES.indexOf(state.type) >= 0
      ? '<p class="doc-legal"><strong>Heads up:</strong> a texted or emailed copy of a notice is a courtesy copy. It may not count as legal delivery. For a 3-day notice, California allows handing it to the tenant, leaving it with another adult and mailing a copy, or posting it and mailing a copy (Code of Civil Procedure §1162). Serve it that way, and use this only to send an extra copy.</p>' : '';
    var info = state.linkInfo || {};
    var sent = (info.emails || []).length ? '<p class="doc-hint">Emailed to ' + info.emails.map(function(e) { return esc(e.to_email) + ' (' + date(e.sent_at) + ')'; }).join(', ') + '.</p>' : '';
    if (!state.link) {
      box.innerHTML = '<label>Send a copy</label>' + legal +
        '<p class="doc-hint" style="margin-bottom:0.5rem">Makes a private link to a view-only copy. The person can read, print or save it as a PDF without signing in.</p>' +
        '<button class="btn btn-sm" data-make-link>Text, email or copy a link</button>' +
        (info.active ? '<p class="doc-hint">A link you made earlier is still on (until ' + date(info.expires_at) + ', opened ' + (info.view_count || 0) + (info.view_count === 1 ? ' time' : ' times') + '). Making a new link turns the old one off. <button class="btn btn-sm btn-secondary" data-revoke-link>Turn it off</button></p>' : '') + sent;
      return;
    }
    var canShare = !!navigator.share;
    box.innerHTML = '<label>Send a copy</label>' + legal +
      '<div class="doc-link-row"><input id="docLinkUrl" readonly value="' + attr(state.link.url) + '" aria-label="Private link" /><button class="btn btn-sm btn-secondary" data-copy-link>Copy link</button></div>' +
      '<div class="doc-send-row"><a class="btn btn-sm" id="docSendText" href="sms:?&amp;body=' + attr(encodeURIComponent(shareMessage())) + '">Text</a><button class="btn btn-sm" data-email-toggle>Email</button>' + (canShare ? '<button class="btn btn-sm btn-secondary" data-native-share>Share…</button>' : '') + '</div>' +
      '<div class="doc-email-box" id="docEmailBox" style="display:none"><input id="docEmailTo" type="email" inputmode="email" autocomplete="email" enterkeyhint="send" placeholder="Their email address" aria-label="Their email address" /><textarea id="docEmailNote" rows="2" maxlength="300" placeholder="Add a short note (optional)" aria-label="Note to include"></textarea><button class="btn btn-sm" data-email-send>Send email</button></div>' +
      '<p class="doc-hint">View-only. Works until ' + date(state.link.expires_at) + '. Anyone who has the link can open it, so only send it to people you trust. It always shows the latest saved version. <button class="btn btn-sm btn-secondary" data-revoke-link>Turn off link</button></p>' + sent;
  }

  function collect() {
    var t = D.types[state.type], d = {};
    t.fields.forEach(function(f) {
      if (f.type === 'items') { var rows = []; editor.querySelectorAll('[data-items="' + f.k + '"] .doc-item').forEach(function(row) { rows.push({ desc: row.querySelector('[data-col="desc"]').value, amount: row.querySelector('[data-col="amount"]').value }); }); d[f.k] = rows; return; }
      var el = editor.querySelector('[data-k="' + f.k + '"]'); if (!el) return;
      d[f.k] = f.type === 'check' ? el.checked : el.value;
    });
    state.data = d;
    if (!state.titleTouched) document.getElementById('docTitle').value = t.title(d);
    return d;
  }

  function save() {
    if (state.signStatus) return Promise.resolve({ id: state.id });
    var d = collect(); remember(d);
    var payload = { doc_type: state.type, title: document.getElementById('docTitle').value, property_id: document.getElementById('docProperty').value || null, data: d };
    return (state.id ? api('/documents/' + state.id, 'PUT', payload) : api('/documents', 'POST', payload)).then(function(res) { var isNew = !state.id; state.id = res.id; if (isNew) { renderShare(); renderSend(); } loadList(); return res; });
  }

  // Print straight from the preview on the tap itself. Phones only allow printing from a tap, so this does not wait for the save.
  function printNow() {
    collect(); preview();
    var finish = function() { document.body.classList.remove('print-doc'); window.removeEventListener('afterprint', finish); };
    document.body.classList.add('print-doc');
    window.addEventListener('afterprint', finish);
    setTimeout(finish, 120000);
    try { window.print(); } catch (e) { finish(); msg('This browser can\'t print from here. Use Download PDF instead.'); return; }
    if (!state.signStatus) attempt(save).catch(function(err) { msg('Printed, but the document did not save: ' + err.message); });
  }

  function downloadPdf(el) {
    var done = busy(el, 'Making PDF…');
    attempt(function() {
      collect();
      var html = D.render(state.type, state.data), title = docTitleNow();
      var signing = state.id && state.signStatus ? api('/documents/' + state.id + '/signing').catch(function() { return null; }) : Promise.resolve(null);
      return signing.then(function(s) { return window.ECPdf.fromHtml(html + D.signatureBlock(s), title); });
    }).then(function() { msg('PDF saved to your downloads.', true); done(); }).catch(function(err) { msg(err.message || 'Could not make the PDF.'); done(); });
  }

  function copyText(text, input) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function(resolve, reject) {
      try { input.focus(); input.select(); input.setSelectionRange(0, text.length); document.execCommand('copy') ? resolve() : reject(new Error('copy')); } catch (e) { reject(e); }
    });
  }

  editor.addEventListener('click', function(e) {
    var el = e.target.closest('button'); if (!el) return;
    if (el.hasAttribute('data-close')) { editor.style.display = 'none'; editor.innerHTML = ''; return; }
    var type = el.getAttribute('data-type');
    if (type) { loadRefs().then(function() { var ctx = contextFor(''); openEditor(type, D.initial(type, ctx, remembered()), {}); }); return; }
    if (el.hasAttribute('data-add-row')) { collect(); var k = el.parentNode.getAttribute('data-items'); state.data[k].push({ desc: '', amount: '' }); openEditor(state.type, state.data, { id: state.id, propertyId: document.getElementById('docProperty').value, title: state.titleTouched ? document.getElementById('docTitle').value : '', tenancyId: state.tenancyId }); return; }
    if (el.hasAttribute('data-remove-row')) { collect(); var key = el.closest('[data-items]').getAttribute('data-items'); state.data[key].splice(+el.getAttribute('data-remove-row'), 1); if (!state.data[key].length) state.data[key].push({ desc: '', amount: '' }); openEditor(state.type, state.data, { id: state.id, propertyId: document.getElementById('docProperty').value, title: state.titleTouched ? document.getElementById('docTitle').value : '', tenancyId: state.tenancyId }); return; }
    if (el.hasAttribute('data-save')) {
      var doneSave = busy(el, 'Saving…');
      attempt(save).then(function() { msg('Saved. It is in your document list below.', true); doneSave('Saved ✓'); setTimeout(function() { if (el.isConnected && !el.disabled) el.textContent = 'Save'; }, 2500); })
        .catch(function(err) { msg('Not saved: ' + (err && err.message ? err.message : 'something went wrong. Please try again.')); doneSave('Save'); });
      return;
    }
    if (el.hasAttribute('data-print')) { printNow(); return; }
    if (el.hasAttribute('data-pdf')) { downloadPdf(el); return; }
    if (el.hasAttribute('data-make-link')) {
      var doneLink = busy(el, 'Making link…');
      attempt(save).then(function() { return api('/documents/' + state.id + '/link', 'POST'); })
        .then(function(res) { state.link = res; state.linkInfo = null; renderSend(); refreshLinkInfo(); })
        .catch(function(err) { msg('Could not make the link: ' + err.message); doneLink(); });
      return;
    }
    if (el.hasAttribute('data-copy-link')) {
      var input = document.getElementById('docLinkUrl');
      copyText(state.link.url, input).then(function() { msg('Link copied.', true); }).catch(function() { input.focus(); input.select(); msg('Press and hold the link to copy it.'); });
      return;
    }
    if (el.hasAttribute('data-native-share')) {
      navigator.share({ title: docTitleNow(), text: senderName() + ' sent you "' + docTitleNow() + '".', url: state.link.url }).catch(function(err) { if (err && err.name !== 'AbortError') msg('Could not open sharing. Use Copy link instead.'); });
      return;
    }
    if (el.hasAttribute('data-email-toggle')) {
      var emailBox = document.getElementById('docEmailBox'); emailBox.style.display = emailBox.style.display === 'none' ? 'block' : 'none';
      if (emailBox.style.display === 'block') document.getElementById('docEmailTo').focus();
      return;
    }
    if (el.hasAttribute('data-email-send')) {
      var to = document.getElementById('docEmailTo').value.trim();
      if (!to) { msg('Type the email address to send to.'); return; }
      var doneMail = busy(el, 'Sending…');
      api('/documents/' + state.id + '/email', 'POST', { to: to, token: state.link.token, note: document.getElementById('docEmailNote').value })
        .then(function() { msg('Sent to ' + to + '.', true); document.getElementById('docEmailTo').value = ''; document.getElementById('docEmailNote').value = ''; refreshLinkInfo(); doneMail(); })
        .catch(function(err) { msg(err.message); doneMail(); });
      return;
    }
    if (el.hasAttribute('data-revoke-link')) {
      if (!confirm('Turn off the link? Anyone who has it will no longer be able to open the document.')) return;
      api('/documents/' + state.id + '/link', 'DELETE').then(function() { state.link = null; state.linkInfo = null; renderSend(); msg('Link turned off.', true); }).catch(function(err) { msg(err.message); });
      return;
    }
    if (el.hasAttribute('data-request-sign')) {
      if (!confirm('Send this document to your tenant to sign? It locks so it can\'t change while it is being signed.')) return;
      el.disabled = true;
      attempt(save).then(function() { return api('/documents/' + state.id + '/signing', 'POST'); }).then(function(res) {
        reopen().then(function() { msg(res.tenant_ready ? 'Sent. Your tenant can sign it in their portal now' + (res.emailed ? ' and we emailed them.' : '.') : 'Sent. Your tenant can sign once they accept their portal invite' + (res.emailed ? '. We emailed them.' : '.'), true); });
      }).catch(function(err) { msg(err.message); el.disabled = false; });
      return;
    }
    if (el.hasAttribute('data-cancel-sign')) {
      if (!confirm('Cancel the signature request? Any signature already made on it is removed and you can edit the document again.')) return;
      el.disabled = true;
      api('/documents/' + state.id + '/signing', 'DELETE').then(function() { return reopen(); }).then(function() { msg('Signature request cancelled. You can edit the document again.', true); }).catch(function(err) { msg(err.message); el.disabled = false; });
      return;
    }
    if (el.hasAttribute('data-share')) {
      var tid = document.getElementById('docShareSel').value; el.disabled = true;
      attempt(save).then(function() { return api('/documents/' + state.id + '/share', 'POST', { tenancy_id: tid || null }); }).then(function(res) {
        state.tenancyId = tid || null; renderShare();
        msg(!res.shared ? 'This document is no longer shared.' : res.tenant_ready ? 'Shared. It is in your tenant\'s portal now' + (res.emailed ? ' and we emailed them.' : '.') : 'Shared. Your tenant will see it once they accept their portal invite.', true);
        loadList();
      }).catch(function(err) { msg(err.message); }).then(function() { el.disabled = false; });
    }
  });

  // Pressing Enter in the email box sends it.
  editor.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && e.target.id === 'docEmailTo') { e.preventDefault(); var b = editor.querySelector('[data-email-send]'); if (b) b.click(); }
  });

  editor.addEventListener('input', function(e) {
    if (e.target.id === 'docTitle') { state.titleTouched = true; return; }
    if (e.target.id === 'docProperty' || !state.type || e.target.closest('#docSend')) return;
    collect(); preview();
  });
  editor.addEventListener('change', function(e) {
    if (e.target.closest && e.target.closest('#docSend')) return;
    if (e.target.id !== 'docProperty') { if (state.type && e.target.type === 'checkbox') { collect(); preview(); } return; }
    // Refill from the newly chosen property, keeping anything typed into fields the property doesn't cover.
    var current = collect(), ctx = contextFor(e.target.value), fresh = D.initial(state.type, ctx, remembered());
    D.types[state.type].fields.forEach(function(f) { if (!f.prefill) fresh[f.k] = current[f.k]; });
    openEditor(state.type, fresh, { id: state.id, propertyId: e.target.value, title: state.titleTouched ? document.getElementById('docTitle').value : '', tenancyId: state.tenancyId });
  });

  function openDoc(id) {
    return loadRefs().then(function() { return api('/documents/' + id); }).then(function(doc) { openEditor(doc.doc_type, doc.data, { id: doc.id, propertyId: doc.property_id, title: doc.title, tenancyId: doc.tenancy_id, signStatus: doc.sign_status }); });
  }
  // Reload the open document after a signing change so the editor shows its lock state.
  function reopen() { loadList(); return openDoc(state.id); }

  body.addEventListener('click', function(e) {
    var open = e.target.getAttribute('data-open'), del = e.target.getAttribute('data-del');
    if (open) openDoc(open).then(function() { editor.scrollIntoView({ behavior: 'smooth', block: 'start' }); }).catch(function(err) { msg(err.message); });
    if (del && confirm('Delete this document? If it was shared, your tenant will no longer see it, and any private link stops working.')) api('/documents/' + del, 'DELETE').then(function() { if (String(state.id) === del) { editor.style.display = 'none'; editor.innerHTML = ''; } loadList(); }).catch(function(err) { msg(err.message); });
  });

  document.getElementById('newDocBtn').addEventListener('click', chooseType);
  var nav = document.querySelector('[data-page="documents"]');
  if (nav) nav.addEventListener('click', loadList);
  var view = document.getElementById('dashboardView');
  if (view && window.MutationObserver) new MutationObserver(function() { if (view.style.display !== 'none') loadList(); }).observe(view, { attributes: true, attributeFilter: ['style'] });
  loadList();
})();
