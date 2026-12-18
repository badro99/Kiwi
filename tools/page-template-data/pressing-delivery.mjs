import d from '../fixtures/page-template/pressing.mjs';
/* Inner views: delivering a ready order (the list of ready orders appears), then a stop refused for want of an address. */
export default { ...d, steps: ['[data-prd-kind="livraison"]', '[data-prd-add]'] };
