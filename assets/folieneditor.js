window.initFolieneditor = function (slides, go) {
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog = byId('edit-dialog');
  const opener = byId('edit-deck');
  const select = byId('edit-slide');
  const fields = byId('edit-fields');
  const access = byId('edit-access');
  const tokenInput = byId('edit-token');
  const status = byId('edit-status');
  const publish = byId('edit-publish');
  const api = 'https://api.github.com/repos/KELLERBABG/praesi-SUD/contents/praesentation.html';
  const dataBlock = /(<script type="application\/json" id="folientexte">)([^<]*)(<\/script>)/;
  const draft = new Map();
  const conflicts = new Set();
  let saved = JSON.parse(byId('folientexte').textContent);
  let busy = false;

  // Identify a run by its slide, original wording and occurrence. Inline emphasis,
  // links and diagram geometry stay intact even when another text is edited.
  function slideFields(slide) {
    const slideId = slide.id || slide.getAttribute('aria-labelledby');
    const repeats = new Map();
    const result = [];
    const walker = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const original = node.textContent.trim();
      if (!original || parent.closest('button,script,style,.slide [aria-hidden="true"],#practice-result,.num,.n')) continue;
      const identity = original.replace(/\s+/g, ' ');
      const occurrence = (repeats.get(identity) || 0) + 1;
      repeats.set(identity, occurrence);
      const key = slideId + '|' + occurrence + '|' + identity;
      let label = 'Text';
      if (parent.closest('h1,h2')) label = 'Folientitel';
      else if (parent.closest('h3,h4,dt,th,b,strong')) label = 'Überschrift oder Hervorhebung';
      else if (parent.closest('svg title')) label = 'Diagrammbeschreibung';
      else if (parent.closest('figure')) label = 'Abbildung';
      else if (parent.closest('a,.case-source,.bib-item')) label = 'Quellentext';
      else if (parent.closest('.label,.case-kicker,.cover-top')) label = 'Beschriftung';
      result.push({key, node, original, label, prefix:node.data.match(/^\s*/)[0], suffix:node.data.match(/\s*$/)[0]});
    }
    return result;
  }

  const groups = slides.map(slideFields);
  const allFields = new Map(groups.flat().map(field => [field.key, field]));
  function published(field) { return saved[field.key] ?? field.original; }
  function valueOf(field) { return draft.get(field.key) ?? published(field); }
  function updateSlides() {
    for (const field of allFields.values()) {
      field.node.data = field.prefix + valueOf(field) + field.suffix;
    }
  }
  function guardUnload(event) {
    event.preventDefault();
    event.returnValue = '';
  }
  function updateActions() {
    publish.disabled = busy || !draft.size;
    byId('edit-discard').disabled = !draft.size;
    opener.classList.toggle('has-draft', Boolean(draft.size));
    opener.textContent = draft.size ? 'Entwurf' : 'Bearbeiten';
    window.removeEventListener('beforeunload', guardUnload);
    if (draft.size) window.addEventListener('beforeunload', guardUnload);
  }
  function describeDraft() {
    status.textContent = draft.size ? 'Unveröffentlichter Entwurf · ' + draft.size + (draft.size === 1 ? ' Textänderung' : ' Textänderungen') : 'Wähle eine Folie und ändere ihren Text.';
    updateActions();
  }
  function renderFields() {
    fields.replaceChildren();
    const selected = groups[Number(select.value)];
    const ordered = [...selected.filter(f => f.label === 'Folientitel'), ...selected.filter(f => f.label !== 'Folientitel')];
    for (const field of ordered) {
      const label = document.createElement('label');
      label.textContent = field.label;
      const input = document.createElement('textarea');
      input.value = valueOf(field);
      input.rows = input.value.length > 78 ? 3 : 1;
      input.maxLength = Math.max(1500, field.original.length);
      input.addEventListener('input', () => {
        if (input.value === published(field)) draft.delete(field.key);
        else draft.set(field.key, input.value);
        describeDraft();
      });
      label.append(input);
      if (conflicts.has(field.key)) {
        const note = document.createElement('small');
        note.textContent = 'Aktuell auf GitHub: ' + published(field);
        label.append(note);
      }
      fields.append(label);
    }
    byId('edit-content').scrollTop = 0;
  }
  function selectSlide(index) {
    select.value = String(index);
    go(index);
    renderFields();
  }
  function showAccess(show) {
    byId('edit-content').hidden = show;
    access.hidden = !show;
    byId('edit-back').hidden = !show;
    byId('edit-preview').hidden = show;
    byId('edit-discard').hidden = show;
    publish.textContent = show ? 'Jetzt veröffentlichen' : 'Veröffentlichen …';
    tokenInput.value = '';
    if (show) tokenInput.focus();
  }
  function refreshTitles() {
    slides.forEach((slide, i) => {
      select.options[i].textContent = String(i + 1).padStart(2, '0') + ' · ' + slide.querySelector('h1,h2').textContent.trim();
    });
  }
  slides.forEach((_, i) => select.add(new Option('', String(i))));
  updateSlides();
  refreshTitles();
  opener.hidden = false;
  opener.addEventListener('click', () => {
    showAccess(false);
    refreshTitles();
    selectSlide(slides.findIndex(s => s.classList.contains('active')));
    describeDraft();
    dialog.showModal();
    select.focus();
  });
  select.addEventListener('change', () => {
    updateSlides();
    refreshTitles();
    selectSlide(Number(select.value));
  });
  for (const id of ['edit-close', 'edit-preview']) byId(id).addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    tokenInput.value = '';
    updateSlides();
    updateActions();
  });
  byId('edit-discard').addEventListener('click', () => {
    if (!window.confirm('Alle unveröffentlichten Textänderungen verwerfen?')) return;
    draft.clear();
    conflicts.clear();
    updateSlides();
    refreshTitles();
    renderFields();
    describeDraft();
  });
  byId('edit-back').addEventListener('click', () => { showAccess(false); describeDraft(); select.focus(); });

  function fromBase64(encoded) {
    return new TextDecoder().decode(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)));
  }
  function toBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return btoa(binary);
  }
  async function github(suffix, token, body) {
    const headers = {Accept:'application/vnd.github+json', Authorization:'Bearer ' + token};
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(api + suffix, {
      method:body ? 'PUT' : 'GET', headers, cache:'no-store', credentials:'omit', redirect:'error',
      body:body ? JSON.stringify(body) : undefined
    });
    if (response.ok) return response.json();
    if ([401,403,404].includes(response.status)) throw Error('GitHub verweigert den Zugriff. Prüfe Repository, Schreibrecht und Ablaufdatum deines Tokens.');
    if (response.status === 409 || response.status === 422) throw Error('GitHub konnte diese Version nicht speichern. Prüfe das Schreibrecht auf main und versuche es erneut.');
    throw Error('GitHub meldet einen Fehler (' + response.status + '). Dein Entwurf ist weiterhin geöffnet.');
  }
  async function saveToGitHub(token) {
    const file = await github('?ref=main', token);
    const html = fromBase64(file.content);
    const match = html.match(dataBlock);
    const deck = html.match(/<main id="deck">[\s\S]*?<\/main>/);
    if (!match || !deck) throw Error('Die Präsentationsdatei auf GitHub hat sich geändert. Kopiere deinen Entwurf und lade die neue Version.');
    const template = document.createElement('template');
    template.innerHTML = deck[0];
    const currentFields = new Map(Array.from(template.content.querySelectorAll('section.slide')).flatMap(slideFields).map(f => [f.key, f]));
    const remote = JSON.parse(match[2]);
    conflicts.clear();
    for (const [key, text] of draft) {
      const field = currentFields.get(key);
      if (!field) throw Error('Ein bearbeiteter Ausgangstext wurde auf GitHub ersetzt. Kopiere deinen Text und öffne die aktuelle Folie erneut.');
      const current = remote[key] ?? field.original;
      if (current !== published(allFields.get(key)) && current !== text) conflicts.add(key);
    }
    if (conflicts.size) {
      saved = remote;
      for (const [key, value] of draft) if (value === published(allFields.get(key))) draft.delete(key);
      showAccess(false);
      selectSlide(groups.findIndex(group => group.some(field => conflicts.has(field.key))));
      throw Error('Ein Text wurde inzwischen veröffentlicht. Vergleiche deinen Entwurf mit „Aktuell auf GitHub“ und gib die gewünschte Fassung erneut frei.');
    }
    const merged = {...remote};
    for (const [key, text] of draft) {
      if (text === currentFields.get(key).original) delete merged[key];
      else merged[key] = text;
    }
    // A literal less-than could end the HTML data block inside an edited text.
    const json = JSON.stringify(merged, null, 2).replace(/</g, '\\u003c');
    if (JSON.stringify(merged) !== JSON.stringify(remote)) {
      const next = html.replace(dataBlock, (_, start, previous, end) => start + json + end);
      await github('', token, {message:'Folientexte aus dem Präsentationseditor aktualisieren', branch:'main', sha:file.sha, content:toBase64(next)});
    }
    saved = merged;
    draft.clear();
    updateSlides();
    refreshTitles();
    renderFields();
    showAccess(false);
    status.textContent = 'Auf GitHub gespeichert. Sobald Cloudflare die Version übernommen hat, sehen alle die Änderungen beim Öffnen der Präsentation.';
  }
  publish.addEventListener('click', async () => {
    if (busy || !draft.size) return;
    if (access.hidden) {
      for (const [key, text] of draft) {
        if (text.trim()) continue;
        selectSlide(groups.findIndex(group => group.some(f => f.key === key)));
        status.textContent = 'Ein Textfeld ist leer. Ergänze einen Text, bevor du veröffentlichst.';
        return;
      }
      showAccess(true);
      status.textContent = draft.size === 1 ? 'Eine Textänderung für alle freigeben.' : draft.size + ' Textänderungen für alle freigeben.';
      return;
    }
    const token = tokenInput.value.trim();
    if (!token) { status.textContent = 'Gib dein GitHub-Zugriffstoken ein.'; tokenInput.focus(); return; }
    tokenInput.value = '';
    busy = true;
    updateActions();
    for (const id of ['edit-back','edit-close','edit-token']) byId(id).disabled = true;
    status.textContent = 'Änderungen werden mit GitHub abgeglichen …';
    try {
      await saveToGitHub(token);
    } catch (error) {
      status.textContent = error instanceof TypeError ? 'GitHub ist nicht erreichbar. Dein Entwurf bleibt in diesem Tab geöffnet.' : error.message;
    } finally {
      busy = false;
      for (const id of ['edit-back','edit-close','edit-token']) byId(id).disabled = false;
      updateActions();
    }
  });
};
