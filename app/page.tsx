import type { Metadata } from 'next';
import Header from '@/app/components/Header';
import Hero from '@/app/components/Hero';
import Marquee from '@/app/components/Marquee';
import ProductGrid from '@/app/components/ProductGrid';
import Benefits from '@/app/components/Benefits';
import HomepageMerchandising from '@/app/components/HomepageMerchandising';
import Footer from '@/app/components/Footer';
import { getCachedCollectionProducts } from '@/lib/shopify/catalog-cache';

export const metadata: Metadata = {
  title: 'ASHPIA CERAMICS',
  description: 'Shop handcrafted ceramic pieces from ASHPIA.',
  alternates: {
    canonical: '/',
  },
};

export const revalidate = 60;

export default async function HomePage() {
  const [featuredCollection, mugsCollection, wallDecorCollection] = await Promise.all([
    getCachedCollectionProducts('best-seller', 20),
    getCachedCollectionProducts('ceramic-mug', 50),
    getCachedCollectionProducts('whimsy-walls', 20),
  ]);
  
  const mugHandles = new Set((mugsCollection?.products || []).map(p => p.handle));
  const products = (featuredCollection?.products || [])
    .filter(p => !mugHandles.has(p.handle))
    .slice(0, 4);

  return (
    <>
      <Header />
      <main>
        <Hero />
        <Marquee />
        <ProductGrid
          products={products}
          className="homepage-featured"
          eyebrow="BEST SELLERS"
          title="OUR MOST-LOVED CERAMICS."
          intro="Customer favorites made for everyday use, chosen again and again for their playful details and handmade character."
          ctaHref="/collections/best-seller"
          ctaLabel="SHOP BEST SELLERS →"
        />
        <Benefits />
        {/*
          HALLOWEEN CERAMICS SECTION
          Temporarily hidden because Halloween season has ended.
          Restore the Halloween collection request and product selection when
          uncommenting the component below.
        */}
        {/* {halloweenProducts.length > 0 && (
          <ProductGrid
            products={halloweenProducts}
            className="homepage-halloween"
            eyebrow="HALLOWEEN COLLECTION"
            title="HALLOWEEN CERAMICS FOR SPOOKY SEASON."
            intro="Handmade Halloween pieces with playful characters, warm colors, and everyday function."
            ctaHref="/collections/halloween"
            ctaLabel="SHOP HALLOWEEN →"
          />
        )} */}
        <HomepageMerchandising 
          mugsProducts={mugsCollection?.products?.slice(0, 4) || []} 
          wallDecorProducts={wallDecorCollection?.products?.slice(0, 4) || []}
        />
      </main>
      <Footer />
    </>
  );
}
