import 'server-only';

import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { shopifyClient } from './client';
import {
  getCollectionProducts,
  getProductByHandle,
  getProductRecommendations,
  getProducts,
} from './queries';

// Catalog queries currently use Shopify's store-default buyer context. They do
// not read request cookies or headers, and do not send a buyer country or locale.
// If that changes, pass the buyer context as an argument to these cached helpers
// and include it in the Storefront API query before sharing results.
const keyParts = [
  'ashpia-public-catalog-v1',
  shopifyClient.config.apiUrl,
  'store-default-buyer-context',
];

// A short TTL limits stale displayed prices, inventory, and collection content.
// The tag allows a future verified Shopify webhook to invalidate public entries.
const options = { revalidate: 60, tags: ['shopify-public-catalog'] };

// unstable_cache persists public results across requests. React cache also
// shares the same result between generateMetadata and the page in one render.
export const getCachedProductByHandle = cache(
  unstable_cache(getProductByHandle, [...keyParts, 'product'], options),
);

export const getCachedCollectionProducts = cache(
  unstable_cache(getCollectionProducts, [...keyParts, 'collection'], options),
);

export const getCachedProducts = cache(
  unstable_cache(getProducts, [...keyParts, 'shop-catalog'], options),
);

export const getCachedProductRecommendations = cache(
  unstable_cache(getProductRecommendations, [...keyParts, 'recommendations'], options),
);
