// Capture ?ref= referral code from URL into localStorage

(function () {
  try {
    const refCode = new URLSearchParams(window.location.search).get('ref');
    if (refCode) {
      localStorage.setItem('referralCode', refCode);
    }
  } catch (_) {
    // localStorage not available — ignore
  }
})();
