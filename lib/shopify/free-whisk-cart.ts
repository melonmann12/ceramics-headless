import 'server-only';

import { addToCart, removeFromCart } from './cart';
import type { ShopifyCart } from './types';
import { eligibleSetQuantity, FREE_WHISK_PROMOTION, GIFT_ATTRIBUTE, isManagedGiftLine } from '../free-whisk-promotion';
import { getProductByHandle } from './queries';

function requireCart(cart: ShopifyCart | null): ShopifyCart {
  if (!cart) throw new Error('Shopify did not return an updated cart');
  return cart;
}

export async function reconcileFreeWhiskCart(cart: ShopifyCart): Promise<ShopifyCart> {
  const gifts = cart.lines.edges.filter(({ node }) => isManagedGiftLine(node)).map(({ node }) => node);
  if (!FREE_WHISK_PROMOTION.enabled) {
    if (!gifts.length) return cart;
    try {
      return requireCart(await removeFromCart(cart.id, gifts.map(line => line.id)));
    } catch (error) {
      console.error('[Free whisk promotion] Could not remove inactive gift', error);
      return { ...cart, promotionError: 'A whisk charm remains in your cart. Please try again before checkout.' };
    }
  }

  const desired = eligibleSetQuantity(cart);
  try {
    if (!desired) {
      if (gifts.length) cart = requireCart(await removeFromCart(cart.id, gifts.map(line => line.id)));
      return cart;
    }

    // Shopify's native Buy X Get Y can split an over-quantity charm into paid
    // and free lines. It can also discount a separately purchased charm if it
    // was added after the managed gift. A correct cart has exactly one managed
    // line, at the eligible quantity, with a zero Shopify line cost.
    if (gifts.length === 1 && gifts[0].merchandise.id === FREE_WHISK_PROMOTION.variantId &&
        gifts[0].quantity === desired && Number(gifts[0].cost?.totalAmount.amount ?? Infinity) === 0) {
      return cart;
    }

    const gift = await getProductByHandle(FREE_WHISK_PROMOTION.handle);
    if (!gift || gift.id !== FREE_WHISK_PROMOTION.productId ||
        !gift.variants.some(v => v.id === FREE_WHISK_PROMOTION.variantId && v.availableForSale)) {
      return { ...cart, promotionError: 'The complimentary whisk charm is unavailable right now.' };
    }

    // Re-add the gift last. This preserves paid charm lines and gives Shopify
    // a fresh line on which to allocate its automatic discount.
    if (gifts.length) cart = requireCart(await removeFromCart(cart.id, gifts.map(line => line.id)));
    cart = requireCart(await addToCart(cart.id, [{ merchandiseId: FREE_WHISK_PROMOTION.variantId, quantity: desired, attributes: [GIFT_ATTRIBUTE] }]));
    const updatedGifts = cart.lines.edges.filter(({ node }) => isManagedGiftLine(node)).map(({ node }) => node);
    if (updatedGifts.length === 1 && updatedGifts[0].quantity === desired &&
        Number(updatedGifts[0].cost?.totalAmount.amount ?? Infinity) === 0) {
      return cart;
    }

    // Never leave a gift line that Shopify is charging for in a checkoutable cart.
    if (updatedGifts.length) cart = requireCart(await removeFromCart(cart.id, updatedGifts.map(line => line.id)));
    return { ...cart, promotionError: 'The whisk charm discount is unavailable. Please try again before checkout.' };
  } catch (error) {
    console.error('[Free whisk promotion] Cart reconciliation failed', error);
    return { ...cart, promotionError: 'The complimentary whisk charm could not be added. Please try again.' };
  }
}
