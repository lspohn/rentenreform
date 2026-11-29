  const comparison = document.querySelector('#formulierungen');
  const pdfInput = document.querySelector('#source-pdf');
  const pdfButtons = [...document.querySelectorAll('.pdf-toggle')];
  const fileStatus = document.querySelector('#pdf-status');
  const pdfPanes = [...document.querySelectorAll('.pdf-pane')];
  const localDraft = comparison.dataset.localDraft;
  let pdfUrl = localDraft;

  function resetPanes() {
    for (const pane of pdfPanes) {
      pane.hidden = true;
      pane.replaceChildren();
    }
    for (const button of pdfButtons) {
      button.setAttribute('aria-expanded', 'false');
      button.textContent = 'PDF daneben öffnen';
    }
  }

  if (pdfInput) {
    document.querySelector('.document-picker').hidden = false;
    if (!window.crypto?.subtle) {
      fileStatus.textContent = 'Die PDF-Datei kann in einem sicheren Browserkontext geöffnet werden.';
      pdfInput.disabled = true;
    }
    pdfInput.addEventListener('change', async () => {
      const file = pdfInput.files[0];
      if (!file) return;
      pdfInput.disabled = true;
      fileStatus.textContent = 'Prüfsumme wird verglichen …';
      try {
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        const sha = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        if (sha !== comparison.dataset.pdfHash) {
          fileStatus.textContent = 'Diese Datei passt nicht zum Bearbeitungsstand dieser Seite. Bitte die verlinkte Entwurfsfassung auswählen.';
          return;
        }
        resetPanes();
        if (pdfUrl.startsWith('blob:')) URL.revokeObjectURL(pdfUrl);
        pdfUrl = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }));
        for (const button of pdfButtons) button.hidden = false;
        fileStatus.textContent = 'Entwurfsfassung bestätigt. Die PDF kann jetzt bei jeder Vergleichsstelle geöffnet werden.';
      } catch {
        fileStatus.textContent = 'Die Datei konnte nicht gelesen werden.';
      } finally {
        pdfInput.value = '';
        pdfInput.disabled = false;
      }
    });
  }

  for (const button of pdfButtons) {
    button.hidden = !pdfUrl;
    button.addEventListener('click', () => {
      const pane = document.getElementById(button.getAttribute('aria-controls'));
      const wasOpen = !pane.hidden;
      resetPanes();
      if (wasOpen) return;
      const viewer = document.createElement('iframe');
      viewer.title = 'Referentenentwurf, PDF-Seite ' + button.dataset.page;
      viewer.src = pdfUrl + '#page=' + button.dataset.page + '&navpanes=0';
      pane.replaceChildren(viewer);
      pane.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      button.textContent = 'PDF-Ansicht schließen';
    });
  }
  for (const toggle of document.querySelectorAll('.diff-toggle')) {
    toggle.parentElement.parentElement.hidden = false;
    toggle.addEventListener('change', () => {
      const diff = document.getElementById(toggle.getAttribute('aria-controls'));
      diff.querySelector('.marked').hidden = !toggle.checked;
      diff.querySelector('.clean').hidden = toggle.checked;
    });
  }
