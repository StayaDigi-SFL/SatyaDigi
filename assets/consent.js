/* SatyaDigi DPDPA 2023 Consent Mode v2 & Cookie Preferences */
(function(){
  const KEY = 'sd_consent_v1';
  window.dataLayer = window.dataLayer || [];
  function gtag(){ window.dataLayer.push(arguments); }

  function applyConsent(choice){
    const granted = choice === 'accepted' ? 'granted' : 'denied';
    gtag('consent', 'update', {
      analytics_storage: granted,
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
  }

  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch(e){}
  if (saved === 'accepted' || saved === 'essential') {
    applyConsent(saved);
  }

  function removeBanner(){
    const el = document.getElementById('sd-consent-banner');
    if (el) el.remove();
  }

  window.sdOpenConsent = function(){
    removeBanner();
    const box = document.createElement('aside');
    box.id = 'sd-consent-banner';
    box.setAttribute('aria-label', 'Cookie and analytics consent');
    box.style.cssText = 'position:fixed;right:20px;bottom:20px;max-width:400px;z-index:99;background:rgba(24,25,29,.96);backdrop-filter:blur(14px);border:1px solid rgba(143,199,255,.28);border-radius:16px;padding:18px 20px;color:#fff;box-shadow:0 20px 50px rgba(0,0,0,.55);font:14px/1.5 "EB Garamond",Georgia,serif';
    box.innerHTML =
      '<div style="font:600 11px/1.2 \"DM Mono\",monospace;letter-spacing:.12em;text-transform:uppercase;color:#8FC7FF;margin-bottom:6px">Privacy &amp; Cookie Preferences</div>' +
      '<p style="margin:0 0 14px;color:rgba(255,255,255,.78);font-size:15px">We use essential storage for site security and optional analytics (Google Tag Manager) to measure enquiries. Analytics stay off unless you accept, and you can change or withdraw consent anytime. <a href="/privacy#cookies" style="color:#8FC7FF;text-decoration:underline">Privacy Policy</a></p>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
        '<button type="button" id="sd-c-accept" style="font:600 12px \"Montserrat\",sans-serif;padding:9px 16px;border-radius:999px;border:none;background:#9BE3B0;color:#111;cursor:pointer">Accept Analytics</button>' +
        '<button type="button" id="sd-c-essential" style="font:500 12px \"Montserrat\",sans-serif;padding:9px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.24);background:transparent;color:#fff;cursor:pointer">Essential Only</button>' +
      '</div>';
    document.body.appendChild(box);

    document.getElementById('sd-c-accept').onclick = function(){
      try { localStorage.setItem(KEY, 'accepted'); } catch(e){}
      applyConsent('accepted');
      removeBanner();
    };
    document.getElementById('sd-c-essential').onclick = function(){
      try { localStorage.setItem(KEY, 'essential'); } catch(e){}
      applyConsent('essential');
      removeBanner();
    };
  };

  if (!saved) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', window.sdOpenConsent);
    } else {
      window.sdOpenConsent();
    }
  }
})();
