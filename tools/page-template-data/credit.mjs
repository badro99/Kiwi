/* The customer credit book in the demo shop: the register, the settled view, the sort. */
export default {
  stores: ['boutique'],
  steps: ['[data-action="credit-tab"][data-arg="all"]', '[data-action="credit-sort"][data-arg="amount"]'],
};
