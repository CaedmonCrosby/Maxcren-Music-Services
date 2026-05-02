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

    element.textContent = value;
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