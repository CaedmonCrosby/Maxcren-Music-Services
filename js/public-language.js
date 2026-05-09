function setLanguage(lang) {
  document.documentElement.lang = lang;

  const translations = window.translations || {};
  document.querySelectorAll('.translate').forEach((element) => {
    const key = element.dataset.key;
    const value = translations[lang] && key ? translations[lang][key] : null;
    if (!value) return;

    if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
      element.placeholder = value;
      return;
    }

    // Update the existing text node in-place (characterData mutation) rather
    // than replacing it via element.textContent (childList mutation).  Replacing
    // child nodes causes browsers to reset CSS transition state on ::after
    // pseudo-elements, making the gradient underline snap instead of sliding in.
    const textNode = Array.from(element.childNodes).find(
      (n) => n.nodeType === Node.TEXT_NODE
    );
    if (textNode) {
      if (textNode.nodeValue !== value) textNode.nodeValue = value;
    } else {
      element.textContent = value;
    }
  });

  const select = document.getElementById('lang-select');
  if (select) {
    select.value = lang;
  }

  try {
    localStorage.setItem('lang', lang);
  } catch {
    // Best-effort persistence only.
  }
}

window.setLanguage = setLanguage;