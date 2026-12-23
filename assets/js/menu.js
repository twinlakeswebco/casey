(() => {
  const button = document.querySelector('.menu-button');
  const nav = document.getElementById('site-nav');
  const behind = document.querySelectorAll('.skip, .logo, .social, main, footer');
  const desktop = window.matchMedia('(min-width: 900px)');

  function setMenu(open) {
    document.documentElement.classList.toggle('menu-open', open);
    button.setAttribute('aria-expanded', open);
    button.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    behind.forEach((el) => { el.inert = open; });
  }

  button.addEventListener('click', () => setMenu(button.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
      setMenu(false);
      button.focus();
    }
  });
  desktop.addEventListener('change', () => setMenu(false));
  window.addEventListener('pageshow', () => setMenu(false));
})();
