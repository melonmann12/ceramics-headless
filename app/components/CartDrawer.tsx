'use client';

import React, { useState, useEffect } from 'react';
import ShopifyImage from '@/app/components/ShopifyImage';
import Link from 'next/link';
import { useCart } from '@/app/context/CartContext';
import { FREE_WHISK_PROMOTION, isManagedGiftLine } from '@/lib/free-whisk-promotion';
import { getCartAction } from '@/app/actions/cart';
import './CartDrawer.css';

export default function CartDrawer() {
  const { cart, isOpen, closeCart, updateCartItem, removeCartItem, isCartLoading, updatingLineId, cartError } = useCart();
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  // Reset redirecting state if user navigates back via bfcache
  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        setIsRedirecting(false);
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  const lines = cart?.lines?.edges || [];

  const handleCheckout = async () => {
    if (!cart?.checkoutUrl) {
      setCheckoutError('Checkout is currently unavailable. Please try again later.');
      return;
    }
    if (lines.length === 0 || updatingLineId) return;

    setCheckoutError('');
    setIsRedirecting(true);
    try {
      const fresh = await getCartAction();
      if (!fresh?.checkoutUrl || !fresh.lines.edges.length) throw new Error('Checkout is currently unavailable. Please try again later.');
      if (fresh.promotionError) throw new Error(fresh.promotionError);
      window.location.href = fresh.checkoutUrl;
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Checkout is currently unavailable. Please try again later.');
      setIsRedirecting(false);
    }
  };

  return (
    <>
      {isOpen && (
        <style dangerouslySetInnerHTML={{ __html: `
          .back-to-top { display: none !important; }
          iframe[id*="gorgias"], 
          [id*="gorgias-chat"], 
          [id*="gorgias-web-messenger"],
          #gorgias-chat-container { display: none !important; }
        `}} />
      )}
      {/* Overlay */}
      <div 
        className={`cart-drawer-overlay ${isOpen ? 'open' : ''}`} 
        onClick={closeCart}
        aria-hidden="true"
      />

      {/* Drawer */}
      <div className={`cart-drawer ${isOpen ? 'open' : ''}`}>
        <div className="cart-drawer-header">
          <h2 className="cart-drawer-title">YOUR CART</h2>
          <button className="cart-drawer-close" onClick={closeCart} aria-label="Close cart">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="cart-drawer-body" style={{ position: 'relative' }}>
          {isCartLoading && (
            <div className="cart-loading-overlay">
              <span className="material-symbols-outlined" style={{ animation: 'spin 1s linear infinite' }}>autorenew</span>
            </div>
          )}

          {lines.length === 0 ? (
            <div className="cart-empty">
              <p>Your cart is currently empty.</p>
              <button className="cart-checkout-btn" onClick={closeCart} style={{ marginTop: '1rem' }}>
                CONTINUE SHOPPING
              </button>
            </div>
          ) : (
            lines.map(({ node }) => {
              const isGift = isManagedGiftLine(node);
              const isFreeGift = isGift && Number(node.cost?.totalAmount.amount) === 0;
              const merchandise = node.merchandise;
              const product = merchandise.product;
              const giftImage = isGift ? product.images?.edges.find(({ node: image }) => image.id === FREE_WHISK_PROMOTION.imageId)?.node.url : null;
              const price = new Intl.NumberFormat('en-EU', {
                style: 'currency',
                currency: merchandise.price.currencyCode,
              }).format(isGift && node.cost ? Number(node.cost.totalAmount.amount) / node.quantity : parseFloat(merchandise.price.amount));

              return (
                <div key={node.id} className={`cart-item${isGift ? ' cart-item-gift' : ''}`}>
                  <Link href={`/product/${product.handle}`} prefetch={false} onClick={closeCart}>
                    <ShopifyImage
                      src={giftImage || product.featuredImage?.url || ''}
                      alt={product.title}
                      width={80}
                      height={80}
                      className="cart-item-image"
                    />
                  </Link>
                  <div className="cart-item-details">
                    <Link href={`/product/${product.handle}`} prefetch={false} onClick={closeCart} className="cart-item-title">
                      {product.title}
                    </Link>
                    {isGift && <span className="cart-gift-label">{isFreeGift ? 'FREE GIFT' : 'GIFT DISCOUNT UNAVAILABLE'}</span>}
                    
                    <p className="cart-item-options">
                      {merchandise.title !== 'Default Title' ? merchandise.title : ''}
                    </p>

                    {!isGift && node.attributes && node.attributes.length > 0 && (
                      <div className="cart-item-attributes" style={{ marginTop: '0.25rem', marginBottom: '0.25rem' }}>
                        {node.attributes.map((attr: { key: string, value: string }, idx: number) => (
                          <div key={idx} style={{ fontSize: '0.75rem', color: 'var(--sage)', display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                            <span style={{ fontWeight: 600 }}>{attr.key}:</span>
                            {attr.value.startsWith('http') || attr.value.startsWith('/uploads') ? (
                              <a href={attr.value} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center' }}>
                                <img src={attr.value} alt={attr.key} style={{ width: '32px', height: '32px', objectFit: 'cover', borderRadius: '4px', border: '1px solid rgba(0,0,0,0.1)' }} />
                              </a>
                            ) : (
                              <span>{attr.value}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    
                    <p className="cart-item-price">{isFreeGift ? 'FREE' : price}</p>
                    
                    <div className="cart-item-actions">
                      {isGift ? <span className="cart-gift-quantity">Quantity: {node.quantity}</span> : <div className="cart-qty-controls">
                        <button 
                          className="cart-qty-btn" 
                          onClick={() => updateCartItem(node.id, node.quantity - 1)}
                          disabled={updatingLineId === node.id || isRedirecting}
                          aria-label="Decrease quantity"
                        >
                          -
                        </button>
                        <span className="cart-qty-value" style={{ opacity: updatingLineId === node.id ? 0.5 : 1 }}>
                          {node.quantity}
                        </span>
                        <button 
                          className="cart-qty-btn" 
                          onClick={() => updateCartItem(node.id, node.quantity + 1)}
                          disabled={updatingLineId === node.id || isRedirecting}
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>}
                      {!isGift && <button
                        className="cart-item-remove"
                        onClick={() => removeCartItem(node.id)}
                        disabled={updatingLineId === node.id || isRedirecting}
                        style={{ opacity: updatingLineId === node.id ? 0.5 : 1, cursor: updatingLineId === node.id ? 'not-allowed' : 'pointer' }}
                      >
                        {updatingLineId === node.id ? 'Removing...' : 'Remove'}
                      </button>}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {lines.length > 0 && cart?.cost && (
          <div className="cart-drawer-footer">
            <div className="cart-subtotal">
              <span>Subtotal</span>
              <span>
                {new Intl.NumberFormat('en-EU', {
                  style: 'currency',
                  currency: cart.cost.subtotalAmount.currencyCode,
                }).format(parseFloat(cart.cost.subtotalAmount.amount))}
              </span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--sage)', marginBottom: '1rem', textAlign: 'center' }}>
              Free Shipping to US, Canada, UK, AU & Europe. Taxes calculated at checkout.
            </p>
            {checkoutError && (
              <p style={{ color: 'red', fontSize: '0.875rem', marginBottom: '1rem', textAlign: 'center' }}>
                {checkoutError}
              </p>
            )}
            {cart.promotionError && <p className="cart-promotion-error" role="status">{cart.promotionError}</p>}
            {cartError && <p className="cart-promotion-error" role="alert">{cartError}</p>}
            <button 
              className="cart-checkout-btn" 
              onClick={handleCheckout}
              disabled={isCartLoading || isRedirecting || Boolean(updatingLineId)}
              style={{ opacity: isRedirecting ? 0.7 : 1, cursor: isRedirecting ? 'wait' : 'pointer' }}
            >
              {isRedirecting ? 'REDIRECTING...' : 'CHECKOUT'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
