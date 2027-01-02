'use strict';
// Test version: no Training here, and nothing shared with it. The Training file is a dummy, to see whether the phone saves three files in one go.
window.Room = { one: false, live: () => false, training: async () => false, give: () => new Promise(ok => setTimeout(() => ok({ any: true, also: null, name: 'Test Training (empty).txt', text: 'Only a test. There is no training in this file.\n', week: 0, close: () => {}, saved: async () => {} }), 700)) };
