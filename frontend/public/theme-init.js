(function () {
  try {
    var stored = localStorage.getItem('comfenalco-theme');
    var dark = stored === 'dark';
    var root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
    root.style.colorScheme = dark ? 'dark' : 'light';
    root.style.backgroundColor = dark ? '#0B1120' : '#F8FAFC';
  } catch (e) {}
})();
