'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import ShopifyImage from '@/app/components/ShopifyImage';
import type { NormalizedProduct } from '@/lib/shopify/types';
import { useCart } from '@/app/context/CartContext';
import Link from 'next/link';
import { trackViewContent, trackAddToCart, normalizeVariantId, waitForMetaCookie } from '@/lib/meta-pixel';
import { SHIPPING_CONFIG } from '@/lib/config';
import PaymentMethods from '@/app/components/PaymentMethods';
import { ShopPayButton } from '@shopify/hydrogen-react';
import PhotoUploader from '@/app/components/PhotoUploader';
import { FREE_WHISK_PROMOTION, isEligibleSetVariant } from '@/lib/free-whisk-promotion';

interface ProductFormProps {
  product: NormalizedProduct;
  giftImage?: string | null;
  giftValue?: string | null;
  ratingSummary?: React.ReactNode;
}

// Fallback color map for known glazes if the store uses them, 
// but we will render whatever Shopify returns.
const knownColors: Record<string, string> = {
  'SAGE': '#1E2E24',
  'PEACH': '#E5C1B3',
  'CREAM': '#FDFBF7',
  'TERRACOTTA': '#C97A63',
};

export default function ProductForm({ product, giftImage, giftValue, ratingSummary }: ProductFormProps) {
  const defaultOptions = useMemo(() => {
    const opts: Record<string, string> = {};
    let initialVariant = product.variants.find((variant) => variant.availableForSale && variant.title.toLowerCase().includes('combo'));
    if (!initialVariant) {
      initialVariant = product.variants.find((variant) => variant.availableForSale) || product.variants[0];
    }

    product.options.forEach((opt) => {
      const selectedValue = initialVariant?.selectedOptions.find((selected) => selected.name === opt.name)?.value;
      opts[opt.name] = selectedValue || opt.values[0];
    });
    return opts;
  }, [product.options, product.variants]);

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(defaultOptions);

  const selectedVariant = useMemo(() => {
    return product.variants.find(variant => {
      return variant.selectedOptions.every(
        opt => selectedOptions[opt.name] === opt.value
      );
    });
  }, [product.variants, selectedOptions]);

  const [activeImage, setActiveImage] = useState(product.image);
  const [isImageLoaded, setIsImageLoaded] = useState(true);
  const lastVariantIdRef = useRef(selectedVariant?.id);

  useEffect(() => {
    if (selectedVariant && selectedVariant.id !== lastVariantIdRef.current) {
      lastVariantIdRef.current = selectedVariant.id;
      if (selectedVariant.image?.url && activeImage !== selectedVariant.image.url) {
        setIsImageLoaded(false);
        setActiveImage(selectedVariant.image.url);
      }
    }
  }, [selectedVariant, activeImage]);

  const trackedProductIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (product && selectedVariant && trackedProductIdRef.current !== product.id) {
      trackedProductIdRef.current = product.id;

      // Extract numeric ID from gid://shopify/ProductVariant/123456
      const numericVariantId = normalizeVariantId(selectedVariant.id);

      if (numericVariantId) {
        const eventId = crypto.randomUUID();
        const payload = {
          content_ids: [numericVariantId],
          content_type: 'product' as const,
          content_name: product.title,
          value: parseFloat(selectedVariant.price.amount),
          currency: selectedVariant.price.currencyCode,
        };
        const eventSourceUrl = window.location.href;
        trackViewContent(payload, eventId);

        waitForMetaCookie('_fbp', 1500).then(() => {
          fetch('/api/meta/events', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event_name: 'ViewContent',
              event_id: eventId,
              event_source_url: eventSourceUrl,
              custom_data: payload,
            }),
          }).catch(console.error);
        });
      }
    }
  }, [product, selectedVariant]);

  const currentIndex = product.images.indexOf(activeImage);
  const hasMultipleImages = product.images.length > 1;
  const isFirstImage = currentIndex === 0;
  const isLastImage = currentIndex === product.images.length - 1;

  const handlePrevImage = () => {
    if (!isFirstImage && activeImage !== product.images[currentIndex - 1]) {
      setIsImageLoaded(false);
      setActiveImage(product.images[currentIndex - 1]);
    }
  };

  const handleNextImage = () => {
    if (!isLastImage && activeImage !== product.images[currentIndex + 1]) {
      setIsImageLoaded(false);
      setActiveImage(product.images[currentIndex + 1]);
    }
  };

  // Temporarily hide DESCRIPTION by changing default active tab
  // const [activeTab, setActiveTab] = useState('DESCRIPTION');
  const [activeTabs, setActiveTabs] = useState<Record<string, boolean>>({});
  const [qty, setQty] = useState(1);
  const [errorMsg, setErrorMsg] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);

  const isWallHolder = product.productType?.toLowerCase().includes('wall holder') || 
                       product.productType?.toLowerCase().includes('key holder') ||
                       product.title.toLowerCase().includes('wall holder') ||
                       product.title.toLowerCase().includes('key holder');

  const isHolderOrSconce = Boolean(
    (product as any).collections?.some((c: any) => 
      ['wall-holders', 'holders', 'sconces', 'candle-holders'].includes(c.handle)
    ) || 
    /holder|sconce|candle/i.test(product.productType || '') || 
    /holder|sconce|candle/i.test(product.title || '')
  );

  const { addCartItem } = useCart();

  const handleAddToCart = async () => {
    if (!selectedVariant) return;
    if (isWallHolder && !uploadedPhotoUrl) {
      setErrorMsg('Please upload a photo for your custom wall holder.');
      return;
    }

    setErrorMsg('');
    setIsAdding(true);
    try {
      const attributes = uploadedPhotoUrl 
        ? [{ key: 'Custom Printed Photo', value: uploadedPhotoUrl }] 
        : undefined;
      await addCartItem(selectedVariant.id, qty, attributes);

      const itemPrice = parseFloat(selectedVariant.price.amount);
      const numericVariantId = normalizeVariantId(selectedVariant.id);

      const eventId = crypto.randomUUID();
      const payload = {
        content_ids: [numericVariantId],
        content_type: 'product' as const,
        content_name: product.title,
        value: itemPrice * qty,
        currency: selectedVariant.price.currencyCode,
        contents: [
          {
            id: numericVariantId,
            quantity: qty,
            item_price: itemPrice,
          }
        ]
      };

      trackAddToCart(payload, eventId);

      fetch('/api/meta/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_name: 'AddToCart',
          event_id: eventId,
          event_source_url: window.location.href,
          custom_data: payload,
        }),
      }).catch(console.error);

    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to add item to cart.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleQtyChange = (delta: number) => {
    setQty((prev) => Math.max(1, prev + delta));
  };

  const toggleAccordion = (tab: string) => {
    setActiveTabs((prev) => ({
      ...prev,
      [tab]: !prev[tab]
    }));
  };

  // Temporarily hide DESCRIPTION tab
  // const accordionTabs = ['DESCRIPTION', 'SHIPPING & RETURNS'];
  const accordionTabs = ['SHIPPING & DELIVERY', 'HANDMADE & CARE', 'CANCELLATIONS & REFUNDS'];

  // Format currency
  const price = selectedVariant
    ? new Intl.NumberFormat('en-EU', { style: 'currency', currency: selectedVariant.price.currencyCode }).format(parseFloat(selectedVariant.price.amount))
    : product.price;

  let compareAtPrice = null;
  let discountPercent = null;
  if (selectedVariant?.compareAtPrice) {
    const cpAmount = parseFloat(selectedVariant.compareAtPrice.amount);
    const pAmount = parseFloat(selectedVariant.price.amount);
    if (cpAmount > pAmount) {
      compareAtPrice = new Intl.NumberFormat('en-EU', { style: 'currency', currency: selectedVariant.compareAtPrice.currencyCode }).format(cpAmount);
      discountPercent = Math.round(((cpAmount - pAmount) / cpAmount) * 100);
    }
  }

  const isAvailable = selectedVariant?.availableForSale ?? false;
  const hasEligibleVariant = product.variants.some(variant => isEligibleSetVariant(variant.id));
  const showPromotion = FREE_WHISK_PROMOTION.enabled && Boolean(giftImage) && hasEligibleVariant;
  const showGift = showPromotion &&
    Boolean(selectedVariant && isEligibleSetVariant(selectedVariant.id));

  return (
    <>
      {/* LEFT COLUMN — Gallery */}
      <div className="pdp-left-col">
        <div className="pdp-main-image-wrapper">
          <ShopifyImage
            src={activeImage || 'https://images.unsplash.com/photo-1610701596007-11502861dcfa?auto=format&fit=crop&q=80&w=1200'}
            alt={`${product.title} — Main product image`}
            className="pdp-main-image"
            width={1200}
            height={1200}
            priority
            sizes="(max-width: 1024px) 100vw, 50vw"
            onLoad={() => setIsImageLoaded(true)}
            style={{
              opacity: isImageLoaded ? 1 : 0.8,
              transition: 'opacity 0.2s ease-in-out',
            }}
          />
          {hasMultipleImages && (
            <>
              {!isFirstImage && (
                <button
                  className="pdp-image-nav-btn prev"
                  onClick={handlePrevImage}
                  aria-label="Previous product image"
                >
                  <span className="material-symbols-outlined">chevron_left</span>
                </button>
              )}
              {!isLastImage && (
                <button
                  className="pdp-image-nav-btn next"
                  onClick={handleNextImage}
                  aria-label="Next product image"
                >
                  <span className="material-symbols-outlined">chevron_right</span>
                </button>
              )}
            </>
          )}
        </div>

        {product.images.length > 1 && (
          <div className="pdp-thumbnail-gallery">
            {product.images.map((src, i) => (
              <button
                key={i}
                className={`pdp-thumbnail${activeImage === src ? ' active' : ''}`}
                onClick={() => {
                  if (activeImage !== src) {
                    setIsImageLoaded(false);
                    setActiveImage(src);
                  }
                }}
                aria-label={`Show product image ${i + 1}`}
                aria-pressed={activeImage === src}
              >
                <ShopifyImage
                  src={src}
                  alt={`${product.title} image ${i + 1}`}
                  width={300}
                  height={300}
                  sizes="25vw"
                />
              </button>
            ))}
          </div>
        )}

        {/*
          <div className="pdp-handmade-note">
            <span className="material-symbols-outlined pdp-handmade-icon">local_florist</span>
            <span>Each piece is unique.</span>
            <span className="material-symbols-outlined pdp-handmade-icon">local_florist</span>
          </div>
        */}

        {/* Silent Eager Preload for current product gallery (Vercel optimized URLs) */}
        {product.images.length > 1 && (
          <div style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', visibility: 'hidden' }} aria-hidden="true">
            {product.images.map((src, i) => {
              if (i === 0) return null; // Main image is already loaded with priority
              return (
                <ShopifyImage
                  key={src}
                  src={src}
                  width={1200}
                  height={1200}
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  alt=""
                  loading="eager"
                />
              );
            })}
          </div>
        )}
      </div>

      {/* RIGHT COLUMN */}
      <div className="pdp-right-col">
        <div>
          <h1 className="pdp-title">{product.title}</h1>
          <div style={{ marginTop: '0.25rem', marginBottom: '0.75rem', display: 'flex', justifyContent: 'flex-start' }}>
            {ratingSummary}
          </div>
          <div className="pdp-prices">
            <span className="pdp-price-current">{price}</span>
            {compareAtPrice && (
              <span className="pdp-price-original">{compareAtPrice}</span>
            )}
            {discountPercent && (
              <span className="pdp-discount-badge">-{discountPercent}%</span>
            )}
          </div>
          {showPromotion && (
            <p className="pdp-gift-announcement">
              <span className="material-symbols-outlined" aria-hidden="true">redeem</span>
              FREE Whisk Charm with every Bowl + Holder Set
            </p>
          )}

          <div className="pdp-usps" style={{ display: 'flex', gap: '1rem', marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--sage)', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>front_hand</span>
              <span>100% Handmade</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>liquor</span>
              <span>Food-safe Ceramic</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>local_shipping</span>
              <span>Free Shipping to US, Canada, UK, AU & Europe</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>package_2</span>
              <span>Trackable after dispatch</span>
            </div>
            {isAvailable && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 500 }}>
                <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>account_balance_wallet</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap' }}>
                  Buy now, pay later with 
                  <img src="/payment-logos/wallets/shop-pay.svg" alt="Shop Pay" style={{ height: '14px', width: 'auto', display: 'inline-block' }} loading="lazy" />
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Dynamic Selectors */}
        {product.options.slice().sort((a, b) => {
          const aIsSet = a.values.some(v => v.toLowerCase().includes('bowl') || v.toLowerCase().includes('combo') || v.toLowerCase().includes('holder'));
          const bIsSet = b.values.some(v => v.toLowerCase().includes('bowl') || v.toLowerCase().includes('combo') || v.toLowerCase().includes('holder'));
          if (aIsSet && !bIsSet) return 1;
          if (!aIsSet && bIsSet) return -1;
          return 0;
        }).map(option => {
          const isColorType = option.name.toLowerCase().includes('color') || option.name.toLowerCase().includes('glaze');

          if (isColorType) {
            return (
              <div key={option.id} className="pdp-selector-section">
                <div className="pdp-selector-header">
                  <h4 className="pdp-selector-title">
                    {isHolderOrSconce ? `CHOOSE YOUR ${option.name.toUpperCase()}:` : `${option.name.toUpperCase()}: ${selectedOptions[option.name]}`}
                  </h4>
                </div>
                {isHolderOrSconce ? (
                  <div className="pdp-pill-swatches">
                    {option.values.map((val) => (
                      <button
                        key={val}
                        className={`pdp-pill-swatch ${selectedOptions[option.name] === val ? 'active' : ''}`}
                        onClick={() => setSelectedOptions({ ...selectedOptions, [option.name]: val })}
                        aria-pressed={selectedOptions[option.name] === val}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="pdp-swatches-grid">
                    {option.values.map((val) => (
                      <button
                        key={val}
                        className={`pdp-swatch-wrapper ${selectedOptions[option.name] === val ? 'active' : ''}`}
                        onClick={() => setSelectedOptions({ ...selectedOptions, [option.name]: val })}
                        aria-label={`Select ${val} ${option.name}`}
                        aria-pressed={selectedOptions[option.name] === val}
                      >
                        <div
                          className="pdp-swatch-color"
                          style={{ backgroundColor: knownColors[val.toUpperCase()] || '#ccc' }}
                        ></div>
                        <span className="pdp-swatch-label">{val}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          } else {
            const isSetOption = option.values.some(v => v.toLowerCase().includes('bowl') || v.toLowerCase().includes('combo') || v.toLowerCase().includes('holder'));
            const isComboSelected = selectedOptions[option.name]?.toLowerCase().includes('combo');

            return (
              <div key={option.id} className="pdp-selector-section">
                <div className="pdp-selector-header">
                  <h4 className="pdp-selector-title">{isSetOption ? 'Choose your set' : option.name.toUpperCase()}:</h4>
                </div>
                <div className="pdp-pill-swatches">
                  {option.values.map((val) => {
                    const isCombo = val.toLowerCase().includes('combo');
                    const isHolder = val.toLowerCase().includes('holder');
                    const isBowl = val.toLowerCase().includes('bowl');
                    const comboHasGift = isCombo && showPromotion && product.variants.some(variant =>
                      isEligibleSetVariant(variant.id) && variant.selectedOptions.every(selectedOption =>
                        selectedOption.name === option.name
                          ? selectedOption.value === val
                          : selectedOptions[selectedOption.name] === selectedOption.value
                      )
                    );

                    let displayLabel = val;
                    if (isCombo) displayLabel = 'Bowl + Holder Set';
                    else if (isHolder) displayLabel = 'Matching Holder';
                    else if (isBowl) displayLabel = 'Matcha Bowl';

                    return (
                      <button
                        key={val}
                        className={`pdp-pill-swatch ${selectedOptions[option.name] === val ? 'active' : ''}`}
                        onClick={() => setSelectedOptions({ ...selectedOptions, [option.name]: val })}
                        aria-pressed={selectedOptions[option.name] === val}
                        style={isCombo ? { position: 'relative', overflow: 'visible' } : undefined}
                      >
                        {isCombo && (
                          <span style={{ 
                            position: 'absolute', top: 0, right: 0, transform: 'translate(10%, -50%)',
                            backgroundColor: 'var(--burgundy, #6b2d2a)', color: 'var(--cream, #FDFBF7)', 
                            fontSize: '0.55rem', padding: '2px 5px', borderRadius: '10px', fontWeight: 'bold', whiteSpace: 'nowrap'
                          }}>
                            {comboHasGift ? '+ FREE GIFT' : 'BEST VALUE'}
                          </span>
                        )}
                        {displayLabel}
                      </button>
                    );
                  })}
                </div>
                {isSetOption && !showGift && showPromotion && (
                  <p className="pdp-gift-set-helper">
                    <span className="material-symbols-outlined" aria-hidden="true">redeem</span>
                    Choose Bowl + Holder Set to get a FREE Whisk Charm
                  </p>
                )}
                {isSetOption && isComboSelected && (
                  <div style={{ marginTop: '0.35rem', padding: '0.75rem', backgroundColor: 'var(--cream, #FDFBF7)', borderRadius: '8px', fontSize: '0.85rem', color: 'var(--sage, #1E2E24)', border: '1px solid rgba(0,0,0,0.05)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>inventory_2</span>
                      <span>Includes 1 handmade Matcha Bowl + 1 matching ceramic Holder.</span>
                    </div>
                  </div>
                )}
                {isSetOption && !isComboSelected && (() => {
                  const comboVal = option.values.find(v => v.toLowerCase().includes('combo'));
                  if (!comboVal) return null;
                  
                  const isHolder = selectedOptions[option.name]?.toLowerCase().includes('holder');
                  const isBowl = selectedOptions[option.name]?.toLowerCase().includes('bowl');
                  
                  if (isBowl || isHolder) {
                    return (
                      <button 
                        onClick={() => setSelectedOptions({ ...selectedOptions, [option.name]: comboVal })}
                        style={{
                          marginTop: '0.35rem', padding: '0.5rem 0.75rem',
                          backgroundColor: 'transparent',
                          border: '1px solid rgba(0,0,0,0.1)',
                          borderRadius: '8px',
                          fontSize: '0.85rem',
                          color: 'var(--sage, #1E2E24)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          width: '100%',
                          textAlign: 'left',
                          transition: 'background-color 0.2s ease'
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(0,0,0,0.02)')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>add_circle</span>
                        <span>
                          {isBowl ? 'Complete the set with the matching holder.' : 'Complete the set with the matching handmade bowl.'}
                        </span>
                      </button>
                    );
                  }
                  return null;
                })()}
              </div>
            );
          }
        })}

        {showGift && (
          <div className="pdp-gift-card">
            <div className="pdp-gift-image-frame">
              <ShopifyImage src={giftImage!} alt="Cute Bunny Matcha Whisk Charm on a bamboo whisk" width={88} height={88} className="pdp-gift-image" sizes="88px" />
            </div>
            <div className="pdp-gift-copy">
              <p className="pdp-gift-eyebrow"><span className="material-symbols-outlined" aria-hidden="true">redeem</span>A LITTLE GIFT FROM ASHPIA</p>
              <h3>FREE WHISK CHARM</h3>
              <p className="pdp-gift-name">{FREE_WHISK_PROMOTION.title}</p>
              {giftValue && <p className="pdp-gift-value"><span className="pdp-price-original">{giftValue}</span><strong>FREE</strong></p>}
              <p className="pdp-gift-support">Automatically added with your Bowl + Holder Set.</p>
              <p className="pdp-gift-note">Charm gift only · whisk not included.</p>
            </div>
          </div>
        )}

        {/* Photo Uploader for Wall Holders */}
        {isWallHolder && (
          <PhotoUploader onPhotoUploaded={(url) => setUploadedPhotoUrl(url)} />
        )}

        {/* Cart Actions Container */}
        <div className="pdp-cart-actions">
          {/* Quantity + Availability */}
          <div className="pdp-actions-row">
            <div className="pdp-quantity-pill">
              <button className="pdp-qty-btn" onClick={() => handleQtyChange(-1)} aria-label="Decrease quantity">-</button>
              <span className="pdp-qty-value">{qty}</span>
              <button className="pdp-qty-btn" onClick={() => handleQtyChange(1)} aria-label="Increase quantity">+</button>
            </div>
          </div>

          {/* Add to Cart & Shop Pay Group */}
          <div className="pdp-purchase-actions">
            {errorMsg && <div style={{ color: 'red', fontSize: '0.875rem', marginBottom: '0.5rem', textAlign: 'center' }}>{errorMsg}</div>}
            <button
              className="pdp-add-to-cart"
              disabled={!isAvailable || isAdding || (isWallHolder && !uploadedPhotoUrl)}
              style={{ opacity: isAvailable && !isAdding && !(isWallHolder && !uploadedPhotoUrl) ? 1 : 0.5, cursor: isAvailable && !isAdding && !(isWallHolder && !uploadedPhotoUrl) ? 'pointer' : 'not-allowed' }}
              onClick={handleAddToCart}
            >
              {!isAvailable ? 'OUT OF STOCK' : isAdding ? 'ADDING...' : 'ADD TO CART'}
            </button>
            
            {/* Shop Pay Button */}
            {isAvailable && selectedVariant && !isWallHolder && (
              <div className="pdp-shop-pay-wrapper">
                <ShopPayButton
                  storeDomain={
                    process.env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN
                      ? `https://${process.env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN}`
                      : 'https://matcha-9500.myshopify.com'
                  }
                  variantIdsAndQuantities={showGift
                    ? [{ id: selectedVariant.id, quantity: qty }, { id: FREE_WHISK_PROMOTION.variantId, quantity: qty }]
                    : [{ id: selectedVariant.id, quantity: qty }]}
                  channel="headless"
                  width="100%"
                />
              </div>
            )}
          </div>
        </div>

        <div className="pdp-payment-container" style={{ marginTop: '0.625rem', marginBottom: '0' }}>
          <p style={{ fontSize: '0.75rem', color: 'var(--sage)', marginBottom: '0.25rem', fontWeight: 500, letterSpacing: '0.05em' }}>SECURE CHECKOUT WITH</p>
          <PaymentMethods />
        </div>

        {/* Trust Card */}
        <div className="pdp-trust-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: '#C9B072', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '-0.25rem' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1rem', color: '#C9B072' }}>verified_user</span>
            <span>SHOP WITH CONFIDENCE</span>
          </div>
          <h4 className="pdp-trust-card-title">FIRST TIME SHOPPING WITH ASHPIA?</h4>
          <div className="pdp-trust-card-body">
            <p style={{ marginBottom: '0.5rem' }}>We know ordering handmade pieces from a small online studio can feel unfamiliar.</p>
            <p>ASHPIA is operated by <strong style={{ color: '#C9B072', fontWeight: 700 }}>Dang Tran LLC</strong> in Wyoming, USA. Your checkout is securely processed through Shopify, every dispatched order includes tracking, and we’re here to help if your item arrives damaged.</p>
          </div>
          <Link href="/shop-with-confidence" className="pdp-trust-card-cta">
            WHY YOU CAN SHOP WITH CONFIDENCE <span className="material-symbols-outlined" style={{ fontSize: '1.1rem' }}>arrow_forward</span>
          </Link>
          <div style={{ textAlign: 'center', marginTop: '-0.25rem' }}>
            <a 
              href="https://shop.app/m/ashpia_ceramic?dynamicFilterVAvailability=%7B%22available%22%3Atrue%7D&inStock=true&utm_source=shop_app&sortBy=MOST_SALES"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: '0.75rem',
                color: 'rgba(253, 251, 247, 0.8)',
                textDecoration: 'underline',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem'
              }}
            >
              View ASHPIA on Shop <span className="material-symbols-outlined" style={{ fontSize: '0.8rem' }}>open_in_new</span>
            </a>
          </div>
        </div>

        {/* Accordions */}
        <div className="pdp-accordions">
          {accordionTabs.map((tab) => {
            const isOpen = activeTabs[tab] || false;
            return (
              <div key={tab} className={`pdp-accordion-item ${isOpen ? 'open' : ''}`}>
                <div
                  className={`pdp-accordion-header ${isOpen ? 'active' : ''}`}
                  onClick={() => toggleAccordion(tab)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && toggleAccordion(tab)}
                  aria-expanded={isOpen}
                >
                  {tab}
                  <span className="material-symbols-outlined">
                    {isOpen ? 'remove' : 'add'}
                  </span>
                </div>
                <div className="pdp-accordion-content">
                  {/* Temporarily hidden DESCRIPTION block
                {tab === 'DESCRIPTION' && (
                  product.descriptionHtml || product.description ? (
                    <div dangerouslySetInnerHTML={{ __html: product.descriptionHtml || product.description }} />
                  ) : (
                    <p style={{ fontStyle: 'italic', color: 'rgba(30, 46, 36, 0.6)' }}>No description provided.</p>
                  )
                )}
                */}
                  {tab === 'SHIPPING & DELIVERY' && (
                    <ul className="pdp-care-list">
                      <li>{SHIPPING_CONFIG.coverageText}</li>
                      <li>Each piece is made to order with care.</li>
                      <li><strong>Standard:</strong> {SHIPPING_CONFIG.timelines.standard}.</li>
                      <li><strong>Priority:</strong> {SHIPPING_CONFIG.timelines.priority}.</li>
                      <li>Timelines may vary slightly during busy periods because every piece is handmade.</li>
                      <li style={{ marginTop: '0.5rem' }}>
                        <strong>TRACKING INCLUDED:</strong> Once your order ships, you&apos;ll receive a tracking number by email. You can follow your package anytime on our <Link href="/track-order" style={{ textDecoration: 'underline', color: 'var(--plum)', fontWeight: 600 }}>Track Order</Link> page.
                      </li>
                    </ul>
                  )}
                  {tab === 'HANDMADE & CARE' && (
                    <ul className="pdp-care-list">
                      <li>Each piece is handmade, so slight variations in size, shape, and color may occur compared to the photos.</li>
                      <li>Made from food-safe glazed ceramic, suitable for everyday eating and drinking.</li>
                      <li>Not microwave safe.</li>
                      <li>Wash with soap and water. Colors are designed to remain vibrant with normal use.</li>
                    </ul>
                  )}
                  {tab === 'CANCELLATIONS & REFUNDS' && (
                    <ul className="pdp-care-list">
                      <li>Because each piece is handmade and often made to order, cancellation refunds decrease as work progresses.</li>
                      <li>Cancel within 72 hours before dispatch: 80% refund of the eligible product subtotal.</li>
                      <li>After 72 hours but before 10 days, before dispatch: 50% refund.</li>
                      <li>From 10 days onward: no voluntary cancellation refund.</li>
                      <li>Once dispatched, the order is no longer eligible for pre-dispatch cancellation.</li>
                      <li style={{ marginTop: '0.5rem' }}>View our full <Link href="/returns" style={{ textDecoration: 'underline', color: 'var(--plum)', fontWeight: 600 }}>Returns & Refunds Policy</Link> for details.</li>
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Why Choose Us */}
        <div className="pdp-why-choose-us">
          <h3 className="pdp-wcu-title">Why Choose Us?</h3>
          <div className="pdp-wcu-grid">
            {[
              { icon: 'support_agent', title: '48-HOUR DAMAGE SUPPORT', desc: 'If your item arrives damaged, contact us within 48 hours of delivery with photos and we’ll help arrange a replacement.' },
              { icon: 'inventory_2', title: 'MADE TO ORDER', desc: 'Every piece is crafted specifically for your order.' },
              { icon: 'local_florist', title: 'UNIQUE VARIATIONS', desc: 'Natural handmade variations make each piece one of a kind.' },
              { icon: 'verified_user', title: 'SAFE ARRIVAL GUARANTEE', desc: 'Arrived damaged? Contact us within 48 hours with photos and we’ll replace it for free.' },
            ].map(({ icon, title, desc }) => (
              <div key={title} className="pdp-wcu-item">
                <span className="material-symbols-outlined pdp-wcu-icon">{icon}</span>
                <span className="pdp-wcu-item-title">{title}</span>
                <span className="pdp-wcu-item-desc">{desc}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Track Order Compact CTA */}
        <div className="pdp-track-cta">
          <div className="pdp-track-cta-content">
            <div className="pdp-track-cta-text">
              <h4 className="pdp-track-cta-title">TRACK YOUR ORDER</h4>
              <p className="pdp-track-cta-desc">Once your order ships, follow its journey anytime.</p>
            </div>
          </div>
          <Link href="/track-order" className="pdp-track-cta-btn">
            TRACK ORDER <span className="material-symbols-outlined" style={{ fontSize: '1rem' }}>arrow_forward</span>
          </Link>
        </div>
      </div>
    </>
  );
}
