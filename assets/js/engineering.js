// A private email draft. No form endpoint, launch subscription or browser storage.
(() => {
  'use strict';
  const form = document.getElementById('design-brief');
  const email = document.getElementById('design-email');
  const task = document.getElementById('task');
  const status = document.getElementById('design-status');
  const manualCopy = document.getElementById('manual-copy');
  const briefText = document.getElementById('brief-text');

  function brief() {
    const budget = document.getElementById('budget').value.trim();
    const timing = document.getElementById('timing').value.trim();
    const lines = [
      'Hi Kevin,', '', task.value.trim(), '',
      'Requested help: ' + document.getElementById('scope').value,
    ];
    if (budget) lines.push('Budget: ' + budget);
    if (timing) lines.push('Timing: ' + timing);
    return lines.join('\n').replace(/\r?\n/g, '\r\n');
  }

  function showCopy(text, message) {
    status.textContent = message + ' Paste the brief into an email to ' + email.textContent + '.';
    manualCopy.hidden = false;
    briefText.value = text;
    briefText.focus();
    briefText.select();
  }

  function validate() {
    task.setCustomValidity(task.value.trim() ? '' : 'Describe the task you have in mind.');
    return form.reportValidity();
  }

  form.addEventListener('input', () => {
    task.setCustomValidity('');
    manualCopy.hidden = true;
    briefText.value = '';
    status.textContent = '';
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!validate()) return;
    const text = brief();
    const draft = email.href + '&body=' + encodeURIComponent(text.toWellFormed ? text.toWellFormed() : text);
    // Some mail apps truncate long links. Keep the entire brief available in that case.
    if (draft.length > 1900) {
      showCopy(text, 'This brief is too long for a mail link.');
      return;
    }
    status.textContent = 'Send the draft in your email app. If it didn’t open, use Copy brief and email ' + email.textContent + '.';
    window.location.assign(draft);
  });

  document.getElementById('copy-brief').addEventListener('click', async () => {
    if (!validate()) return;
    const text = brief();
    try {
      await navigator.clipboard.writeText(text);
      if (text !== brief()) return;
      manualCopy.hidden = true;
      status.textContent = 'Brief copied. Paste it into an email to ' + email.textContent + ' and send it there.';
    } catch {
      if (text === brief()) showCopy(text, 'Copy the selected text.');
    }
  });
  form.hidden = false;
})();
