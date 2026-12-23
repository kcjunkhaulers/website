/* KCJH crew app: Firebase web config for phone job alerts (project kcjh-crew).
 * These values are PUBLIC by design (Firebase web config + VAPID public key). No secrets go in docs/, ever.
 * Filled 12/22 from Firebase console (browser key locked to https://kcjunkhaulers.com/*).
 * Until they are filled, the crew page says "Phone alerts are coming soon" and email alerts work as before. */
window.KCJH_PUSH_CFG = {
  firebase: {
    apiKey: 'AIzaSyAJaq5B9vlQw9JKnnzZ_lPJKeV2W7idebQ',
    authDomain: 'kcjh-crew.firebaseapp.com',
    projectId: 'kcjh-crew',
    messagingSenderId: '169699966435',
    appId: '1:169699966435:web:587c384f7bbd241ece34d6'
  },
  vapidKey: 'BNmHYmjPTnw_3w-zSjiXzIeSXr0S_7950CzoT9rZAOiDQUlmH0G6m9M2ir1P_2bpBHvaXChHXLMKLM4hIxCuacA'
};
