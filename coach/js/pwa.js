// pwa.js - Registra el service worker (cache offline) y avisa cuando llega una
// version nueva de la app. Sin soporte o sin HTTPS la app sigue funcionando;
// solo pierde la apertura sin internet.
(function () {
  if (!('serviceWorker' in navigator)) return;
  var teniaControl = !!navigator.serviceWorker.controller;
  var avisado = false;

  // Cartel "Hay una version nueva": un toque recarga y muestra lo nuevo. No se recarga sola
  // para no cortar una serie o un formulario a medio escribir.
  function avisar() {
    if (avisado) return;
    avisado = true;
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Hay una versión nueva · Tocar para actualizar';
    b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(5.5rem + env(safe-area-inset-bottom));z-index:60;'
      + 'padding:10px 16px;border-radius:14px;border:1px solid rgba(16,185,129,.5);background:#064e3b;color:#a7f3d0;'
      + 'font:800 12px Inter,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5);max-width:92vw';
    b.onclick = function () { window.location.reload(); };
    document.body.appendChild(b);
  }

  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (teniaControl) avisar();      // la primera instalacion no cuenta como version nueva
    teniaControl = true;
  });

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      // cada vez que la app vuelve al frente, pregunta si hay version nueva
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) reg.update().catch(function () {});
      });
    }).catch(function (err) {
      console.warn('Service worker no registrado:', err);
    });
  });
})();
