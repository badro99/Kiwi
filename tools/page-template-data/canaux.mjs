import { routes, storage, prepare } from '../fixtures/page-template/hotel-real.mjs';
export default { stores: ['newhotel'], routes, storage, prepare, steps: ['[data-action="hx-channel-guide"]', '[data-action="hx-cb-connect"]'] };
