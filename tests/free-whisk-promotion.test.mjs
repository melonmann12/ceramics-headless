import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_WHISK_PROMOTION,
  eligibleSetQuantity,
  isEligibleSetVariant,
  isManagedGiftLine,
} from '../lib/free-whisk-promotion.ts';

const eligibleA = 'gid://shopify/ProductVariant/54345263415609';
const eligibleB = 'gid://shopify/ProductVariant/67581351985465';
const bowl = 'gid://shopify/ProductVariant/54345263382841';
const mug = 'gid://shopify/ProductVariant/67630912471353';
const line = (id, quantity, attributes = []) => ({ merchandise: { id, product: { handle: id === FREE_WHISK_PROMOTION.variantId ? FREE_WHISK_PROMOTION.handle : 'another-product' } }, quantity, attributes });
const cart = (...lines) => ({ lines: { edges: lines.map(node => ({ node })) } });

test('only configured set variants qualify', () => {
  assert.equal(isEligibleSetVariant(eligibleA), true);
  assert.equal(isEligibleSetVariant(eligibleB), true);
  assert.equal(isEligibleSetVariant(bowl), false);
  assert.equal(isEligibleSetVariant(mug), false);
  assert.equal(isEligibleSetVariant(FREE_WHISK_PROMOTION.variantId), false);
});

test('gift quantity follows eligible sets across mixed product lines', () => {
  assert.equal(eligibleSetQuantity(cart()), 0);
  assert.equal(eligibleSetQuantity(cart(line(bowl, 2), line(mug, 1))), 0);
  assert.equal(eligibleSetQuantity(cart(line(eligibleA, 1))), 1);
  assert.equal(eligibleSetQuantity(cart(line(eligibleA, 2), line(eligibleB, 3), line(bowl, 4))), 5);
});

test('a purchased charm is distinct from a server-managed gift', () => {
  assert.equal(isManagedGiftLine(line(FREE_WHISK_PROMOTION.variantId, 1)), false);
  assert.equal(isManagedGiftLine(line(FREE_WHISK_PROMOTION.variantId, 1, [{ key: '_ashpia_free_whisk_charm', value: 'v1' }])), true);
});
