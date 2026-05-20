// Escape key unchecks a focused checkbox

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    const focused = document.activeElement;
    if (focused && focused.type === 'checkbox' && focused.checked) {
      focused.checked = false;
      e.preventDefault();
    }
  }
});
