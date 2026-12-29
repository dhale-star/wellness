'use strict';
// Some phones open the page the icon was made on instead of the start address: go on to the app.
if (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches) location.replace('../?one=1');
