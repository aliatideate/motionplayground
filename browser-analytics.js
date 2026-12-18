// Browser sessions and replay complement the existing server-side lesson events.
window.motionAnalytics = (() => {
 const config = JSON.parse(document.getElementById('analytics-config').textContent);
 const ph = window.posthog;
 let identity = config.distinctId;
 if (!config.token || !config.host || !ph) {
  if (config.environment === 'development') console.error('PostHog browser analytics is unavailable; lessons remain available.');
  return {headers: () => ({}), pageview: () => {}, refreshIdentity: async () => {}};
 }
 ph.init(config.token, {
  api_host: config.host,
  ui_host: 'https://eu.posthog.com',
  defaults: '2026-08-30',
  bootstrap: {distinctID: identity, isIdentifiedID: config.identified},
  person_profiles: 'identified_only',
  capture_pageview: false,
  capture_pageleave: true,
  autocapture: {mask_all_text: true, mask_all_element_attributes: true},
  enable_recording_console_log: false,
  session_recording: {
   maskAllInputs: true,
   blockSelector: '#unlock',
   maskTextSelector: 'textarea,[contenteditable="true"],.user-notes',
   recordHeaders: false,
   recordBody: false
  },
  loaded(client) {
   client.register({app: 'motion_playground', environment: config.environment});
   if (config.identified) client.identify(identity);
  }
 });
 return {
  headers() {
   const session = ph.get_session_id();
   return session ? {'X-POSTHOG-SESSION-ID': session, 'X-POSTHOG-DISTINCT-ID': ph.get_distinct_id()} : {};
  },
  pageview(id, title, chapter) {
   const properties = {lesson_id: id, lesson_title: title, chapter};
   ph.register(properties);
   ph.capture('$pageview', {...properties, $current_url: location.origin + location.pathname + '#' + id, $pathname: location.pathname});
  },
  async refreshIdentity() {
   try {
    const response = await fetch('/api/analytics-config');
    if (!response.ok) return;
    const next = await response.json();
    if (next.distinctId === identity) return;
    if (next.identified) ph.identify(next.distinctId);
    else ph.reset();
    identity = next.distinctId;
   } catch { /* Analytics must not prevent unlocking the lessons. */ }
  }
 };
})();

function activityFetch(url, options = {}) {
 return fetch(url, {...options, headers: {...options.headers, ...window.motionAnalytics?.headers()}});
}
