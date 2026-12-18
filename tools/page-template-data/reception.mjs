import { routes, storage, prepare } from '../fixtures/page-template/hotel-real.mjs';
export default { stores: ['newhotel'], routes, storage, prepare, steps: ['[data-hx-journal-mode] [data-mode="cards"]'] };
