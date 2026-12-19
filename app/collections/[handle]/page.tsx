import type { Metadata } from 'next';
import { getImageProps } from 'next/image';
import { connection } from 'next/server';
import Header from '@/app/components/Header';
import Footer from '@/app/components/Footer';
import ProductGrid from '@/app/components/ProductGrid';
import CatalogFilters from '@/app/components/CatalogFilters';
import { getCachedCollectionProducts } from '@/lib/shopify/catalog-cache';
import { filterAndSortProducts } from '@/lib/catalog-utils';
import { getJudgeMeRatingsMap } from '@/lib/judgeme/client';
import Pagination from '@/app/components/Pagination';
import '@/app/components/CatalogPage.css';

interface CollectionPageProps {
  params: Promise<{ handle: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

const offerBannerImage = getImageProps({
  src: '/offer%20banner/Free%20Whisk%20Charm%20on%20Blush.webp',
  alt: 'Free whisk charm with any eligible Matcha Bowl and Holder Set',
  width: 2172,
  height: 724,
  sizes: 'calc(100vw - 2rem)',
}).props;

export async function generateMetadata({ params }: CollectionPageProps): Promise<Metadata> {
  const { handle } = await params;
  const collectionData = await getCachedCollectionProducts(handle);
  
  if (!collectionData) return { title: 'Collection Not Found' };

  return {
    title: collectionData.title,
    description: `Shop the ${collectionData.title} collection at Ashpia Ceramics.`,
  };
}

export default async function CollectionPage(props: CollectionPageProps) {
  await connection();
  const { handle } = await props.params;
  const searchParams = await props.searchParams;
  
  const sort = typeof searchParams?.sort === 'string' ? searchParams.sort : 'best-selling';
  const availability = typeof searchParams?.availability === 'string' ? searchParams.availability : '';
  const price = typeof searchParams?.price === 'string' ? searchParams.price : '';

  const collectionData = await getCachedCollectionProducts(handle);
  
  if (!collectionData) {
    return (
      <>
        <Header />
        <main className="catalog-page" style={{ textAlign: 'center', padding: '10rem 2rem' }}>
          <h1>Collection Not Found</h1>
          <p>Could not find a Shopify collection with handle "{handle}".</p>
        </main>
        <Footer />
      </>
    );
  }

  const ratingsMap = await getJudgeMeRatingsMap();
  let products = filterAndSortProducts(collectionData.products, { sort, availability, price }, ratingsMap);

  const PAGE_SIZE = 48;
  const totalProducts = products.length;
  const totalPages = Math.ceil(totalProducts / PAGE_SIZE) || 1;
  
  let page = parseInt(typeof searchParams?.page === 'string' ? searchParams.page : '1', 10);
  if (isNaN(page) || page < 1) page = 1;
  if (page > totalPages) page = totalPages;

  const startIndex = (page - 1) * PAGE_SIZE;
  const endIndex = startIndex + PAGE_SIZE;
  const paginatedProducts = products.slice(startIndex, endIndex);

  return (
    <>
      <Header />
      <main className="catalog-page">
        <div className="catalog-container">
          <header className="catalog-header">
            <h1 className="catalog-title">{collectionData.title.toUpperCase()}</h1>
            <p className="catalog-count">
              {totalProducts} {totalProducts === 1 ? 'product' : 'products'} found
            </p>
          </header>

          {(handle === 'matcha-set' || handle === 'best-seller') && (
            <picture className="catalog-offer-banner">
              <source media="(max-width: 767px)" srcSet={offerBannerImage.srcSet} sizes={offerBannerImage.sizes} />
              <img
                {...offerBannerImage}
                src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="
                srcSet={undefined}
                sizes={undefined}
              />
            </picture>
          )}

          <div className="catalog-controls">
            <CatalogFilters />
          </div>

          <ProductGrid products={paginatedProducts} title="" className="catalog-product-grid" />
          <Pagination currentPage={page} totalPages={totalPages} />
        </div>
      </main>
      <Footer />
    </>
  );
}
