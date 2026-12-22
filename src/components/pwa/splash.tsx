/**
 * Blue intro screen with the logo, shown while the app opens, once per visit.
 * It's plain HTML with a tiny script that runs before the app starts, so it
 * appears instantly. It always goes away by itself: when the page has loaded
 * (shown at least ~0.9s so it doesn't flash), or after 4s whatever happens.
 * It only ever sets a flag on <html>; CSS does the hiding, so it can't clash
 * with the app starting up.
 */
const SCRIPT = `(function(){
  var d=document.documentElement, t0=Date.now(), done=false;
  try { if (sessionStorage.getItem('ws-splash')) { d.setAttribute('data-splash','done'); return; } sessionStorage.setItem('ws-splash','1'); } catch(e) {}
  d.setAttribute('data-splash','on');
  function hide(){ if(done) return; done=true; d.setAttribute('data-splash','out'); setTimeout(function(){ d.setAttribute('data-splash','done'); }, 420); }
  function ready(){ setTimeout(hide, Math.max(0, 900-(Date.now()-t0))); }
  if (document.readyState === 'complete') ready(); else window.addEventListener('load', ready);
  setTimeout(hide, 4000);
})();`;

export function Splash() {
  return (
    <>
      <div id="ws-splash" aria-hidden="true">
        <div className="ws-splash-inner">
          <div className="ws-splash-logo">W</div>
          <div className="ws-splash-name">Worksphere</div>
          <div className="ws-splash-tag">Find it. Track it. Land it.</div>
          <div className="ws-splash-dots">
            <span />
            <span />
            <span />
          </div>
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
      <noscript>
        <style>{`#ws-splash{display:none!important}`}</style>
      </noscript>
    </>
  );
}
