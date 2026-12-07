import type { ShopifyCart, ShopifyCartLine } from './shopify/types';

// Snapshot of the actual Combo variant IDs in the Shopify catalog (2026-12-08).
// Add new eligible variants here when new sets are published. Never infer eligibility
// from a shopper-controlled cart attribute or a product's display title.
const eligibleIds = `54345263415609,54345322922297,54345327444281,54345329508665,54345337471289,54345389867321,54345449701689,54346596876601,54346601660729,54346604511545,54346610901305,54352655614265,54352657875257,54352728031545,54353514660153,54353527144761,54353553752377,54354096849209,54355466256697,54355471302969,54356486357305,54356486684985,54356587610425,54356595966265,54356633747769,54356644069689,54356654063929,54358374547769,54358520430905,54358792667449,54358803710265,54358826484025,54358872916281,54358918660409,54369183400249,54369184186681,54381503643961,54381856194873,54382203896121,54400886014265,54400888668473,54423479124281,54423484924217,54423486660921,54423489052985,54423490527545,54423501504825,54423523328313,54471331217721,54471357989177,54471400292665,54471428964665,54471477920057,54477431996729,54477440254265,54477440647481,54477444120889,67556009902393,67556021731641,67556106928441,67581351985465,67581356278073,67581359554873,67639683416377,67639692034361,67887621472569,68065785643321,68065821950265,68066017771833,68066198028601,68140243419449,68155955839289,68156078719289,68156273557817,68156338078009,68265434284345`;

export const FREE_WHISK_PROMOTION = {
  productId: 'gid://shopify/Product/15511987880249',
  // Override with a dedicated promotional variant when Shopify Admin creates one.
  variantId: process.env.NEXT_PUBLIC_FREE_WHISK_GIFT_VARIANT_ID || 'gid://shopify/ProductVariant/68326289015097',
  handle: 'cute-bunny-matcha-whisk-charm',
  title: 'Cute Bunny Matcha Whisk Charm',
  imageId: 'gid://shopify/ProductImage/55405402620217',
  // Enable only after a Shopify checkout test proves the automatic discount.
  enabled: process.env.NEXT_PUBLIC_FREE_WHISK_PROMOTION_ENABLED === 'true',
} as const;

export const ELIGIBLE_SET_VARIANT_IDS = new Set(eligibleIds.split(',').map(id => `gid://shopify/ProductVariant/${id}`));
export const isEligibleSetVariant = (id: string) => ELIGIBLE_SET_VARIANT_IDS.has(id);

// A private cart line attribute keeps a separately purchased charm distinct.
export const GIFT_ATTRIBUTE = { key: '_ashpia_free_whisk_charm', value: 'v1' } as const;
export const isManagedGiftLine = (line: ShopifyCartLine) =>
  line.merchandise.product.handle === FREE_WHISK_PROMOTION.handle &&
  line.attributes?.some(attribute => attribute.key === GIFT_ATTRIBUTE.key && attribute.value === GIFT_ATTRIBUTE.value) === true;

export const eligibleSetQuantity = (cart: ShopifyCart) =>
  cart.lines.edges.reduce((sum, { node }) => sum + (isEligibleSetVariant(node.merchandise.id) ? node.quantity : 0), 0);
